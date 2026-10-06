import { t } from "./i18n.js";

// Warm seconds per image on the reference machines (RTX 5090 Laptop GPU; Galaxy S23 Ultra). The web
// column comes from repeated warm images in Chrome with the GPU at about 89 W (2026-10-06, after the
// Wan VAE and loader fixes); desktop and Android come from the commit history and issues/.
// null = not measured.
export const BENCH_ROWS = [
    { preset: "sd-turbo", name: "SD-Turbo", size: 512, steps: 1, web: 0.77, desktop: null, android: 4 },
    { preset: "flux2-klein-4b", name: "FLUX.2 Klein 4B", size: 512, steps: 4, web: 3.76, desktop: null, android: null },
    { preset: "z-image-turbo", name: "Z-Image Turbo", size: 512, steps: 8, web: 8.1, desktop: null, android: null },
    { preset: "anima-turbo", name: "Anima Turbo", size: 768, steps: 10, web: 11.1, desktop: null, android: null },
    { preset: "sdxl-lightning", name: "SDXL + Lightning", size: 1024, steps: 4, web: 14.5, desktop: 15, android: null },
    { preset: "krea2-turbo", name: "Krea 2 Turbo", size: 1024, steps: 8, web: 66, desktop: 80, android: null },
    { preset: "qwen-image-2.1", name: "Qwen-Image 2.1", size: 512, steps: 8, web: 20.7, desktop: null, android: null },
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
    const head = `<thead><tr><th>${t("bench.colModel")}</th><th>${t("bench.colImage")}</th><th>${t("bench.colWeb")}</th>` +
        `<th>${t("bench.colDesktop")}</th><th>${t("bench.colAndroid")}</th>${yours ? `<th>${t("bench.you")}</th>` : ""}</tr></thead>`;
    const rows = BENCH_ROWS.map((row) => {
        const steps = row.steps === 1 ? t("bench.step") : t("bench.steps", { n: row.steps });
        const mine = yours ? `<td class="num">${row.preset === BENCH_PRESET ? `<b>${yours.toFixed(2)} s</b>` : `<span class="dim">—</span>`}</td>` : "";
        return `<tr${yours && row.preset === BENCH_PRESET ? ` class="you"` : ""}><td>${row.name}</td>` +
            `<td class="dim">${row.size}², ${steps}</td><td class="num">${seconds(row.web)}</td>` +
            `<td class="num">${seconds(row.desktop)}</td><td class="num">${seconds(row.android)}</td>${mine}</tr>`;
    });
    table.innerHTML = `${head}<tbody>${rows.join("")}</tbody>`;
}

export function median(values) {
    const sorted = [...values].sort((a, b) => a - b);
    const mid = sorted.length >> 1;
    return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}
