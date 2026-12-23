#include <emscripten/bind.h>
#include <emscripten/emscripten.h>
#include <emscripten/val.h>

#include <cstdlib>
#include <memory>
#include <string>
#include <vector>

#include "stable-diffusion.h"

using emscripten::val;

// Number(): with -sMEMORY64 the pointer arrives as a BigInt. The engine's callbacks must not
// throw (the tensor loader reports progress from its monitor loop while its worker threads run),
// so a page handler's exception stops here.
EM_JS(void, sd_web_emit_log, (int level, const char* text), {
    try {
        if (Module.onLog)
            Module.onLog(level, UTF8ToString(Number(text)));
    } catch (e) {}
});

// Sampling steps only, for pages that show steps; pages that show every stage use onStage.
EM_JS(void, sd_web_emit_progress, (int step, int steps, float time), {
    try {
        if (Module.onProgress)
            Module.onProgress(step, steps, time);
    } catch (e) {}
});

// A stage of a generation: "loading" (tensors), "sampling" (steps), "vae_decode" and others.
EM_JS(void, sd_web_emit_stage, (const char* stage, const char* unit, double completed, double total), {
    try {
        if (Module.onStage)
            Module.onStage(UTF8ToString(Number(stage)), UTF8ToString(Number(unit)), completed, total);
    } catch (e) {}
});

EM_JS(void, sd_web_emit_preview, (int width, int height, int channel, const uint8_t* data), {
    try {
        const start = Number(data);
        if (Module.onPreview)
            Module.onPreview(width, height, channel, HEAPU8.slice(start, start + width * height * channel));
    } catch (e) {}
});

namespace {

    sd_ctx_t* g_ctx = nullptr;

    std::string get_string(const val& opts, const char* key) {
        val v = opts[key];
        return v.isString() ? v.as<std::string>() : std::string();
    }

    bool has_number(const val& opts, const char* key) {
        return opts[key].isNumber();
    }

    template <typename T>
    T get_number(const val& opts, const char* key, T fallback) {
        val v = opts[key];
        return v.isNumber() ? v.as<T>() : fallback;
    }

    bool get_bool(const val& opts, const char* key, bool fallback) {
        val v = opts[key];
        return v.isTrue() || (v.isFalse() ? false : fallback);
    }

    struct OptFree {
        void operator()(sd_opt_t* opt) const { sd_opt_free(opt); }
    };
    struct TensorFree {
        void operator()(sd_tensor_t* tensor) const { sd_tensor_free(tensor); }
    };
    using OptPtr    = std::unique_ptr<sd_opt_t, OptFree>;
    using TensorPtr = std::unique_ptr<sd_tensor_t, TensorFree>;

    // Keeps the first failing setter so a rejected option fails the call instead of being dropped.
    struct OptSetter {
        sd_opt_t* opt;
        bool ok = true;

        void check(sd_status_t status, const char* key) {
            if (status != SD_STATUS_OK && ok) {
                ok                  = false;
                const char* error   = sd_get_last_error();
                std::string message = std::string("sd_web: option ") + key + ": " + (error ? error : "") + "\n";
                sd_web_emit_log(SD_LOG_ERROR, message.c_str());
            }
        }
        void string(const char* key, const std::string& value) {
            if (!value.empty())
                check(sd_opt_set_string(opt, key, value.c_str()), key);
        }
        void boolean(const char* key, bool value) { check(sd_opt_set_bool(opt, key, value), key); }
        void integer(const char* key, int64_t value) { check(sd_opt_set_int(opt, key, value), key); }
        void number(const char* key, double value) { check(sd_opt_set_float(opt, key, value), key); }
    };

    // A JS image is {width, height, channel, data: Uint8Array}; returns an empty handle for none.
    TensorPtr to_image_tensor(const val& image) {
        if (image.isUndefined() || image.isNull()) {
            return nullptr;
        }
        const std::vector<uint8_t> pixels = emscripten::convertJSArrayToNumberVector<uint8_t>(image["data"]);
        const int64_t shape[]             = {image["channel"].as<int64_t>(), image["width"].as<int64_t>(),
                                             image["height"].as<int64_t>()};
        return TensorPtr(sd_tensor_create(SD_TENSOR_U8, 3, shape, pixels.data(), pixels.size()));
    }

    void free_context() {
        if (g_ctx != nullptr) {
            sd_ctx_free(g_ctx);
            g_ctx = nullptr;
        }
    }

    // Must be exported with emscripten::async(): WebGPU adapter/device requests,
    // buffer maps and queue waits suspend through JSPI.
    bool load(val opts) {
        free_context();

        sd_set_log_callback([](sd_log_level_t level, const char* text, void*) { sd_web_emit_log(level, text); },
                            nullptr, false);

        OptPtr opt(sd_ctx_opt_create());
        OptSetter set{opt.get()};
        set.string("model_path", get_string(opts, "model"));
        set.string("diffusion_model_path", get_string(opts, "diffusionModel"));
        set.string("uncond_diffusion_model_path", get_string(opts, "uncondDiffusionModel"));
        set.string("clip_l_path", get_string(opts, "clipL"));
        set.string("llm_path", get_string(opts, "llm"));
        set.string("llm_vision_path", get_string(opts, "llmVision"));
        set.string("tokenizer", get_string(opts, "tokenizer"));
        set.string("vae_path", get_string(opts, "vae"));
        set.string("taesd_path", get_string(opts, "taesd"));
        set.string("backend", get_string(opts, "backend"));
        set.string("max_vram", get_string(opts, "maxVram"));
        set.integer("n_threads", 1);
        set.boolean("enable_mmap", false);
        set.boolean("disable_prefetch", true);
        const bool flash_attn = get_bool(opts, "flashAttn", false);
        set.boolean("flash_attn", flash_attn);
        set.boolean("diffusion_flash_attn", flash_attn);
        if (opts["autoFit"].isTrue() || opts["autoFit"].isFalse()) {
            set.boolean("auto_fit", opts["autoFit"].isTrue());
        }
        set.boolean("eager_load", get_bool(opts, "eagerLoad", true));
        // Batching the CFG branches doubles the UNet's activations, which can push a model past
        // the browser's WebGPU buffer limits; it is opt-in here.
        set.boolean("batched_cfg", get_bool(opts, "batchedCfg", false));
        // An explicit prediction type skips SD2's detection pass, which runs
        // the whole UNet once at load time.
        set.string("prediction", get_string(opts, "prediction"));
        if (!set.ok) {
            return false;
        }

        if (sd_ctx_create(opt.get(), &g_ctx) != SD_STATUS_OK) {
            g_ctx = nullptr;
            return false;
        }
        // The weights load during the first generation, so the page needs the stage, not only steps.
        // The latent projection preview is computed on the CPU, so comparing it with the
        // decoded image tells a broken GPU decoder apart from a broken diffusion model.
        sd_progress_options_t progress_options{};
        progress_options.preview = {"proj", 0, true, false};
        const sd_status_t progress_status = sd_ctx_set_progress_callback(
            g_ctx,
            [](const sd_generation_progress_t* progress, void*) {
                const std::string stage = progress->stage ? progress->stage : "";
                sd_web_emit_stage(stage.c_str(), progress->unit ? progress->unit : "",
                                  static_cast<double>(progress->completed), static_cast<double>(progress->total));
                const auto* sampling = stage == "sampling" ? static_cast<const sd_sampling_progress_t*>(progress->stage_data)
                                                           : nullptr;
                if (stage == "sampling" && progress->total > 0) {
                    sd_web_emit_progress(static_cast<int>(progress->completed), static_cast<int>(progress->total),
                                         sampling != nullptr ? sampling->step_seconds : 0.f);
                }
                if (sampling == nullptr) {
                    return;
                }
                const sd_tensor_t* frame = sampling->denoised.frame_count > 0 ? sampling->denoised.frames[0] : nullptr;
                if (frame != nullptr && sd_tensor_data(frame) != nullptr) {
                    sd_web_emit_preview(static_cast<int>(sd_tensor_dim(frame, 1)),
                                        static_cast<int>(sd_tensor_dim(frame, 2)),
                                        static_cast<int>(sd_tensor_dim(frame, 0)),
                                        static_cast<const uint8_t*>(sd_tensor_data(frame)));
                }
            },
            nullptr, &progress_options);
        if (progress_status != SD_STATUS_OK) {
            free_context();
            return false;
        }
        return true;
    }

    val generate(val opts) {
        if (g_ctx == nullptr) {
            return val::null();
        }

        OptPtr opt(sd_img_gen_opt_create());
        OptSetter set{opt.get()};
        set.string("prompt", get_string(opts, "prompt"));
        set.string("negative_prompt", get_string(opts, "negativePrompt"));
        if (has_number(opts, "width"))
            set.integer("width", get_number<int>(opts, "width", 0));
        if (has_number(opts, "height"))
            set.integer("height", get_number<int>(opts, "height", 0));
        set.integer("seed", static_cast<int64_t>(get_number<double>(opts, "seed", -1)));
        if (has_number(opts, "steps"))
            set.integer("sample.steps", get_number<int>(opts, "steps", 0));
        if (has_number(opts, "cfg"))
            set.number("sample.guidance.txt_cfg", get_number<double>(opts, "cfg", 0));
        set.string("sample.method", get_string(opts, "sampleMethod"));
        set.string("sample.scheduler", get_string(opts, "scheduler"));
        set.string("sample.args", get_string(opts, "extraSampleArgs"));
        std::string sigmas_str = get_string(opts, "sigmas");
        if (!sigmas_str.empty()) {
            if (sigmas_str == "qwen-image-2.1-turbo") {
                sigmas_str = "1.0,0.978453,0.95418,0.926626,0.89508,0.845148,0.704534,0.414568,0.0";
            } else if (sigmas_str == "p-h3-image") {
                sigmas_str = "1.0,0.984753,0.967905,0.951688,0.925372,0.881923,0.810083,0.528718,0.0";
            }
            std::vector<float> sigmas;
            size_t pos = 0;
            bool bad_sigma = false;
            while (pos <= sigmas_str.size()) {
                size_t comma = sigmas_str.find(',', pos);
                std::string token = sigmas_str.substr(pos, comma == std::string::npos ? std::string::npos : comma - pos);
                size_t start = token.find_first_not_of(" \t\r\n");
                size_t end   = token.find_last_not_of(" \t\r\n");
                if (start == std::string::npos) {
                    bad_sigma = true;
                    break;
                }
                token = token.substr(start, end - start + 1);
                char* parsed_end = nullptr;
                float value      = std::strtof(token.c_str(), &parsed_end);
                if (parsed_end == token.c_str() || *parsed_end != '\0') {
                    bad_sigma = true;
                    break;
                }
                sigmas.push_back(value);
                if (comma == std::string::npos) {
                    break;
                }
                pos = comma + 1;
            }
            if (bad_sigma || sigmas.empty()) {
                set.ok = false;
                sd_web_emit_log(SD_LOG_ERROR, "sd_web: option sample.sigmas: invalid sigma list or preset\n");
            } else {
                set.check(sd_opt_set_floats(opt.get(), "sample.sigmas", sigmas.data(), sigmas.size()), "sample.sigmas");
            }
        }
        // ggml-webgpu dispatches row norms with one workgroup per row in 1D, so a
        // decode with more than 65535 pixels per tile fails in Qwen/Wan-style VAEs.
        const int vae_tile_size = get_number<int>(opts, "vaeTileSize", 0);
        if (vae_tile_size > 0) {
            set.boolean("vae_tiling.enabled", true);
            set.integer("vae_tiling.tile_size_w", vae_tile_size);
            set.integer("vae_tiling.tile_size_h", vae_tile_size);
        }

        TensorPtr init_image = to_image_tensor(opts["initImage"]);
        if (init_image) {
            set.check(sd_opt_set_tensor(opt.get(), "init_image", init_image.get()), "init_image");
        }
        if (has_number(opts, "strength"))
            set.number("strength", get_number<double>(opts, "strength", 0));

        const std::vector<val> ref_values = opts["refImages"].isArray()
                                                ? emscripten::vecFromJSArray<val>(opts["refImages"])
                                                : std::vector<val>();
        std::vector<TensorPtr> ref_owners;
        std::vector<const sd_tensor_t*> ref_images;
        for (const val& ref : ref_values) {
            ref_owners.push_back(to_image_tensor(ref));
            if (ref_owners.back()) {
                ref_images.push_back(ref_owners.back().get());
            }
        }
        if (!ref_images.empty()) {
            set.check(sd_opt_set_tensors(opt.get(), "ref_images", ref_images.data(), ref_images.size()), "ref_images");
        }

        const std::vector<val> lora_values = opts["loras"].isArray()
                                                 ? emscripten::vecFromJSArray<val>(opts["loras"])
                                                 : std::vector<val>();
        std::vector<std::string> lora_paths;
        lora_paths.reserve(lora_values.size());
        std::vector<sd_lora_t> loras;
        for (const val& lora : lora_values) {
            lora_paths.push_back(get_string(lora, "path"));
            loras.push_back({false, get_number<float>(lora, "multiplier", 1.f), lora_paths.back().c_str()});
        }
        if (!loras.empty()) {
            set.check(sd_opt_set_loras(opt.get(), "loras", loras.data(), loras.size()), "loras");
        }
        if (!set.ok) {
            return val::null();
        }

        sd_result_t* generated = nullptr;
        if (sd_generate_image(g_ctx, opt.get(), &generated) != SD_STATUS_OK || generated == nullptr ||
            sd_result_get_image_count(generated) < 1 || sd_tensor_data(sd_result_get_image(generated, 0)) == nullptr) {
            sd_result_free(generated);
            return val::null();
        }

        const sd_tensor_t* image = sd_result_get_image(generated, 0);
        const int channel        = static_cast<int>(sd_tensor_dim(image, 0));
        const int width          = static_cast<int>(sd_tensor_dim(image, 1));
        const int height         = static_cast<int>(sd_tensor_dim(image, 2));
        // slice() copies out of wasm memory without handing JS a size_t, which is a
        // BigInt under -sMEMORY64.
        val data = val(emscripten::typed_memory_view(sd_tensor_byte_size(image),
                                                     static_cast<const uint8_t*>(sd_tensor_data(image))))
                       .call<val>("slice");

        val result = val::object();
        result.set("width", width);
        result.set("height", height);
        result.set("channel", channel);
        result.set("data", data);
        sd_result_free(generated);
        return result;
    }

    void cancel() {
        if (g_ctx != nullptr) {
            sd_cancel_generation(g_ctx, SD_CANCEL_ALL);
        }
    }

}  // namespace

EMSCRIPTEN_BINDINGS(sd_web) {
    emscripten::function("load", &load, emscripten::async());
    emscripten::function("generate", &generate, emscripten::async());
    emscripten::function("free", &free_context, emscripten::async());
    emscripten::function("cancel", &cancel);
}
