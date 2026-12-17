import { formatNumber, t, tp } from "./i18n.js";

// Seconds per image on the reference machines (RTX 5090 Laptop GPU; Galaxy S23 Ultra), written by
// `python bench/bench.py site <commit>` from that commit's benchmark results (bench/README.md); edit
// bench/cases.json's site_rows, not these rows. Each cell is the best of the repeats:
// - `web`: the web app in Chrome, model loaded, a new prompt each image;
// - `desktopVulkan`, `desktopCuda`: the desktop engine (sd-server) on each backend, model loaded,
//   the conditioning cache off; `desktopIgpu`: the same on Vulkan with only the integrated GPU
//   (Intel Arrow Lake) visible;
// - Android, first image after loading: `androidGpu` the Vulkan engine; on the NPU `androidHexagon`
//   ggml-hexagon, `androidQnn` the app's UNets compiled for QNN, `androidLitert` the same models
//   through LiteRT.
// null = not measured. `reference`: a non-commercial model, measured for comparison only; Brulion
// doesn't offer it.
export const BENCH_ROWS = [
    {"preset": "sd-turbo", "name": "SD-Turbo", "size": 512, "steps": 1, "web": 0.88, "desktopVulkan": 0.35, "desktopCuda": 0.17, "desktopIgpu": 5.78, "androidGpu": 13.9, "androidHexagon": 3.3, "androidQnn": null, "androidLitert": null},
    {"preset": "hypersd15", "name": "Hyper-SD 1.5", "size": 512, "steps": 4, "web": null, "desktopVulkan": null, "desktopCuda": null, "desktopIgpu": null, "androidGpu": null, "androidHexagon": null, "androidQnn": null, "androidLitert": 1.9},
    {"preset": "sd15", "name": "Stable Diffusion 1.5", "size": 512, "steps": 20, "web": null, "desktopVulkan": null, "desktopCuda": null, "desktopIgpu": null, "androidGpu": null, "androidHexagon": null, "androidQnn": 6.9, "androidLitert": 9.5},
    {"preset": "anything-v5", "name": "Anything V5.0", "size": 512, "steps": 20, "web": null, "desktopVulkan": 6.5, "desktopCuda": 4.3, "desktopIgpu": null, "androidGpu": null, "androidHexagon": null, "androidQnn": 8.0, "androidLitert": 9.5},
    {"preset": "qteamix", "name": "QteaMix Omega", "size": 512, "steps": 20, "web": null, "desktopVulkan": 5.4, "desktopCuda": 4.2, "desktopIgpu": null, "androidGpu": null, "androidHexagon": null, "androidQnn": 8.5, "androidLitert": 9.8},
    {"preset": "flux2-klein-4b", "name": "FLUX.2 Klein 4B", "size": 512, "steps": 4, "web": 4.28, "desktopVulkan": 1.26, "desktopCuda": 0.98, "desktopIgpu": null, "androidGpu": null, "androidHexagon": 19.5, "androidQnn": null, "androidLitert": null},
    {"preset": "z-image-turbo", "name": "Z-Image Turbo", "size": 512, "steps": 8, "web": 7.92, "desktopVulkan": 2.38, "desktopCuda": 1.97, "desktopIgpu": null, "androidGpu": null, "androidHexagon": 37.9, "androidQnn": null, "androidLitert": null},
    {"preset": "anima-turbo", "name": "Anima Turbo", "reference": true, "size": 768, "steps": 10, "web": null, "desktopVulkan": 2.59, "desktopCuda": 2.21, "desktopIgpu": null, "androidGpu": null, "androidHexagon": null, "androidQnn": null, "androidLitert": null},
    {"preset": "sdxl-lightning", "name": "SDXL + Lightning", "size": 1024, "steps": 4, "web": 11.22, "desktopVulkan": 2.39, "desktopCuda": 1.55, "desktopIgpu": null, "androidGpu": null, "androidHexagon": null, "androidQnn": 8.2, "androidLitert": 8.1},
    {"preset": "animagine", "name": "Animagine XL 4.0", "size": 1024, "steps": 4, "web": null, "desktopVulkan": 1.99, "desktopCuda": 1.17, "desktopIgpu": null, "androidGpu": null, "androidHexagon": null, "androidQnn": null, "androidLitert": 41.1},
    {"preset": "illustrious", "name": "Illustrious XL", "size": 1024, "steps": 8, "web": null, "desktopVulkan": 5.51, "desktopCuda": 3.8, "desktopIgpu": null, "androidGpu": null, "androidHexagon": null, "androidQnn": null, "androidLitert": 42.0},
    {"preset": "krea2-turbo", "name": "Krea 2 Turbo", "size": 1024, "steps": 8, "web": 70.16, "desktopVulkan": 17.38, "desktopCuda": 15.56, "desktopIgpu": null, "androidGpu": null, "androidHexagon": null, "androidQnn": null, "androidLitert": null},
    {"preset": "moss-image-sft", "name": "MOSS-Image SFT", "size": 1024, "steps": 20, "web": null, "desktopVulkan": 82.6, "desktopCuda": 51.1, "desktopIgpu": null, "androidGpu": null, "androidHexagon": null, "androidQnn": null, "androidLitert": null},
    {"preset": "qwen-image-2.1", "name": "Qwen-Image 2.1", "reference": true, "size": 512, "steps": 16, "web": null, "desktopVulkan": 14.15, "desktopCuda": 9.28, "desktopIgpu": null, "androidGpu": null, "androidHexagon": null, "androidQnn": null, "androidLitert": null},
];

export const BENCH_SOURCE = {"commit": "d5f8000", "date": "2026-12-15", "power": "high", "builds": {"desktop-cuda": "d93ffd0c", "desktop-igpu": "cca3c9d4", "desktop-vulkan": "cca3c9d4", "web": "e401d9e0"}, "gpu": "NVIDIA GeForce RTX 5090 Laptop GPU"};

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

// Supported Android processors, with popular example devices and fastest measured in-app time (s).
// null = not measured yet or not published.
export const MOBILE_SOC_ROWS = [
    {
        chip: "Snapdragon 8 Elite Gen 6", code: "SM8975",
        examples: "Xiaomi 18 Pro Max, OnePlus 16, Honor Magic9 Pro Max",
        engine: "NPU (Hexagon)",
        times: {},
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
        times: {},
    },
    {
        chip: "MediaTek Dimensity 9400", code: "MT6991",
        examples: "vivo X200 Pro, OPPO Find X8 Pro",
        engine: "NPU (LiteRT)",
        times: {},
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
        times: {},
    },
    {
        chip: "Samsung Exynos 2500", code: "s5e9955",
        examples: "Galaxy Z Flip7",
        engine: "GPU (Vulkan)",
        times: {},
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
        times: {},
    },
    {
        chip: "Google Tensor G5", code: "TENSOR_G5",
        examples: "Google Pixel 10 / 10 Pro",
        engine: "NPU (LiteRT)",
        times: {},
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

function seconds(value) {
    if (value == null) {
        return `<span class="dim">—</span>`;
    }
    return `~${formatNumber(value, { minimumFractionDigits: value < 10 ? 1 : 0, maximumFractionDigits: value < 10 ? 1 : 0 })} s`;
}

export function renderTable(table, yours) {
    const head = `<thead><tr><th rowspan="2">${t("bench.colModel")}</th><th rowspan="2">${t("bench.colImage")}</th>` +
        `<th rowspan="2">${t("bench.colWeb")}</th><th colspan="3" class="group">${t("bench.groupDesktop")}<br><span class="dim">${t("bench.comingSoon")}</span></th>` +
        `<th colspan="4" class="group">${t("bench.groupAndroid")}</th>${yours ? `<th rowspan="2">${t("bench.you")}</th>` : ""}</tr>` +
        `<tr><th>Vulkan</th><th>CUDA</th><th>${t("bench.colIgpu")}</th><th>${t("bench.colAndroidGpu")}</th>` +
        `<th>${t("bench.colNpu", { engine: "ggml-hexagon" })}</th><th>${t("bench.colNpu", { engine: "QNN" })}</th>` +
        `<th>${t("bench.colNpu", { engine: "LiteRT" })}</th></tr></thead>`;
    const rows = BENCH_ROWS.map((row) => {
        const steps = tp("bench.steps", row.steps);
        const mine = yours ? `<td class="num">${row.preset === BENCH_PRESET ? `<b>${formatNumber(yours, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} s</b>` : `<span class="dim">—</span>`}</td>` : "";
        return `<tr${yours && row.preset === BENCH_PRESET ? ` class="you"` : ""}><td>${row.name}${row.reference ? `<br><span class="dim">${t("bench.reference")}</span>` : ""}</td>` +
            `<td class="dim">${row.size}², ${steps}</td><td class="num">${seconds(row.web)}</td>` +
            `<td class="num">${seconds(row.desktopVulkan)}</td><td class="num">${seconds(row.desktopCuda)}</td>` +
            `<td class="num">${seconds(row.desktopIgpu)}</td>` +
            `<td class="num">${seconds(row.androidGpu)}</td><td class="num">${seconds(row.androidHexagon)}</td>` +
            `<td class="num">${seconds(row.androidQnn)}</td><td class="num">${seconds(row.androidLitert)}</td>${mine}</tr>`;
    });
    table.innerHTML = `${head}<tbody>${rows.join("")}</tbody>`;
    const note = document.getElementById("benchNote");
    if (note) {
        note.textContent = t("bench.tableNote", { date: BENCH_SOURCE.date, commit: BENCH_SOURCE.commit });
    }
}

export function renderMobileTable(table) {
    if (!table) return;
    const modelCols = MOBILE_MODELS.map((m) => `<th>${m.name}<br><span class="dim">${m.size}², ${tp("bench.steps", m.steps)}</span></th>`).join("");
    const head = `<thead><tr><th>${t("bench.colChip")}</th><th>${t("bench.colEngine")}</th>${modelCols}</tr></thead>`;
    const rows = MOBILE_SOC_ROWS.map((row) => {
        const cells = MOBILE_MODELS.map((m) => `<td class="num">${seconds(row.times[m.key])}</td>`).join("");
        return `<tr><td><b>${row.chip}</b> <span class="dim">(${row.code})</span><br><span class="dim">${row.examples}</span></td>` +
            `<td class="dim">${row.engine}</td>${cells}</tr>`;
    });
    table.innerHTML = `${head}<tbody>${rows.join("")}</tbody>`;
}

export function median(values) {
    const sorted = [...values].sort((a, b) => a - b);
    const mid = sorted.length >> 1;
    return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}
