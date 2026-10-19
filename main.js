import { HOST, hostInfo, hostPresets, hostSave, hostSyncGallery, hostTrash, hostWorker } from "./host.js";
import { deviceInfo, disableTelemetry, holdTelemetry, initTelemetry, redactError, setPrompts, takePhases, telemetryChoiceMade, track, trackFailure, trackLog } from "./telemetry.js";
import { allLanguages, applyTranslations, getLang, pick, setLang, setVariant, t } from "./i18n.js";
import { CHANGELOG } from "./changelog.js";
import { SITE } from "./config.js";
import { cacheName, deleteCachedModel, listCachedModels } from "./storage.js";
import * as gallery from "./gallery.js";
import { aiXmp, detectWatermark, readContentCredentials, signContentCredentials, watermark } from "./provenance.js";
import { imageAllowed, promptAllowed } from "./safety.js";
import { BENCH_PRESET, BENCH_REFERENCE_SECONDS, BENCH_ROWS, loadHistory, median, renderTable, saveResult as saveBenchResult } from "./benchmarks.js";

const $ = (id) => document.getElementById(id);

const LOG_CLASSES = ["debug", "verbose", "info", "warn", "error"];

const COMPONENTS = [
    { key: "model", placeholder: "models/sd_turbo-f16-q8_0.gguf" },
    { key: "diffusionModel", placeholder: "models/z_image_turbo-Q4_K.gguf" },
    { key: "uncondDiffusionModel", placeholder: "" },
    { key: "llm", placeholder: "models/Qwen3-4B-Instruct-2507-Q4_K_M.gguf" },
    { key: "vae", placeholder: "models/ae.safetensors" },
    { key: "taesd", placeholder: "" },
];

for (const { key } of COMPONENTS) {
    const row = document.createElement("div");
    row.className = "component";
    row.innerHTML = `<label><span data-i18n="comp.${key}"></span><input id="${key}" type="file"></label>` +
        `<input id="${key}Url" type="text">`;
    $("components").append(row);
}

function translateComponents() {
    for (const { key, placeholder } of COMPONENTS) {
        $(`${key}Url`).placeholder = placeholder ? t("model.orUrlEg", { eg: placeholder }) : t("model.orUrl");
    }
}

const HF = "https://huggingface.co";

// Hugging Face serves model files with CORS headers, so the page can download them directly.
const PRESETS = {
    "z-image-turbo": {
        name: "Z-Image Turbo",
        gb: 6.4,
        note: {
            en: "Photorealistic images and readable text in 8 steps. Apache-2.0 license. Needs a GPU with about 8 GB of free memory.",
            pl: "Fotorealistyczne obrazy i czytelny tekst w 8 krokach. Licencja Apache-2.0. Potrzebuje karty z około 8 GB wolnej pamięci.",
        },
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
        name: "FLUX.2 Klein 4B",
        gb: 4.9,
        note: {
            en: "Generates in 4 steps, and edits an input image from an instruction such as \"make it night\". Apache-2.0 license.",
            pl: "Generuje w 4 krokach i edytuje obraz wejściowy według polecenia, np. „zrób noc”. Licencja Apache-2.0.",
        },
        urls: {
            diffusionModel: `${HF}/leejet/FLUX.2-klein-4B-GGUF/resolve/main/flux-2-klein-4b-Q4_0.gguf`,
            llm: `${HF}/unsloth/Qwen3-4B-GGUF/resolve/main/Qwen3-4B-Q4_K_M.gguf`,
            vae: `${HF}/black-forest-labs/FLUX.2-klein-4B/resolve/main/vae/diffusion_pytorch_model.safetensors`,
        },
        load: { prediction: "", flashAttn: true },
        gen: { prompt: "a lighthouse on a rocky coast at sunset", width: 512, height: 512, steps: 4, cfg: 1,
               sampleMethod: "euler", vaeTileSize: 0, inputMode: "ref" },
    },
    "krea2-turbo": {
        name: "Krea 2 Turbo",
        gb: 9.5,
        note: {
            en: "12B photographic model in 8 steps, the highest quality here. Needs a GPU with about 12 GB of free memory. Krea 2 Community License; as it requires, a content filter checks every prompt and image (the first image downloads the 87 MB filter once).",
            pl: "Fotograficzny model 12B w 8 krokach, najwyższa jakość w tym zestawieniu. Potrzebuje karty z około 12 GB wolnej pamięci. Licencja Krea 2 Community; zgodnie z nią filtr treści sprawdza każdy prompt i obraz (pierwszy obraz jednorazowo pobiera 87 MB filtra).",
        },
        urls: {
            diffusionModel: `${HF}/realrebelai/KREA-2_GGUFs/resolve/main/TURBO/Krea-2-Turbo-Q4_K_M.gguf`,
            llm: `${HF}/Qwen/Qwen3-VL-4B-Instruct-GGUF/resolve/main/Qwen3VL-4B-Instruct-Q4_K_M.gguf`,
            vae: `${HF}/Comfy-Org/Wan_2.1_ComfyUI_repackaged/resolve/main/split_files/vae/wan_2.1_vae.safetensors`,
        },
        load: { prediction: "", flashAttn: true },
        // The Krea 2 Community License (section 4.2) requires content filtering; see safety.js.
        contentFilter: true,
        // Untiled, the full-resolution 3D convs need multi-GB im2col buffers and fall back to the CPU.
        gen: { prompt: "a ceramic teapot on a linen tablecloth, soft window light, product photo", width: 1024, height: 1024,
               steps: 8, cfg: 1, sampleMethod: "", vaeTileSize: 512, inputMode: "init" },
    },
    "sdxl-lightning": {
        name: "SDXL + Lightning LoRA",
        gb: 3.4,
        note: {
            en: "SDXL base with the SDXL-Lightning 4-step LoRA; works with other SDXL LoRAs too. CreativeML Open RAIL++-M license: its use restrictions are part of the terms of use.",
            pl: "SDXL base z 4-krokową LoRA SDXL-Lightning; działa też z innymi LoRA dla SDXL. Licencja CreativeML Open RAIL++-M: jej ograniczenia użycia są częścią warunków korzystania.",
        },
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
    "animagine": {
        name: "Animagine XL 4.0",
        gb: 8.0,
        note: {
            en: "Anime illustrations from Danbooru-style tags (1girl, silver hair, cherry blossoms, masterpiece) in 4 steps, with ByteDance's Hyper-SDXL 4-step LoRA. Needs a GPU with about 8 GB of free memory. CreativeML Open RAIL++-M license, and ByteDance's license for the LoRA: their use restrictions are part of the terms of use.",
            pl: "Ilustracje anime z tagów w stylu Danbooru (1girl, silver hair, cherry blossoms, masterpiece) w 4 krokach, z 4-krokową LoRA Hyper-SDXL od ByteDance. Potrzebuje karty z około 8 GB wolnej pamięci. Licencja CreativeML Open RAIL++-M i licencja ByteDance dla LoRA: ich ograniczenia użycia są częścią warunków korzystania.",
        },
        urls: {
            // The authors' own 4.0-opt file. The only GGUFs that load in sd.cpp are of the earlier
            // 4.0 release, which loses faces with this LoRA; Q4_K blurs them too.
            model: `${HF}/cagliostrolab/animagine-xl-4.0/resolve/main/animagine-xl-4.0-opt.safetensors`,
            vae: `${HF}/madebyollin/sdxl-vae-fp16-fix/resolve/main/sdxl_vae.safetensors`,
        },
        loras: [{ url: `${HF}/ByteDance/Hyper-SD/resolve/main/Hyper-SDXL-4steps-lora.safetensors`, multiplier: 1 }],
        load: { prediction: "", flashAttn: true },
        // Hyper-SD's N-step LoRAs are made for DDIM with trailing timesteps.
        gen: { prompt: "1girl, solo, silver hair, school uniform, cherry blossoms, smile, masterpiece, best quality", width: 1024,
               height: 1024, steps: 4, cfg: 1, sampleMethod: "ddim_trailing", vaeTileSize: 512, inputMode: "init" },
    },
    "illustrious": {
        name: "Illustrious XL",
        gb: 8.1,
        note: {
            en: "Higher-quality anime illustrations from Danbooru-style tags in 8 steps with guidance, about four times slower than Animagine XL 4.0, with ByteDance's Hyper-SDXL 8-step CFG LoRA. Needs a GPU with about 8 GB of free memory. CreativeML Open RAIL++-M license, and ByteDance's license for the LoRA: their use restrictions are part of the terms of use.",
            pl: "Ilustracje anime wyższej jakości z tagów w stylu Danbooru w 8 krokach z guidance, około cztery razy wolniej niż Animagine XL 4.0, z 8-krokową LoRA Hyper-SDXL CFG od ByteDance. Potrzebuje karty z około 8 GB wolnej pamięci. Licencja CreativeML Open RAIL++-M i licencja ByteDance dla LoRA: ich ograniczenia użycia są częścią warunków korzystania.",
        },
        urls: {
            model: `${HF}/OnomaAIResearch/Illustrious-XL-v1.0/resolve/main/Illustrious-XL-v1.0.safetensors`,
            vae: `${HF}/madebyollin/sdxl-vae-fp16-fix/resolve/main/sdxl_vae.safetensors`,
        },
        loras: [{ url: `${HF}/ByteDance/Hyper-SD/resolve/main/Hyper-SDXL-8steps-CFG-lora.safetensors`, multiplier: 1 }],
        load: { prediction: "", flashAttn: true },
        gen: { prompt: "masterpiece, best quality, 1girl, solo, witch hat, long black hair, night, full moon, magic circle, glowing",
               negativePrompt: "worst quality, low quality, lowres, bad anatomy, bad hands, blurry, jpeg artifacts", width: 1024,
               height: 1024, steps: 8, cfg: 5, sampleMethod: "ddim_trailing", vaeTileSize: 512, inputMode: "init" },
    },
    "sd-turbo": {
        name: "SD-Turbo",
        gb: 1.9,
        note: {
            en: "Stable Diffusion Turbo: one step, no guidance. The fastest way to try the app. Powered by Stability AI; Stability AI Community License.",
            pl: "Stable Diffusion Turbo: jeden krok, bez guidance. Najszybszy sposób, by wypróbować aplikację. Powered by Stability AI; licencja Stability AI Community License.",
        },
        urls: { model: `${HF}/Green-Sky/SD-Turbo-GGUF/resolve/main/sd_turbo-f16-q8_0.gguf` },
        load: { prediction: "eps", flashAttn: false },
        gen: { prompt: "a photo of a red fox in a snowy forest", width: 512, height: 512, steps: 1, cfg: 1,
               sampleMethod: "", vaeTileSize: 0 },
    },
    "sd-turbo-mobile": {
        name: { en: "SD-Turbo for phones", pl: "SD-Turbo na telefony" },
        gb: 1.9,
        note: {
            en: "SD-Turbo with the TAESD decoder and flash attention. On Adreno phones the full VAE and plain attention crash or hang the GPU. Powered by Stability AI; Stability AI Community License.",
            pl: "SD-Turbo z dekoderem TAESD i flash attention. Na telefonach z Adreno pełny VAE i zwykła atencja wieszają GPU. Powered by Stability AI; licencja Stability AI Community License.",
        },
        urls: {
            model: `${HF}/Green-Sky/SD-Turbo-GGUF/resolve/main/sd_turbo-f16-q8_0.gguf`,
            taesd: `${HF}/madebyollin/taesd/resolve/main/diffusion_pytorch_model.safetensors`,
        },
        load: { prediction: "eps", flashAttn: true },
        gen: { prompt: "a photo of a red fox in a snowy forest", width: 512, height: 512, steps: 1, cfg: 1,
               sampleMethod: "", vaeTileSize: 0 },
    },
    custom: {
        name: { en: "Custom (your own files or URLs)", pl: "Własny (Twoje pliki lub URL-e)" },
        note: { en: "Open \"Model files\" below and pick the parts. Models you load yourself come under their own licenses, and following them is up to you.", pl: "Otwórz „Pliki modelu” poniżej i wybierz części. Modele wczytane samodzielnie mają własne licencje i to Ty odpowiadasz za ich przestrzeganie." },
        urls: {}, load: {}, gen: {},
    },
};

// The desktop app offers the model folders next to it instead of downloads.
if (HOST) {
    for (const key of Object.keys(PRESETS)) delete PRESETS[key];
    Object.assign(PRESETS, hostPresets());
    setVariant("desktop");
    disableTelemetry();
}
const DEFAULT_PRESET = HOST ? (PRESETS[hostInfo.last] ? hostInfo.last : Object.keys(PRESETS)[0] ?? "") : "sd-turbo";

const presetName = (key) => pick(PRESETS[key]?.name) ?? key;

function presetSeconds(key) {
    return BENCH_ROWS.find((row) => row.preset === (key === "sd-turbo-mobile" ? "sd-turbo" : key));
}

function renderPresetOptions() {
    const current = $("preset").value || DEFAULT_PRESET;
    $("preset").replaceChildren();
    for (const [key, preset] of Object.entries(PRESETS)) {
        const label = preset.gb ? `${pick(preset.name)} — ${preset.gb} GB` : pick(preset.name);
        $("preset").append(new Option(label, key));
    }
    $("preset").value = current;
}

let cachedNames = new Set();

async function refreshCached() {
    cachedNames = new Set((await listCachedModels()).map((f) => f.name));
    renderPresetMeta();
}

function renderPresetMeta() {
    const key = $("preset").value;
    const preset = PRESETS[key];
    $("presetNote").textContent = pick(preset.note) ?? "";
    $("presetSize").hidden = !preset.gb;
    $("presetSize").textContent = preset.gb ? t("model.size", { gb: preset.gb.toLocaleString(getLang()) }) : "";
    const bench = presetSeconds(key);
    $("presetSpeed").hidden = !bench?.web;
    if (bench?.web) {
        $("presetSpeed").textContent = `~${bench.web < 10 ? bench.web : Math.round(bench.web)} s · ${bench.size}²`;
    }
    const urls = Object.values(preset.urls);
    $("presetCached").hidden = urls.length === 0 || !urls.every((url) => cachedNames.has(cacheName(url)));
    $("customFiles").open ||= key === "custom";
    $("modelLicense").hidden = !preset.hasLicense;
    renderModelState();
}

function applyPreset(name) {
    const preset = PRESETS[name];
    for (const { key } of COMPONENTS) {
        $(key).value = "";
        $(`${key}Url`).value = preset.urls[key] ?? "";
    }
    $("scheduler").value = "";
    $("negativePrompt").value = "";
    for (const [id, value] of Object.entries({ ...preset.load, ...preset.gen })) {
        $(id)[$(id).type === "checkbox" ? "checked" : "value"] = value;
    }
    $("loras").replaceChildren();
    for (const { url, multiplier } of preset.loras ?? []) {
        addLora(url, multiplier);
    }
    baseArea = Number($("width").value) * Number($("height").value);
    renderPresetMeta();
    renderAspect();
}

function choosePreset(name) {
    $("preset").value = name;
    applyPreset(name);
}

// ---------- size and seed ----------

let baseArea = 512 * 512;

function renderAspect() {
    const ratio = Number($("width").value) / Number($("height").value);
    for (const button of document.querySelectorAll("[data-aspect]")) {
        const [w, h] = button.dataset.aspect.split(":").map(Number);
        button.setAttribute("aria-pressed", String(Math.abs(w / h - ratio) < 0.05));
    }
}

for (const button of document.querySelectorAll("[data-aspect]")) {
    button.onclick = () => {
        const [w, h] = button.dataset.aspect.split(":").map(Number);
        const round = (v) => Math.max(64, Math.round(v / 64) * 64);
        $("width").value = round(Math.sqrt((baseArea * w) / h));
        $("height").value = round(Math.sqrt((baseArea * h) / w));
        renderAspect();
    };
}
$("width").oninput = $("height").oninput = renderAspect;

const randomSeed = () => Math.floor(Math.random() * 2 ** 31);
$("randomSeedBtn").onclick = () => { $("seed").value = randomSeed(); };

// ---------- input image ----------

let inputImage = null;
let inputBlob = null;
let inputParams = null;

async function setInputImage(blob) {
    inputImage?.close();
    inputImage = blob ? await createImageBitmap(blob) : null;
    inputBlob = blob;
    $("inputPreview").hidden = !inputImage;
    if ($("inputThumb").src) {
        URL.revokeObjectURL($("inputThumb").src);
        $("inputThumb").removeAttribute("src");
    }
    inputParams = blob ? await paramsFromFile(blob) : null;
    $("applyInputSettings").hidden = !inputParams;
    if (inputImage) {
        $("inputThumb").src = URL.createObjectURL(blob);
        $("inputImage").closest("details").open = true;
    } else {
        $("inputImage").value = "";
    }
}

$("inputImage").onchange = () => setInputImage($("inputImage").files[0] ?? null);
$("clearInput").onclick = () => setInputImage(null);
$("applyInputSettings").onclick = () => inputParams && applyParams(inputParams);
$("useOutput").onclick = () => currentRecord && useAsInput(currentRecord.id);

async function useAsInput(id) {
    const record = await gallery.getImage(id);
    if (record) {
        await setInputImage(record.blob);
        showView("create");
    }
}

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

// ---------- LoRA ----------

function addLora(url = "", multiplier = 1) {
    const row = document.createElement("div");
    row.className = "lora";
    row.innerHTML = `<label class="source"><span>${t("lora.file")}</span><input type="file"></label>` +
        `<input class="url" type="text" placeholder="${t("model.orUrl")}">` +
        `<input class="multiplier" type="number" step="0.1" title="${t("lora.weight")}" aria-label="${t("lora.weight")}">` +
        `<button type="button" class="ghost">${t("lora.remove")}</button>`;
    row.querySelector(".url").value = url;
    row.querySelector(".multiplier").value = multiplier;
    row.querySelector("button").onclick = () => { row.remove(); renderLoraCount(); };
    $("loras").append(row);
    renderLoraCount();
}

function renderLoraCount() {
    $("loraCount").textContent = $("loras").children.length || "";
}

function loraSources() {
    return [...$("loras").children].flatMap((row) => {
        const source = row.querySelector("input[type=file]").files[0] ?? row.querySelector(".url").value.trim();
        return source ? [{ source, multiplier: Number(row.querySelector(".multiplier").value) }] : [];
    });
}

$("addLora").onclick = () => addLora();

// ---------- worker ----------

const worker = HOST ? hostWorker() : new Worker("./worker.js", { type: "module" });
const pending = new Map();
let nextId = 0;
let modelLoaded = false;
let loadedKey = "";
let loadedName = "";
let running = false;
let cancelRequested = false;
let deviceLost = false;
let previewStats = null;
let phase = "";
let batch = null;
let status = { key: "status.pickModel", vars: {} };
let benchLabel = null;

worker.onmessage = ({ data: msg }) => {
    switch (msg.type) {
        case "log":
            appendLog(msg.level, msg.text);
            break;
        case "preview":
            previewStats = imageStats(msg);
            break;
        case "download":
            $("progress").max = msg.total > 0 ? msg.total : 1;
            $("progress").value = msg.total > 0 ? msg.done : 0;
            setStatus("status.downloading", { name: msg.name, done: Math.round(msg.done / 2 ** 20),
                                              total: msg.total > 0 ? Math.round(msg.total / 2 ** 20) : "?" });
            break;
        case "progress":
            $("progress").max = msg.steps;
            $("progress").value = msg.step;
            if (phase === "generate") {
                const done = msg.step >= msg.steps;
                const rate = msg.time > 0 && msg.time < 1000 ? msg.time.toFixed(msg.time < 10 ? 2 : 1) : "";
                setStatus(done ? "status.decoding" : rate ? "status.stepRate" : "status.step",
                          { step: msg.step, steps: msg.steps, rate });
            }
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
    setStatus("status.worker", { msg: e.message });
    appendLog(4, e.message);
    trackFailure("error", { message: redactError(`worker: ${e.message}`) });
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
    if (log.childElementCount > 3000) {
        log.firstElementChild.remove();
    }
    log.scrollTop = log.scrollHeight;
    trackLog(level, line.textContent);
    if (/Device lost|\[Device\] is lost/.test(text)) {
        deviceLost = true;
    }
}

function setStatus(key, vars = {}) {
    status = { key, vars };
    renderStatus();
}

function renderStatus() {
    const prefix = batch && batch.n > 1 ? `${t("status.batch", batch)} · ` : "";
    $("status").textContent = prefix + t(status.key, status.vars);
    $("status").className = /Failed|failed|deviceLost|worker|pickFirst/.test(status.key) ? "error" : "";
    if (benchLabel) {
        $("benchStatus").textContent = `${t(benchLabel.key, benchLabel.vars)} ${t(status.key, status.vars)}`;
    }
}

function setRunning(value) {
    running = value;
    $("load").disabled = value || deviceLost;
    $("generate").disabled = value || deviceLost;
    $("cancel").disabled = !value;
    $("runBench").disabled = value || deviceLost;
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

function toImageData({ width, height, channel, data }) {
    const rgba = new Uint8ClampedArray(width * height * 4);
    for (let i = 0, j = 0; i < width * height; i++, j += channel) {
        rgba[i * 4] = data[j];
        rgba[i * 4 + 1] = data[j + 1];
        rgba[i * 4 + 2] = data[j + 2];
        rgba[i * 4 + 3] = channel === 4 ? data[j + 3] : 255;
    }
    return new ImageData(rgba, width, height);
}

// Only the saved, fully marked file is ever shown, so "Save image as" and "Copy image" on the
// stage give the marked PNG too.
function showOutput(blob) {
    const img = $("output");
    if (img.src) URL.revokeObjectURL(img.src);
    img.src = URL.createObjectURL(blob);
    img.hidden = false;
    $("emptyState").hidden = true;
    $("frame").classList.add("has-image");
}

let adapterName = "";

async function checkSupport() {
    const problems = [];
    let adapter = null;
    if (!navigator.gpu) {
        problems.push("support.noWebGPU");
    } else {
        adapter = await navigator.gpu.requestAdapter();
        if (!adapter) {
            problems.push("support.noAdapter");
        } else if (!adapter.features.has("shader-f16")) {
            problems.push("support.noF16");
        } else {
            const { vendor, architecture, description } = adapter.info;
            adapterName = [vendor || "unknown", architecture].filter(Boolean).join(" / ");
            $("gpuChip").textContent = description || adapterName;
            $("gpuChip").title = adapterName;
            $("gpuChip").className = "chip ok";
            $("gpuChip").hidden = false;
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
        problems.push("support.noJSPI");
    }
    supportProblems = problems;
    renderSupport();
    sessionEvent = { ...(await deviceInfo(adapter)), problems };
    track("session", sessionEvent);
}

let supportProblems = [];
let sessionEvent = null;

// Visitors whose time zone is in Europe (EU, EEA, UK, Switzerland and EU regions elsewhere) start
// with diagnostics off and opt in; an unknown time zone counts as Europe. The time zone never
// leaves the browser for this check.
const OPT_IN_ZONES = /^(Europe\/|Atlantic\/(Canary|Madeira|Azores|Reykjavik)|Africa\/Ceuta|Asia\/(Nicosia|Famagusta)|Arctic\/|Indian\/(Reunion|Mayotte)|America\/(Guadeloupe|Martinique|Cayenne|Marigot))/;

function diagnosticsOptIn() {
    try {
        const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
        return !zone || OPT_IN_ZONES.test(zone);
    } catch {
        return true;
    }
}

const optIn = diagnosticsOptIn();

function renderSupport() {
    const problems = supportProblems.map((key) => t(key)).join(" ");
    $("support").textContent = problems;
    $("support").hidden = supportProblems.length === 0;
    const gpu = adapterName ? t("help.gpu", { gpu: adapterName }) : "";
    $("adapter").textContent = gpu;
    $("setupAdapter").textContent = problems || gpu;
    $("setupAdapter").className = problems ? "setup-adapter error" : "setup-adapter";
    $("setupGpu").hidden = !adapterName && !problems;
    $("setupGpu").textContent = problems ? t("setup.problem") : t("setup.ok", { gpu: $("gpuChip").textContent });
    $("setupGpu").className = problems ? "chip warn" : "chip ok";
    if (problems) {
        $("setupPanel").open = true;
    }
}

// The setup panel starts open on desktops, where the dual-GPU steps matter, and remembers
// whether the visitor closed it.
const SETUP_KEY = "sd-web.setupClosed";
let setupClosed = null;
try {
    setupClosed = localStorage.getItem(SETUP_KEY);
} catch {}
$("setupPanel").open = setupClosed === null ? !matchMedia("(max-width: 900px)").matches : setupClosed !== "1";
$("setupPanel").addEventListener("toggle", () => {
    try {
        localStorage.setItem(SETUP_KEY, $("setupPanel").open ? "0" : "1");
    } catch {}
});

function showDiagnostics() {
    // Opt-in visitors get two equal buttons; elsewhere keeping diagnostics on is the main one.
    const on = $("diagDialog").querySelector("button[value=on]");
    const off = $("diagDialog").querySelector("button[value=off]");
    on.textContent = t(optIn ? "diag.turnOn" : "diag.on");
    off.textContent = t(optIn ? "diag.noThanks" : "diag.off");
    on.className = optIn ? "secondary" : "primary";
    $("diagDialog").returnValue = "";
    $("diagDialog").showModal();
}

$("diagWhy").onclick = showDiagnostics;
$("diagDialog").addEventListener("close", () => {
    const choice = $("diagDialog").returnValue;
    if (choice === "on" || choice === "off") {
        const checkbox = $("telemetry");
        const wasOn = checkbox.checked;
        checkbox.checked = choice === "on";
        checkbox.dispatchEvent(new Event("change"));
        // Events from before an opt-in were dropped, so the device details go out now.
        if (!wasOn && checkbox.checked && sessionEvent) {
            track("session", sessionEvent);
        }
    }
    holdTelemetry(!telemetryChoiceMade());
});

// ---------- load and generate ----------

function currentSources() {
    const sources = {};
    for (const { key } of COMPONENTS) {
        const source = $(key).files[0] ?? $(`${key}Url`).value.trim();
        if (source) sources[key] = source;
    }
    return sources;
}

function currentLoadOptions() {
    const options = { backend: "WebGPU", flashAttn: $("flashAttn").checked, autoFit: $("autoFit").checked };
    if ($("maxVram").value.trim()) options.maxVram = $("maxVram").value.trim();
    if ($("prediction").value) options.prediction = $("prediction").value;
    return options;
}

function loadKeyOf(sources, options) {
    const names = Object.fromEntries(Object.entries(sources).map(([k, v]) => [k, v.name ? `${v.name}:${v.size}` : v]));
    return JSON.stringify({ names, options });
}

function renderModelState() {
    $("modelState").textContent = modelLoaded ? t("model.loaded", { name: loadedName }) : t("model.notLoaded");
}

// The model licenses (CreativeML Open RAIL++-M, Stability AI Community License) require their
// use restrictions to be an enforceable part of the user's agreement, so the terms are accepted
// explicitly once per browser and the acceptance is kept with its time. The version is a hash of
// the terms in every language, so any change to them asks for acceptance again.
const TERMS_KEY = "sd-web.termsAccepted";

function textHash(text) {
    let h = 0x811c9dc5;
    for (const c of text) {
        h = Math.imul(h ^ c.codePointAt(0), 0x01000193) >>> 0;
    }
    return h.toString(16).padStart(8, "0");
}

const TERMS_VERSION = textHash(["about.terms", "terms.agree"].flatMap(allLanguages).join("\n"));
let termsAccepted = false;

async function ensureTermsAccepted() {
    // The desktop app has its own terms, accepted before this page opens.
    if (HOST) {
        return true;
    }
    try {
        termsAccepted ||= JSON.parse(localStorage.getItem(TERMS_KEY))?.version === TERMS_VERSION;
    } catch {}
    if (termsAccepted) {
        return true;
    }
    const dialog = $("termsDialog");
    $("termsAgree").checked = false;
    $("termsAccept").disabled = true;
    dialog.returnValue = "";
    dialog.showModal();
    // "submit" names the button at once; Chrome delays "close" for a hidden page until it renders.
    const listening = new AbortController();
    const choice = await new Promise((resolve) => {
        dialog.querySelector("form").addEventListener("submit", (e) => resolve(e.submitter?.value), { signal: listening.signal });
        dialog.addEventListener("close", () => resolve(dialog.returnValue), { signal: listening.signal });
    });
    listening.abort();
    termsAccepted = choice === "agree";
    if (termsAccepted) {
        try {
            localStorage.setItem(TERMS_KEY, JSON.stringify({ version: TERMS_VERSION, acceptedAt: new Date().toISOString(),
                                                              lang: getLang() }));
        } catch {}
    }
    return termsAccepted;
}

$("termsAgree").onchange = () => {
    $("termsAccept").disabled = !$("termsAgree").checked;
};

// Loads the model described by the form unless it is already loaded. Callers own setRunning.
async function ensureLoaded() {
    if (!(await ensureTermsAccepted())) {
        setStatus("status.termsNeeded");
        return false;
    }
    const sources = currentSources();
    const options = currentLoadOptions();
    const key = loadKeyOf(sources, options);
    if (modelLoaded && key === loadedKey) {
        return true;
    }
    const main = sources.model ?? sources.diffusionModel;
    if (!main) {
        setStatus("status.pickFirst");
        return false;
    }
    phase = "load";
    $("progress").value = 0;
    setStatus("status.loading", { name: main.name ?? cacheName(main) });
    const sourceNames = Object.fromEntries(Object.entries(sources).map(([k, v]) => [k, v.name ?? v]));
    track("load_start", { preset: $("preset").value, sources: sourceNames, options });
    modelLoaded = false;
    try {
        const { ok, seconds } = await call("load", { sources, options });
        modelLoaded = ok;
        loadedKey = ok ? key : "";
        loadedName = $("preset").value === "custom" ? (main.name ?? cacheName(main)) : presetName($("preset").value);
        setStatus(ok ? "status.loaded" : "status.loadFailed", { s: seconds.toFixed(1) });
        (ok ? track : trackFailure)("load_end", { ok, seconds, phases: takePhases() });
    } catch (e) {
        setStatus("status.loadFailedMsg", { msg: e.message });
        trackFailure("load_end", { ok: false, error: redactError(e.message) });
    } finally {
        phase = "";
        if (deviceLost) {
            modelLoaded = false;
            setStatus("status.deviceLost");
        }
        renderModelState();
        refreshCached();
    }
    return modelLoaded;
}

$("load").onclick = async () => {
    if (running) return;
    setRunning(true);
    try {
        await ensureLoaded();
    } finally {
        setRunning(false);
    }
};

function generationParams() {
    const preset = $("preset").value;
    return {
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
        inputMode: inputImage ? $("inputMode").value : "",
        preset,
        presetName: loadedName || presetName(preset),
        loras: loraSources().map(({ source, multiplier }) => ({
            name: source.name ?? cacheName(source),
            url: typeof source === "string" ? source : undefined,
            multiplier,
        })),
    };
}

// Runs one generation and returns { image, seconds, options } or null.
async function runGeneration(params, { telemetry = true } = {}) {
    const preset = PRESETS[params.preset] ?? PRESETS.custom;
    if (preset.contentFilter && !promptAllowed(params.prompt)) {
        setStatus("status.blockedPrompt");
        return null;
    }
    const options = {
        prompt: params.prompt,
        negativePrompt: params.negativePrompt,
        width: params.width,
        height: params.height,
        steps: params.steps,
        cfg: params.cfg,
        seed: params.seed,
        sampleMethod: params.sampleMethod,
        scheduler: params.scheduler,
        vaeTileSize: params.vaeTileSize,
        strength: params.strength,
        extraSampleArgs: preset.extraSampleArgs ?? "",
        loras: loraSources(),
    };
    const input = params.inputMode ? inputBlob : null;
    if (params.inputMode === "init") {
        options.initImage = imagePixels(inputImage, options.width, options.height, true);
    } else if (params.inputMode === "ref") {
        options.refImages = [imagePixels(inputImage, options.width, options.height, false)];
    }
    phase = "generate";
    $("progress").value = 0;
    setStatus("status.generating");
    setPrompts([params.prompt, options.prompt, options.negativePrompt]);
    previewStats = null;
    const { prompt, negativePrompt, initImage, refImages, loras, ...rest } = options;
    takePhases();
    if (telemetry) {
        track("generate_start", { ...rest, promptLength: prompt.length, negativePromptLength: negativePrompt.length,
                                  inputMode: params.inputMode, loraCount: loras.length });
    }
    try {
        const { image, seconds, blocked } = await call("generate", { options });
        if (blocked) {
            setStatus(blocked === "prompt" ? "status.blockedPrompt" : "status.blockedImage");
            return null;
        }
        if (!image) {
            setStatus(cancelRequested ? "status.cancelled" : "status.genFailed");
            if (telemetry) {
                (cancelRequested ? track : trackFailure)("generate_end", { ok: false, cancelled: cancelRequested, seconds });
            }
            return null;
        }
        // Fails closed: if the filter cannot run, the error below keeps the image hidden. The
        // desktop host has filtered and marked its PNG already.
        if (preset.contentFilter && !image.png && !(await imageAllowed(image)).allowed) {
            setStatus("status.blockedImage");
            return null;
        }
        if (telemetry && image.data) {
            const brightness = imageStats(image);
            // A flat image (all black, white or grey) usually means NaNs on this GPU, so keep its log.
            const flat = brightness.std < 2;
            (flat ? trackFailure : track)("generate_end", { ok: true, flat, seconds, phases: takePhases(), width: image.width,
                                                           height: image.height, brightness, preview: previewStats });
        }
        return { image, seconds, input };
    } catch (e) {
        setStatus("status.genFailedMsg", { msg: e.message });
        if (telemetry) trackFailure("generate_end", { ok: false, error: redactError(e.message) });
        return null;
    } finally {
        phase = "";
        if (deviceLost) {
            modelLoaded = false;
            setStatus("status.deviceLost");
            renderModelState();
        }
    }
}

let currentRecord = null;
let folderHandle = null;

// Watermark, AI metadata and signed Content Credentials, or an error: an image that can't be
// fully marked is never saved, shown or offered for download.
async function markedPng(image, params, { input = null, created = Date.now() } = {}) {
    const canvas = new OffscreenCanvas(image.width, image.height);
    canvas.getContext("2d").putImageData(await watermark(toImageData(image)), 0, 0);
    const edited = params.inputMode === "init" || params.inputMode === "ref";
    const png = await gallery.withPngText(await canvas.convertToBlob({ type: "image/png" }), {
        parameters: gallery.a1111Parameters(params),
        "sd-web": JSON.stringify(params),
        "XML:com.adobe.xmp": aiXmp({ model: params.presetName, created, edited }),
    });
    return signContentCredentials(png, { model: params.presetName, edited, input, tsaUrl: SITE.tsaUrl,
                                         warn: (message) => appendLog(3, message) });
}

// Images this page saved before it marked them carry its "sd-web" settings chunk but no C2PA
// ("caBX") chunk. They are marked the first time they are opened or leave the gallery; files
// imported from other tools are left as they are.
async function markedRecord(record) {
    if (record.marked || record.type !== "image/png") {
        return record;
    }
    const chunks = await gallery.pngChunkTypes(record.blob);
    if (chunks.has("caBX") || !(await gallery.readPngText(record.blob))["sd-web"]) {
        return record;
    }
    const bitmap = await createImageBitmap(record.blob);
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    canvas.getContext("2d").drawImage(bitmap, 0, 0);
    bitmap.close();
    const { data } = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
    const png = await markedPng({ width: canvas.width, height: canvas.height, channel: 4, data }, record.params ?? {},
                                { created: record.created });
    const updated = await gallery.replaceImage(record, png, { marked: true });
    URL.revokeObjectURL(thumbUrls.get(record.id));
    thumbUrls.delete(record.id);
    return updated;
}

// The record, marked if it needs to be, or null if it can't be offered.
async function exportableRecord(record) {
    try {
        return await markedRecord(record);
    } catch (e) {
        appendLog(4, `could not mark ${gallery.fileName(record, record.type)} as AI-generated: ${e.message}`);
        trackFailure("mark_failed", { legacy: true, error: redactError(e.message) });
        return null;
    }
}

async function saveToGallery(params, image, input) {
    let png = image.png;
    try {
        png ??= await markedPng(image, params, { input });
    } catch (e) {
        appendLog(4, `could not mark the image as AI-generated: ${e.message}`);
        setStatus("status.markFailed", { msg: e.message.slice(0, 160) });
        trackFailure("mark_failed", { error: redactError(e.message) });
        return false;
    }
    const record = await gallery.addImage(png, params, Date.now(), { marked: true, ...(image.file ? { file: image.file } : {}) });
    currentRecord = record;
    showOutput(png);
    $("download").disabled = false;
    $("useOutput").disabled = false;
    if (folderHandle) {
        try {
            await gallery.writeToFolder(folderHandle, gallery.fileName(record), png);
        } catch (e) {
            appendLog(3, `could not save to the folder: ${e.message}`);
        }
    }
    await refreshGallery();
    return true;
}

$("generate").onclick = async () => {
    if (running) return;
    if (PRESETS[$("preset").value]?.contentFilter && !promptAllowed($("prompt").value)) {
        setStatus("status.blockedPrompt"); // before loading a multi-GB model for nothing
        return;
    }
    if (folderHandle) {
        // Must run while the click still counts as a user gesture.
        let granted = false;
        try {
            granted = await gallery.ensureFolderPermission(folderHandle);
        } catch {}
        if (!granted) {
            toast(t("toast.folderDenied"));
        }
    }
    const count = Math.min(16, Math.max(1, Number($("count").value) || 1));
    cancelRequested = false;
    setRunning(true);
    try {
        if (!(await ensureLoaded())) {
            return;
        }
        if (matchMedia("(max-width: 900px)").matches) {
            $("frame").scrollIntoView({ behavior: "smooth", block: "center" });
        }
        const firstSeed = Number($("seed").value);
        for (let i = 0; i < count && !cancelRequested && !deviceLost; i++) {
            if ($("randomSeed").checked) {
                $("seed").value = randomSeed();
            } else if (i > 0) {
                $("seed").value = firstSeed + i;
            }
            batch = { i: i + 1, n: count };
            const params = generationParams();
            const result = await runGeneration(params);
            if (!result) {
                break;
            }
            const saved = await saveToGallery({ ...params, width: result.image.width, height: result.image.height,
                                                seconds: +result.seconds.toFixed(2) }, result.image, result.input);
            if (!saved) {
                break;
            }
            setStatus("status.done", { s: result.seconds.toFixed(1) });
        }
        if (count > 1 && !$("randomSeed").checked) {
            $("seed").value = firstSeed;
        }
    } finally {
        batch = null;
        renderStatus();
        setRunning(false);
    }
};

$("cancel").onclick = () => {
    if (running) {
        cancelRequested = true;
        worker.postMessage({ type: "cancel" });
    }
};

$("prompt").addEventListener("keydown", (e) => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        $("generate").click();
    }
});

async function downloadBlob(blob, name) {
    if (await hostSave(blob, name)) {
        return;
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

async function downloadRecord(stored) {
    const record = stored && (await exportableRecord(stored));
    if (record) {
        downloadBlob(record.blob, gallery.fileName(record, record.type));
    } else if (stored) {
        toast(t("toast.markFailed"));
    }
    return record;
}

$("download").onclick = async () => {
    if (currentRecord) {
        await downloadRecord(await gallery.getImage(currentRecord.id));
    }
};

// ---------- settings stored in images ----------

// Reads this page's JSON chunk, or the A1111 "parameters" text other tools write.
async function paramsFromFile(blob) {
    if (blob.type && blob.type !== "image/png") {
        return null;
    }
    const text = await gallery.readPngText(blob);
    if (text["sd-web"]) {
        try {
            return JSON.parse(text["sd-web"]);
        } catch {}
    }
    return text.parameters ? parseA1111(text.parameters) : null;
}

function parseA1111(text) {
    const lines = text.trim().split("\n");
    const last = lines.at(-1);
    if (!/Steps: \d+/.test(last)) {
        return { prompt: text.trim() };
    }
    const fields = Object.fromEntries([...last.matchAll(/([\w ]+): ([^,]+)/g)].map((m) => [m[1].trim(), m[2].trim()]));
    const body = lines.slice(0, -1).join("\n");
    const [prompt, negativePrompt = ""] = body.split(/\nNegative prompt: /);
    const [width, height] = (fields.Size ?? "").split("x").map(Number);
    const sampler = { "Euler a": "euler_a", Euler: "euler", "DPM++ 2M": "dpm++2m", LCM: "lcm" }[fields.Sampler] ?? fields.Sampler;
    return {
        prompt, negativePrompt, width, height, steps: Number(fields.Steps), cfg: Number(fields["CFG scale"]),
        seed: Number(fields.Seed), sampleMethod: sampler, presetName: fields.Model,
    };
}

const SAMPLERS = ["", "euler_a", "euler", "dpm++2m", "dpm++2s_a", "lcm", "ddim_trailing"];
const SCHEDULERS = ["", "discrete", "karras", "exponential", "sgm_uniform", "simple"];

function applyParams(p) {
    if (p.preset && PRESETS[p.preset] && p.preset !== $("preset").value) {
        choosePreset(p.preset);
    }
    const set = (id, value) => {
        if (value !== undefined && value !== null && !Number.isNaN(value)) $(id).value = value;
    };
    set("prompt", p.prompt);
    set("negativePrompt", p.negativePrompt ?? "");
    set("width", p.width);
    set("height", p.height);
    set("steps", p.steps);
    set("cfg", p.cfg);
    set("seed", p.seed);
    if (SAMPLERS.includes(p.sampleMethod)) set("sampleMethod", p.sampleMethod);
    if (SCHEDULERS.includes(p.scheduler)) set("scheduler", p.scheduler);
    set("vaeTileSize", p.vaeTileSize);
    set("strength", p.strength);
    if (p.inputMode) set("inputMode", p.inputMode);
    if (p.loras?.length && p.loras.every((l) => l.url)) {
        $("loras").replaceChildren();
        for (const { url, multiplier } of p.loras) addLora(url, multiplier);
    }
    if (p.seed !== undefined) $("randomSeed").checked = false;
    baseArea = Number($("width").value) * Number($("height").value);
    renderAspect();
    showView("create");
    toast(t("toast.settingsApplied"));
}

// ---------- gallery ----------

let galleryItems = [];
let filteredItems = [];
const thumbUrls = new Map();

function thumbUrl(item) {
    if (!thumbUrls.has(item.id)) {
        thumbUrls.set(item.id, URL.createObjectURL(item.thumb));
    }
    return thumbUrls.get(item.id);
}

function thumbButton(item) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "thumb";
    const prompt = item.params?.prompt ?? "";
    button.title = prompt;
    const img = document.createElement("img");
    img.src = thumbUrl(item);
    img.alt = prompt.slice(0, 120);
    img.loading = "lazy";
    button.append(img);
    return button;
}

async function refreshGallery() {
    try {
        galleryItems = await gallery.listImages();
    } catch (e) {
        appendLog(3, `gallery unavailable: ${e.message}`);
        galleryItems = [];
    }
    const ids = new Set(galleryItems.map((item) => item.id));
    for (const [id, url] of thumbUrls) {
        if (!ids.has(id)) {
            URL.revokeObjectURL(url);
            thumbUrls.delete(id);
        }
    }
    $("galleryCount").textContent = galleryItems.length || "";
    renderRecent();
    if (currentView === "gallery") {
        renderGallery();
    }
}

function renderRecent() {
    const recent = $("recent");
    recent.dataset.empty = t("stage.recentEmpty");
    recent.replaceChildren(...galleryItems.slice(0, 12).map((item) => {
        const button = thumbButton(item);
        button.onclick = () => openViewer(item.id, galleryItems);
        return button;
    }));
    $("folderState").textContent = folderHandle ? t("stage.folderOn", { name: folderHandle.name }) : "";
}

function renderGallery() {
    const query = $("gallerySearch").value.trim().toLowerCase();
    filteredItems = query
        ? galleryItems.filter((item) => `${item.params?.prompt ?? ""} ${item.params?.presetName ?? ""}`.toLowerCase().includes(query))
        : galleryItems;
    $("galleryGrid").replaceChildren(...filteredItems.map((item) => {
        const button = thumbButton(item);
        const cap = document.createElement("span");
        cap.className = "cap";
        cap.textContent = item.params?.prompt ?? "";
        button.append(cap);
        button.onclick = () => openViewer(item.id, filteredItems);
        return button;
    }));
    $("galleryEmpty").hidden = galleryItems.length > 0;
    const size = (galleryItems.reduce((n, item) => n + (item.bytes ?? 0), 0) / 2 ** 20).toFixed(1);
    const info = query ? t("gallery.infoFiltered", { shown: filteredItems.length, count: galleryItems.length })
                       : t("gallery.info", { count: galleryItems.length, size });
    $("galleryInfo").textContent = `${info} · ${persisted ? t("gallery.persisted") : t("gallery.notPersisted")}`;
    $("pickFolder").textContent = folderHandle ? t("gallery.folderStop", { name: folderHandle.name }) : t("gallery.folder");
    $("exportZip").disabled = $("clearGallery").disabled = galleryItems.length === 0;
}

$("gallerySearch").oninput = renderGallery;

let persisted = false;

$("pickFolder").onclick = async () => {
    if (folderHandle) {
        folderHandle = null;
        await gallery.forgetFolder();
    } else if (!gallery.folderSupported) {
        toast(t("toast.noFolderApi"));
        return;
    } else {
        try {
            folderHandle = await gallery.pickFolder();
            toast(t("toast.folderSet", { name: folderHandle.name }));
        } catch {
            return;
        }
    }
    renderGallery();
    renderRecent();
};

$("exportZip").onclick = async () => {
    toast(t("toast.exporting"));
    const files = [];
    let skipped = 0;
    for (const item of galleryItems) {
        const stored = await gallery.getImage(item.id);
        const record = stored && (await exportableRecord(stored));
        if (record) {
            files.push({ name: gallery.fileName(record, record.type), blob: record.blob, date: new Date(record.created) });
        } else if (stored) {
            skipped++;
        }
    }
    const today = new Date().toISOString().slice(0, 10);
    downloadBlob(await gallery.zipBlob(files), `sd-web-gallery-${today}.zip`);
    if (skipped) {
        toast(t("toast.exportSkipped", { n: skipped }));
    }
    await refreshGallery();
};

async function importFiles(files) {
    let n = 0;
    for (const file of files) {
        if (!file.type.startsWith("image/")) continue;
        try {
            const params = (await paramsFromFile(file)) ?? {};
            await gallery.addImage(file, params, file.lastModified || Date.now());
            n++;
        } catch (e) {
            appendLog(3, `could not import ${file.name}: ${e.message}`);
        }
    }
    await refreshGallery();
    toast(t("toast.imported", { n }));
}

$("importImages").onchange = async () => {
    await importFiles([...$("importImages").files]);
    $("importImages").value = "";
};

$("clearGallery").onclick = async () => {
    if (await confirmDialog(t("confirm.clearGallery", { count: galleryItems.length }), t("common.delete"))) {
        if (HOST) await hostTrash(galleryItems.map((item) => item.file));
        await gallery.clearImages();
        await refreshGallery();
    }
};

// ---------- viewer ----------

let viewerList = [];
let viewerIndex = -1;
let viewerRecord = null;

async function openViewer(id, list) {
    viewerList = list;
    viewerIndex = list.findIndex((item) => item.id === id);
    await showViewerItem();
    if (!$("viewer").open) {
        $("viewer").showModal();
    }
}

async function showViewerItem() {
    const item = viewerList[viewerIndex];
    if (!item) return;
    const stored = await gallery.getImage(item.id);
    if (!stored) return;
    viewerRecord = (await exportableRecord(stored)) ?? stored;
    if (viewerRecord !== stored) {
        refreshGallery();
    }
    const img = $("viewerImg");
    if (img.src) URL.revokeObjectURL(img.src);
    img.src = URL.createObjectURL(viewerRecord.blob);
    const p = viewerRecord.params ?? {};
    img.alt = (p.prompt ?? "").slice(0, 120);
    $("viewerPrompt").textContent = p.prompt ?? "";
    const rows = [
        ["meta.model", p.presetName],
        ["meta.size", `${viewerRecord.width}×${viewerRecord.height}`],
        ["meta.steps", p.steps],
        ["meta.cfg", p.cfg],
        ["meta.seed", p.seed],
        ["meta.sampler", p.sampleMethod],
        ["meta.scheduler", p.scheduler],
        ["meta.negative", p.negativePrompt],
        ["meta.input", p.inputMode === "init" ? `${t("input.init")} (${p.strength})` : p.inputMode === "ref" ? t("input.ref") : ""],
        ["meta.loras", (p.loras ?? []).map((l) => `${l.name} ×${l.multiplier}`).join(", ")],
        ["meta.time", p.seconds ? `${p.seconds} s` : ""],
        ["meta.date", new Date(viewerRecord.created).toLocaleString(getLang())],
    ].filter(([, v]) => v !== undefined && v !== null && v !== "");
    $("viewerMeta").replaceChildren(...rows.flatMap(([key, value]) => {
        const dt = document.createElement("dt");
        dt.textContent = t(key);
        const dd = document.createElement("dd");
        dd.textContent = value;
        return [dt, dd];
    }));
    $("viewerPrev").disabled = viewerIndex <= 0;
    $("viewerNext").disabled = viewerIndex >= viewerList.length - 1;
    $("viewerReuse").disabled = !p.prompt;
}

function stepViewer(delta) {
    const next = viewerIndex + delta;
    if (next >= 0 && next < viewerList.length) {
        viewerIndex = next;
        showViewerItem();
    }
}

$("viewerPrev").onclick = () => stepViewer(-1);
$("viewerNext").onclick = () => stepViewer(1);
$("viewerClose").onclick = () => $("viewer").close();
$("viewer").addEventListener("keydown", (e) => {
    if (e.key === "ArrowLeft") stepViewer(-1);
    if (e.key === "ArrowRight") stepViewer(1);
});
$("viewer").addEventListener("click", (e) => {
    if (e.target === $("viewer")) $("viewer").close();
});
$("viewerReuse").onclick = () => {
    $("viewer").close();
    applyParams(viewerRecord.params ?? {});
};
$("viewerInput").onclick = async () => {
    $("viewer").close();
    await useAsInput(viewerRecord.id);
};
$("viewerDownload").onclick = async () => {
    viewerRecord = (await downloadRecord(viewerRecord)) ?? viewerRecord;
};
$("viewerCopy").onclick = async () => {
    try {
        await navigator.clipboard.writeText(viewerRecord.params?.prompt ?? "");
        toast(t("toast.copied"));
    } catch {}
};
$("viewerDelete").onclick = async () => {
    if (!(await confirmDialog(t("confirm.deleteImage"), t("common.delete")))) return;
    if (HOST) await hostTrash([viewerRecord.file]);
    await gallery.deleteImage(viewerRecord.id);
    if (currentRecord?.id === viewerRecord.id) {
        currentRecord = null;
        $("download").disabled = $("useOutput").disabled = true;
    }
    viewerList = viewerList.filter((item) => item.id !== viewerRecord.id);
    await refreshGallery();
    if (viewerList.length === 0) {
        $("viewer").close();
        return;
    }
    viewerIndex = Math.min(viewerIndex, viewerList.length - 1);
    showViewerItem();
};

// ---------- drag and drop ----------

let dragDepth = 0;
addEventListener("dragenter", (e) => {
    if (e.dataTransfer?.types.includes("Files")) {
        dragDepth++;
        document.body.classList.add("dragging");
    }
});
addEventListener("dragleave", () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (!dragDepth) document.body.classList.remove("dragging");
});
addEventListener("dragover", (e) => {
    if (e.dataTransfer?.types.includes("Files")) e.preventDefault();
});
addEventListener("drop", async (e) => {
    dragDepth = 0;
    document.body.classList.remove("dragging");
    const files = [...(e.dataTransfer?.files ?? [])].filter((f) => f.type.startsWith("image/"));
    if (!files.length || e.target.closest?.("input[type=file]")) return;
    e.preventDefault();
    if (currentView === "gallery") {
        await importFiles(files);
    } else {
        await setInputImage(files[0]);
        showView("create");
    }
});

// ---------- benchmarks ----------

function renderBench() {
    const history = loadHistory();
    renderTable($("benchTable"), history[0]?.seconds);
    $("benchHistory").replaceChildren(...(history.length ? history : [null]).map((run) => {
        const line = document.createElement("div");
        line.textContent = run
            ? `${new Date(run.date).toLocaleString(getLang())} · ${run.seconds.toFixed(2)} s · ${run.gpu || "?"}`
            : t("bench.noHistory");
        return line;
    }));
    const last = history[0];
    $("benchResult").hidden = !last;
    if (last) {
        const x = (BENCH_REFERENCE_SECONDS / last.seconds).toFixed(2);
        $("benchResult").innerHTML = `<div class="help">${t("bench.result")}</div>` +
            `<div class="big">${last.seconds.toFixed(2)} <small>${t("bench.perImage")}</small></div>` +
            `<div class="help">${t("bench.compare", { x, ref: BENCH_REFERENCE_SECONDS })}</div>`;
    }
}

$("runBench").onclick = async () => {
    if (running) {
        toast(t("status.busy"));
        return;
    }
    const needsSwitch = $("preset").value !== BENCH_PRESET || !modelLoaded;
    if (needsSwitch && !(await confirmDialog(t("confirm.bench"), t("bench.run")))) {
        return;
    }
    const saved = { prompt: $("prompt").value, negativePrompt: $("negativePrompt").value };
    if ($("preset").value !== BENCH_PRESET) {
        choosePreset(BENCH_PRESET);
    }
    const benchStatus = (key, vars) => {
        benchLabel = { key, vars };
        renderStatus();
    };
    cancelRequested = false;
    setRunning(true);
    try {
        benchStatus("bench.loading");
        if (!(await ensureLoaded())) {
            benchLabel = null;
            $("benchStatus").textContent = t("bench.failed");
            return;
        }
        const params = { ...generationParams(), prompt: "a photo of a red fox in a snowy forest", negativePrompt: "",
                         width: 512, height: 512, steps: 1, cfg: 1, seed: 42, sampleMethod: "", scheduler: "",
                         vaeTileSize: 0, inputMode: "" };
        const times = [];
        for (let i = 0; i <= 3 && !cancelRequested; i++) {
            benchStatus(i === 0 ? "bench.warmup" : "bench.timed", { i });
            const result = await runGeneration(params, { telemetry: false });
            if (!result) {
                benchLabel = null;
                $("benchStatus").textContent = t("bench.failed");
                return;
            }
            if (i > 0) times.push(result.seconds);
        }
        if (times.length === 3) {
            const seconds = median(times);
            saveBenchResult({ date: Date.now(), seconds, gpu: $("gpuChip").textContent });
            track("benchmark", { preset: BENCH_PRESET, seconds, times });
            benchLabel = null;
            $("benchStatus").textContent = "";
            setStatus("bench.done", { s: seconds.toFixed(2) });
            renderBench();
        }
    } finally {
        benchLabel = null;
        $("prompt").value = saved.prompt;
        $("negativePrompt").value = saved.negativePrompt;
        setRunning(false);
    }
};

// ---------- apps, support and promo slots ----------

const VOTE_KEY = "sd-web.votes";

function votes() {
    try {
        return JSON.parse(localStorage.getItem(VOTE_KEY) ?? "{}");
    } catch {
        return {};
    }
}

function renderVotes() {
    const voted = votes();
    for (const button of document.querySelectorAll(".interest")) {
        button.disabled = !!voted[button.dataset.app];
        button.textContent = voted[button.dataset.app] ? t("apps.voted") : t("apps.want");
    }
}

for (const button of document.querySelectorAll(".interest")) {
    button.onclick = () => {
        const app = button.dataset.app;
        track("app_interest", { app });
        try {
            localStorage.setItem(VOTE_KEY, JSON.stringify({ ...votes(), [app]: Date.now() }));
        } catch {}
        renderVotes();
        toast(t("toast.voteThanks"));
    };
}

function setupCoffee() {
    for (const link of [$("coffeeTop"), $("coffeeLink"), $("coffeeNote")]) {
        if (SITE.coffeeUrl) {
            link.href = SITE.coffeeUrl;
            link.target = "_blank";
            link.rel = "noopener";
            link.onclick = () => track("coffee_click", { from: link.id });
        } else {
            link.href = "#apps";
            link.onclick = () => requestAnimationFrame(() => $("supportSection").scrollIntoView({ behavior: "smooth" }));
        }
    }
    $("coffeeLink").hidden = !SITE.coffeeUrl;
    $("coffeeSoon").hidden = !!SITE.coffeeUrl;
}

function promoHtml(slot) {
    const sponsor = SITE.sponsors?.[slot];
    const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" })[c]);
    if (sponsor) {
        const image = sponsor.image ? `<img src="${esc(sponsor.image)}" alt="" style="max-width:100%;border-radius:6px;margin-bottom:6px">` : "";
        return `<a class="promo" href="${esc(sponsor.url)}" target="_blank" rel="noopener sponsored">` +
            `<span class="promo-label">${esc(pick(sponsor.label) ?? "Sponsor")}</span>${image}` +
            `<strong>${esc(pick(sponsor.title))}</strong><span>${esc(pick(sponsor.text))}</span></a>`;
    }
    if (slot === "gallery" && SITE.coffeeUrl) {
        return `<a class="promo" href="${esc(SITE.coffeeUrl)}" target="_blank" rel="noopener">` +
            `<span><span class="promo-label">${t("promo.label")}</span><strong>${t("promo.coffeeTitle")}</strong>` +
            `${t("promo.coffeeText")}</span><span class="btn coffee">☕ ${t("support.coffee")}</span></a>`;
    }
    return `<a class="promo" href="#apps"><span><span class="promo-label">${t("promo.label")}</span>` +
        `<strong>${t("promo.desktopTitle")}</strong>${t("promo.desktopText")}</span> <span>${t("promo.desktopCta")}</span></a>`;
}

function renderPromos() {
    for (const slot of document.querySelectorAll(".promo-slot")) {
        slot.innerHTML = promoHtml(slot.dataset.slot);
        const link = slot.querySelector("a");
        link.addEventListener("click", () => track("promo_click", { slot: slot.dataset.slot, sponsor: !!SITE.sponsors?.[slot.dataset.slot] }));
    }
}

// ---------- help: storage ----------

async function renderStorage() {
    try {
        const { usage = 0, quota = 0 } = await navigator.storage.estimate();
        $("storageUsage").textContent = t("help.storageUsage", { used: (usage / 2 ** 30).toFixed(1), quota: (quota / 2 ** 30).toFixed(0) });
    } catch {}
    $("persistState").textContent = persisted ? t("gallery.persisted") : t("gallery.notPersisted");
    const files = await listCachedModels();
    cachedNames = new Set(files.map((f) => f.name));
    if (!files.length) {
        const p = document.createElement("p");
        p.className = "help";
        p.textContent = t("help.noCached");
        $("cachedModels").replaceChildren(p);
        return;
    }
    $("cachedModels").replaceChildren(...files.map(({ name, size }) => {
        const row = document.createElement("div");
        row.className = "cached-row";
        const label = document.createElement("span");
        const mb = Math.round(size / 2 ** 20);
        label.textContent = `${name} · ${mb.toLocaleString(getLang())} MB`;
        label.title = name;
        const button = document.createElement("button");
        button.type = "button";
        button.className = "ghost danger";
        button.textContent = t("common.delete");
        button.onclick = async () => {
            if (!(await confirmDialog(t("confirm.deleteModel", { name, size: mb }), t("common.delete")))) return;
            try {
                await deleteCachedModel(name);
            } catch {
                toast(t("toast.modelInUse"));
            }
            renderStorage();
            renderPresetMeta();
        };
        row.append(label, button);
        return row;
    }));
}

// ---------- desktop folders ----------

let folderInfo = hostInfo;
let syncing = null;

function renderFolders() {
    $("modelsFolder").textContent = t("desktop.modelsFolder", { path: folderInfo.modelsDir });
    $("galleryFolder").textContent = t("desktop.galleryFolder", { path: folderInfo.galleryDir });
}

// One sync at a time; the gallery view refreshes when it changed anything.
function syncGallery() {
    syncing ??= (async () => {
        try {
            folderInfo = await hostRefreshInfo();
            renderFolders();
            if (await hostSyncGallery(gallery, paramsFromFile)) await refreshGallery();
        } catch (e) {
            appendLog(3, `gallery folder: ${e.message}`);
        } finally {
            syncing = null;
        }
    })();
    return syncing;
}

// ---------- small UI helpers ----------

function confirmDialog(text, okLabel) {
    $("confirmText").textContent = text;
    $("confirmDialog").querySelector("button[value=ok]").textContent = okLabel ?? t("common.ok");
    $("confirmDialog").returnValue = "";
    $("confirmDialog").showModal();
    return new Promise((resolve) => {
        $("confirmDialog").addEventListener("close", () => resolve($("confirmDialog").returnValue === "ok"), { once: true });
    });
}

let toastTimer = 0;
function toast(text) {
    $("toast").textContent = text;
    $("toast").hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { $("toast").hidden = true; }, 3500);
}

// ---------- views, theme and language ----------

const VIEWS = ["create", "gallery", "benchmarks", "apps", "help", "about", "changelog", "verify"];
let currentView = "";

function showView(name) {
    if (!VIEWS.includes(name)) name = "create";
    if (location.hash.slice(1) !== name) {
        history.replaceState(null, "", `#${name}`);
    }
    currentView = name;
    for (const view of document.querySelectorAll("section.view")) {
        view.hidden = view.dataset.view !== name;
    }
    for (const link of document.querySelectorAll(".tabs a")) {
        link.toggleAttribute("aria-current", false);
        if (link.dataset.view === name) link.setAttribute("aria-current", "page");
    }
    if (name === "gallery") renderGallery();
    if (name === "benchmarks") renderBench();
    if (name === "help") renderStorage();
    if (name === "apps") renderVotes();
    if (name === "about") renderLicenses();
    if (name === "changelog") renderChangelog();
}

// ---------- about ----------

function renderBranding() {
    document.title = SITE.name;
    for (const el of document.querySelectorAll(".brand-name")) {
        el.textContent = SITE.name;
    }
    $("copyright").textContent = SITE.owner ? t("about.copyright", { year: SITE.copyrightYear, owner: SITE.owner }) : "";
}

// ---------- check an image ----------

async function checkImage(file) {
    const line = (ok, text) => {
        const p = document.createElement("p");
        p.className = ok ? "verify-yes" : "verify-no";
        p.textContent = `${ok ? "✓" : "✗"} ${text}`;
        return p;
    };
    $("verifyResult").replaceChildren(Object.assign(document.createElement("p"), { className: "help", textContent: t("verify.checking") }));
    const [credentials, mark, text] = await Promise.allSettled([
        readContentCredentials(file),
        detectWatermark(file),
        file.type === "image/png" ? gallery.readPngText(file) : Promise.resolve({}),
    ]);
    const lines = [];
    const store = credentials.status === "fulfilled" ? credentials.value : null;
    const manifest = store?.manifests?.[store.active_manifest];
    // c2pa.created with trainedAlgorithmicMedia, or c2pa.edited with compositeWithTrainedAlgorithmicMedia.
    const aiAction = manifest?.assertions?.find((a) => a.label.startsWith("c2pa.actions"))?.data?.actions
        ?.find((a) => /trainedAlgorithmicMedia/i.test(a.digitalSourceType ?? ""));
    const aiCredentials = !!aiAction;
    const intact = !!manifest && store.validation_state !== "Invalid";
    const signer = manifest?.signature_info?.common_name ?? "?";
    if (manifest) {
        lines.push(line(aiCredentials && intact, t(intact ? "verify.c2pa" : "verify.c2paBroken", {
            what: aiAction?.description ?? aiAction?.action ?? "",
            signer,
        })));
        if (intact && /Brulion/.test(signer)) {
            lines.push(Object.assign(document.createElement("p"), { className: "help", textContent: t("verify.untrusted") }));
        }
    } else {
        lines.push(line(false, t("verify.noC2pa")));
    }
    if (mark.status === "fulfilled") {
        const { brulion, trustmark } = mark.value;
        lines.push(line(trustmark, t(brulion ? "verify.mark" : trustmark ? "verify.markOther" : "verify.noMark")));
    } else {
        lines.push(line(false, t("verify.markFailed", { msg: mark.reason?.message ?? String(mark.reason) })));
    }
    const xmp = text.status === "fulfilled" ? text.value["XML:com.adobe.xmp"] ?? "" : "";
    const xmpType = xmp.match(/DigitalSourceType="[^"]*\/(\w*trainedAlgorithmicMedia)"/i)?.[1];
    const aiXmpFound = !!xmpType;
    lines.push(line(aiXmpFound, t(aiXmpFound ? "verify.xmp" : "verify.noXmp", { type: xmpType })));
    // A broken manifest still says "AI", but not who made the image.
    const ours = (intact && aiCredentials && /Brulion/.test(signer)) || mark.value?.brulion;
    const any = aiCredentials || mark.value?.brulion || aiXmpFound;
    const verdict = Object.assign(document.createElement("h3"), {
        textContent: t(ours ? "verify.yesBrulion" : any ? "verify.yes" : mark.value?.trustmark ? "verify.otherOnly" : "verify.no"),
    });
    $("verifyResult").replaceChildren(verdict, ...lines);
}

$("verifyFile").onchange = () => {
    const file = $("verifyFile").files[0];
    $("verifyFile").value = "";
    if (file) {
        checkImage(file).catch((e) => {
            $("verifyResult").textContent = t("verify.failed", { msg: e.message });
        });
    }
};

function renderChangelog() {
    const dateFormat = new Intl.DateTimeFormat(getLang(), { year: "numeric", month: "long", day: "numeric" });
    $("changelog").replaceChildren(...CHANGELOG.map(({ date, items }) => {
        const card = document.createElement("section");
        card.className = "card prose";
        const title = document.createElement("h2");
        title.className = "card-title";
        title.textContent = dateFormat.format(new Date(`${date}T12:00:00`));
        const list = document.createElement("ul");
        list.append(...items.map((item) => {
            const li = document.createElement("li");
            li.textContent = pick(item);
            return li;
        }));
        card.append(title, list);
        return card;
    }));
}

let licenseSections = null;

// THIRD_PARTY_LICENSES.txt is generated by CMake with one "#### name | url" header per component.
async function renderLicenses() {
    if (!licenseSections) {
        try {
            const response = await fetch("THIRD_PARTY_LICENSES.txt");
            if (!response.ok) throw new Error(String(response.status));
            licenseSections = (await response.text()).split(/^#### /m).slice(1).map((part) => {
                const newline = part.indexOf("\n");
                const [name, url] = part.slice(0, newline).split(" | ");
                return { name, url, body: part.slice(newline + 1).trim() };
            });
        } catch {
            licenseSections = [];
        }
    }
    if (!licenseSections.length) {
        $("licenses").textContent = t("about.licensesMissing");
        return;
    }
    $("licenses").replaceChildren(...licenseSections.map(({ name, url, body }) => {
        const details = document.createElement("details");
        const summary = document.createElement("summary");
        const title = document.createElement("span");
        title.textContent = name;
        const link = document.createElement("a");
        link.href = url;
        link.target = "_blank";
        link.rel = "noopener";
        link.textContent = url.replace(/^https?:\/\//, "");
        summary.append(title, " ", link);
        const pre = document.createElement("pre");
        pre.textContent = body;
        details.append(summary, pre);
        return details;
    }));
}

addEventListener("hashchange", () => showView(location.hash.slice(1)));
for (const link of document.querySelectorAll("a[href^='#']")) {
    const target = link.getAttribute("href").slice(1);
    if (VIEWS.includes(target)) {
        link.addEventListener("click", () => scrollTo({ top: 0 }));
    }
}

const THEMES = ["auto", "light", "dark"];
const THEME_ICONS = { auto: "◐", light: "☀", dark: "☾" };

function applyTheme(theme) {
    if (theme === "auto") {
        delete document.documentElement.dataset.theme;
    } else {
        document.documentElement.dataset.theme = theme;
    }
    $("themeToggle").textContent = THEME_ICONS[theme];
}

let theme = "auto";
try {
    theme = localStorage.getItem("sd-web.theme") ?? "auto";
} catch {}
applyTheme(THEMES.includes(theme) ? theme : "auto");
$("themeToggle").onclick = () => {
    theme = THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length];
    applyTheme(theme);
    try {
        localStorage.setItem("sd-web.theme", theme);
    } catch {}
};

function translateAll() {
    applyTranslations();
    $("langToggle").textContent = getLang() === "pl" ? "EN" : "PL";
    translateComponents();
    renderPresetOptions();
    renderPresetMeta();
    for (const row of $("loras").children) {
        row.querySelector(".source span").textContent = t("lora.file");
        row.querySelector(".url").placeholder = t("model.orUrl");
        row.querySelector(".multiplier").title = t("lora.weight");
        row.querySelector("button").textContent = t("lora.remove");
    }
    renderStatus();
    renderSupport();
    renderPromos();
    renderVotes();
    renderRecent();
    if (currentView === "gallery") renderGallery();
    if (currentView === "benchmarks") renderBench();
    if (currentView === "help") renderStorage();
    if (currentView === "changelog") renderChangelog();
    renderBranding();
    if (HOST) {
        renderFolders();
        $("termsAcceptedAt").textContent = hostInfo.termsAcceptedAt ? t("desktop.termsAccepted", { at: hostInfo.termsAcceptedAt }) : "";
    }
}

$("langToggle").onclick = () => {
    setLang(getLang() === "pl" ? "en" : "pl");
    translateAll();
};

// ---------- start ----------

$("preset").onchange = () => applyPreset($("preset").value);
renderPresetOptions();
applyPreset(DEFAULT_PRESET);
translateAll();
setupCoffee();
showView(location.hash.slice(1));
if (HOST) {
    $("modelLicense").onclick = () => window.sdOpenModelLicense($("preset").value);
    $("openModels").onclick = () => window.sdOpenFolder("models");
    $("openGallery").onclick = () => window.sdOpenFolder("gallery");
    $("chooseModels").hidden = $("chooseGallery").hidden = !hostInfo.canChooseFolders;
    // A new models folder means a new model list, which the page reads at start.
    $("chooseModels").onclick = async () => {
        if (await window.sdChooseFolder("models")) location.reload();
    };
    $("chooseGallery").onclick = async () => {
        if (await window.sdChooseFolder("gallery")) await syncGallery();
    };
    // Picks up files added or deleted in the folder while the app was in the background.
    addEventListener("focus", () => syncGallery());
    // The desktop terms add the model use restrictions that the web page links to instead.
    for (const el of document.querySelectorAll("#view-about .terms")) {
        el.removeAttribute("data-i18n-html");
        el.innerHTML = hostInfo.terms;
    }
} else {
    initTelemetry($("telemetry"), !optIn);
    if (!telemetryChoiceMade()) {
        holdTelemetry(true);
        showDiagnostics();
    }
    checkSupport();
}
setRunning(false);
refreshCached();
gallery.persistStorage().then((value) => { persisted = value; });
gallery.savedFolder().then((handle) => {
    folderHandle = HOST ? null : handle;
    refreshGallery();
    if (HOST) syncGallery();
});
