// Writes pl/index.html, the Polish page served at /pl/, from index.html: node tools/build-pl.mjs.
// The two differ only in <html lang>, the title, the canonical/OG URLs, the description/OG text
// (page.title and meta.description in i18n.js) and the links to the other language, so page text
// stays out of the server config; tools/check.mjs fails when the file is out of date. The links
// matter before scripts run: a crawler would otherwise follow "pl/" from /pl/ into /pl/pl/.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const escape = (text) => text.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function buildPl(html, strings, siteName = "Brulion") {
    const replace = (from, to) => {
        if (!html.includes(from)) throw new Error(`index.html has no ${from}`);
        html = html.replace(from, to);
    };
    const titleEn = strings.en["page.title"].replace("{name}", siteName);
    const titlePl = strings.pl["page.title"].replace("{name}", siteName);
    replace("<!doctype html>\n", "<!doctype html>\n<!-- Generated from index.html by tools/build-pl.mjs: edit index.html. -->\n");
    replace('<html lang="en">', '<html lang="pl">');
    replace(`<title data-i18n="page.title">${escape(titleEn)}</title>`,
            `<title data-i18n="page.title">${escape(titlePl)}</title>`);
    replace(`<meta name="description" content="${escape(strings.en["meta.description"])}">`,
            `<meta name="description" content="${escape(strings.pl["meta.description"])}">`);
    replace('<link rel="canonical" href="https://brulion.si/">', '<link rel="canonical" href="https://brulion.si/pl/">');
    replace('<meta property="og:url" content="https://brulion.si/">', '<meta property="og:url" content="https://brulion.si/pl/">');
    replace(`<meta property="og:title" content="${escape(titleEn)}">`,
            `<meta property="og:title" content="${escape(titlePl)}">`);
    replace(`<meta property="og:description" content="${escape(strings.en["meta.description"])}">`,
            `<meta property="og:description" content="${escape(strings.pl["meta.description"])}">`);
    replace('<a id="langToggle" class="btn ghost lang-link" href="pl/" hreflang="pl" title="Language / Język" translate="no">PL</a>',
            '<a id="langToggle" class="btn ghost lang-link" href="../" hreflang="en" title="Language / Język" translate="no">EN</a>');
    replace('<a id="langBannerLink" class="btn secondary" href="pl/" hreflang="pl"></a>', '<a id="langBannerLink" class="btn secondary" href="../" hreflang="en"></a>');
    return html;
}

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

export async function expectedPl() {
    const { STRINGS } = await import(pathToFileURL(join(root, "i18n.js")).href);
    const { SITE } = await import(pathToFileURL(join(root, "config.js")).href);
    return buildPl(readFileSync(join(root, "index.html"), "utf8").replace(/\r\n/g, "\n"), STRINGS, SITE.name);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    mkdirSync(join(root, "pl"), { recursive: true });
    writeFileSync(join(root, "pl", "index.html"), await expectedPl());
    console.log("pl/index.html written");
}
