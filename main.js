import { deviceInfo, initTelemetry, redactError, setPrompts, track, trackLog } from "./telemetry.js";

const $ = (id) => document.getElementById(id);

const LOG_CLASSES = ["debug", "verbose", "info", "warn", "error"];

const COMPONENTS = [
    { key: "model", label: "Checkpoint (single file)", placeholder: "models/sd_turbo-f16-q8_0.gguf" },
    { key: "diffusionModel", label: "Diffusion model", placeholder: "models/qwen_image_2.1-Q4_K.gguf" },
    { key: "uncondDiffusionModel", label: "Unconditional diffusion model (Ideogram 4 only)", placeholder: "" },
    { key: "llm", label: "Text encoder (LLM)", placeholder: "models/Qwen3VL-8B-Instruct-Q4_K_M.gguf" },
    { key: "vae", label: "VAE", placeholder: "models/qwen_image_2.1_vae_bf16.safetensors" },
    { key: "taesd", label: "TAESD (optional, faster decode)", placeholder: "" },
];

for (const { key, label, placeholder } of COMPONENTS) {
    const row = document.createElement("div");
    row.className = "component";
    row.innerHTML = `<label>${label}<input id="${key}" type="file"></label>` +
        `<input id="${key}Url" type="text" placeholder="${placeholder ? `or URL, e.g. ${placeholder}` : "or URL"}">`;
    $("components").append(row);
}

const HF = "https://huggingface.co";

// Hugging Face serves model files with CORS headers, so the page can download them directly.
const PRESETS = {
    "z-image-turbo": {
        label: "Z-Image Turbo (6.4 GB download, about 8 s per image after the first)",
        note: "Photorealistic images and readable text in 8 steps. Apache-2.0 license. Needs a GPU with about 8 GB of free memory.",
        urls: {
            diffusionModel: `${HF}/leejet/Z-Image-Turbo-GGUF/resolve/main/z_image_turbo-Q4_K.gguf`,
            llm: `${HF}/unsloth/Qwen3-4B-Instruct-2507-GGUF/resolve/main/Qwen3-4B-Instruct-2507-Q4_K_M.gguf`,
            vae: `${HF}/Comfy-Org/z_image_turbo/resolve/main/split_files/vae/ae.safetensors`,
        },
        load: { prediction: "", flashAttn: true },
        gen: { prompt: "a photo of a red fox in a snowy forest, golden hour", width: 512, height: 512, steps: 8, cfg: 1,
               sampleMethod: "", vaeTileSize: 0, inputMode: "init" },
    },
    "flux2-klein-4b": {
        label: "FLUX.2 Klein 4B (4.9 GB download, about 6 s per image after the first, edits pictures)",
        note: "Generates in 4 steps, and edits an input image from an instruction such as \"make it night\". Apache-2.0 license.",
        urls: {
            diffusionModel: `${HF}/leejet/FLUX.2-klein-4B-GGUF/resolve/main/flux-2-klein-4b-Q4_0.gguf`,
            llm: `${HF}/unsloth/Qwen3-4B-GGUF/resolve/main/Qwen3-4B-Q4_K_M.gguf`,
            vae: `${HF}/black-forest-labs/FLUX.2-klein-4B/resolve/main/vae/diffusion_pytorch_model.safetensors`,
        },
        load: { prediction: "", flashAttn: true },
        gen: { prompt: "a lighthouse on a rocky coast at sunset", width: 512, height: 512, steps: 4, cfg: 1,
               sampleMethod: "euler", vaeTileSize: 0, inputMode: "ref" },
    },
    "anima-turbo": {
        label: "Anima Turbo (2.3 GB download, about 18 s per 768x768 image after the first, anime)",
        note: "Anime-style model; takes Danbooru tags or plain sentences. It can produce explicit images unless the prompt includes the \"safe\" rating tag. CircleStone non-commercial license.",
        urls: {
            diffusionModel: `${HF}/vanes430/Anima-Turbo-V1.1-GGUF/resolve/main/anima-turbo-v1.1-Q4_K_M.gguf`,
            llm: `${HF}/mradermacher/Qwen3-0.6B-Base-GGUF/resolve/main/Qwen3-0.6B-Base.Q8_0.gguf`,
            vae: `${HF}/circlestone-labs/Anima/resolve/main/split_files/vae/qwen_image_vae.safetensors`,
        },
        load: { prediction: "", flashAttn: true },
        // Untiled, the full-resolution 3D convs need multi-GB im2col buffers and fall back to the CPU.
        gen: { prompt: "safe, masterpiece, best quality, 1girl, silver hair, blue eyes, school uniform, cherry blossoms, smiling, outdoors",
               width: 768, height: 768, steps: 10, cfg: 1, sampleMethod: "euler", vaeTileSize: 384, inputMode: "init" },
    },
    "krea2-turbo": {
        label: "Krea 2 Turbo (9.5 GB download, about 100 s per 1024x1024 image after the first, highest quality)",
        note: "12B photographic model in 8 steps. Needs a GPU with about 12 GB of free memory. Krea 2 Community License (free under $1M a year in revenue).",
        urls: {
            diffusionModel: `${HF}/realrebelai/KREA-2_GGUFs/resolve/main/TURBO/Krea-2-Turbo-Q4_K_M.gguf`,
            llm: `${HF}/Qwen/Qwen3-VL-4B-Instruct-GGUF/resolve/main/Qwen3VL-4B-Instruct-Q4_K_M.gguf`,
            vae: `${HF}/Comfy-Org/Wan_2.1_ComfyUI_repackaged/resolve/main/split_files/vae/wan_2.1_vae.safetensors`,
        },
        load: { prediction: "", flashAttn: true },
        // Untiled, the full-resolution 3D convs need multi-GB im2col buffers and fall back to the CPU.
        gen: { prompt: "a ceramic teapot on a linen tablecloth, soft window light, product photo", width: 1024, height: 1024,
               steps: 8, cfg: 1, sampleMethod: "", vaeTileSize: 512, inputMode: "init" },
    },
    "ideogram4": {
        label: "Ideogram 4 (16 GB download, best text in images, needs about 16 GB of GPU memory)",
        note: "Plain prompts are turned into Ideogram's JSON prompt format, and \"quoted\" phrases become text in the image; you can also paste a JSON prompt. Without it the model often returns an \"Image blocked by safety filter\" picture. Ideogram 4 non-commercial license.",
        urls: {
            diffusionModel: `${HF}/leejet/ideogram-4-GGUF/resolve/main/ideogram4-Q4_0.gguf`,
            uncondDiffusionModel: `${HF}/leejet/ideogram-4-GGUF/resolve/main/ideogram4_uncond-Q4_0.gguf`,
            llm: `${HF}/Qwen/Qwen3-VL-8B-Instruct-GGUF/resolve/main/Qwen3VL-8B-Instruct-Q4_K_M.gguf`,
            vae: `${HF}/black-forest-labs/FLUX.2-klein-4B/resolve/main/vae/diffusion_pytorch_model.safetensors`,
        },
        load: { prediction: "", flashAttn: true },
        jsonPrompt: true,
        // Ideogram's V4_TURBO_12 preset: 11 steps at CFG 7, a last polish step at CFG 3.
        extraSampleArgs: "mu=0.5,std=1.75,guidance_schedule=3x1",
        gen: { prompt: "A cozy bakery storefront at dawn with a wooden sign that reads \"FRESH BREAD\"", width: 512,
               height: 512, steps: 12, cfg: 7, sampleMethod: "", vaeTileSize: 0, inputMode: "init" },
    },
    "sdxl-lightning": {
        label: "SDXL + Lightning LoRA (3.4 GB download, about 25 s per 1024x1024 image after the first)",
        note: "SDXL base with the SDXL-Lightning 4-step LoRA; works with other SDXL LoRAs too. OpenRAIL++ license.",
        urls: {
            model: `${HF}/kostakoff/stable-diffusion-xl-base-1.0-GGUF/resolve/main/sd_xl_base_1.0_0_Q4_K.gguf`,
            // SDXL's own VAE overflows in F16; this one is fine-tuned not to.
            vae: `${HF}/madebyollin/sdxl-vae-fp16-fix/resolve/main/sdxl_vae.safetensors`,
        },
        loras: [{ url: `${HF}/ByteDance/SDXL-Lightning/resolve/main/sdxl_lightning_4step_lora.safetensors`, multiplier: 1 }],
        load: { prediction: "", flashAttn: true },
        // Untiled, the 1024x1024 decode needs multi-GB im2col buffers and falls back to the CPU.
        gen: { prompt: "a photo of an astronaut riding a horse on the beach at sunset", width: 1024, height: 1024, steps: 4,
               cfg: 1, sampleMethod: "euler", scheduler: "sgm_uniform", vaeTileSize: 512, inputMode: "init" },
    },
    "sd-turbo": {
        label: "SD-Turbo (1.9 GB download, about 2 s per image)",
        note: "Stable Diffusion Turbo: one step, no guidance. The first load downloads the model once.",
        urls: { model: `${HF}/Green-Sky/SD-Turbo-GGUF/resolve/main/sd_turbo-f16-q8_0.gguf` },
        load: { prediction: "eps", flashAttn: false },
        gen: { prompt: "a photo of a red fox in a snowy forest", width: 512, height: 512, steps: 1, cfg: 1,
               sampleMethod: "", vaeTileSize: 0 },
    },
    "sd-turbo-mobile": {
        label: "SD-Turbo for phones (1.9 GB download, tiny decoder)",
        note: "SD-Turbo with the TAESD decoder and flash attention. On Adreno phones the full VAE and plain attention crash or hang the GPU.",
        urls: {
            model: `${HF}/Green-Sky/SD-Turbo-GGUF/resolve/main/sd_turbo-f16-q8_0.gguf`,
            taesd: `${HF}/madebyollin/taesd/resolve/main/diffusion_pytorch_model.safetensors`,
        },
        load: { prediction: "eps", flashAttn: true },
        gen: { prompt: "a photo of a red fox in a snowy forest", width: 512, height: 512, steps: 1, cfg: 1,
               sampleMethod: "", vaeTileSize: 0 },
    },
    "qwen-image-2.1": {
        label: "Qwen-Image-2.1 (9.2 GB download, about 2 minutes per image)",
        note: "Needs a GPU with about 12 GB of free memory. Renders text in images well. Research-only license: not for commercial use.",
        urls: {
            diffusionModel: `${HF}/leejet/Qwen-Image-2.1-GGUF/resolve/main/qwen_image_2.1-Q4_K.gguf`,
            llm: `${HF}/Qwen/Qwen3-VL-8B-Instruct-GGUF/resolve/main/Qwen3VL-8B-Instruct-Q4_K_M.gguf`,
            vae: `${HF}/Comfy-Org/Qwen-Image-2.1/resolve/main/vae/qwen_image_2.1_vae_bf16.safetensors`,
        },
        load: { prediction: "", flashAttn: true },
        gen: { prompt: "a lovely cat holding a sign says 'sd.cpp web'", width: 512, height: 512, steps: 8, cfg: 6,
               sampleMethod: "euler", vaeTileSize: 192 },
    },
    custom: { label: "Custom (pick files or URLs below)", note: "", urls: {}, load: {}, gen: {} },
};

function applyPreset(name) {
    const preset = PRESETS[name];
    for (const { key } of COMPONENTS) {
        $(key).value = "";
        $(`${key}Url`).value = preset.urls[key] ?? "";
    }
    $("scheduler").value = "";
    for (const [id, value] of Object.entries({ ...preset.load, ...preset.gen })) {
        $(id)[$(id).type === "checkbox" ? "checked" : "value"] = value;
    }
    $("loras").replaceChildren();
    for (const { url, multiplier } of preset.loras ?? []) {
        addLora(url, multiplier);
    }
    $("presetNote").textContent = preset.note;
}

for (const [name, { label }] of Object.entries(PRESETS)) {
    $("preset").append(new Option(label, name));
}
$("preset").onchange = () => applyPreset($("preset").value);
applyPreset("sd-turbo");

function choosePreset(name) {
    $("preset").value = name;
    applyPreset(name);
}

// Ideogram 4 is trained on JSON captions and answers most plain prompts with an "Image blocked by
// safety filter" picture. A schema-valid caption with a generic style section avoids that.
function ideogramPrompt(text) {
    const trimmed = text.trim();
    if (trimmed.startsWith("{")) {
        return trimmed;
    }
    const elements = [{ type: "obj", desc: trimmed }];
    for (const m of trimmed.matchAll(/"([^"]+)"/g)) {
        elements.push({ type: "text", text: m[1], desc: `The text ${m[1]}, clearly legible.` });
    }
    return JSON.stringify({
        high_level_description: trimmed,
        style_description: {
            aesthetics: "high quality, detailed, visually appealing",
            lighting: "natural, balanced lighting",
            photo: "high-resolution photography, sharp focus",
            medium: "photography",
            color_palette: ["#F2E8DC", "#8C6A4F", "#2E3B4E"],
        },
        compositional_deconstruction: { background: trimmed, elements },
    });
}

let inputImage = null;

async function setInputImage(blob) {
    inputImage?.close();
    inputImage = blob ? await createImageBitmap(blob) : null;
    $("inputPreview").hidden = !inputImage;
    if (inputImage) {
        $("inputThumb").src = URL.createObjectURL(blob);
    } else {
        $("inputImage").value = "";
    }
}

$("inputImage").onchange = () => setInputImage($("inputImage").files[0] ?? null);
$("clearInput").onclick = () => setInputImage(null);
$("useOutput").onclick = () => $("canvas").toBlob(setInputImage);

// img2img needs the generation size, so the picture is center-cropped to that aspect ratio.
// A reference image keeps its own aspect ratio, scaled to at most the generation's pixel count.
function imagePixels(bitmap, width, height, crop) {
    let sx = 0, sy = 0, sw = bitmap.width, sh = bitmap.height;
    if (crop) {
        const scale = Math.min(bitmap.width / width, bitmap.height / height);
        sw = Math.round(width * scale);
        sh = Math.round(height * scale);
        sx = (bitmap.width - sw) >> 1;
        sy = (bitmap.height - sh) >> 1;
    } else {
        const scale = Math.min(1, Math.sqrt((width * height) / (sw * sh)));
        width = Math.max(16, Math.round((sw * scale) / 16) * 16);
        height = Math.max(16, Math.round((sh * scale) / 16) * 16);
    }
    const canvas = new OffscreenCanvas(width, height);
    const context = canvas.getContext("2d");
    context.drawImage(bitmap, sx, sy, sw, sh, 0, 0, width, height);
    const rgba = context.getImageData(0, 0, width, height).data;
    const rgb = new Uint8Array(width * height * 3);
    for (let i = 0, j = 0; i < rgba.length; i += 4, j += 3) {
        rgb[j] = rgba[i];
        rgb[j + 1] = rgba[i + 1];
        rgb[j + 2] = rgba[i + 2];
    }
    return { width, height, channel: 3, data: rgb };
}

function addLora(url = "", multiplier = 1) {
    const row = document.createElement("div");
    row.className = "lora";
    row.innerHTML = `<label class="source">File<input type="file"></label>` +
        `<input class="url" type="text" placeholder="or URL">` +
        `<input class="multiplier" type="number" step="0.1" title="Weight">` +
        `<button type="button">Remove</button>`;
    row.querySelector(".url").value = url;
    row.querySelector(".multiplier").value = multiplier;
    row.querySelector("button").onclick = () => row.remove();
    $("loras").append(row);
}

function loraSources() {
    return [...$("loras").children].flatMap((row) => {
        const source = row.querySelector("input[type=file]").files[0] ?? row.querySelector(".url").value.trim();
        return source ? [{ source, multiplier: Number(row.querySelector(".multiplier").value) }] : [];
    });
}

$("addLora").onclick = () => addLora();

const worker = new Worker("./worker.js", { type: "module" });
const pending = new Map();
let nextId = 0;
let modelLoaded = false;
let running = false;
let deviceLost = false;
let previewStats = null;

worker.onmessage = ({ data: msg }) => {
    switch (msg.type) {
        case "log":
            appendLog(msg.level, msg.text);
            break;
        case "preview":
            previewStats = imageStats(msg);
            break;
        case "progress":
            $("progress").max = msg.steps;
            $("progress").value = msg.step;
            break;
        case "result": {
            const { resolve, reject } = pending.get(msg.id);
            pending.delete(msg.id);
            msg.error ? reject(new Error(msg.error)) : resolve(msg.result);
            break;
        }
    }
};

worker.onerror = (e) => {
    setStatus(`Worker error: ${e.message}`);
    appendLog(4, e.message);
    track("error", { message: redactError(`worker: ${e.message}`) });
};

function call(type, payload) {
    const id = nextId++;
    return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        worker.postMessage({ type, id, ...payload });
    });
}

function appendLog(level, text) {
    const log = $("log");
    const line = document.createElement("div");
    line.className = LOG_CLASSES[level] ?? "";
    line.textContent = text.replace(/\n$/, "");
    log.append(line);
    log.scrollTop = log.scrollHeight;
    trackLog(level, line.textContent);
    if (/Device lost|\[Device\] is lost/.test(text)) {
        deviceLost = true;
    }
}

function setStatus(text) {
    $("status").textContent = text;
}

function setRunning(value) {
    running = value;
    $("load").disabled = value || deviceLost;
    $("generate").disabled = value || !modelLoaded || deviceLost;
    $("cancel").disabled = !value;
}

// Luminance mean and spread, plus the mean difference between horizontal neighbours:
// natural images score well under 20, per-pixel noise scores far higher.
function imageStats({ width, height, channel, data }) {
    let sum = 0;
    let sumSq = 0;
    let diff = 0;
    let prev = 0;
    for (let i = 0, j = 0; i < width * height; i++, j += channel) {
        const v = (data[j] + data[j + 1] + data[j + 2]) / 3;
        sum += v;
        sumSq += v * v;
        if (i % width !== 0) {
            diff += Math.abs(v - prev);
        }
        prev = v;
    }
    const n = width * height;
    const mean = sum / n;
    return {
        width,
        height,
        mean: +mean.toFixed(1),
        std: +Math.sqrt(Math.max(0, sumSq / n - mean * mean)).toFixed(1),
        noise: +(diff / (n - height)).toFixed(1),
    };
}

function drawImage({ width, height, channel, data }) {
    const rgba = new Uint8ClampedArray(width * height * 4);
    for (let i = 0, j = 0; i < width * height; i++, j += channel) {
        rgba[i * 4] = data[j];
        rgba[i * 4 + 1] = data[j + 1];
        rgba[i * 4 + 2] = data[j + 2];
        rgba[i * 4 + 3] = channel === 4 ? data[j + 3] : 255;
    }
    const canvas = $("canvas");
    canvas.width = width;
    canvas.height = height;
    canvas.getContext("2d").putImageData(new ImageData(rgba, width, height), 0, 0);

    return imageStats({ width, height, channel, data });
}

async function checkSupport() {
    const problems = [];
    let adapter = null;
    if (!navigator.gpu) {
        problems.push("WebGPU is not available in this browser.");
    } else {
        adapter = await navigator.gpu.requestAdapter();
        if (!adapter) {
            problems.push("No WebGPU adapter was found.");
        } else if (!adapter.features.has("shader-f16")) {
            problems.push("This GPU does not support shader-f16, which the ggml WebGPU backend requires.");
        } else {
            const { vendor, architecture } = adapter.info;
            $("adapter").textContent = `Chrome gave this page the GPU: ${vendor || "unknown"} / ${architecture || "unknown"}. ` +
                "On a laptop with a discrete GPU this should name that GPU (for example nvidia); if not, see the setup below.";
            // Phones report small binding limits (128 MiB on Adreno); desktops report 1-4 GiB.
            if (adapter.limits.maxStorageBufferBindingSize < 2 ** 30 || navigator.userAgentData?.mobile) {
                choosePreset("sd-turbo-mobile");
            }
            const gib = (n) => (n / 2 ** 30).toFixed(2);
            appendLog(2, `WebGPU adapter: maxBufferSize ${gib(adapter.limits.maxBufferSize)} GiB, ` +
                `maxStorageBufferBindingSize ${gib(adapter.limits.maxStorageBufferBindingSize)} GiB`);
        }
    }
    if (!("Suspending" in WebAssembly)) {
        problems.push("WebAssembly JSPI is not available; use Chrome/Edge 137 or newer.");
    }
    $("support").textContent = problems.join(" ");
    $("support").className = problems.length ? "error" : "";
    track("session", { ...(await deviceInfo(adapter)), problems });
}

$("load").onclick = async () => {
    const sources = {};
    for (const { key } of COMPONENTS) {
        const source = $(key).files[0] ?? $(`${key}Url`).value.trim();
        if (source) sources[key] = source;
    }
    const main = sources.model ?? sources.diffusionModel;
    if (!main) {
        setStatus("Pick a checkpoint or a diffusion model first (file or URL).");
        return;
    }
    setRunning(true);
    setStatus(`Loading ${main.name ?? main}...`);
    const options = { backend: "WebGPU", flashAttn: $("flashAttn").checked, autoFit: $("autoFit").checked };
    if ($("maxVram").value.trim()) options.maxVram = $("maxVram").value.trim();
    if ($("prediction").value) options.prediction = $("prediction").value;
    const sourceNames = Object.fromEntries(Object.entries(sources).map(([k, v]) => [k, v.name ?? v]));
    track("load_start", { preset: $("preset").value, sources: sourceNames, options });
    try {
        const { ok, seconds } = await call("load", { sources, options });
        modelLoaded = ok;
        setStatus(ok ? `Model loaded in ${seconds.toFixed(1)} s.` : "Model failed to load; see the log.");
        track("load_end", { ok, seconds });
    } catch (e) {
        modelLoaded = false;
        setStatus(`Load failed: ${e.message}`);
        track("load_end", { ok: false, error: redactError(e.message) });
    } finally {
        if (deviceLost) {
            modelLoaded = false;
            setStatus("The GPU was reset (device lost). Reload the page to try again.");
        }
        setRunning(false);
    }
};

$("generate").onclick = async () => {
    const options = {
        prompt: $("prompt").value,
        negativePrompt: $("negativePrompt").value,
        width: Number($("width").value),
        height: Number($("height").value),
        steps: Number($("steps").value),
        cfg: Number($("cfg").value),
        seed: Number($("seed").value),
        sampleMethod: $("sampleMethod").value,
        scheduler: $("scheduler").value,
        vaeTileSize: Number($("vaeTileSize").value),
        strength: Number($("strength").value),
        extraSampleArgs: PRESETS[$("preset").value].extraSampleArgs ?? "",
        loras: loraSources(),
    };
    if (PRESETS[$("preset").value].jsonPrompt) {
        options.prompt = ideogramPrompt(options.prompt);
    }
    const inputMode = inputImage ? $("inputMode").value : "";
    if (inputMode === "init") {
        options.initImage = imagePixels(inputImage, options.width, options.height, true);
    } else if (inputMode === "ref") {
        options.refImages = [imagePixels(inputImage, options.width, options.height, false)];
    }
    setRunning(true);
    $("progress").value = 0;
    setStatus("Generating...");
    setPrompts([$("prompt").value, options.prompt, options.negativePrompt]);
    previewStats = null;
    const { prompt, negativePrompt, initImage, refImages, loras, ...params } = options;
    track("generate_start", { ...params, promptLength: prompt.length, negativePromptLength: negativePrompt.length,
                              inputMode, loraCount: loras.length });
    try {
        const { image, seconds } = await call("generate", { options });
        if (image) {
            const brightness = drawImage(image);
            $("useOutput").disabled = false;
            setStatus(`Done in ${seconds.toFixed(1)} s.`);
            track("generate_end", { ok: true, seconds, width: image.width, height: image.height, brightness, preview: previewStats });
        } else {
            setStatus("Generation failed; see the log.");
            track("generate_end", { ok: false, seconds });
        }
    } catch (e) {
        setStatus(`Generation failed: ${e.message}`);
        track("generate_end", { ok: false, error: redactError(e.message) });
    } finally {
        if (deviceLost) {
            modelLoaded = false;
            setStatus("The GPU was reset (device lost). Reload the page to try again.");
        }
        setRunning(false);
    }
};

$("cancel").onclick = () => {
    if (running) worker.postMessage({ type: "cancel" });
};

initTelemetry($("telemetry"));
checkSupport();
