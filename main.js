import { HOST, hostChooseLora, hostInfo, hostPresets, hostRefreshInfo, hostSave, hostSyncGallery, hostTrash, hostWorker } from "./host.js";
import { deviceInfo, disableTelemetry, holdTelemetry, initTelemetry, redactError, setPrompts, sourceSummary, takePhases, telemetryChoiceMade, track, trackFailure, trackLog } from "./telemetry.js";
import { allLanguages, applyTranslations, formatNumber, getLang, languageOffer, PAGE_LANG, pick, saveLang, savedLang, setLang, setVariant, t, textHash, tp } from "./i18n.js";
import { CATALOG } from "./catalog.js";
import { CHANGELOG } from "./changelog.js";
import { SITE } from "./config.js";
import { cacheName, deleteCachedModel, listCachedModels, modelDir } from "./storage.js";
import { fromStored, groupSeeds, groupsOf, makeJobs, neededFiles, nextWaiting, ownedBy, ownerLock, ownersOf, toStored } from "./queue.js";
import { detectPhone } from "./device.js";
import { consentPage, waitlistBody, waitlistOutcome } from "./waitlist.js";
import * as queueStore from "./queue-store.js";
import * as gallery from "./gallery.js";
import { aiXmp, detectWatermark, readContentCredentials, signContentCredentials, watermark } from "./provenance.js";
import { imageAllowed, promptAllowed } from "./safety.js";
import { initComposer, renderComposer, showNegative } from "./composer.js";
import { BENCH_PRESET, BENCH_REFERENCE_SECONDS, BENCH_ROWS, BENCH_SOURCE, loadHistory, median, renderMobileTable, renderTable, saveResult as saveBenchResult } from "./benchmarks.js";
import { benchRow, desktopFunnel } from "./funnel.js";

const $ = (id) => document.getElementById(id);

const LOG_CLASSES = ["debug", "verbose", "info", "warn", "error"];

const COMPONENTS = [
    { key: "model", placeholder: "models/sd_turbo-f16-q8_0.gguf" },
    { key: "diffusionModel", placeholder: "models/z_image_turbo-Q4_K.gguf" },
    { key: "uncondDiffusionModel", placeholder: "" },
    { key: "llm", placeholder: "models/Qwen3-4B-Instruct-2507-Q4_K_M.gguf" },
    { key: "llmVision", placeholder: "" },
    { key: "tokenizer", placeholder: "" },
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

// Hugging Face serves model files with CORS headers, so the page can download them directly. Each
// platform offers the catalog's models tested on it.
const PRESETS = {
    ...Object.fromEntries(Object.entries(CATALOG).filter(([, model]) => model.platforms.includes("web"))),
    custom: {
        get name() { return t("model.customName"); },
        get note() { return t("model.customNote"); },
        urls: {}, load: {}, gen: {},
    },
};

// Every catalogue file's SHA-256 by its URL. The worker checks a download against it, also when
// a custom model uses a catalogue URL.
const FILE_SHA256 = new Map(Object.values(PRESETS).flatMap((preset) =>
    [...Object.values(preset.urls ?? {}), ...(preset.loras ?? []).map(({ url }) => url)]
        .map((url) => [url, preset.files?.[decodeURIComponent(url.slice(url.lastIndexOf("/") + 1))]?.[1]])
        .filter(([, sha256]) => sha256)));
const sha256Of = (sources) => Object.fromEntries(sources.filter((source) => FILE_SHA256.has(source))
    .map((url) => [url, FILE_SHA256.get(url)]));

// The desktop app offers the model folders next to it instead of downloads.
if (HOST) {
    for (const key of Object.keys(PRESETS)) delete PRESETS[key];
    Object.assign(PRESETS, hostPresets(CATALOG));
    setVariant("desktop");
    disableTelemetry();
}
const DEFAULT_PRESET = HOST ? (PRESETS[hostInfo.last] ? hostInfo.last : Object.keys(PRESETS)[0] ?? "") : "sd-turbo";

const presetName = (key) => pick(PRESETS[key]?.name) ?? key;

function presetSeconds(key) {
    return benchRow(BENCH_ROWS, key);
}

// ---------- phones (web only): recommend the app before anything downloads ----------

// "android", "iphone" or null (a computer or a tablet: the normal page).
const PHONE = HOST ? null : detectPhone({
    userAgentData: navigator.userAgentData, userAgent: navigator.userAgent, maxTouchPoints: navigator.maxTouchPoints ?? 0,
    screen: { width: screen.width, height: screen.height }, coarsePointer: matchMedia("(pointer: coarse)").matches,
});
const PHONE_KEY = "sd-web.phoneNotice";
const stored = (storage) => {
    try {
        return storage.getItem(PHONE_KEY);
    } catch {
        return null;
    }
};
// "Don't show again" is kept on the device; "Run in the browser anyway" for this tab's visit.
let phoneAnswered = !PHONE || stored(localStorage) === "hidden" || stored(sessionStorage) === "run";
let phoneQuestion = null;

// Resolves true once the page may download and run models here; the notice asks first on a phone,
// before any download. Closing it without an answer, or leaving for the app, asks again next time.
function phoneNoticeAnswered() {
    if (phoneAnswered) return Promise.resolve(true);
    phoneQuestion ??= new Promise((resolve) => {
        const dialog = $("phoneNotice");
        renderPhoneNotice();
        $("phoneDontShow").checked = false;
        dialog.returnValue = "";
        dialog.showModal();
        dialog.addEventListener("close", () => {
            const remember = $("phoneDontShow").checked;
            try {
                if (remember) localStorage.setItem(PHONE_KEY, "hidden");
                if (dialog.returnValue === "run") sessionStorage.setItem(PHONE_KEY, "run");
            } catch {}
            phoneAnswered = remember || dialog.returnValue === "run";
            phoneQuestion = null;
            resolve(phoneAnswered);
        }, { once: true });
    });
    return phoneQuestion;
}

function renderPhoneNotice() {
    if (!PHONE) return;
    $("phoneAndroid").hidden = PHONE !== "android";
    $("phoneIphone").hidden = PHONE !== "iphone";
    $("phoneAndroidSoon").hidden = !!SITE.playUrl;
    const app = $("phoneAppLink");
    app.hidden = PHONE !== "android";
    app.textContent = t(SITE.playUrl ? "phone.androidPlay" : "phone.androidLink");
    app.href = SITE.playUrl || "#apps";
    app.target = SITE.playUrl ? "_blank" : "";
    app.rel = SITE.playUrl ? "noopener" : "";
    $("phoneComputer").textContent = t("phone.computer", { site: location.host || "Brulion" });
    // The waiting list needs both addresses; until then the vote stands in for it.
    $("waitlist").hidden = !WAITLIST_ON;
    $("phoneVoteBox").hidden = WAITLIST_ON;
}

$("phoneAppLink").onclick = () => $("phoneNotice").close("app");

// ---------- waiting lists (web only; the request and answers are documented in waitlist.js) ----------

const WAITLIST_ON = !HOST && !!(SITE.waitlistUrl && pick(SITE.privacyUrl));
// The consent record names this version; waitlist.js lists the text behind each one.
const WAITLIST_CONSENT_VERSION = textHash(allLanguages("waitlist.consent").join("\n"));

// Fills `slot` with a copy of the form. The phone notice is modal, so a toast would sit under it:
// every result shows in the form itself.
function setupWaitlist(slot, source, joinKey = "waitlist.join") {
    const box = $("waitlistTemplate").content.firstElementChild.cloneNode(true);
    const email = box.querySelector(".waitlist-email");
    const consent = box.querySelector(".waitlist-consent");
    const trap = box.querySelector(".waitlist-trap input");
    const join = box.querySelector(".waitlist-join");
    const status = box.querySelector(".waitlist-status");
    const undo = box.querySelector(".waitlist-undo");
    join.dataset.i18n = joinKey;
    box.querySelector(".waitlist-privacy").href = pick(SITE.privacyUrl);
    applyTranslations(box);
    slot.replaceChildren(box);
    email.oninput = () => email.setCustomValidity("");
    consent.onchange = () => consent.setCustomValidity("");
    // In the phone notice's form, Enter would close the notice instead.
    email.onkeydown = (e) => {
        if (e.key === "Enter") {
            e.preventDefault();
            join.click();
        }
    };
    join.onclick = async () => {
        email.setCustomValidity("");
        if (!email.value.trim() || !email.checkValidity()) {
            email.setCustomValidity(t("waitlist.badEmail"));
            email.reportValidity();
            return;
        }
        if (!consent.checked) {
            consent.setCustomValidity(t("waitlist.consentNeeded"));
            consent.reportValidity();
            return;
        }
        join.disabled = true;
        status.textContent = "";
        let outcome;
        try {
            const body = waitlistBody({ email: email.value, lang: getLang(), source, consentVersion: WAITLIST_CONSENT_VERSION,
                                        page: consentPage(location.pathname, location.hash), trap: trap.value });
            const response = await fetch(SITE.waitlistUrl, { method: "POST", body });
            outcome = waitlistOutcome(response.status, await response.json().catch(() => null), location.origin);
            if (!outcome.done) appendLog(3, `waiting list: HTTP ${response.status}`);
        } catch (e) {
            appendLog(3, `waiting list: ${e.message}`);
            outcome = waitlistOutcome(0, null, location.origin);
        }
        status.textContent = t(outcome.key);
        join.disabled = email.disabled = consent.disabled = outcome.done;
        if (outcome.done) email.value = "";
        undo.hidden = !outcome.remove;
        if (outcome.remove) undo.href = outcome.remove;
    };
}

// ---------- the desktop app's speed-up, under each new image (web only) ----------

let funnelShown = 0;
let funnel = null;

function showFunnel(preset) {
    if (PHONE) {
        funnel = PHONE === "android" ? { android: true } : null;
    } else {
        funnel = HOST ? null : desktopFunnel(BENCH_ROWS, preset, funnelShown++);
    }
    renderFunnel();
}

function renderFunnel() {
    $("funnel").hidden = !funnel;
    if (!funnel) return;
    if (funnel.android || funnel.androidModel) {
        $("funnelText").textContent = t(funnel.androidModel ? "funnel.androidModel" : "funnel.android");
        $("funnelLink").textContent = t(SITE.playUrl ? "phone.androidPlay" : "phone.androidLink");
        $("funnelLink").href = SITE.playUrl || "#apps";
        $("funnelLink").target = SITE.playUrl ? "_blank" : "";
        $("funnelLink").rel = SITE.playUrl ? "noopener" : "";
        $("funnelNote").textContent = "";
        return;
    }
    $("funnelLink").textContent = t("funnel.link");
    $("funnelLink").target = "";
    $("funnelLink").rel = "";
    const { figures, backend } = funnel;
    $("funnelText").textContent = t(backend === "cuda" ? "funnel.cuda" : "funnel.vulkan",
                                    { n: formatNumber(figures[backend], { minimumFractionDigits: 1, maximumFractionDigits: 1 }) });
    $("funnelLink").href = SITE.landingUrl || "#apps";
    const date = new Date(`${BENCH_SOURCE.date}T12:00:00`).toLocaleDateString(getLang(), { year: "numeric", month: "long", day: "numeric" });
    $("funnelNote").textContent = BENCH_SOURCE.gpu ? t("funnel.note", { date, gpu: BENCH_SOURCE.gpu }) : t("funnel.noteNoGpu", { date });
}

function renderPresetOptions() {
    const current = $("preset").value || DEFAULT_PRESET;
    $("preset").replaceChildren();
    for (const [key, preset] of Object.entries(PRESETS)) {
        const label = preset.gb ? `${pick(preset.name)} — ${formatNumber(preset.gb)} GB` : pick(preset.name);
        $("preset").append(new Option(label, key));
    }
    $("preset").value = current;
}

let cachedNames = new Set();
const GB = 1e9;
// A number with exactly `digits` decimals, as the page's language writes it ("0,58" in Polish).
const fixed = (value, digits) => formatNumber(value, { minimumFractionDigits: digits, maximumFractionDigits: digits });
// A size with its unit: MB below 0.1 GB, where one decimal of a GB would read 0.0.
const formatSize = (bytes) => bytes < GB / 10 ? `${formatNumber(Math.max(1, Math.round(bytes / 1e6)))} MB`
    : `${formatNumber(bytes / GB, { maximumFractionDigits: 1, minimumFractionDigits: bytes < 10 * GB ? 1 : 0 })} GB`;
// The files a preset downloads, by their cache name.
const presetFiles = (preset) => [...Object.values(preset.urls), ...(preset.loras ?? []).map((lora) => lora.url)]
    .filter((url) => !/^desktop/.test(url)).map(cacheName);
const sourceName = (source) => (typeof source === "string" ? cacheName(source) : source.name);
const sizeOf = new Map();
// Files the worker holds open, which OPFS refuses to delete: the loaded model's, and the LoRAs of
// the last generation (the worker releases those when the next model loads).
let modelFiles = new Set();
let loraFiles = new Set();
let loadedPreset = "";

async function refreshCached() {
    const files = await listCachedModels();
    cachedNames = new Set(files.map((f) => f.name));
    sizeOf.clear();
    for (const { name, size } of files) sizeOf.set(name, size);
    renderPresetMeta();
    if (currentView === "models") renderModelsView();
}

function renderPresetMeta() {
    const key = $("preset").value;
    const preset = PRESETS[key];
    $("presetNote").textContent = pick(preset.note) ?? "";
    $("presetVram").hidden = !preset.vramGb;
    $("presetVram").textContent = preset.vramGb ? t("models.vram", { gb: formatNumber(preset.vramGb) }) : "";
    $("presetSize").hidden = !preset.gb;
    $("presetSize").textContent = preset.gb ? t("model.size", { gb: formatNumber(preset.gb) }) : "";
    const speed = speedText(key);
    $("presetSpeed").hidden = !speed;
    $("presetSpeed").textContent = speed;
    const urls = Object.values(preset.urls);
    $("presetCached").hidden = urls.length === 0 || !urls.every((url) => cachedNames.has(cacheName(url)));
    $("customFiles").open ||= key === "custom";
    $("modelLicense").hidden = !preset.hasLicense;
    renderModelState();
    renderPresetList();
}

function applyPreset(name) {
    const preset = PRESETS[name];
    for (const { key } of COMPONENTS) {
        $(key).value = "";
        $(`${key}Url`).value = preset.urls[key] ?? "";
    }
    $("scheduler").value = "";
    $("sigmas").value = "";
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
        // Sizes are rounded to multiples of 64, so 16:9 at 512² is 704 × 384: within 5 % counts.
        button.setAttribute("aria-pressed", String(Math.abs(Math.log((w / h) / ratio)) < 0.05));
    }
    renderComposer();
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
$("randomSeedBtn").onclick = () => {
    $("seed").value = randomSeed();
    renderComposer();
};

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
    } else {
        $("inputImage").value = "";
    }
    renderComposer();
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

const pathName = (path) => path.slice(Math.max(path.lastIndexOf("\\"), path.lastIndexOf("/")) + 1);

// The desktop app passes the path of a file on disk; the browser reads a picked file or a URL.
function addLora(url = "", multiplier = 1, path = "") {
    const row = document.createElement("div");
    row.className = "lora";
    row.innerHTML = (hostChooseLora
        ? `<button type="button" class="secondary source"><span>${t("lora.choose")}</span></button>`
        : `<label class="source"><span>${t("lora.file")}</span><input type="file"></label>` +
          `<input class="url" type="text" placeholder="${t("model.orUrl")}">`) +
        `<input class="multiplier" type="number" step="0.1" title="${t("lora.weight")}" aria-label="${t("lora.weight")}">` +
        `<button type="button" class="ghost remove">${t("lora.remove")}</button>`;
    const setPath = (chosen) => {
        row.dataset.path = chosen;
        row.querySelector(".source span").textContent = pathName(chosen);
        row.querySelector(".source").title = chosen;
    };
    if (hostChooseLora) {
        row.querySelector(".source").onclick = async () => {
            const chosen = await hostChooseLora();
            if (chosen) setPath(chosen);
        };
        if (path) setPath(path);
    } else {
        row.querySelector(".url").value = url;
    }
    row.querySelector(".multiplier").value = multiplier;
    row.querySelector(".remove").onclick = () => {
        const next = row.nextElementSibling ?? row.previousElementSibling;
        row.remove();
        renderLoraCount();
        // The removed button had the focus; a keyboard user keeps their place in the popover.
        (next?.querySelector(".remove") ?? $("addLora")).focus();
    };
    $("loras").append(row);
    renderLoraCount();
}

function renderLoraCount() {
    $("loraCount").textContent = $("loras").children.length || "";
    renderComposer();
}

function loraSources() {
    return [...$("loras").children].flatMap((row) => {
        const source = hostChooseLora
            ? row.dataset.path
            : row.querySelector("input[type=file]").files[0] ?? row.querySelector(".url").value.trim();
        return source ? [{ source, multiplier: Number(row.querySelector(".multiplier").value) }] : [];
    });
}

$("addLora").onclick = () => addLora();
// A desktop host without a file picker has no way to pass a LoRA.
if (HOST && !hostChooseLora) $("chipLora").hidden = true;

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
// Where the step rate counts from: a lazy load in the middle of sampling restarts it.
let samplingFrom = { time: 0, step: 0 };
// The stage a lazy load interrupted: the engine loads weights inside a stage (the diffusion model
// at sampling's first event, the VAE in its decode) and doesn't send that stage again afterwards.
let resumeStage = null;
const STAGE_STATUS = { loading: "status.loadingModel", preparing: "status.preparing", vae_encode: "status.encoding",
                       vae_decode: "status.decoding" };

// A stage's bar and, while generating, its status. Weights load whenever a part of the model is
// first needed, also during sampling, and every such load shows "Loading the model…" with its
// share of the tensors.
function showStage(msg) {
    // A stage without a count shows a moving bar, not one stuck at 0.
    if (msg.total > 0) {
        $("progress").max = msg.total;
        $("progress").value = msg.completed;
    } else {
        $("progress").removeAttribute("value");
    }
    if (phase !== "generate") return;
    if (msg.stage === "sampling" && msg.total > 0) {
        if (msg.completed === 0) samplingFrom = { time: performance.now(), step: 0 };
        const steps = msg.completed - samplingFrom.step;
        const seconds = steps > 0 ? (performance.now() - samplingFrom.time) / 1000 / steps : 0;
        const rate = seconds > 0 && seconds < 1000 ? fixed(seconds, seconds < 10 ? 2 : 1) : "";
        setStatus(rate ? "status.stepRate" : "status.step", { step: msg.completed, steps: msg.total, rate });
    } else if (msg.stage === "loading" && msg.total > 0) {
        setStatus("status.loadingShare", { share: formatNumber(msg.completed / msg.total, { style: "percent" }) });
    } else {
        // A stage the page has no name for says "Working…" rather than keep the last status.
        setStatus(STAGE_STATUS[msg.stage] ?? "status.working");
    }
}
let batch = null;
let status = { key: "status.pickModel", vars: {} };
let benchLabel = null;
// Choosing a model only prepares it; its weights load with the first image, lazily, also
// mid-sampling, so only a finished first image proves them loaded: a cancelled or
// failed one leaves the dot neutral.
let weightsReady = false;
// The queue (queue.js): the waiting jobs and the running one, in order.
let jobs = [];
let currentJob = null;
let queueRestored = false;
const held = () => jobs.filter((job) => job.held);
// This tab's saved jobs carry its id; the lock tells other tabs it is still running them.
const TAB = crypto.randomUUID();
const tabLocked = navigator.locks
    ? new Promise((resolve) => navigator.locks.request(ownerLock(TAB), () => {
        resolve();
        return new Promise(() => {});
    }))
    : Promise.resolve();
let benchRunning = false;
let nextGroup = 1;
let lastJobId = 0;
const nextJobId = () => (lastJobId = Math.max(lastJobId + 1, Date.now() * 1000));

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
            setStatus("status.downloading", { name: msg.name, done: formatNumber(Math.round(msg.done / 1e6)),
                                              total: msg.total > 0 ? formatNumber(Math.round(msg.total / 1e6)) : "?" });
            break;
        // The web engine's stages. The desktop host still sends "progress" (sampling steps only).
        case "stage":
            showStage(msg);
            if (phase !== "generate") break;
            if (msg.stage !== "loading" && msg.stage !== "preparing") {
                resumeStage = msg;
            } else if (msg.stage === "loading" && msg.total > 0 && msg.completed >= msg.total && resumeStage) {
                if (resumeStage.stage === "sampling") samplingFrom = { time: performance.now(), step: resumeStage.completed };
                showStage(resumeStage);
            }
            break;
        case "progress":
            $("progress").max = msg.steps;
            $("progress").value = msg.step;
            if (phase === "generate") {
                const done = msg.step >= msg.steps;
                const rate = msg.time > 0 && msg.time < 1000 ? fixed(msg.time, msg.time < 10 ? 2 : 1) : "";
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
    $("generate").disabled = benchRunning || deviceLost;
    $("modelsBusy").hidden = !value;
    $("cancel").disabled = !value;
    $("runBench").disabled = value || deviceLost;
    // A stage without a count leaves the bar moving; idle, it stands still.
    if (!value && $("progress").matches(":indeterminate")) $("progress").value = 0;
    for (const button of document.querySelectorAll("#modelCards button[data-state]")) {
        button.disabled = value || deviceLost || button.dataset.state === "loaded";
    }
    for (const button of document.querySelectorAll("#modelCards button[data-action=delete], #cachedModels button")) {
        button.disabled = value || button.dataset.blocked === "1";
    }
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
            $("gpuChip").classList.add("ok");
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
let setupAutoOpened = false;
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
    // Once per page load: a language switch renders this again and must not reopen a closed panel.
    if (problems && !setupAutoOpened) {
        setupAutoOpened = true;
        if (!$("setupPanel").open) {
            setupOpenedByPage = true;
            $("setupPanel").open = true;
        }
    }
}

// The setup panel is a slim bar showing the GPU in use. It opens by itself only when the browser
// or GPU needs attention, and otherwise stays as the visitor last left it. The older
// sd-web.setupClosed key was also written when the page opened the panel, so it isn't read.
const SETUP_KEY = "sd-web.setupOpen";
let setupOpenedByPage = false;
try {
    $("setupPanel").open = localStorage.getItem(SETUP_KEY) === "1";
} catch {}
$("setupPanel").addEventListener("toggle", () => {
    if (setupOpenedByPage) {
        setupOpenedByPage = false;
        return;
    }
    try {
        localStorage.setItem(SETUP_KEY, $("setupPanel").open ? "1" : "0");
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
    $("modelState").textContent = !modelLoaded ? t("model.notLoaded")
        : t(weightsReady ? "model.loaded" : "model.ready", { name: loadedName });
    renderComposer();
}

function markWeightsReady() {
    if (weightsReady || !modelLoaded) return;
    weightsReady = true;
    renderModelState();
    if (currentView === "models") renderModelCards();
}

// The model chip names the model Generate will use; its dot is on when that model is loaded.
initComposer({
    modelInfo() {
        const current = modelLoaded && loadKeyOf(currentSources(), currentLoadOptions()) === loadedKey;
        return { name: current ? loadedName : presetName($("preset").value), loaded: current && weightsReady, ready: current };
    },
});

// The model licenses (CreativeML Open RAIL++-M, Stability AI Community License) require their
// use restrictions to be an enforceable part of the user's agreement, so the terms are accepted
// explicitly once per browser and the acceptance is kept with its time. The version is a hash of
// the terms in every language, so any change to them asks for acceptance again.
const TERMS_KEY = "sd-web.termsAccepted";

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
async function ensureLoaded(job = formSnapshot()) {
    if (!(await phoneNoticeAnswered())) {
        setStatus("status.phoneNotice");
        return false;
    }
    if (!(await ensureTermsAccepted())) {
        setStatus("status.termsNeeded");
        return false;
    }
    const sources = job.sources;
    const options = job.loadOptions;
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
    // A preset's sources are its public catalogue URLs; your own files or URLs are reduced to their kind.
    const custom = job.params.preset === "custom" || !PRESETS[job.params.preset];
    const sourceNames = Object.fromEntries(Object.entries(sources).map(([k, v]) => [k, custom ? sourceSummary(v) : v.name ?? v]));
    track("load_start", { preset: job.params.preset, sources: sourceNames, options });
    modelLoaded = false;
    weightsReady = false;
    try {
        const loras = HOST ? [] : job.loraSources.map(({ source }) => source);
        loraFiles = new Set();
        modelFiles = new Set();
        const { ok, seconds } = await call("load", { sources, options, loras, sha256: sha256Of([...Object.values(sources), ...loras]) });
        if (!HOST) modelFiles = new Set(Object.values(sources).map(sourceName));
        modelLoaded = ok;
        loadedKey = ok ? key : "";
        loadedName = job.params.presetName;
        loadedPreset = ok ? job.params.preset : "";
        setStatus(ok ? "status.ready" : "status.loadFailed", { s: fixed(seconds, 1) });
        (ok ? track : trackFailure)("load_end", { ok, seconds, phases: takePhases() });
    } catch (e) {
        if (cancelRequested) {
            setStatus("status.cancelled");
            track("load_end", { ok: false, cancelled: true });
        } else {
            setStatus("status.loadFailedMsg", { msg: e.message });
            trackFailure("load_end", { ok: false, error: redactError(e.message) });
        }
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
        // Jobs added while it loaded start now.
        pumpQueue();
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
        sigmas: $("sigmas").value.trim(),
        vaeTileSize: Number($("vaeTileSize").value),
        strength: Number($("strength").value),
        inputMode: inputImage ? $("inputMode").value : "",
        preset,
        presetName: loadedName || presetName(preset),
        loras: loraSources().map(({ source, multiplier }) => (hostChooseLora
            ? { name: pathName(source), path: source, multiplier }
            : { name: source.name ?? cacheName(source), url: typeof source === "string" ? source : undefined, multiplier })),
    };
}

// Everything a generation needs, read from the form when Generate is pressed.
function formSnapshot() {
    const params = generationParams();
    const sources = currentSources();
    const main = sources.model ?? sources.diffusionModel;
    return {
        params: { ...params, presetName: params.preset === "custom" && main ? sourceName(main) : presetName(params.preset) },
        sources,
        loadOptions: currentLoadOptions(),
        loraSources: loraSources(),
        input: params.inputMode ? inputBlob : null,
    };
}

// Runs one generation and returns { image, seconds, options } or null. A job brings its own LoRAs
// and input image; without one they come from the form (the benchmark).
async function runGeneration(params, { telemetry = true, job = null } = {}) {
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
        sigmas: params.sigmas ?? "",
        vaeTileSize: params.vaeTileSize,
        strength: params.strength,
        extraSampleArgs: preset.extraSampleArgs ?? "",
        loras: job ? job.loraSources : loraSources(),
    };
    const input = params.inputMode ? (job ? job.input : inputBlob) : null;
    if (input) {
        // Each job decodes its own picture, so the one in the form can change meanwhile.
        const bitmap = await createImageBitmap(input);
        try {
            if (params.inputMode === "init") {
                options.initImage = imagePixels(bitmap, options.width, options.height, true);
            } else if (params.inputMode === "ref") {
                options.refImages = [imagePixels(bitmap, options.width, options.height, false)];
            }
        } finally {
            bitmap.close();
        }
    }
    phase = "generate";
    resumeStage = null;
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
    const started = performance.now();
    try {
        if (!HOST) loraFiles = new Set(loras.map(({ source }) => sourceName(source)));
        const { image, seconds, blocked } = await call("generate", { options, sha256: sha256Of(loras.map(({ source }) => source)) });
        if (blocked) {
            // An image blocked after it was made still loaded the weights; a blocked prompt didn't run.
            if (blocked !== "prompt") markWeightsReady();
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
            markWeightsReady();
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
        markWeightsReady();
        return { image, seconds, input };
    } catch (e) {
        // Engines built before the LTO exception fix end a cancelled generation by throwing.
        if (cancelRequested) {
            setStatus("status.cancelled");
            if (telemetry) track("generate_end", { ok: false, cancelled: true, seconds: (performance.now() - started) / 1000 });
            return null;
        }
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
    const shared = gallery.shareableParams(params);
    const png = await gallery.withPngText(await canvas.convertToBlob({ type: "image/png" }), {
        parameters: gallery.a1111Parameters(shared),
        "sd-web": JSON.stringify(shared),
        "XML:com.adobe.xmp": aiXmp({ model: shared.presetName, created, edited }),
    });
    return signContentCredentials(png, { model: shared.presetName, edited, input, tsaUrl: SITE.tsaUrl,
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
    return record;
}

// ---------- queue ----------

// The folder permission needs the click's user gesture, so it is asked when jobs are added or continued.
async function askFolderPermission() {
    if (!folderHandle) return;
    let granted = false;
    try {
        granted = await gallery.ensureFolderPermission(folderHandle);
    } catch {}
    if (!granted) {
        toast(t("toast.folderDenied"));
    }
}

// Generate adds "× N" jobs with every setting as it is now, while one may be running.
$("generate").onclick = async () => {
    if (benchRunning || deviceLost) return;
    if (!(await phoneNoticeAnswered())) {
        setStatus("status.phoneNotice");
        return;
    }
    if (PRESETS[$("preset").value]?.contentFilter && !promptAllowed($("prompt").value)) {
        setStatus("status.blockedPrompt"); // before queueing a multi-GB model for nothing
        return;
    }
    if (!(await ensureTermsAccepted())) {
        setStatus("status.termsNeeded");
        return;
    }
    await askFolderPermission();
    const snapshot = formSnapshot();
    if (!(snapshot.sources.model ?? snapshot.sources.diffusionModel)) {
        setStatus("status.pickFirst");
        return;
    }
    const seeds = groupSeeds($("count").value, { seed: Number($("seed").value), newSeedEach: $("randomSeed").checked, draw: randomSeed });
    if ($("randomSeed").checked) {
        $("seed").value = seeds[0];
        renderComposer();
    }
    addJobs(snapshot, seeds);
    if (matchMedia("(max-width: 900px)").matches) {
        $("frame").scrollIntoView({ behavior: "smooth", block: "center" });
    }
    pumpQueue();
};

// One job per seed, each a snapshot of `snapshot`; saved at once, so a reload brings them back.
function addJobs(snapshot, seeds, extra = {}) {
    const added = makeJobs(snapshot, seeds, { group: nextGroup++, nextId: nextJobId }).map((job) => ({ ...job, ...extra }));
    jobs.push(...added);
    tabLocked.then(() => queueStore.saveJobs(added.map((job) => ({ ...toStored(job), owner: TAB }))))
        .catch((e) => appendLog(3, `could not save the queue: ${e.message}`));
    renderQueue();
    return added;
}

// Runs the next job, then the one after. A failed or cancelled model load, a failed generation
// and a lost device hold the jobs waiting then (they would most likely fail the same way) until
// Continue; a cancelled or blocked image ends only its own job. Jobs added later run.
async function pumpQueue() {
    if (currentJob || running || benchRunning || deviceLost) return;
    const job = nextWaiting(jobs);
    if (!job) return;
    currentJob = job;
    cancelRequested = false;
    batch = job.count > 1 ? { i: job.index, n: job.count } : null;
    setRunning(true);
    renderQueue();
    let stop = false;
    let keep = false;
    let outcome = null;
    try {
        if (!(await phoneNoticeAnswered()) || !(await ensureTermsAccepted())) {
            // Not an answer yet, not a failure: the job waits, held, with the others.
            keep = true;
            stop = true;
            setStatus(phoneAnswered ? "status.termsNeeded" : "status.phoneNotice");
        } else if (!(await ensureLoaded(job))) {
            stop = true;
        } else if (cancelRequested) {
            setStatus("status.cancelled");
            outcome = { cancelled: true };
        } else {
            const result = await runGeneration(job.params, { job });
            if (result) {
                const seconds = +result.seconds.toFixed(2);
                const saved = await saveToGallery({ ...job.params, width: result.image.width, height: result.image.height, seconds },
                                                  result.image, result.input);
                if (saved) {
                    setStatus("status.done", { s: fixed(result.seconds, 1) });
                    showFunnel(job.params.preset);
                    outcome = { id: saved.id, seed: job.params.seed, width: result.image.width, height: result.image.height, seconds };
                } else {
                    stop = true;
                }
            } else {
                stop = !cancelRequested && !["status.blockedPrompt", "status.blockedImage"].includes(status.key);
                outcome = cancelRequested ? { cancelled: true }
                    : status.key === "status.blockedPrompt" ? { blocked: "prompt", reason: "the model's content filter refused the prompt" }
                    : status.key === "status.blockedImage" ? { blocked: "image", reason: "the model's content filter withheld the image" }
                    : null;
            }
        }
    } catch (e) {
        stop = true;
        setStatus("status.genFailedMsg", { msg: e.message });
    } finally {
        if (!keep) {
            jobs = jobs.filter((other) => other !== job);
            queueStore.deleteJob(job.id).catch(() => {});
            settleAgentJob(job, outcome ?? { error: $("status").textContent });
        }
        currentJob = null;
        batch = null;
        if ((stop || deviceLost) && jobs.length) {
            for (const other of jobs) {
                other.held = true;
                // The agent hears why; its jobs stay in the queue for the user to continue or clear.
                settleAgentJob(other, { held: true, reason: $("status").textContent });
            }
            queueRestored = false;
        }
        setRunning(false);
        renderStatus();
        renderQueue();
        pumpQueue();
    }
}

// The running job is cancelled, never removed under the engine.
function removeJobs(list) {
    const removed = list.filter((job) => job !== currentJob);
    jobs = jobs.filter((job) => !removed.includes(job));
    for (const job of removed) {
        queueStore.deleteJob(job.id).catch(() => {});
        settleAgentJob(job, { cancelled: true });
    }
    renderQueue();
}

function queueButton(text, label, onclick, className = "ghost") {
    const button = document.createElement("button");
    button.type = "button";
    button.className = className;
    button.textContent = text;
    button.setAttribute("aria-label", label);
    button.onclick = onclick;
    return button;
}

function renderGroup({ jobs: members }) {
    const first = members[0];
    const item = document.createElement("li");
    item.className = "queue-group";
    const head = document.createElement("div");
    head.className = "queue-head";
    const summary = document.createElement("span");
    summary.className = "queue-summary";
    const prompt = first.params.prompt.trim();
    summary.textContent = [prompt.length > 60 ? `${prompt.slice(0, 59)}…` : prompt || "—", first.params.presetName,
                           `${first.params.width} × ${first.params.height}`].join(" · ");
    summary.title = prompt;
    head.append(summary);
    const waiting = members.filter((job) => job !== currentJob);
    if (waiting.length > 1) {
        head.append(queueButton(t("queue.removeAll"), `${t("queue.removeAll")}: ${summary.textContent}`, () => removeJobs(waiting)));
    }
    const list = document.createElement("ul");
    list.className = "queue-jobs";
    // One small chip per image, so a group of 16 stays a few lines; the buttons name the image in full.
    list.append(...members.map((job) => {
        const row = document.createElement("li");
        const runningNow = job === currentJob;
        row.className = runningNow ? "running" : "";
        const label = document.createElement("span");
        label.textContent = [t("chip.seed", { n: job.params.seed }), runningNow ? t("queue.running") : ""].filter(Boolean).join(" · ");
        const full = [job.count > 1 ? t("status.batch", { i: job.index, n: job.count }) : "", t("chip.seed", { n: job.params.seed }),
                      t(runningNow ? "queue.running" : job.held ? "queue.held" : "queue.waiting"), job.agent ? t("queue.byAgent") : ""]
            .filter(Boolean).join(" · ");
        if (job.held) row.classList.add("held");
        if (job.agent) row.classList.add("agent");
        row.title = full;
        row.append(label, runningNow
            ? queueButton(t("gen.cancel"), `${t("gen.cancel")}: ${full}`, () => $("cancel").click(), "ghost")
            : queueButton("×", `${t("queue.remove")}: ${full}`, () => removeJobs([job]), "ghost remove"));
        return row;
    }));
    item.append(head, list);
    return item;
}

function renderQueue() {
    renderAgentBar();
    const label = $("generate").querySelector("[data-i18n]");
    label.dataset.i18n = currentJob || jobs.length ? "gen.addToQueue" : "gen.generate";
    label.textContent = t(label.dataset.i18n);
    $("queue").hidden = !jobs.length;
    $("queuePaused").hidden = !held().length;
    if (held().length) {
        $("queuePausedText").textContent = tp(queueRestored ? "queue.restored" : "queue.stopped", held().length);
    }
    $("queueList").replaceChildren(...groupsOf(jobs).map(renderGroup));
    if (currentView === "models") renderModelCards();
}

$("queueContinue").onclick = async () => {
    if (deviceLost) {
        setStatus("status.deviceLost");
        return;
    }
    if (!(await phoneNoticeAnswered())) {
        setStatus("status.phoneNotice");
        return;
    }
    await askFolderPermission();
    for (const job of jobs) job.held = false;
    renderQueue();
    pumpQueue();
};
$("queueClear").onclick = () => removeJobs(held());

// ---------- AI agents (WebMCP, web only): the page's side of webmcp.js ----------

// An agent's generate call waits on its jobs: job id → resolve(outcome).
const agentWaiters = new Map();

function settleAgentJob(job, outcome) {
    const resolve = agentWaiters.get(job.id);
    if (!resolve) return;
    agentWaiters.delete(job.id);
    resolve(outcome);
}

// While an agent's images wait or run the user sees it and can cancel them.
function renderAgentBar() {
    const active = jobs.filter((job) => job.agent && !job.held);
    $("agentBar").hidden = !active.length;
    if (active.length) $("agentBarText").textContent = tp("agent.working", active.length);
}

$("agentCancel").onclick = () => {
    if (currentJob?.agent && running) {
        cancelRequested = true;
        worker.postMessage({ type: "cancel" });
    }
    removeJobs(jobs.filter((job) => job.agent && !job.held));
};

function termsAcceptedNow() {
    try {
        termsAccepted ||= JSON.parse(localStorage.getItem(TERMS_KEY))?.version === TERMS_VERSION;
    } catch {}
    return HOST || termsAccepted;
}

function agentSettings() {
    return { model: $("preset").value, negativePrompt: $("negativePrompt").value, width: Number($("width").value),
             height: Number($("height").value), steps: Number($("steps").value), cfg: Number($("cfg").value), seed: Number($("seed").value),
             randomSeed: $("randomSeed").checked, count: Number($("count").value) || 1 };
}

const blobAsDataUrl = (blob) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
});

// What the tools may do: the same as the form and the gallery view, nothing that deletes.
const agentPage = {
    models() {
        return Object.entries(PRESETS).filter(([key, preset]) => key !== "custom" && Object.keys(preset.urls ?? {}).length)
            .map(([id, preset]) => ({
                id, name: pick(preset.name), note: pick(preset.note) ?? "", downloadGb: preset.gb ?? null, gpuMemoryGb: preset.vramGb ?? null,
                defaults: { width: preset.gen?.width, height: preset.gen?.height, steps: preset.gen?.steps, cfg: preset.gen?.cfg },
                inputImage: preset.gen?.inputMode || null, contentFilter: !!preset.contentFilter,
                state: presetState(id), chosen: $("preset").value === id,
            }));
    },
    chooseModel(id) {
        choosePreset(id);
        renderComposer();
        toast(t("agent.chose", { name: presetName(id) }));
        return { model: id, settings: agentSettings() };
    },
    setSettings(values) {
        for (const [key, value] of Object.entries(values)) {
            const field = $(key);
            if (key === "randomSeed") {
                field.checked = value;
                field.dispatchEvent(new Event("change"));
            } else {
                field.value = String(value);
                field.dispatchEvent(new Event("input"));
            }
        }
        renderComposer();
        toast(t("agent.settings"));
        return agentSettings();
    },
    // Through the queue, with the user's own rules: terms, the phone notice, the content filter,
    // marking and the gallery. Waits for the images and returns their gallery ids.
    async generate({ prompt, negativePrompt, width, height, steps, cfg, seed, count, strength, inputImage }) {
        if (deviceLost) return { error: "The graphics device was lost; the user has to reload the page." };
        if (benchRunning) return { error: "The benchmark is running; try again when it has finished." };
        if (!phoneAnswered) {
            phoneNoticeAnswered();
            return { error: "This is a phone: the user has to choose \"Run in the browser anyway\" in the page first. The page is asking now." };
        }
        if (!termsAcceptedNow()) {
            ensureTermsAccepted();
            return { error: "The user has to accept the terms of use in the page first. The page is asking now; try again after that." };
        }
        const snapshot = formSnapshot();
        if (!(snapshot.sources.model ?? snapshot.sources.diffusionModel)) return { error: "No model is chosen: use choose_model first." };
        const preset = PRESETS[snapshot.params.preset];
        if (preset?.contentFilter && !promptAllowed(prompt)) {
            return { blocked: "prompt", reason: "the model's content filter refused the prompt" };
        }
        const params = { ...snapshot.params, prompt };
        for (const [key, value] of Object.entries({ negativePrompt, width, height, steps, cfg, strength })) {
            if (value !== undefined) params[key] = value;
        }
        if (inputImage) {
            if (!preset?.gen?.inputMode) return { error: `${presetName(snapshot.params.preset)} takes no input image.` };
            try {
                (await createImageBitmap(inputImage)).close();
            } catch {
                return { error: "inputImage could not be decoded as an image." };
            }
            params.inputMode = preset.gen.inputMode;
        } else {
            params.inputMode = "";
        }
        const seeds = groupSeeds(count, { seed: seed ?? Number($("seed").value), newSeedEach: seed === undefined && $("randomSeed").checked,
                                          draw: randomSeed });
        const added = addJobs({ ...snapshot, params, input: inputImage }, seeds, { agent: true });
        const outcomes = added.map((job) => new Promise((resolve) => agentWaiters.set(job.id, resolve)));
        pumpQueue();
        return { images: await Promise.all(outcomes) };
    },
    async readGallery({ limit, offset, withImages }) {
        const all = await gallery.listImages();
        const records = all.slice(offset, offset + limit);
        const images = [];
        for (const record of records) {
            const p = record.params ?? {};
            const item = { id: record.id, created: new Date(record.created).toISOString(), prompt: p.prompt ?? "", negativePrompt: p.negativePrompt ?? "",
                           model: p.presetName ?? "", width: record.width, height: record.height, steps: p.steps, cfg: p.cfg, seed: p.seed,
                           seconds: p.seconds };
            if (withImages) {
                // As with Download: an older image is marked first, and one that can't be is not handed out.
                const stored = await gallery.getImage(record.id);
                const marked = stored && (await exportableRecord(stored));
                item.image = marked ? await blobAsDataUrl(marked.blob) : null;
            }
            images.push(item);
        }
        toast(tp("agent.readGallery", images.length));
        return { total: all.length, images };
    },
};

// Jobs saved by a tab that closed or crashed come back held, with Continue and Clear; those of
// another tab still open stay with it.
async function restoreQueue() {
    let records = [];
    try {
        await tabLocked;
        records = await queueStore.loadJobs();
    } catch (e) {
        appendLog(3, `could not read the saved queue: ${e.message}`);
        return;
    }
    await Promise.all(ownersOf(records).map(adoptJobsOf));
}

// A page that reloads or navigates away releases its lock a moment after the new page starts, so
// an owner's lock is waited for briefly; holding it, this tab takes that owner's jobs, so no other
// tab takes them too. A tab still open after the wait keeps its jobs.
const OWNER_RELEASE_MS = 5000;

async function adoptJobsOf(owner) {
    const take = async () => {
        const left = ownedBy(await queueStore.loadJobs(), owner);
        await queueStore.saveJobs(left.map((record) => ({ ...record, owner: TAB })));
        return left;
    };
    let records;
    try {
        records = navigator.locks
            ? await navigator.locks.request(ownerLock(owner), { signal: AbortSignal.timeout(OWNER_RELEASE_MS) }, take)
            : await take();
    } catch (e) {
        if (e.name !== "TimeoutError") appendLog(3, `could not restore the saved queue: ${e.message}`);
        return;
    }
    await addRestoredJobs(records);
}

// A picked file is found again in the page's model storage; a job whose file is gone is dropped.
async function addRestoredJobs(records) {
    if (!records.length) return;
    const names = new Set(records.flatMap((record) => [...Object.values(record.sources), ...record.loraSources.map(({ source }) => source)])
        .filter((source) => typeof source !== "string").map((source) => source.file));
    const files = new Map();
    for (const name of names) {
        try {
            files.set(name, await (await (await modelDir()).getFileHandle(name)).getFile());
        } catch {}
    }
    let dropped = 0;
    const restored = [];
    for (const record of records) {
        const { job } = fromStored(record, (name) => files.get(name) ?? null);
        if (job) {
            restored.push({ ...job, held: true });
        } else {
            dropped++;
            queueStore.deleteJob(record.id).catch(() => {});
        }
    }
    lastJobId = Math.max(lastJobId, ...records.map((record) => record.id));
    nextGroup = Math.max(nextGroup, ...restored.map((job) => job.group + 1));
    if (restored.length) {
        jobs = [...restored, ...jobs];
        queueRestored = true;
    }
    if (dropped) toast(tp("queue.filesGone", dropped));
    renderQueue();
}

$("cancel").onclick = () => {
    if (running) {
        cancelRequested = true;
        worker.postMessage({ type: "cancel" });
    }
};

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
const SCHEDULERS = ["", "discrete", "karras", "exponential", "sgm_uniform", "simple", "logit_normal"];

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
    set("sigmas", p.sigmas ?? "");
    set("vaeTileSize", p.vaeTileSize);
    set("strength", p.strength);
    if (p.inputMode) set("inputMode", p.inputMode);
    if (p.loras?.length && p.loras.every((l) => (hostChooseLora ? l.path : l.url))) {
        $("loras").replaceChildren();
        for (const { url, path, multiplier } of p.loras) addLora(url, multiplier, path);
    }
    if (p.seed !== undefined) $("randomSeed").checked = false;
    if (p.negativePrompt) showNegative(true);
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
    const size = fixed(galleryItems.reduce((n, item) => n + (item.bytes ?? 0), 0) / 1e6, 1);
    const info = query ? tp("gallery.infoFiltered", galleryItems.length, { shown: formatNumber(filteredItems.length) })
                       : tp("gallery.info", galleryItems.length, { size });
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
        toast(tp("toast.exportSkipped", skipped));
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
    toast(tp("toast.imported", n));
}

$("importImages").onchange = async () => {
    await importFiles([...$("importImages").files]);
    $("importImages").value = "";
};

$("clearGallery").onclick = async () => {
    if (await confirmDialog(tp("confirm.clearGallery", galleryItems.length), t("common.delete"))) {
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
        ["meta.cfg", Number.isFinite(p.cfg) ? formatNumber(p.cfg) : p.cfg],
        ["meta.seed", p.seed],
        ["meta.sampler", p.sampleMethod],
        ["meta.scheduler", p.scheduler],
        ["meta.negative", p.negativePrompt],
        ["meta.input", p.inputMode === "init" ? `${t("input.init")} (${formatNumber(p.strength)})` : p.inputMode === "ref" ? t("input.ref") : ""],
        ["meta.loras", (p.loras ?? []).map((l) => `${l.name} ×${formatNumber(l.multiplier)}`).join(", ")],
        ["meta.time", p.seconds ? `${formatNumber(p.seconds)} s` : ""],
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
    renderMobileTable($("benchMobileTable"));
    $("benchHistory").replaceChildren(...(history.length ? history : [null]).map((run) => {
        const line = document.createElement("div");
        line.textContent = run
            ? `${new Date(run.date).toLocaleString(getLang())} · ${fixed(run.seconds, 2)} s · ${run.gpu || "?"}`
            : t("bench.noHistory");
        return line;
    }));
    const last = history[0];
    $("benchResult").hidden = !last;
    if (last) {
        const x = fixed(BENCH_REFERENCE_SECONDS / last.seconds, 2);
        $("benchResult").innerHTML = `<div class="help">${t("bench.result")}</div>` +
            `<div class="big">${fixed(last.seconds, 2)} <small>${t("bench.perImage")}</small></div>` +
            `<div class="help">${t("bench.compare", { x, ref: formatNumber(BENCH_REFERENCE_SECONDS) })}</div>`;
    }
}

$("runBench").onclick = async () => {
    if (running || jobs.some((job) => !job.held)) {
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
    benchRunning = true;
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
            setStatus("bench.done", { s: fixed(seconds, 2) });
            renderBench();
        }
    } finally {
        benchLabel = null;
        $("prompt").value = saved.prompt;
        $("negativePrompt").value = saved.negativePrompt;
        benchRunning = false;
        setRunning(false);
        pumpQueue();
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
    for (const [id, url] of [["railDiscord", SITE.discordUrl], ["railGithub", SITE.githubUrl], ["androidPlayBtn", SITE.playUrl]]) {
        const el = $(id);
        if (!el) continue;
        if (url) el.href = url;
        el.hidden = !url;
    }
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
        $("storageUsage").textContent = t("help.storageUsage", { used: formatNumber(usage / GB, { maximumFractionDigits: 1 }),
                                                               quota: formatNumber(quota / GB, { maximumFractionDigits: 0 }) });
        $("storageFill").style.width = quota ? `${Math.min(100, (100 * usage) / quota)}%` : "0";
    } catch {}
    $("persistState").textContent = persisted ? t("gallery.persisted") : t("gallery.notPersisted");
    // Files no preset downloads: the user's own models, and models no longer offered.
    const owned = new Set(Object.values(PRESETS).flatMap(presetFiles));
    const files = (await listCachedModels()).filter(({ name }) => !owned.has(name));
    $("otherFilesCard").hidden = !files.length;
    $("cachedModels").replaceChildren(...files.map(({ name, size }) => {
        const row = document.createElement("div");
        row.className = "cached-row";
        const label = document.createElement("span");
        label.textContent = `${name} · ${formatSize(size)}`;
        label.title = name;
        const button = document.createElement("button");
        button.type = "button";
        button.className = "ghost danger";
        button.textContent = t("common.delete");
        button.dataset.blocked = modelFiles.has(name) || loraFiles.has(name) || neededFiles(jobs, sourceName).has(name) ? "1" : "";
        button.disabled = running || button.dataset.blocked === "1";
        button.onclick = async () => {
            if (!(await confirmDialog(t("confirm.deleteModel", { name, size: formatSize(size) }), t("common.delete")))) return;
            try {
                await deleteCachedModel(name);
            } catch {
                toast(t("toast.modelInUse"));
            }
            await refreshCached();
        };
        row.append(label, button);
        return row;
    }));
}

// ---------- models (the panel's list and the Models view) ----------

function presetState(key) {
    const preset = PRESETS[key];
    if (modelLoaded && loadedPreset === key) return "loaded";
    if (HOST) return preset.urls.model?.startsWith("desktop-install:") ? "absent" : "downloaded";
    // The model files decide: a LoRA missing from an older visit downloads at the next load.
    const files = presetFiles({ urls: preset.urls });
    return files.length && files.every((name) => cachedNames.has(name)) ? "downloaded" : "absent";
}

function speedText(key) {
    const bench = presetSeconds(key);
    if (!bench?.web) return "";
    return `~${formatNumber(bench.web, { maximumFractionDigits: bench.web < 10 ? 2 : 0 })} s · ${bench.size}²`;
}

// The panel lists the presets as buttons; the hidden #preset select stays the source of truth
// (bench.py and the desktop host set it and dispatch change).
function renderPresetList() {
    const list = $("presetList");
    const keys = Object.keys(PRESETS);
    if (list.children.length !== keys.length || [...list.children].some((el, i) => el.dataset.preset !== keys[i])) {
        list.replaceChildren(...keys.map((key) => {
            const button = document.createElement("button");
            button.type = "button";
            button.className = "preset-option";
            button.dataset.preset = key;
            button.innerHTML = '<span class="preset-name"></span><span class="preset-facts"></span>';
            button.onclick = () => {
                if (key === "custom") {
                    openCustomModel();
                } else if ($("preset").value !== key) {
                    choosePreset(key);
                }
            };
            return button;
        }));
    }
    for (const button of list.children) {
        const key = button.dataset.preset;
        const preset = PRESETS[key];
        const state = key === "custom" ? "" : presetState(key);
        button.setAttribute("aria-pressed", String($("preset").value === key));
        button.querySelector(".preset-name").textContent = presetName(key);
        button.querySelector(".preset-facts").textContent = [
            preset.gb ? t("model.size", { gb: formatNumber(preset.gb) }) : "",
            speedText(key),
            state === "loaded" ? t(weightsReady ? "models.loaded" : "models.ready") : state === "downloaded" ? t("model.cached") : "",
        ].filter(Boolean).join(" · ");
    }
}

// "Your own files or URLs" is a form in the Models view.
function openCustomModel() {
    if ($("preset").value !== "custom") choosePreset("custom");
    $("modelPop").hidePopover?.();
    showView("models");
    $("customFiles").open = true;
    $("customCard").scrollIntoView({ block: "start" });
    $("customFiles").querySelector("input")?.focus();
}

$("manageModels").onclick = () => $("modelPop").hidePopover?.();
// Editing a part in the custom form makes the model custom and keeps the other parts as they are;
// choosing the Custom preset would clear them.
for (const { key } of COMPONENTS) {
    for (const field of [$(key), $(`${key}Url`)]) {
        for (const type of ["input", "change"]) {
            field.addEventListener(type, () => {
                if ($("preset").value === "custom") return;
                $("preset").value = "custom";
                renderPresetMeta();
                renderComposer();
            });
        }
    }
}
$("loadCustom").onclick = () => {
    if ($("preset").value !== "custom") choosePreset("custom");
    showView("create");
    $("load").click();
};

// What a preset holds on this device, and what deleting it would free: files another downloaded
// preset uses stay, and nothing of the loaded model can go (the worker holds it open).
function presetStorage(key) {
    const files = presetFiles(PRESETS[key]).filter((name) => cachedNames.has(name));
    const sharedWith = {};
    for (const [other, preset] of Object.entries(PRESETS)) {
        if (other === key || other === "custom" || presetState(other) === "absent") continue;
        for (const name of presetFiles(preset)) {
            if (files.includes(name)) (sharedWith[name] ??= []).push(presetName(other));
        }
    }
    const free = files.filter((name) => !sharedWith[name]);
    const open = free.filter((name) => modelFiles.has(name) || loraFiles.has(name));
    const queued = HOST ? [] : free.filter((name) => neededFiles(jobs, sourceName).has(name));
    const missing = presetFiles(PRESETS[key]).filter((name) => !cachedNames.has(name));
    return { files, sharedWith, free, open, queued, missing, bytes: files.reduce((sum, name) => sum + (sizeOf.get(name) ?? 0), 0),
             freeBytes: free.reduce((sum, name) => sum + (sizeOf.get(name) ?? 0), 0) };
}

function renderModelCards() {
    const keys = Object.keys(PRESETS).filter((key) => key !== "custom");
    // The cards are rebuilt; the focus goes back to the same button, or its card's Load.
    const active = document.activeElement;
    const focusKey = $("modelCards").contains(active) ? active.closest(".model-card")?.dataset.preset : null;
    const focusAction = active?.dataset?.action;
    $("modelCards").replaceChildren(...keys.map((key) => {
        const preset = PRESETS[key];
        const state = presetState(key);
        const card = document.createElement("article");
        card.className = "card model-card";
        card.dataset.preset = key;
        const head = document.createElement("div");
        head.className = "model-head";
        const title = document.createElement("h3");
        title.className = "card-title";
        title.textContent = presetName(key);
        const badge = document.createElement("span");
        badge.className = state === "absent" ? "badge" : "badge ok";
        badge.textContent = t(state === "loaded" ? (weightsReady ? "models.loaded" : "models.ready")
            : state === "downloaded" ? "models.downloaded" : "models.absent");
        head.append(title, badge);
        const note = document.createElement("p");
        note.className = "help";
        note.textContent = pick(preset.note) ?? "";

        const facts = document.createElement("ul");
        facts.className = "model-facts";
        const fact = (text) => {
            const li = document.createElement("li");
            li.textContent = text;
            facts.append(li);
            return li;
        };
        // A model not downloaded counts only what it holds alone: a part-finished download.
        const storage = HOST ? null : presetStorage(key);
        const holds = storage && (state === "absent" ? storage.free.length > 0 : storage.files.length > 0);
        if (preset.gb) fact(t("models.download", { gb: formatNumber(preset.gb) }));
        if (holds) fact(t("models.onDisk", { size: formatSize(state === "absent" ? storage.freeBytes : storage.bytes) }));
        if (!HOST) {
            const speed = speedText(key);
            fact(speed ? t("models.speed", { speed }) : t("models.noSpeed"));
        }
        for (const [file, others] of Object.entries(storage?.sharedWith ?? {})) {
            fact(t("models.shared", { file, models: others.join(", ") })).className = "shared";
        }
        if (state !== "absent" && storage?.missing.length) {
            fact(t("models.stillToDownload", { files: storage.missing.join(", ") })).className = "shared";
        }

        card.append(head, note);
        if (preset.vramGb) {
            const vram = document.createElement("p");
            vram.className = "help vram";
            vram.textContent = t("models.vram", { gb: formatNumber(preset.vramGb) });
            card.append(vram);
        }
        card.append(facts);
        if (!HOST && preset.licenses?.length) {
            const licenses = document.createElement("p");
            licenses.className = "help model-licenses";
            licenses.append(`${t("models.licenses")} `);
            preset.licenses.forEach((file, i) => {
                const link = document.createElement("a");
                link.href = `model-licenses/${file}`;
                link.target = "_blank";
                link.rel = "noopener";
                link.textContent = file;
                licenses.append(...(i ? [", ", link] : [link]));
            });
            card.append(licenses);
        }

        const buttons = document.createElement("div");
        buttons.className = "buttons";
        const load = document.createElement("button");
        load.type = "button";
        load.className = state === "loaded" ? "secondary" : "primary";
        load.textContent = t(state === "absent" ? "models.downloadLoad" : "model.load");
        load.dataset.state = state;
        load.dataset.action = "load";
        load.disabled = running || deviceLost || state === "loaded";
        load.onclick = () => {
            // Choosing another model resets the settings, as it does everywhere; the chosen one keeps them.
            if ($("preset").value !== key) choosePreset(key);
            showView("create");
            $("load").click();
        };
        buttons.append(load);
        if (holds) {
            const remove = document.createElement("button");
            remove.type = "button";
            remove.className = "ghost danger";
            remove.textContent = t("common.delete");
            remove.dataset.action = "delete";
            const reason = document.createElement("span");
            reason.className = "help";
            // Nothing is deleted while a file of the set is open, so a model is never left half there.
            if (state === "loaded" || storage.open.length) {
                remove.dataset.blocked = "1";
                reason.textContent = t("models.inUse");
            } else if (storage.queued.length) {
                remove.dataset.blocked = "1";
                reason.textContent = t("models.queued");
            } else if (!storage.free.length) {
                remove.dataset.blocked = "1";
                reason.textContent = t("models.allShared");
            }
            remove.disabled = running || remove.dataset.blocked === "1";
            remove.onclick = async () => {
                if (!(await confirmDialog(t("confirm.deletePreset", { name: presetName(key), size: formatSize(storage.freeBytes) }), t("common.delete")))) return;
                let failed = false;
                for (const name of storage.free) {
                    try {
                        await deleteCachedModel(name);
                    } catch {
                        failed = true;
                    }
                }
                if (failed) toast(t("toast.modelInUse"));
                await refreshCached();
            };
            buttons.append(remove, reason);
        }
        card.append(buttons);
        return card;
    }));
    if (focusKey) {
        const card = $("modelCards").querySelector(`.model-card[data-preset="${focusKey}"]`);
        const target = [card?.querySelector(`[data-action="${focusAction}"]`), card?.querySelector("[data-action=load]")]
            .find((el) => el && !el.disabled);
        if (target) {
            target.focus();
        } else if (card) {
            card.tabIndex = -1;
            card.focus();
        }
    }
}

function renderModelsView() {
    renderModelCards();
    renderStorage();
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

const VIEWS = ["create", "gallery", "models", "benchmarks", "apps", "help", "about", "changelog", "verify"];
const VIEW_TITLES = { create: "nav.create", gallery: "gallery.title", models: "nav.models", benchmarks: "bench.title", apps: "nav.apps",
                      help: "help.title", about: "nav.about", changelog: "changelog.title", verify: "verify.title" };
let currentView = "";

function renderViewTitle() {
    $("viewTitle").textContent = t(VIEW_TITLES[currentView] ?? "nav.create");
}

function showView(name) {
    if (!VIEWS.includes(name)) name = "create";
    if (location.hash.slice(1) !== name) {
        history.replaceState(null, "", `#${name}`);
    }
    currentView = name;
    for (const view of document.querySelectorAll("section.view")) {
        view.hidden = view.dataset.view !== name;
    }
    for (const link of document.querySelectorAll(".nav-rail a[data-view]")) {
        link.toggleAttribute("aria-current", false);
        if (link.dataset.view === name) {
            link.setAttribute("aria-current", "page");
            // On a phone the rail is one row that scrolls sideways: bring the current view's link into
            // sight, without scrolling the page.
            const rail = link.closest(".nav-rail").getBoundingClientRect();
            const box = link.getBoundingClientRect();
            if (box.left < rail.left) link.closest(".nav-rail").scrollLeft += box.left - rail.left - 8;
            else if (box.right > rail.right) link.closest(".nav-rail").scrollLeft += box.right - rail.right + 8;
        }
    }
    renderViewTitle();
    renderLanguageLinks();
    if (name === "gallery") renderGallery();
    if (name === "benchmarks") renderBench();
    if (name === "models") refreshCached();
    if (name === "apps") renderVotes();
    if (name === "about") renderLicenses();
    if (name === "changelog") renderChangelog();
}

// ---------- about ----------

function renderBranding() {
    document.title = HOST ? SITE.name : t("page.title", { name: SITE.name });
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
        const title = document.createElement("h3");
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
// A hash link would switch views, so the skip link moves the focus itself.
$("skipLink").onclick = (e) => {
    e.preventDefault();
    $("main").focus();
};
for (const link of document.querySelectorAll("a[href^='#']")) {
    const target = link.getAttribute("href").slice(1);
    if (VIEWS.includes(target)) {
        link.addEventListener("click", () => scrollTo({ top: 0 }));
    }
}

const THEMES = ["auto", "light", "dark"];

// "auto" leaves data-theme unset, so the page (and the desktop's title bar, host.js) follows the system.
function applyTheme(theme) {
    if (theme === "auto") {
        delete document.documentElement.dataset.theme;
    } else {
        document.documentElement.dataset.theme = theme;
    }
    for (const button of document.querySelectorAll("[data-theme-choice]")) {
        button.setAttribute("aria-pressed", String(button.dataset.themeChoice === theme));
    }
}

let theme = "auto";
try {
    theme = localStorage.getItem("sd-web.theme") ?? "auto";
} catch {}
applyTheme(THEMES.includes(theme) ? theme : "auto");
for (const button of document.querySelectorAll("[data-theme-choice]")) {
    button.onclick = () => {
        theme = button.dataset.themeChoice;
        applyTheme(theme);
        try {
            localStorage.setItem("sd-web.theme", theme);
        } catch {}
    };
}

const NOTES_KEY = "sd-web.notes";

function showNotes(shown) {
    $("notes").hidden = !shown;
    $("notesShow").hidden = shown;
    $("createGrid").classList.toggle("notes-hidden", !shown);
}

try {
    showNotes(localStorage.getItem(NOTES_KEY) !== "hidden");
} catch {
    showNotes(true);
}
for (const [button, shown] of [[$("notesHide"), false], [$("notesShow"), true]]) {
    button.onclick = () => {
        showNotes(shown);
        try {
            localStorage.setItem(NOTES_KEY, shown ? "shown" : "hidden");
        } catch {}
        (shown ? $("notesHide") : $("notesShow")).focus();
    };
}

function translateAll() {
    applyTranslations();
    renderLanguageLinks();
    renderPhoneNotice();
    translateComponents();
    renderPresetOptions();
    renderPresetMeta();
    for (const row of $("loras").children) {
        if (!row.dataset.path) row.querySelector(".source span").textContent = t(hostChooseLora ? "lora.choose" : "lora.file");
        const url = row.querySelector(".url");
        if (url) url.placeholder = t("model.orUrl");
        row.querySelector(".multiplier").title = t("lora.weight");
        row.querySelector(".remove").textContent = t("lora.remove");
    }
    renderStatus();
    renderQueue();
    renderFunnel();
    renderViewTitle();
    renderSupport();
    renderPromos();
    renderVotes();
    renderRecent();
    if (currentView === "gallery") renderGallery();
    if (currentView === "benchmarks") renderBench();
    if (currentView === "models") renderModelsView();
    if (currentView === "changelog") renderChangelog();
    renderBranding();
    renderFooterSiteLinks();
    if (HOST) {
        renderFolders();
        $("termsAcceptedAt").textContent = hostInfo.termsAcceptedAt ? t("desktop.termsAccepted", { at: hostInfo.termsAcceptedAt }) : "";
    }
}

// ---------- language: a link to the other language's page, and an offer of it ----------

const otherLang = () => (getLang() === "pl" ? "en" : "pl");
// Relative, so the pages work under any path: "/" and "/pl/" are the two pages; the view follows.
const languageHref = (language) => (language === "pl" ? (PAGE_LANG === "pl" ? "./" : "pl/") : (PAGE_LANG === "pl" ? "../" : "./")) + location.hash;
const BANNER_KEY = "sd-web.langBanner";

function renderLanguageLinks() {
    const other = otherLang();
    const link = $("langToggle");
    link.textContent = other.toUpperCase();
    link.hreflang = other;
    if (!HOST) link.href = languageHref(other);
    renderLanguageBanner();
}

// The image frame leaves room for the language banner and the desktop line while they show
// (styles.css, --banner-h and --funnel-h), so the stage's actions and the line stay above the composer.
const ROOM = [["langBanner", "--banner-h", 12], ["funnel", "--funnel-h", 8]];
const roomObserver = new ResizeObserver(() => {
    for (const [id, property, margin] of ROOM) {
        const element = $(id);
        document.documentElement.style.setProperty(property, element.hidden ? "0px" : `${element.offsetHeight + margin}px`);
    }
});
for (const [id] of ROOM) roomObserver.observe($(id));

// Offers the saved language, or else the browser's first supported one, when it isn't this page's;
// a dismissal is remembered for that pair. Never redirects.
function renderLanguageBanner() {
    if (HOST) return;
    const page = getLang();
    let dismissed = [];
    try {
        dismissed = JSON.parse(localStorage.getItem(BANNER_KEY) ?? "[]");
    } catch {}
    const offered = languageOffer(page, savedLang(), navigator.languages ?? [], dismissed);
    $("langBanner").hidden = !offered;
    if (!offered) return;
    $("langBanner").lang = offered;
    $("langBanner").setAttribute("aria-label", t("lang.bannerText", {}, offered));
    $("langBannerText").textContent = t("lang.bannerText", {}, offered);
    $("langBannerLink").textContent = t("lang.bannerSwitch", {}, offered);
    $("langBannerLink").href = languageHref(offered);
    $("langBannerLink").hreflang = offered;
    $("langBannerLink").onclick = (e) => switchLanguage(e, offered);
    $("langBannerClose").setAttribute("aria-label", t("lang.bannerClose", {}, offered));
    $("langBannerClose").title = t("lang.bannerClose", {}, offered);
    $("langBannerClose").onclick = () => {
        dismissed.push(`${page}>${offered}`);
        try {
            localStorage.setItem(BANNER_KEY, JSON.stringify(dismissed));
        } catch {}
        $("langBanner").hidden = true;
    };
}

// The other language is another page: going there stops what this page is doing, so while an
// image, a download, the benchmark or waiting jobs run the user is told first. A link opened in
// a new tab stops nothing. The choice is kept for the banner and the desktop app.
async function switchLanguage(e, language) {
    const busy = running || benchRunning || jobs.some((job) => !job.held);
    if (!busy || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) {
        saveLang(language);
        return;
    }
    e.preventDefault();
    const href = e.currentTarget.href;
    if (await confirmDialog(t("lang.switchBusy"), t("lang.switchAnyway"))) {
        saveLang(language);
        location.href = href;
    }
}

function renderFooterSiteLinks() {
    if (HOST) return;
    const privacyUrl = pick(SITE.privacyUrl);
    $("footerPrivacy").hidden = $("footerPrivacySep").hidden = !privacyUrl;
    if (privacyUrl) $("footerPrivacy").href = privacyUrl;
    const container = $("footerLinks");
    container.replaceChildren();
    const items = (SITE.footerLinks ?? []).filter((item) => pick(item?.url) && pick(item?.label));
    container.hidden = !items.length;
    for (const item of items) {
        const sep = document.createElement("span");
        sep.setAttribute("aria-hidden", "true");
        sep.textContent = "·";
        const link = document.createElement("a");
        link.href = pick(item.url);
        link.target = "_blank";
        link.rel = "noopener";
        link.textContent = pick(item.label);
        container.append(sep, link);
    }
}

$("langToggle").onclick = (e) => {
    if (HOST) {
        e.preventDefault();
        setLang(otherLang());
        translateAll();
        return;
    }
    switchLanguage(e, otherLang());
};

// ---------- start ----------

$("preset").onchange = () => applyPreset($("preset").value);
renderPresetOptions();
applyPreset(DEFAULT_PRESET);
translateAll();
setupCoffee();
if (WAITLIST_ON) {
    setupWaitlist($("waitlist"), "iphone", "phone.waitlistJoin");
    for (const notify of document.querySelectorAll(".notify")) {
        notify.hidden = false;
        setupWaitlist(notify.querySelector(".waitlist-slot"), notify.dataset.source);
    }
}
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
    const notice = phoneNoticeAnswered();
    if (!telemetryChoiceMade()) {
        holdTelemetry(true);
        notice.then(() => showDiagnostics());
    }
    checkSupport();
}
setRunning(false);
refreshCached();
restoreQueue();
// AI agents (WebMCP): only when switched on in config.js and the browser offers it; the page is the
// same without.
if (!HOST && SITE.webmcp) {
    if (SITE.webmcpTrialToken) {
        document.head.append(Object.assign(document.createElement("meta"), { httpEquiv: "origin-trial", content: SITE.webmcpTrialToken }));
    }
    const modelContext = document.modelContext ?? navigator.modelContext;
    if (modelContext?.registerTool) {
        import("./webmcp.js").then(({ registerTools }) => registerTools(modelContext, agentPage))
            .then((names) => appendLog(2, `WebMCP tools: ${names.join(", ")}`))
            .catch((e) => appendLog(3, `WebMCP: ${e.message}`));
    }
}
gallery.persistStorage().then((value) => { persisted = value; });
gallery.savedFolder().then((handle) => {
    folderHandle = HOST ? null : handle;
    refreshGallery();
    if (HOST) syncGallery();
});
