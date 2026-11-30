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
// doesn't offer it (wiki/licensing.md).
export const BENCH_ROWS = [
    {"preset": "sd-turbo", "name": "SD-Turbo", "size": 512, "steps": 1, "web": 0.58, "desktopVulkan": 0.36, "desktopCuda": 0.14, "desktopIgpu": 8.99, "androidGpu": 8.07, "androidHexagon": 1.93, "androidQnn": null, "androidLitert": null},
    {"preset": "sd15", "name": "Stable Diffusion 1.5", "size": 512, "steps": 20, "web": null, "desktopVulkan": null, "desktopCuda": null, "desktopIgpu": null, "androidGpu": null, "androidHexagon": null, "androidQnn": 7.2, "androidLitert": 9.72},
    {"preset": "flux2-klein-4b", "name": "FLUX.2 Klein 4B", "size": 512, "steps": 4, "web": 2.69, "desktopVulkan": 1.28, "desktopCuda": 0.76, "desktopIgpu": null, "androidGpu": null, "androidHexagon": null, "androidQnn": null, "androidLitert": null},
    {"preset": "z-image-turbo", "name": "Z-Image Turbo", "size": 512, "steps": 8, "web": 5.12, "desktopVulkan": 2.36, "desktopCuda": 1.77, "desktopIgpu": null, "androidGpu": null, "androidHexagon": null, "androidQnn": null, "androidLitert": null},
    {"preset": "anima-turbo", "name": "Anima Turbo", "reference": true, "size": 768, "steps": 10, "web": null, "desktopVulkan": 2.55, "desktopCuda": 2.11, "desktopIgpu": null, "androidGpu": null, "androidHexagon": null, "androidQnn": null, "androidLitert": null},
    {"preset": "sdxl-lightning", "name": "SDXL + Lightning", "size": 1024, "steps": 4, "web": 7.65, "desktopVulkan": 2.57, "desktopCuda": 1.4, "desktopIgpu": null, "androidGpu": null, "androidHexagon": null, "androidQnn": 22.94, "androidLitert": 24.2},
    {"preset": "animagine", "name": "Animagine XL 4.0", "size": 1024, "steps": 4, "web": null, "desktopVulkan": 2.08, "desktopCuda": 1.05, "desktopIgpu": null, "androidGpu": null, "androidHexagon": null, "androidQnn": 25.29, "androidLitert": 26.94},
    {"preset": "illustrious", "name": "Illustrious XL", "size": 1024, "steps": 8, "web": null, "desktopVulkan": 4.64, "desktopCuda": 3.09, "desktopIgpu": null, "androidGpu": null, "androidHexagon": null, "androidQnn": 43.52, "androidLitert": null},
    {"preset": "krea2-turbo", "name": "Krea 2 Turbo", "size": 1024, "steps": 8, "web": 51.79, "desktopVulkan": 15.96, "desktopCuda": 14.42, "desktopIgpu": null, "androidGpu": null, "androidHexagon": null, "androidQnn": null, "androidLitert": null},
    {"preset": "qwen-image-2.1", "name": "Qwen-Image 2.1", "reference": true, "size": 512, "steps": 16, "web": null, "desktopVulkan": 9.47, "desktopCuda": 8.2, "desktopIgpu": null, "androidGpu": null, "androidHexagon": null, "androidQnn": null, "androidLitert": null},
];

export const BENCH_SOURCE = {"commit": "6e79b6c", "date": "2026-10-16", "power": "high", "builds": {"desktop-cuda": "3431656e", "desktop-igpu": "4d5b9291", "desktop-vulkan": "4d5b9291", "phone-gpu": "267d46f2", "phone-litert": "8509b69e", "phone-npu": "8509b69e", "phone-qnn": "8509b69e", "web": "cd8f8b75"}, "gpu": "NVIDIA GeForce RTX 5090 Laptop GPU"};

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
        `<th rowspan="2">${t("bench.colWeb")}</th><th colspan="3" class="group">${t("bench.groupDesktop")}</th>` +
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

export function median(values) {
    const sorted = [...values].sort((a, b) => a - b);
    const mid = sorted.length >> 1;
    return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}
