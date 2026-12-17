// Generates static, pre-rendered HTML pages for crawlers and AI bots (no JS required):
//   benchmarks.html, pl/benchmarks.html  -> /benchmarks, /pl/benchmarks
//   models.html,     pl/models.html      -> /models,     /pl/models
//   desktop.html,    pl/desktop.html     -> /desktop,    /pl/desktop
// Uses the exact same .nav-rail + .shell + .topbar layout as index.html so the whole site shares one UI.
// All numbers and model details come directly from benchmarks.js, catalog.json and i18n.js.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export const STATIC_PAGES = [
    "benchmarks.html", "pl/benchmarks.html",
    "models.html", "pl/models.html",
    "desktop.html", "pl/desktop.html",
];

const THEME_SCRIPT = `<script>
(() => {
    const k = "sd-web.theme", ok = ["auto", "light", "dark"];
    const apply = (v) => {
        if (v === "auto") delete document.documentElement.dataset.theme;
        else document.documentElement.dataset.theme = v;
        document.querySelectorAll("[data-theme-choice]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.themeChoice === v)));
    };
    let cur = "auto";
    try { cur = localStorage.getItem(k) ?? "auto"; } catch {}
    apply(ok.includes(cur) ? cur : "auto");
    document.querySelectorAll("[data-theme-choice]").forEach((b) => {
        b.onclick = () => {
            cur = b.dataset.themeChoice;
            apply(cur);
            try { localStorage.setItem(k, cur); } catch {}
        };
    });
})();
</script>`;

function renderChrome({ lang, active, heading, otherHref, appHref, t, site }) {
    const prefix = lang === "pl" ? "/pl" : "";
    const homeHref = lang === "pl" ? "/pl/" : "/";
    const otherLang = lang === "pl" ? "en" : "pl";
    const otherLabel = lang === "pl" ? "EN" : "PL";
    const cur = (id) => (active === id ? ' aria-current="page"' : "");

    return `<a id="skipLink" class="skip-link" href="#main">${esc(t("nav.skip", {}, lang))}</a>
<nav class="nav-rail" aria-label="${esc(t("nav.label", {}, lang))}">
    <a class="brand" href="${homeHref}"><span class="brand-mark" aria-hidden="true">✦</span><span class="brand-name" translate="no">${esc(site.name)}</span></a>
    <a href="${homeHref}#create">
        <svg class="ink nav-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20 L5 15 L16 4 L20 8 L9 19 Z"/><path d="M13.5 6.5 L17.5 10.5"/></svg>
        <span>${esc(t("nav.create", {}, lang))}</span></a>
    <a href="${homeHref}#gallery">
        <svg class="ink nav-icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M4 18 L10 12 L14 16 L16 14 L20 18"/><circle cx="16" cy="9" r="1.6"/></svg>
        <span>${esc(t("nav.gallery", {}, lang))}</span></a>
    <a href="${prefix}/models"${cur("models")}>
        <svg class="ink nav-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 L20 7.5 L12 12 L4 7.5 Z"/><path d="M4 12 L12 16.5 L20 12"/><path d="M4 16.5 L12 21 L20 16.5"/></svg>
        <span>${esc(t("nav.models", {}, lang))}</span></a>
    <a href="${prefix}/benchmarks"${cur("benchmarks")}>
        <svg class="ink nav-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 17 A8 8 0 1 1 20 17"/><path d="M12 16 L16 9"/><circle cx="12" cy="16" r="1.4"/></svg>
        <span>${esc(t("nav.benchmarks", {}, lang))}</span></a>
    <a href="${prefix}/desktop"${cur("desktop")}>
        <svg class="ink nav-icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="2.5" y="4" width="14" height="10" rx="1.5"/><path d="M6 18 H13"/><rect x="16" y="8" width="6" height="12" rx="1.5"/></svg>
        <span>${esc(t("nav.apps", {}, lang))}</span></a>
    <a href="${homeHref}#help">
        <svg class="ink nav-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M9.5 9.5 A2.5 2.5 0 1 1 13 11.8 C12.3 12.2 12 12.8 12 13.6"/><circle cx="12" cy="17" r=".6"/></svg>
        <span>${esc(t("nav.help", {}, lang))}</span></a>
    <a href="${homeHref}#about">
        <svg class="ink nav-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11 V17"/><circle cx="12" cy="7.5" r=".6"/></svg>
        <span>${esc(t("nav.about", {}, lang))}</span></a>
</nav>

<div class="shell">
<header class="topbar">
    <h2 class="view-title">${esc(heading)}</h2>
    <div class="top-actions">
        <a class="btn ghost lang-link" href="${otherHref}" hreflang="${otherLang}" title="Language / Język" translate="no">${otherLabel}</a>
        <div class="theme-switch" role="group" aria-label="${esc(t("theme.toggle", {}, lang))}">
            <button type="button" class="ghost icon" data-theme-choice="auto" title="${esc(t("theme.auto", {}, lang))}" aria-label="${esc(t("theme.auto", {}, lang))}" translate="no">◐</button>
            <button type="button" class="ghost icon" data-theme-choice="light" title="${esc(t("theme.light", {}, lang))}" aria-label="${esc(t("theme.light", {}, lang))}" translate="no">☀</button>
            <button type="button" class="ghost icon" data-theme-choice="dark" title="${esc(t("theme.dark", {}, lang))}" aria-label="${esc(t("theme.dark", {}, lang))}" translate="no">☾</button>
        </div>
        <a class="btn primary" href="${appHref}">${esc(t("seo.openInApp", {}, lang))}</a>
    </div>
</header>

<main id="main" tabindex="-1">`;
}

function layout({ lang, slug, hash, heading, title, desc, body, t, site }) {
    const base = site.domain ? `https://${site.domain}` : "https://brulion.si";
    const enUrl = `${base}/${slug}`;
    const plUrl = `${base}/pl/${slug}`;
    const canonical = lang === "pl" ? plUrl : enUrl;
    const otherHref = lang === "pl" ? `/${slug}` : `/pl/${slug}`;
    const appHref = `${lang === "pl" ? "/pl/" : "/"}${hash ? `#${hash}` : ""}`;

    return `<!doctype html>
<!-- Generated by tools/build-pages.mjs from benchmarks.js, catalog.json and i18n.js. -->
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<link rel="icon" href="/favicon.ico" sizes="any">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${esc(canonical)}">
<link rel="alternate" hreflang="en" href="${esc(enUrl)}">
<link rel="alternate" hreflang="pl" href="${esc(plUrl)}">
<link rel="alternate" hreflang="x-default" href="${esc(enUrl)}">
<meta property="og:type" content="website">
<meta property="og:url" content="${esc(canonical)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:site_name" content="${esc(site.name)}">
<link rel="stylesheet" href="/styles.css">
</head>
<body>
${renderChrome({ lang, active: slug, heading, otherHref, appHref, t, site })}
${body}
</main>
</div>
${THEME_SCRIPT}
</body>
</html>
`;
}

function renderBenchmarksPage(lang, { t, BENCH_SOURCE, renderTableHtml, renderMobileTableHtml, renderLegendHtml }) {
    const appHref = `${lang === "pl" ? "/pl/" : "/"}#benchmarks`;
    const body = `<div class="static-head">
    <div>
        <h1>${esc(t("bench.title", {}, lang))}</h1>
        <p class="lead">${esc(t("bench.lead", {}, lang))}</p>
    </div>
    <a class="btn primary" href="${appHref}">${esc(t("bench.run", {}, lang))}</a>
</div>
<section class="card">
    <h3 class="card-title">${esc(t("bench.tableTitle", {}, lang))}</h3>
    <div class="table-wrap"><table id="benchTable" class="table">${renderTableHtml(null, lang)}</table></div>
    <div class="bench-legend">${renderLegendHtml(false, lang)}</div>
    <p class="help">${esc(t("bench.tableNote", { date: BENCH_SOURCE.date, commit: BENCH_SOURCE.commit }, lang))}</p>
</section>
<section class="card bench-mobile-card">
    <h3 class="card-title">${esc(t("bench.mobileTitle", {}, lang))}</h3>
    <p class="help">${esc(t("bench.mobileLead", {}, lang))}</p>
    <div class="table-wrap"><table id="benchMobileTable" class="table">${renderMobileTableHtml(lang)}</table></div>
    <div class="bench-legend">${renderLegendHtml(true, lang)}</div>
    <p class="help">${esc(t("bench.mobileNote", {}, lang))}</p>
</section>`;
    return {
        slug: "benchmarks",
        hash: "benchmarks",
        heading: t("nav.benchmarks", {}, lang),
        title: t("seo.benchmarksTitle", {}, lang),
        desc: t("seo.benchmarksDesc", {}, lang),
        body,
    };
}

function renderModelsPage(lang, { t, tp, formatNumber, CATALOG }) {
    const appHref = `${lang === "pl" ? "/pl/" : "/"}#models`;
    const cards = Object.entries(CATALOG)
        .filter(([, m]) => m.platforms.includes("web") || m.platforms.includes("desktop"))
        .map(([, m]) => {
            const name = typeof m.name === "object" ? (m.name[lang] ?? m.name.en) : m.name;
            const note = typeof m.note === "object" ? (m.note[lang] ?? m.note.en) : (m.note ?? "");
            const g = m.gen ?? {};
            const dims = g.width && g.height ? `${g.width}×${g.height}` : "";
            const steps = g.steps ? tp("bench.steps", g.steps, {}, lang) : "";
            const gb = m.gb ? `${formatNumber(m.gb, { maximumFractionDigits: 1 }, lang)} GB` : "";
            const vram = m.vramGb ? `${m.vramGb} GB VRAM` : "";
            const plats = m.platforms.join(" · ");
            const meta = [dims, steps, g.cfg ? `CFG ${g.cfg}` : "", gb, vram, plats].filter(Boolean).map((x) => `<span>${esc(x)}</span>`).join(" · ");
            return `    <article class="card">
        <h3 class="card-title">${esc(name)}</h3>
        <p class="static-model-meta">${meta}</p>
        <p class="help">${esc(note)}</p>
    </article>`;
        }).join("\n");
    const body = `<div class="static-head">
    <div>
        <h1>${esc(t("models.title", {}, lang))}</h1>
        <p class="lead">${esc(t("models.lead", {}, lang))}</p>
    </div>
    <a class="btn primary" href="${appHref}">${esc(t("seo.openInApp", {}, lang))}</a>
</div>
<div class="static-models">
${cards}
</div>`;
    return {
        slug: "models",
        hash: "models",
        heading: t("nav.models", {}, lang),
        title: t("seo.modelsTitle", {}, lang),
        desc: t("seo.modelsDesc", {}, lang),
        body,
    };
}

function renderDesktopPage(lang, { t, BENCH_ROWS, formatNumber }) {
    const appHref = `${lang === "pl" ? "/pl/" : "/"}#apps`;
    const benchHref = `${lang === "pl" ? "/pl" : ""}/benchmarks`;
    const speedRows = BENCH_ROWS.filter((r) => !r.reference && r.web > 0 && r.desktopCuda > 0).map((r) => {
        const ratio = Math.floor((r.web / r.desktopCuda) * 10 + 1e-9) / 10;
        return `<tr><td>${esc(r.name)}</td><td class="num">~${formatNumber(r.web, { maximumFractionDigits: r.web < 10 ? 1 : 0 }, lang)} s</td><td class="num">~${formatNumber(r.desktopCuda, { maximumFractionDigits: r.desktopCuda < 10 ? 1 : 0 }, lang)} s</td><td class="num"><b>${formatNumber(ratio, { minimumFractionDigits: 1, maximumFractionDigits: 1 }, lang)}×</b></td></tr>`;
    }).join("");
    const body = `<div class="static-head">
    <div>
        <h1>${esc(t("apps.title", {}, lang))}</h1>
        <p class="lead">${esc(t("apps.lead", {}, lang))}</p>
    </div>
    <a class="btn primary" href="${appHref}">${esc(t("seo.openInApp", {}, lang))}</a>
</div>
<div class="apps-grid">
    <article class="card app-card">
        <h3>${esc(t("apps.webTitle", {}, lang))}</h3>
        <p class="help">${esc(t("apps.webTag", {}, lang))}</p>
        <ul>
            <li>${esc(t("apps.web1", {}, lang))}</li>
            <li>${esc(t("apps.web2", {}, lang))}</li>
            <li>${esc(t("apps.web3", {}, lang))}</li>
        </ul>
        <a class="btn primary" href="${lang === "pl" ? "/pl/" : "/"}">${esc(t("apps.webCta", {}, lang))}</a>
    </article>
    <article class="card app-card">
        <h3>${esc(t("apps.desktopTitle", {}, lang))}</h3>
        <p class="help">${esc(t("apps.desktopTag", {}, lang))}</p>
        <ul>
            <li>${esc(t("apps.desktop1", {}, lang))}</li>
            <li>${esc(t("apps.desktop2", {}, lang))}</li>
            <li>${esc(t("apps.desktop3", {}, lang))}</li>
            <li>${esc(t("apps.desktop4", {}, lang))}</li>
        </ul>
        <a class="btn secondary" href="${appHref}">${esc(t("seo.openInApp", {}, lang))}</a>
    </article>
    <article class="card app-card">
        <h3>${esc(t("apps.androidTitle", {}, lang))}</h3>
        <p class="help">${esc(t("apps.androidTag", {}, lang))}</p>
        <ul>
            <li>${esc(t("apps.android1", {}, lang))}</li>
            <li>${esc(t("apps.android2", {}, lang))}</li>
            <li>${esc(t("apps.android3", {}, lang))}</li>
            <li>${esc(t("apps.android4", {}, lang))}</li>
        </ul>
        <a class="btn secondary" href="${benchHref}">${esc(t("bench.mobileTitle", {}, lang))}</a>
    </article>
</div>
<section class="card bench-mobile-card">
    <h3 class="card-title">${esc(t("bench.groupDesktop", {}, lang))} (${esc(t("bench.comingSoon", {}, lang))}) vs ${esc(t("bench.colWeb", {}, lang))}</h3>
    <div class="table-wrap"><table class="table">
        <thead><tr><th>${esc(t("bench.colModel", {}, lang))}</th><th>${esc(t("bench.colWeb", {}, lang))}</th><th>Desktop CUDA</th><th>×</th></tr></thead>
        <tbody>${speedRows}</tbody>
    </table></div>
    <p class="help"><a href="${benchHref}">${esc(t("bench.tableTitle", {}, lang))} →</a></p>
</section>`;
    return {
        slug: "desktop",
        hash: "apps",
        heading: t("nav.apps", {}, lang),
        title: t("seo.desktopTitle", {}, lang),
        desc: t("seo.desktopDesc", {}, lang),
        body,
    };
}

export async function expectedPages() {
    const i18n = await import(pathToFileURL(join(root, "i18n.js")).href);
    const bench = await import(pathToFileURL(join(root, "benchmarks.js")).href);
    const { SITE } = await import(pathToFileURL(join(root, "config.js")).href);
    const { adaptCatalog } = await import(pathToFileURL(join(root, "catalog-schema.js")).href);
    const CATALOG = adaptCatalog(JSON.parse(readFileSync(join(root, "catalog.json"), "utf8")));
    const ctx = { ...i18n, ...bench, CATALOG };
    const out = {};
    for (const lang of ["en", "pl"]) {
        const prefix = lang === "pl" ? "pl/" : "";
        for (const fn of [renderBenchmarksPage, renderModelsPage, renderDesktopPage]) {
            const page = fn(lang, ctx);
            out[`${prefix}${page.slug}.html`] = layout({ lang, ...page, t: i18n.t, site: SITE });
        }
    }
    return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    mkdirSync(join(root, "pl"), { recursive: true });
    const pages = await expectedPages();
    for (const [rel, html] of Object.entries(pages)) {
        writeFileSync(join(root, rel), html, "utf8");
    }
    console.log(`pages written: ${Object.keys(pages).join(", ")}`);
}
