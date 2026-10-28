#include <emscripten/bind.h>
#include <emscripten/emscripten.h>
#include <emscripten/val.h>

#include <string>
#include <vector>

#include "stable-diffusion.h"

using emscripten::val;

// Number(): with -sMEMORY64 the pointer arrives as a BigInt.
EM_JS(void, sd_web_emit_log, (int level, const char* text), {
    if (Module.onLog)
        Module.onLog(level, UTF8ToString(Number(text)));
});

EM_JS(void, sd_web_emit_progress, (int step, int steps, float time), {
    if (Module.onProgress)
        Module.onProgress(step, steps, time);
});

EM_JS(void, sd_web_emit_preview, (int width, int height, int channel, const uint8_t* data), {
    const start = Number(data);
    if (Module.onPreview)
        Module.onPreview(width, height, channel, HEAPU8.slice(start, start + width * height * channel));
});

namespace {

    sd_ctx_t* g_ctx = nullptr;

    std::string get_string(const val& opts, const char* key) {
        val v = opts[key];
        return v.isString() ? v.as<std::string>() : std::string();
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

    const char* c_str_or_null(const std::string& s) {
        return s.empty() ? nullptr : s.c_str();
    }

    // A JS image is {width, height, channel, data: Uint8Array}; the vector owns the pixels.
    sd_image_t to_sd_image(const val& image, std::vector<uint8_t>& storage) {
        if (image.isUndefined() || image.isNull()) {
            return {0, 0, 0, nullptr};
        }
        storage = emscripten::convertJSArrayToNumberVector<uint8_t>(image["data"]);
        return {image["width"].as<uint32_t>(), image["height"].as<uint32_t>(), image["channel"].as<uint32_t>(),
                storage.data()};
    }

    void free_context() {
        if (g_ctx != nullptr) {
            free_sd_ctx(g_ctx);
            g_ctx = nullptr;
        }
    }

    // Must be exported with emscripten::async(): WebGPU adapter/device requests,
    // buffer maps and queue waits suspend through JSPI.
    bool load(val opts) {
        free_context();

        sd_set_log_callback([](sd_log_level_t level, const char* text, void*) { sd_web_emit_log(level, text); },
                            nullptr);
        sd_set_progress_callback([](int step, int steps, float time, void*) { sd_web_emit_progress(step, steps, time); },
                                 nullptr);
        // The latent projection preview is computed on the CPU, so comparing it with the
        // decoded image tells a broken GPU decoder apart from a broken diffusion model.
        sd_set_preview_callback(
            [](int, int frame_count, sd_image_t* frames, bool, void*) {
                if (frame_count > 0 && frames[0].data != nullptr) {
                    sd_web_emit_preview(frames[0].width, frames[0].height, frames[0].channel, frames[0].data);
                }
            },
            PREVIEW_PROJ, 0, true, false, nullptr);

        const std::string model_path           = get_string(opts, "model");
        const std::string diffusion_model_path = get_string(opts, "diffusionModel");
        const std::string uncond_model_path    = get_string(opts, "uncondDiffusionModel");
        const std::string clip_l_path          = get_string(opts, "clipL");
        const std::string llm_path             = get_string(opts, "llm");
        const std::string vae_path             = get_string(opts, "vae");
        const std::string taesd_path           = get_string(opts, "taesd");
        const std::string backend              = get_string(opts, "backend");
        const std::string max_vram             = get_string(opts, "maxVram");
        const std::string prediction           = get_string(opts, "prediction");

        sd_ctx_params_t params;
        sd_ctx_params_init(&params);
        params.model_path           = c_str_or_null(model_path);
        params.diffusion_model_path = c_str_or_null(diffusion_model_path);
        params.uncond_diffusion_model_path = c_str_or_null(uncond_model_path);
        params.clip_l_path          = c_str_or_null(clip_l_path);
        params.llm_path             = c_str_or_null(llm_path);
        params.vae_path             = c_str_or_null(vae_path);
        params.taesd_path           = c_str_or_null(taesd_path);
        params.backend              = c_str_or_null(backend);
        params.max_vram             = c_str_or_null(max_vram);
        params.n_threads            = 1;
        params.enable_mmap          = false;
        params.flash_attn           = get_bool(opts, "flashAttn", false);
        params.diffusion_flash_attn = params.flash_attn;
        params.auto_fit             = get_bool(opts, "autoFit", params.auto_fit);
        params.eager_load           = get_bool(opts, "eagerLoad", true);
        // Batching the CFG branches doubles the UNet's activations, which can push a model past
        // the browser's WebGPU buffer limits; it is opt-in here.
        params.batched_cfg          = get_bool(opts, "batchedCfg", false);
        // An explicit prediction type skips SD2's detection pass, which runs
        // the whole UNet once at load time.
        if (!prediction.empty()) {
            params.prediction = str_to_prediction(prediction.c_str());
        }

        g_ctx = new_sd_ctx(&params);
        return g_ctx != nullptr;
    }

    val generate(val opts) {
        if (g_ctx == nullptr) {
            return val::null();
        }

        const std::string prompt          = get_string(opts, "prompt");
        const std::string negative_prompt = get_string(opts, "negativePrompt");
        const std::string sample_method   = get_string(opts, "sampleMethod");
        const std::string scheduler       = get_string(opts, "scheduler");
        const std::string extra_args      = get_string(opts, "extraSampleArgs");

        sd_img_gen_params_t params;
        sd_img_gen_params_init(&params);
        params.prompt                         = prompt.c_str();
        params.negative_prompt                = negative_prompt.c_str();
        params.width                          = get_number<int>(opts, "width", params.width);
        params.height                         = get_number<int>(opts, "height", params.height);
        params.seed                           = get_number<double>(opts, "seed", -1);
        params.sample_params.sample_steps     = get_number<int>(opts, "steps", params.sample_params.sample_steps);
        params.sample_params.guidance.txt_cfg = get_number<float>(opts, "cfg", params.sample_params.guidance.txt_cfg);
        if (!sample_method.empty()) {
            params.sample_params.sample_method = str_to_sample_method(sample_method.c_str());
        }
        if (!scheduler.empty()) {
            params.sample_params.scheduler = str_to_scheduler(scheduler.c_str());
        }
        if (!extra_args.empty()) {
            params.sample_params.extra_sample_args = extra_args.c_str();
        }
        // ggml-webgpu dispatches row norms with one workgroup per row in 1D, so a
        // decode with more than 65535 pixels per tile fails in Qwen/Wan-style VAEs.
        const int vae_tile_size = get_number<int>(opts, "vaeTileSize", 0);
        if (vae_tile_size > 0) {
            params.vae_tiling_params.enabled     = true;
            params.vae_tiling_params.tile_size_w = vae_tile_size;
            params.vae_tiling_params.tile_size_h = vae_tile_size;
        }

        std::vector<uint8_t> init_pixels;
        params.init_image = to_sd_image(opts["initImage"], init_pixels);
        params.strength   = get_number<float>(opts, "strength", params.strength);

        const std::vector<val> ref_values = opts["refImages"].isArray()
                                                ? emscripten::vecFromJSArray<val>(opts["refImages"])
                                                : std::vector<val>();
        std::vector<std::vector<uint8_t>> ref_pixels(ref_values.size());
        std::vector<sd_image_t> ref_images;
        for (size_t i = 0; i < ref_values.size(); i++) {
            ref_images.push_back(to_sd_image(ref_values[i], ref_pixels[i]));
        }
        params.ref_images       = ref_images.data();
        params.ref_images_count = static_cast<int>(ref_images.size());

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
        params.loras      = loras.data();
        params.lora_count = static_cast<uint32_t>(loras.size());

        sd_image_generation_result_t* generated = nullptr;
        if (!generate_image(g_ctx, &params, &generated) || generated->count < 1 || generated->items[0].image.data == nullptr) {
            free_sd_image_generation_result(generated);
            return val::null();
        }

        const sd_image_t& image = generated->items[0].image;
        const size_t size       = (size_t)image.width * image.height * image.channel;
        // slice() copies out of wasm memory without handing JS a size_t, which is a
        // BigInt under -sMEMORY64.
        val data = val(emscripten::typed_memory_view(size, image.data)).call<val>("slice");

        val result = val::object();
        result.set("width", image.width);
        result.set("height", image.height);
        result.set("channel", image.channel);
        result.set("data", data);
        free_sd_image_generation_result(generated);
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
