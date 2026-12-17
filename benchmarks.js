import { formatNumber, t, tp } from "./i18n.js";

// Seconds per image on the reference machines (RTX 5090 Laptop GPU; Galaxy S23 Ultra), written from
// bench/results/2026-12-15-d5f8000ea3.json and Android exp050 in-app runs:
// - number: measured time in seconds;
// - "unmeasured": supported on this platform/chip, not measured yet;
// - "unpublished": supported on this chip, benchmark time not published;
// - null: not offered on this platform/chip.
// `reference`: a non-commercial model, measured for comparison only; Brulion doesn't offer it.
export const BENCH_ROWS = [
    {"preset": "sd-turbo", "name": "SD-Turbo", "size": 512, "steps": 1, "web": 0.88, "desktopVulkan": 0.35, "desktopCuda": 0.17, "desktopIgpu": 5.78, "androidGpu": 13.9, "androidHexagon": 3.3, "androidQnn": null, "androidLitert": null},
    {"preset": "hypersd15", "name": "Hyper-SD 1.5", "size": 512, "steps": 4, "web": null, "desktopVulkan": null, "desktopCuda": null, "desktopIgpu": null, "androidGpu": null, "androidHexagon": null, "androidQnn": null, "androidLitert": 1.9},
    {"preset": "sd15", "name": "Stable Diffusion 1.5", "size": 512, "steps": 20, "web": null, "desktopVulkan": null, "desktopCuda": null, "desktopIgpu": null, "androidGpu": null, "androidHexagon": null, "androidQnn": 6.9, "androidLitert": 9.5},
    {"preset": "anything-v5", "name": "Anything V5.0", "size": 512, "steps": 20, "web": 19.46, "desktopVulkan": 2.61, "desktopCuda": 2.12, "desktopIgpu": "unmeasured", "androidGpu": null, "androidHexagon": null, "androidQnn": 8.0, "androidLitert": 9.5},
    {"preset": "qteamix", "name": "QteaMix Omega", "size": 512, "steps": 20, "web": 17.62, "desktopVulkan": 2.75, "desktopCuda": 2.07, "desktopIgpu": "unmeasured", "androidGpu": null, "androidHexagon": null, "androidQnn": 8.5, "androidLitert": 9.8},
    {"preset": "flux2-klein-4b", "name": "FLUX.2 Klein 4B", "size": 512, "steps": 4, "web": 4.28, "desktopVulkan": 1.26, "desktopCuda": 0.98, "desktopIgpu": "unmeasured", "androidGpu": null, "androidHexagon": 19.5, "androidQnn": null, "androidLitert": null},
    {"preset": "z-image-turbo", "name": "Z-Image Turbo", "size": 512, "steps": 8, "web": 7.92, "desktopVulkan": 2.38, "desktopCuda": 1.97, "desktopIgpu": "unmeasured", "androidGpu": null, "androidHexagon": 37.9, "androidQnn": null, "androidLitert": null},
    {"preset": "anima-turbo", "name": "Anima Turbo", "reference": true, "size": 768, "steps": 10, "web": "unmeasured", "desktopVulkan": 2.59, "desktopCuda": 2.21, "desktopIgpu": "unmeasured", "androidGpu": null, "androidHexagon": null, "androidQnn": null, "androidLitert": null},
    {"preset": "sdxl-lightning", "name": "SDXL + Lightning", "size": 1024, "steps": 4, "web": 11.22, "desktopVulkan": 2.39, "desktopCuda": 1.55, "desktopIgpu": "unmeasured", "androidGpu": null, "androidHexagon": null, "androidQnn": 8.2, "androidLitert": 8.1},
    {"preset": "animagine", "name": "Animagine XL 4.0", "size": 1024, "steps": 4, "web": 18.27, "desktopVulkan": 1.99, "desktopCuda": 1.17, "desktopIgpu": "unmeasured", "androidGpu": null, "androidHexagon": null, "androidQnn": null, "androidLitert": 41.1},
    {"preset": "illustrious", "name": "Illustrious XL", "size": 1024, "steps": 8, "web": 36.91, "desktopVulkan": 5.51, "desktopCuda": 3.8, "desktopIgpu": "unmeasured", "androidGpu": null, "androidHexagon": null, "androidQnn": null, "androidLitert": 42.0},
    {"preset": "krea2-turbo", "name": "Krea 2 Turbo", "size": 1024, "steps": 8, "web": 70.16, "desktopVulkan": 17.38, "desktopCuda": 15.56, "desktopIgpu": "unmeasured", "androidGpu": null, "androidHexagon": null, "androidQnn": null, "androidLitert": null},
    {"preset": "moss-image-sft", "name": "MOSS-Image SFT", "size": 1024, "steps": 20, "web": 274.59, "desktopVulkan": 45.23, "desktopCuda": 36.62, "desktopIgpu": "unmeasured", "androidGpu": null, "androidHexagon": null, "androidQnn": null, "androidLitert": null},
    {"preset": "qwen-image-2.1", "name": "Qwen-Image 2.1", "reference": true, "size": 512, "steps": 16, "web": "unmeasured", "desktopVulkan": 14.15, "desktopCuda": 9.28, "desktopIgpu": "unmeasured", "androidGpu": null, "androidHexagon": null, "androidQnn": null, "androidLitert": null},
];

export const BENCH_SOURCE = {"commit": "d5f8000", "date": "2026-12-17", "power": "high", "builds": {"desktop-cuda": "d93ffd0c", "desktop-igpu": "cca3c9d4", "desktop-vulkan": "cca3c9d4", "web": "e401d9e0"}, "gpu": "NVIDIA GeForce RTX 5090 Laptop GPU"};

export const MOBILE_MODELS = [
    { key: "hypersd15", name: "Hyper-SD 1.5", size: 512, steps: 4 },
    { key: "sdturbo", name: "SD-Turbo", size: 512, steps: 1 },
    { key: "sd15", name: "SD 1.5", size: 512, steps: 20 },
    { key: "anythingv5", name: "Anything V5.0", size: 512, steps: 20 },
    { key: "qteamix", name: "QteaMix Omega", size: 512, steps: 20 },
    { key: "sdxl", name: "SDXL + Lightning", size: 1024, steps: 4 },
    { key: "klein", name: "FLUX.2 Klein 4B", size: 512, steps: 4 },
    { key: "zimage", name: "Z-Image Turbo", size: 512, steps: 8 },
    { key: "animagine", name: "Animagine XL 4.0", size: 1024, steps: 4 },
    { key: "illustrious", name: "Illustrious XL", size: 1024, steps: 8 },
];

const ALL_UNMEASURED = Object.fromEntries(MOBILE_MODELS.map((m) => [m.key, "unmeasured"]));

// Supported Android processors, with popular example devices and exact per-model availability from ModelCatalog.kt.
// number = measured in-app time (s); "unmeasured" = supported, not measured yet;
// "unpublished" = supported, time not published; omitted/null = not offered on that chip.
export const MOBILE_SOC_ROWS = [
    {
        chip: "Snapdragon 8 Elite Gen 6", code: "SM8975",
        examples: "Xiaomi 18 Pro Max, OnePlus 16, Honor Magic9 Pro Max",
        engine: "NPU (Hexagon)",
        times: { sdturbo: "unmeasured", klein: "unmeasured", zimage: "unmeasured" },
    },
    {
        chip: "Snapdragon 8 Elite Gen 5", code: "SM8850",
        examples: "Galaxy S26 / S26 Ultra, OnePlus 15, Xiaomi 17",
        engine: "NPU (LiteRT / Hexagon)",
        times: { hypersd15: 1.2, sdturbo: 2.0, sd15: 5.2, anythingv5: 5.3, qteamix: 5.6, sdxl: 5.2, klein: 8.9, zimage: 17.8, animagine: 19.2, illustrious: 20.6 },
    },
    {
        chip: "Snapdragon 8 Elite", code: "SM8750",
        examples: "Galaxy S25 / S25 Ultra, OnePlus 13, Xiaomi 15",
        engine: "NPU (LiteRT / Hexagon)",
        times: { hypersd15: 1.3, sdturbo: 2.0, sd15: 6.1, anythingv5: 6.3, qteamix: 6.0, sdxl: 4.9, klein: 12.3, zimage: 23.4, animagine: 22.2, illustrious: 23.2 },
    },
    {
        chip: "Snapdragon 8 Gen 3", code: "SM8650",
        examples: "Galaxy S24 / S24 Ultra, OnePlus 12, Xiaomi 14",
        engine: "NPU (LiteRT / Hexagon)",
        times: { hypersd15: 1.7, sdturbo: 2.9, sd15: 8.1, anythingv5: 7.5, qteamix: 7.4, sdxl: 6.4, klein: 17.3, zimage: 35.7, animagine: 30.7, illustrious: 32.2 },
    },
    {
        chip: "Snapdragon 8 Gen 2", code: "SM8550",
        examples: "Galaxy S23 / S23 Ultra, OnePlus 11, Xiaomi 13",
        engine: "NPU (QNN / LiteRT / Hexagon)",
        times: { hypersd15: 1.9, sdturbo: 3.3, sd15: 6.9, anythingv5: 8.0, qteamix: 8.5, sdxl: 8.1, klein: 19.5, zimage: 37.9, animagine: 41.1, illustrious: 42.0 },
    },
    {
        chip: "MediaTek Dimensity 9500", code: "MT6993",
        examples: "vivo X300 Pro, OPPO Find X9 Pro",
        engine: "NPU (LiteRT)",
        times: { ...ALL_UNMEASURED },
    },
    {
        chip: "MediaTek Dimensity 9400", code: "MT6991",
        examples: "vivo X200 Pro, OPPO Find X8 Pro",
        engine: "NPU (LiteRT)",
        times: { ...ALL_UNMEASURED },
    },
    {
        chip: "MediaTek Dimensity 9300", code: "MT6989",
        examples: "Galaxy Tab S10+, vivo X100 Pro",
        engine: "NPU (LiteRT)",
        times: { hypersd15: 4.4, sdturbo: 6.1, sd15: 31.3, anythingv5: 37.8, qteamix: 37.8, sdxl: 27.6, klein: 108.7, zimage: 223.3, animagine: 192.6, illustrious: 191.5 },
    },
    {
        chip: "MediaTek Dimensity 8300", code: "MT6897",
        examples: "POCO X6 Pro, Xiaomi 14T",
        engine: "NPU (LiteRT)",
        times: { ...ALL_UNMEASURED },
    },
    {
        chip: "Samsung Exynos 2500", code: "s5e9955",
        examples: "Galaxy Z Flip7",
        engine: "GPU (Vulkan)",
        times: { hypersd15: "unmeasured", sdturbo: "unmeasured", anythingv5: "unmeasured", qteamix: "unmeasured", sdxl: "unmeasured", klein: "unmeasured" },
    },
    {
        chip: "Samsung Exynos 2400", code: "s5e9945",
        examples: "Galaxy S24 / S24+ (Europe)",
        engine: "GPU (Vulkan)",
        times: { hypersd15: 8.0, sdturbo: 4.6, anythingv5: 78.8, qteamix: 92.0, sdxl: 51.6, klein: 67.9 },
    },
    {
        chip: "Google Tensor G6", code: "TENSOR_G6",
        examples: "Google Pixel 11 / 11 Pro",
        engine: "NPU (LiteRT)",
        times: { hypersd15: "unpublished", sdturbo: "unpublished", sd15: "unpublished", anythingv5: "unpublished", qteamix: "unpublished", sdxl: "unpublished", klein: "unpublished", zimage: "unpublished" },
    },
    {
        chip: "Google Tensor G5", code: "TENSOR_G5",
        examples: "Google Pixel 10 / 10 Pro",
        engine: "NPU (LiteRT)",
        times: { hypersd15: "unpublished", sdturbo: "unpublished", sd15: "unpublished", anythingv5: "unpublished", qteamix: "unpublished", klein: "unpublished", zimage: "unpublished" },
    },
];

export const BENCH_PRESET = "sd-turbo";
export const BENCH_REFERENCE_SECONDS = BENCH_ROWS[0].web;

const HISTORY_KEY = "sd-web.bench";

export function loadHistory() {
    try {
        return JSON.parse(localStorage.getItem(HISTORY_KEY) ?? "[]");
    } catch {
        return [];
    }
}

export function saveResult(result) {
    const history = [result, ...loadHistory()].slice(0, 10);
    try {
        localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
    } catch {}
    return history;
}

function formatCell(value, lang) {
    if (value == null) {
        return `<span class="cell-state cell-unsupported" title="${t("bench.stateUnsupportedTip", {}, lang)}">—</span>`;
    }
    if (value === "unmeasured") {
        return `<span class="cell-state cell-unmeasured" title="${t("bench.stateUnmeasuredTip", {}, lang)}">${t("bench.stateUnmeasured", {}, lang)}</span>`;
    }
    if (value === "unpublished") {
        return `<span class="cell-state cell-unpublished" title="${t("bench.stateUnpublishedTip", {}, lang)}">${t("bench.stateUnpublished", {}, lang)}</span>`;
    }
    return `~${formatNumber(value, { minimumFractionDigits: value < 10 ? 1 : 0, maximumFractionDigits: value < 10 ? 1 : 0 }, lang)} s`;
}

export function renderLegendHtml(includeUnpublished = false, lang) {
    const items = [
        `<span class="legend-item"><span class="cell-state cell-unmeasured">${t("bench.stateUnmeasured", {}, lang)}</span> ${t("bench.stateUnmeasuredTip", {}, lang)}</span>`,
        ...(includeUnpublished ? [`<span class="legend-item"><span class="cell-state cell-unpublished">${t("bench.stateUnpublished", {}, lang)}</span> ${t("bench.stateUnpublishedTip", {}, lang)}</span>`] : []),
        `<span class="legend-item"><span class="cell-state cell-unsupported">—</span> ${t("bench.stateUnsupportedTip", {}, lang)}</span>`,
    ];
    return items.join("");
}

export function renderTableHtml(yours, lang) {
    const head = `<thead><tr><th rowspan="2">${t("bench.colModel", {}, lang)}</th><th rowspan="2">${t("bench.colImage", {}, lang)}</th>` +
        `<th rowspan="2">${t("bench.colWeb", {}, lang)}</th><th colspan="3" class="group">${t("bench.groupDesktop", {}, lang)}<br><span class="dim">${t("bench.comingSoon", {}, lang)}</span></th>` +
        `<th colspan="4" class="group">${t("bench.groupAndroid", {}, lang)}</th>${yours ? `<th rowspan="2">${t("bench.you", {}, lang)}</th>` : ""}</tr>` +
        `<tr><th>Vulkan</th><th>CUDA</th><th>${t("bench.colIgpu", {}, lang)}</th><th>${t("bench.colAndroidGpu", {}, lang)}</th>` +
        `<th>${t("bench.colNpu", { engine: "ggml-hexagon" }, lang)}</th><th>${t("bench.colNpu", { engine: "QNN" }, lang)}</th>` +
        `<th>${t("bench.colNpu", { engine: "LiteRT" }, lang)}</th></tr></thead>`;
    const rows = BENCH_ROWS.map((row) => {
        const steps = tp("bench.steps", row.steps, {}, lang);
        const mine = yours ? `<td class="num">${row.preset === BENCH_PRESET ? `<b>${formatNumber(yours, { minimumFractionDigits: 2, maximumFractionDigits: 2 }, lang)} s</b>` : `<span class="dim">—</span>`}</td>` : "";
        return `<tr${yours && row.preset === BENCH_PRESET ? ` class="you"` : ""}><td>${row.name}${row.reference ? `<br><span class="dim">${t("bench.reference", {}, lang)}</span>` : ""}</td>` +
            `<td class="dim">${row.size}², ${steps}</td><td class="num">${formatCell(row.web, lang)}</td>` +
            `<td class="num">${formatCell(row.desktopVulkan, lang)}</td><td class="num">${formatCell(row.desktopCuda, lang)}</td>` +
            `<td class="num">${formatCell(row.desktopIgpu, lang)}</td>` +
            `<td class="num">${formatCell(row.androidGpu, lang)}</td><td class="num">${formatCell(row.androidHexagon, lang)}</td>` +
            `<td class="num">${formatCell(row.androidQnn, lang)}</td><td class="num">${formatCell(row.androidLitert, lang)}</td>${mine}</tr>`;
    });
    return `${head}<tbody>${rows.join("")}</tbody>`;
}

export function renderMobileTableHtml(lang) {
    const modelCols = MOBILE_MODELS.map((m) => `<th>${m.name}<br><span class="dim">${m.size}², ${tp("bench.steps", m.steps, {}, lang)}</span></th>`).join("");
    const head = `<thead><tr><th>${t("bench.colChip", {}, lang)}</th><th>${t("bench.colEngine", {}, lang)}</th>${modelCols}</tr></thead>`;
    const rows = MOBILE_SOC_ROWS.map((row) => {
        const cells = MOBILE_MODELS.map((m) => `<td class="num">${formatCell(row.times[m.key] ?? null, lang)}</td>`).join("");
        return `<tr><td><b>${row.chip}</b> <span class="dim">(${row.code})</span><br><span class="dim">${row.examples}</span></td>` +
            `<td class="dim">${row.engine}</td>${cells}</tr>`;
    });
    return `${head}<tbody>${rows.join("")}</tbody>`;
}

export function renderTable(table, yours) {
    table.innerHTML = renderTableHtml(yours);
    const legend = document.getElementById("benchLegend");
    if (legend) legend.innerHTML = renderLegendHtml(false);
    const note = document.getElementById("benchNote");
    if (note) {
        note.textContent = t("bench.tableNote", { date: BENCH_SOURCE.date, commit: BENCH_SOURCE.commit });
    }
}

export function renderMobileTable(table) {
    if (!table) return;
    table.innerHTML = renderMobileTableHtml();
    const legend = document.getElementById("benchMobileLegend");
    if (legend) legend.innerHTML = renderLegendHtml(true);
}

export function median(values) {
    const sorted = [...values].sort((a, b) => a - b);
    const mid = sorted.length >> 1;
    return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}
