import { t } from "./i18n.js";

// Warm seconds per image on the reference machines (RTX 5090 Laptop GPU; Galaxy S23 Ultra). The web
// columns come from repeated warm images in Chrome (2026-10-06): `web` with the laptop GPU at about
// 90 W, `web170` in its 170 W mode (168 W median draw), each model in a fresh tab. `desktop` is
// desktop app on native ggml-vulkan with --vae-conv-direct, 170 W mode, new prompt each image
// (2026-10-06). Android is the native app on the S23 Ultra (2026-10-06), new prompt each image:
// `androidGpu` on Vulkan (Adreno 740), `androidNpu` on the Hexagon NPU through ggml-hexagon.
// null = not measured. `reference`: a non-commercial model, measured for comparison only; Brulion
// doesn't offer it (wiki/licensing.md).
export const BENCH_ROWS = [
    { preset: "sd-turbo", name: "SD-Turbo", size: 512, steps: 1, web: 0.77, web170: 1.0, desktop: 0.42, androidGpu: 8, androidNpu: 1.5 },
    { preset: "flux2-klein-4b", name: "FLUX.2 Klein 4B", size: 512, steps: 4, web: 3.76, web170: 2.6, desktop: 1.13, androidGpu: null, androidNpu: null },
    { preset: "z-image-turbo", name: "Z-Image Turbo", size: 512, steps: 8, web: 8.1, web170: 5.2, desktop: 2.05, androidGpu: null, androidNpu: null },
    { preset: "anima-turbo", name: "Anima Turbo", reference: true, size: 768, steps: 10, web: 11.1, web170: 7.4, desktop: 2.45, androidGpu: null, androidNpu: null },
    { preset: "sdxl-lightning", name: "SDXL + Lightning", size: 1024, steps: 4, web: 14.5, web170: 7.8, desktop: 2.47, androidGpu: null, androidNpu: null },
    { preset: "krea2-turbo", name: "Krea 2 Turbo", reference: "filters", size: 1024, steps: 8, web: 66, web170: 47.6, desktop: 14, androidGpu: null, androidNpu: null },
    { preset: "qwen-image-2.1", name: "Qwen-Image 2.1", reference: true, size: 512, steps: 16, web: 38, web170: 26.8, desktop: 8.6, androidGpu: null, androidNpu: null },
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
    return `~${value < 10 ? value.toFixed(1) : Math.round(value)} s`;
}

export function renderTable(table, yours) {
    const head = `<thead><tr><th>${t("bench.colModel")}</th><th>${t("bench.colImage")}</th><th>${t("bench.colWeb", { w: "~90" })}</th><th>${t("bench.colWeb", { w: 170 })}</th>` +
        `<th>${t("bench.colDesktop")}</th><th>${t("bench.colAndroidGpu")}</th><th>${t("bench.colAndroidNpu")}</th>${yours ? `<th>${t("bench.you")}</th>` : ""}</tr></thead>`;
    const rows = BENCH_ROWS.map((row) => {
        const steps = row.steps === 1 ? t("bench.step") : t("bench.steps", { n: row.steps });
        const mine = yours ? `<td class="num">${row.preset === BENCH_PRESET ? `<b>${yours.toFixed(2)} s</b>` : `<span class="dim">—</span>`}</td>` : "";
        return `<tr${yours && row.preset === BENCH_PRESET ? ` class="you"` : ""}><td>${row.name}${row.reference ? `<br><span class="dim">${t(row.reference === "filters" ? "bench.referenceFilters" : "bench.reference")}</span>` : ""}</td>` +
            `<td class="dim">${row.size}², ${steps}</td><td class="num">${seconds(row.web)}</td><td class="num">${seconds(row.web170)}</td>` +
            `<td class="num">${seconds(row.desktop)}</td><td class="num">${seconds(row.androidGpu)}</td><td class="num">${seconds(row.androidNpu)}</td>${mine}</tr>`;
    });
    table.innerHTML = `${head}<tbody>${rows.join("")}</tbody>`;
}

export function median(values) {
    const sorted = [...values].sort((a, b) => a - b);
    const mid = sorted.length >> 1;
    return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}
