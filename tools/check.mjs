// Checks the page's text and files: node tools/check.mjs (from examples/web or anywhere).
// Fails when a text exists in one language only, a plural form is missing, a key used by the page
// or the scripts doesn't exist, index.html holds text that isn't translated, or a module a shipped
// file imports is missing from ui-files.cmake.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (file) => readFileSync(join(root, file), "utf8");
const { STRINGS, DESKTOP } = await import("../i18n.js");
const { adaptCatalog } = await import("../catalog-schema.js");
const catalogJson = JSON.parse(read("catalog.json"));
const { CHANGELOG } = await import("../changelog.js");
const { SITE } = await import("../config.js");

const problems = [];
const languages = Object.keys(STRINGS);

// ---------- every key in every language, plural forms complete ----------

function checkTable(name, table) {
    const all = new Set(Object.values(table).flatMap(Object.keys));
    for (const lang of languages) {
        for (const key of all) {
            const value = table[lang]?.[key];
            if (value === undefined) {
                problems.push(`${name}: "${key}" has no ${lang} text`);
            } else if (typeof value === "object") {
                const needed = new Intl.PluralRules(lang).resolvedOptions().pluralCategories;
                const missing = needed.filter((category) => !value[category]);
                if (missing.length) problems.push(`${name}: "${key}" (${lang}) lacks the plural forms ${missing.join(", ")}`);
            }
        }
    }
}
checkTable("STRINGS", STRINGS);
checkTable("DESKTOP", DESKTOP);

// ---------- data with inline { en, pl } texts ----------

function checkInline(where, value) {
    if (value && typeof value === "object") {
        for (const lang of languages) {
            if (!value[lang]) problems.push(`${where}: no ${lang} text`);
        }
    }
}
// catalog.json: the adapter's rules (schema, known keys, every file listed, unique keys), and
// stricter ones for the web: https on disk, every page language for a web model's texts, and a
// licence the About page can link to.
let CATALOG = {};
try {
    CATALOG = adaptCatalog(catalogJson);
} catch (e) {
    problems.push(e.message);
}
const shippedLicenses = new Set(read("ui-files.cmake").match(/set\(SD_WEB_MODEL_LICENSES([^)]*)\)/)[1].split(/\s+/).filter(Boolean));
for (const [key, model] of Object.entries(catalogJson.models ?? {})) {
    for (const entry of [model, ...(model.versions ?? [])]) {
        for (const url of [...Object.values(entry.urls ?? {}), ...(entry.loras ?? []).map((lora) => lora.url)]) {
            if (!String(url).startsWith("https://")) problems.push(`catalog.json: ${key}: ${url} is not an https URL`);
        }
    }
}
// The download size the apps show is gb: it must match the files (decimal GB, one decimal).
for (const [key, model] of Object.entries(CATALOG)) {
    const bytes = Object.values(model.files).reduce((sum, [size]) => sum + size, 0);
    if (Math.abs(model.gb - bytes / 1e9) > 0.05) problems.push(`catalog ${key}: gb ${model.gb} but its files are ${(bytes / 1e9).toFixed(2)} GB`);
}
for (const [key, model] of Object.entries(CATALOG)) {
    if (!model.platforms.includes("web")) continue;
    checkInline(`catalog ${key} name`, model.name);
    checkInline(`catalog ${key} note`, model.note);
    for (const license of model.licenses) {
        if (!shippedLicenses.has(license)) problems.push(`catalog ${key}: licence ${license} is not in SD_WEB_MODEL_LICENSES`);
    }
}
CHANGELOG.forEach(({ date, items }) => items.forEach((item, i) => checkInline(`changelog ${date} item ${i + 1}`, item)));
for (const [slot, sponsor] of Object.entries(SITE.sponsors ?? {})) {
    for (const field of ["title", "text", "label"]) checkInline(`config sponsor ${slot} ${field}`, sponsor[field]);
}
(SITE.footerLinks ?? []).forEach((item, i) => {
    for (const field of ["url", "label"]) checkInline(`config footerLinks[${i}] ${field}`, item?.[field]);
});

// ---------- pl/index.html is index.html for /pl/ (tools/build-pl.mjs) ----------

try {
    const { buildFaqMainEntity, expectedPl, visibleFaqKeys } = await import("./build-pl.mjs");
    const plHtml = read("pl/index.html").replace(/\r\n/g, "\n");
    if (plHtml !== await expectedPl()) {
        problems.push("pl/index.html is out of date: run node tools/build-pl.mjs");
    }
    if (!plHtml.includes(`<h1 class="web-only" data-i18n="page.heading">${STRINGS.pl["page.heading"]}</h1>`)) {
        problems.push("pl/index.html: #view-create H1 does not carry Polish text");
    }
    const faqPairs = visibleFaqKeys(read("index.html").replace(/\r\n/g, "\n"));
    for (const [qKey, aKey] of faqPairs) {
        if (!plHtml.includes(`data-i18n="${qKey}">${STRINGS.pl[qKey]}<`) || !plHtml.includes(`data-i18n="${aKey}">${STRINGS.pl[aKey]}<`)) {
            problems.push(`pl/index.html: FAQ ${qKey}/${aKey} does not carry Polish text`);
        }
    }
    for (const [file, lang] of [["index.html", "en"], ["pl/index.html", "pl"]]) {
        const src = read(file).replace(/\r\n/g, "\n");
        const m = src.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
        const faq = m ? JSON.parse(m[1])["@graph"]?.find((n) => n["@type"] === "FAQPage") : null;
        const expected = buildFaqMainEntity(STRINGS, lang, faqPairs);
        if (!faq || JSON.stringify(faq.mainEntity) !== JSON.stringify(expected)) {
            problems.push(`${file}: JSON-LD FAQPage does not match visible FAQ (${lang}): run node tools/build-pl.mjs`);
        }
    }
} catch (e) {
    problems.push(`pl/index.html: ${e.message}`);
}

if (existsSync(join(root, "tools/check-extra.mjs"))) {
    try {
        const { checkExtra } = await import("./check-extra.mjs");
        for (const msg of await checkExtra(root, read)) problems.push(msg);
    } catch (e) {
        problems.push(`check-extra: ${e.message}`);
    }
}

// ---------- keys used by index.html ----------

const html = read("index.html");
// Desktop-only elements may use keys that only DESKTOP has.
const exists = (key) => STRINGS.en[key] !== undefined || DESKTOP.en[key] !== undefined;
for (const [, attr, value] of html.matchAll(/\sdata-i18n(-html|-attr)?="([^"]*)"/g)) {
    const keys = attr === "-attr" ? value.split(";").map((pair) => pair.split(":")[1]) : [value];
    for (const key of keys) {
        if (!exists(key)) problems.push(`index.html: data-i18n${attr ?? ""} uses the missing key "${key}"`);
    }
}

// ---------- keys used by the scripts ----------

// A string literal shaped like a key ("status.loaded") whose prefix is a key prefix must be a key.
// Keys built at run time can't be checked; the ones known to be fine are listed here.
const DYNAMIC = new Set([]);
const prefixes = new Set(Object.keys(STRINGS.en).map((key) => key.split(".")[0]));
const NOT_KEYS = /^(model\.args|sd-web\.\w+)$/;
const SCRIPTS = ["main.js", "gallery.js", "benchmarks.js", "host.js", "provenance.js", "safety.js", "storage.js", "telemetry.js",
                 "worker.js", "catalog.js", "catalog-schema.js", "composer.js", "config.js", "queue.js", "queue-store.js", "funnel.js",
                 "device.js", "webmcp.js", "waitlist.js"];
for (const file of SCRIPTS) {
    const code = read(file).replace(/^\s*\/\/.*$/gm, "");
    const reported = new Set();
    for (const [, key] of code.matchAll(/["'`]([a-z][a-zA-Z0-9]*\.[a-zA-Z0-9]+)["'`]/g)) {
        if (prefixes.has(key.split(".")[0]) && !exists(key) && !DYNAMIC.has(key) && !NOT_KEYS.test(key) && !reported.has(key)) {
            reported.add(key);
            problems.push(`${file}: "${key}" looks like a text key but doesn't exist`);
        }
    }
    // A literal handed to t() or tp() is a key whatever its prefix.
    for (const [, key] of code.matchAll(/\btp?\(\s*["']([^"'`]+)["']/g)) {
        if (!exists(key) && !reported.has(key)) {
            reported.add(key);
            problems.push(`${file}: t("${key}") uses a key that doesn't exist`);
        }
    }
    // t() gives a plural text's "other" form, which in Polish is the fraction form ("4 kroku").
    for (const [, key] of code.matchAll(/\bt\(\s*["']([^"'`]+)["']/g)) {
        if ([STRINGS, DESKTOP].some((table) => Object.values(table).some((strings) => typeof strings[key] === "object"))) {
            problems.push(`${file}: t("${key}") on a text with plural forms: use tp()`);
        }
    }
}

// ---------- text in index.html outside data-i18n ----------

// Walks the markup with a small tokenizer (the page has no unusual constructs). Text counts as
// translated inside an element with data-i18n or data-i18n-html, and as deliberate inside
// translate="no" (names, symbols, technical terms); text inside aria-hidden="true" and text without
// letters (symbols, numbers) is skipped. title, aria-label, placeholder and alt need a
// data-i18n-attr entry the same way.
const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);
const SKIP_CONTENT = new Set(["script", "style"]);
const TEXT_ATTRS = ["title", "aria-label", "placeholder", "alt"];
const stack = [];
const covered = () => stack.some((el) => el.covered);
const lineOf = (index) => html.slice(0, index).split("\n").length;
const tokens = /<!--[\s\S]*?-->|<![^>]*>|<\/?([a-zA-Z][\w-]*)((?:\s+[\w:-]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*(\/?)>|[^<]+/g;
for (const match of html.matchAll(tokens)) {
    const [token, name, rawAttrs = "", selfClosing] = match;
    if (token.startsWith("<!")) continue;
    if (!name) {
        const text = token.replace(/&[a-z]+;|&#\d+;/g, " ").trim();
        if (/\p{L}/u.test(text) && !covered() && !SKIP_CONTENT.has(stack.at(-1)?.name)) {
            problems.push(`index.html:${lineOf(match.index)}: untranslated text "${text.slice(0, 60)}"`);
        }
        continue;
    }
    const tag = name.toLowerCase();
    if (token.startsWith("</")) {
        const at = stack.findLastIndex((el) => el.name === tag);
        if (at >= 0) stack.length = at;
        continue;
    }
    const attrs = Object.fromEntries([...rawAttrs.matchAll(/([\w:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)]
        .map(([, key, a, b, c]) => [key, a ?? b ?? c ?? ""]));
    const noTranslate = attrs.translate === "no" || stack.some((el) => el.noTranslate);
    const translatedAttrs = (attrs["data-i18n-attr"] ?? "").split(";").map((pair) => pair.split(":")[0]);
    for (const attr of TEXT_ATTRS) {
        if (attrs[attr] && !noTranslate && !translatedAttrs.includes(attr)) {
            problems.push(`index.html:${lineOf(match.index)}: <${tag} ${attr}="${attrs[attr]}"> has no data-i18n-attr`);
        }
    }
    if (VOID.has(tag) || selfClosing) continue;
    const hidden = attrs["aria-hidden"] === "true";
    stack.push({ name: tag, noTranslate, covered: noTranslate || hidden || "data-i18n" in attrs || "data-i18n-html" in attrs });
}

// ---------- every module a shipped file loads is shipped ----------

const cmake = read("ui-files.cmake");
const list = (name) => (cmake.match(new RegExp(`set\\(${name}([^)]*)\\)`))?.[1] ?? "").split(/\s+/).filter(Boolean);
// The page files, plus what the build adds next to them: the engine and the pinned vendor downloads.
const downloads = [...read("CMakeLists.txt").matchAll(/^\s*"([\w./-]+)\|https:/gm)].map(([, path]) => path);
const shipped = new Set([...list("SD_WEB_UI_FILES"), "worker.js"]);
const built = new Set(["sd-web.js", ...downloads]);
for (const file of shipped) {
    if (!file.endsWith(".js")) continue;
    const code = read(file);
    for (const [, target] of code.matchAll(/(?:from\s+|import\(\s*|new Worker\(\s*)["']\.\/([\w./-]+\.m?js)["']/g)) {
        if (!shipped.has(target) && !built.has(target)) problems.push(`${file} loads ./${target}, which ui-files.cmake doesn't ship`);
    }
}
for (const [, target] of html.matchAll(/<script[^>]*\ssrc="([\w./-]+\.js)"/g)) {
    if (!shipped.has(target)) problems.push(`index.html loads ${target}, which ui-files.cmake doesn't ship`);
}

if (problems.length) {
    console.error(problems.join("\n"));
    console.error(`\n${problems.length} problem(s)`);
    process.exit(1);
}
console.log(`check: ${Object.keys(STRINGS.en).length} keys in ${languages.join(", ")}, index.html and ${shipped.size} shipped files OK`);
