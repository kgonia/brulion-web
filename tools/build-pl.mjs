// Writes pl/index.html, the Polish page served at /pl/, from index.html: node tools/build-pl.mjs.
// The two differ only in <html lang>, the canonical link and the description (meta.description in
// i18n.js), so page text stays out of the server config; tools/check.mjs fails when the file is out
// of date.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const escape = (text) => text.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function buildPl(html, strings) {
    const replace = (from, to) => {
        if (!html.includes(from)) throw new Error(`index.html has no ${from}`);
        html = html.replace(from, to);
    };
    replace("<!doctype html>\n", "<!doctype html>\n<!-- Generated from index.html by tools/build-pl.mjs: edit index.html. -->\n");
    replace('<html lang="en">', '<html lang="pl">');
    replace('<link rel="canonical" href="https://brulion.si/">', '<link rel="canonical" href="https://brulion.si/pl/">');
    replace(`<meta name="description" content="${escape(strings.en["meta.description"])}">`,
            `<meta name="description" content="${escape(strings.pl["meta.description"])}">`);
    return html;
}

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

export async function expectedPl() {
    const { STRINGS } = await import(pathToFileURL(join(root, "i18n.js")).href);
    return buildPl(readFileSync(join(root, "index.html"), "utf8").replace(/\r\n/g, "\n"), STRINGS);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    mkdirSync(join(root, "pl"), { recursive: true });
    writeFileSync(join(root, "pl", "index.html"), await expectedPl());
    console.log("pl/index.html written");
}
