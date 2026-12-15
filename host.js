// The desktop app (examples/desktop) shows this page in a native webview and binds sd* functions
// to its in-process engine. hostWorker() then stands in for worker.js: the same messages, but
// the models are folders the host loads (and downloads from the catalog into its models folder),
// and the host filters and marks images natively.
import { desktopInstallables } from "./catalog-schema.js";
import { STRINGS, t } from "./i18n.js";

export const HOST = typeof window !== "undefined" && typeof window.sdInfo === "function";

export const hostInfo = HOST ? await window.sdInfo() : null;

// Picks a LoRA file with the system file picker; resolves to its path, or "" if cancelled. Null
// where the host has no picker.
export const hostChooseLora = HOST && window.sdChooseLora ? () => window.sdChooseLora() : null;

if (HOST) {
    document.documentElement.classList.add("desktop");
    // The system accent on buttons and links, as native Windows apps use it.
    if (hostInfo.accent) {
        const ink = (hex) => {
            const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
            return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.5 ? "#000000" : "#ffffff";
        };
        const vars = (hex) => `--accent: ${hex}; --accent-ink: ${ink(hex)}; --accent-soft: ${hex}22;`;
        const dark = `color-scheme: dark; ${vars(hostInfo.accent.dark)}`;
        document.head.append(Object.assign(document.createElement("style"), {
            textContent: `:root { ${vars(hostInfo.accent.light)} }
@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) { ${dark} } }
:root[data-theme="dark"] { ${dark} }`,
        }));
    }
    // The title bar follows the page's theme: its own choice, or the system's.
    if (window.sdSetDark) {
        const media = matchMedia("(prefers-color-scheme: dark)");
        const sync = () => {
            const theme = document.documentElement.dataset.theme;
            window.sdSetDark(theme ? theme === "dark" : media.matches);
        };
        new MutationObserver(sync).observe(document.documentElement, { attributeFilter: ["data-theme"] });
        media.addEventListener("change", sync);
        sync();
    }
    // The browser's menu (reload, print, inspect) only where a native app has one: text and images.
    addEventListener("contextmenu", (e) => {
        if (!e.target.closest?.("input, textarea, img, pre, .prose, #log")) {
            e.preventDefault();
        }
    });
    // Links leave the app: web pages in the browser, bundled license files in their own viewer.
    addEventListener("click", (e) => {
        const link = e.target.closest?.("a[href]");
        if (!link || (link.target !== "_blank" && !/^https?:/.test(link.getAttribute("href")))) {
            return;
        }
        e.preventDefault();
        const url = new URL(link.href);
        if (url.origin === location.origin) {
            window.sdOpenUiFile(decodeURIComponent(url.pathname.slice(1)));
        } else if (url.protocol === "https:") {
            window.sdOpenUrl(url.href);
        }
    });
}

// The catalog models offered for download, by the folder they install into. A folder name can
// be shared with a model for another platform (the web's Animagine is the official file plus a
// LoRA, the desktop's a merged GGUF), so the load looks the model up here.
const installable = {};

// The model folders as presets, then the catalog's models tested on the desktop that are not
// installed yet, under the folder name they will get. Each "URL" names the folder, so the page's
// load key and status text work unchanged.
export function hostPresets(models) {
    const presets = Object.fromEntries(hostInfo.models.map((model) => [model.key, {
        name: model.name,
        // The host's notice is the model folder's own text; the filter sentence is the page's.
        note: Object.fromEntries(Object.keys(STRINGS).map((language) => [language,
            [model.notice, model.contentFilter ? t("model.filterNote", {}, language) : ""].filter(Boolean).join(" ")])),
        urls: { model: `desktop:${model.key}` },
        load: {},
        gen: model.defaults,
        contentFilter: model.contentFilter,
        hasLicense: model.hasLicense,
    }]));
    if (!hostInfo.canDownload) {
        return presets;
    }
    for (const [folder, key] of Object.entries(desktopInstallables(models))) {
        if (presets[folder]) continue;
        const model = models[key];
        installable[folder] = model;
        presets[folder] = {
            name: model.name,
            gb: model.gb,
            vramGb: model.vramGb,
            note: model.note,
            urls: { model: `desktop-install:${model.folder}` },
            load: {},
            // The browser tiles the VAE for its memory limits; the installed model.args do not.
            gen: { ...model.gen, vaeTileSize: 0 },
            contentFilter: model.contentFilter,
        };
    }
    return presets;
}

const MODEL_FLAGS = {
    model: "--model",
    diffusionModel: "--diffusion-model",
    uncondDiffusionModel: "--uncond-diffusion-model",
    llm: "--llm",
    llmVision: "--llm_vision",
    tokenizer: "--tokenizer",
    vae: "--vae",
    taesd: "--taesd",
};
const fileName = (url) => decodeURIComponent(url.slice(url.lastIndexOf("/") + 1));

// What the host needs to install a catalog model as a model folder: the files to download with
// their sizes and hashes, and the model.args lines that give the same settings as the preset.
export function installSpec(model) {
    const args = [];
    for (const [key, url] of Object.entries(model.urls)) {
        const flag = MODEL_FLAGS[key];
        if (!flag) throw new Error(`unknown model component "${key}"`);
        args.push(flag, fileName(url));
    }
    // What the deprecated --diffusion-fa did: flash attention in the diffusion model only.
    if (model.load.flashAttn) args.push("--attn-type", "off,diffusion=flash");
    if (model.load.prediction) args.push("--prediction", model.load.prediction);
    const gen = model.gen;
    args.push("--steps", String(gen.steps), "--cfg-scale", String(gen.cfg));
    if (gen.sampleMethod) args.push("--sampling-method", gen.sampleMethod);
    if (gen.scheduler) args.push("--scheduler", gen.scheduler);
    if (gen.negativePrompt) args.push("--negative-prompt", gen.negativePrompt);
    if (gen.width !== 512 || gen.height !== 512) args.push("-W", String(gen.width), "-H", String(gen.height));
    for (const { url, multiplier } of model.loras ?? []) args.push(`<lora:${fileName(url)}:${multiplier}>`);
    if (model.contentFilter) args.push("content_filter");
    const urls = [...Object.values(model.urls), ...(model.loras ?? []).map((lora) => lora.url)];
    return {
        folder: model.folder,
        args,
        licenses: model.licenses,
        notice: model.notice ?? "",
        files: urls.map((url) => {
            const [size, sha256] = model.files[fileName(url)];
            return { url, name: fileName(url), size, sha256 };
        }),
    };
}

async function pngDataUrl({ width, height, channel, data }) {
    const rgba = new Uint8ClampedArray(width * height * 4);
    for (let i = 0, j = 0; i < width * height; i++, j += channel) {
        rgba[i * 4] = data[j];
        rgba[i * 4 + 1] = data[j + 1];
        rgba[i * 4 + 2] = data[j + 2];
        rgba[i * 4 + 3] = channel === 4 ? data[j + 3] : 255;
    }
    const canvas = new OffscreenCanvas(width, height);
    canvas.getContext("2d").putImageData(new ImageData(rgba, width, height), 0, 0);
    const blob = await canvas.convertToBlob({ type: "image/png" });
    return new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.readAsDataURL(blob);
    });
}

// The page's generate options as an sd-server img_gen request.
async function imgGenRequest(o) {
    const request = {
        prompt: o.prompt,
        negative_prompt: o.negativePrompt,
        width: o.width,
        height: o.height,
        seed: o.seed,
        strength: o.strength,
        sample_params: { sample_steps: o.steps, guidance: { txt_cfg: o.cfg } },
    };
    if (o.sampleMethod) request.sample_params.sample_method = o.sampleMethod;
    if (o.scheduler) request.sample_params.scheduler = o.scheduler;
    if (o.extraSampleArgs) request.sample_params.extra_sample_args = o.extraSampleArgs;
    if (o.vaeTileSize > 0) {
        request.vae_tiling_params = { enabled: true, tile_size_w: o.vaeTileSize, tile_size_h: o.vaeTileSize };
    }
    if (o.loras?.length) request.lora = o.loras.map(({ source, multiplier }) => ({ path: source, multiplier }));
    if (o.initImage) request.init_image = await pngDataUrl(o.initImage);
    if (o.refImages?.length) request.ref_images = await Promise.all(o.refImages.map(pngDataUrl));
    return request;
}

let cancelled = false;

async function handle(msg) {
    switch (msg.type) {
        case "load": {
            const source = msg.sources.model;
            if (source.startsWith("desktop-install:")) {
                const installed = await window.sdInstall(installSpec(installable[source.slice("desktop-install:".length)]));
                if (installed.error) throw new Error(installed.error);
            }
            const { ok, seconds, error } = await window.sdLoad(source.replace(/^desktop(-install)?:/, ""));
            if (error) throw new Error(error);
            return { ok, seconds };
        }
        case "generate": {
            cancelled = false;
            const r = await window.sdGenerate(await imgGenRequest(msg.options));
            if (r.blocked) return { image: null, blocked: r.blocked, seconds: r.seconds };
            // Like the worker, a cancelled generation is no image rather than an error.
            if (r.error && cancelled) return { image: null, seconds: r.seconds };
            if (r.error) throw new Error(r.error);
            // Already watermarked and signed by the host; the page saves the file as it is.
            const png = await (await fetch(`data:image/png;base64,${r.png}`)).blob();
            return { image: { width: r.width, height: r.height, png, file: r.file || undefined }, seed: r.seed, seconds: r.seconds };
        }
        default:
            throw new Error(`unknown message type: ${msg.type}`);
    }
}

// Saves through the system Save dialog where the host has one. Returns false to fall back to a
// download.
export async function hostSave(blob, name) {
    if (!window.sdSaveFile || blob.size > 256 * 2 ** 20) {
        return false;
    }
    const dataUrl = await new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.readAsDataURL(blob);
    });
    await window.sdSaveFile(name, dataUrl.slice(dataUrl.indexOf(",") + 1));
    return true;
}

const parentOf = (path) => path.slice(0, Math.max(path.lastIndexOf("\\"), path.lastIndexOf("/")));
const samePath = (a, b) => a.toLowerCase() === b.toLowerCase();

// The gallery folder holds the lasting copy of every image the host generates; the page's
// gallery is its index with thumbnails and settings. PNGs put into the folder from outside show
// up, and entries whose file was deleted there go away. Returns whether anything changed.
export async function hostSyncGallery(gallery, paramsOf) {
    const { galleryDir } = await window.sdInfo();
    const files = await window.sdGalleryFiles();
    const onDisk = new Set(files.map((f) => f.path.toLowerCase()));
    const items = await gallery.listImages();
    const known = new Set(items.flatMap((item) => (item.file ? [item.file.toLowerCase()] : [])));
    let changed = false;
    for (const item of items) {
        if (item.file && samePath(parentOf(item.file), galleryDir) && !onDisk.has(item.file.toLowerCase())) {
            await gallery.deleteImage(item.id);
            changed = true;
        }
    }
    for (const { path, created } of files) {
        if (known.has(path.toLowerCase())) continue;
        const data = await window.sdReadGalleryFile(path);
        if (!data) continue;
        try {
            const blob = await (await fetch(`data:image/png;base64,${data}`)).blob();
            await gallery.addImage(blob, (await paramsOf(blob)) ?? {}, created, { file: path });
            changed = true;
        } catch {}
    }
    return changed;
}

// Moves the gallery files of deleted entries to the Recycle Bin.
export const hostTrash = (files) => window.sdTrashGalleryFiles(files.filter(Boolean));

export function hostWorker() {
    const worker = { onmessage: null, onerror: null };
    const emit = (data) => worker.onmessage?.({ data });
    // The host calls this with engine log lines and progress.
    window.brulionEvent = emit;
    worker.postMessage = (msg) => {
        if (msg.type === "cancel") {
            cancelled = true;
            window.sdCancel();
            return;
        }
        handle(msg).then((result) => emit({ type: "result", id: msg.id, result }),
                         (e) => emit({ type: "result", id: msg.id, error: String(e?.message ?? e) }));
    };
    return worker;
}
