// Downloads the pinned third-party files the page needs to mark images (ONNX Runtime Web, the
// TrustMark models and helpers, c2pa-web), exactly as the CMake build does, without CMake:
//
//     node tools/fetch-vendor.mjs --out <dir>
//
// <dir> is usually an unpacked release package (sd-web.js, sd-web.wasm, THIRD_PARTY_LICENSES.txt),
// served with `python tools/serve.py --engine <dir>`. The list, its URLs and SHA-256 come from
// SD_WEB_DOWNLOADS in CMakeLists.txt, so both stay one list. A file already there with the right
// hash is kept; a download that doesn't match is not written.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const PAGE = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export function pinnedDownloads(cmake = readFileSync(join(PAGE, "CMakeLists.txt"), "utf8")) {
    const variables = Object.fromEntries([...cmake.matchAll(/^set\((SD_WEB_\w+) ([^\s)]+)\)/gm)].map((m) => [m[1], m[2]]));
    const block = /set\(SD_WEB_DOWNLOADS\s([\s\S]*?)\n\)/.exec(cmake)?.[1];
    if (!block) throw new Error("SD_WEB_DOWNLOADS not found in CMakeLists.txt");
    return [...block.matchAll(/"([^"]+)"/g)].map(([, entry]) => {
        const [path, url, sha256] = entry.replace(/\$\{(\w+)\}/g, (_, name) => {
            if (!(name in variables)) throw new Error(`unknown CMake variable ${name} in ${entry}`);
            return variables[name];
        }).split("|");
        if (!/^[\w./-]+$/.test(path) || path.split("/").includes("..") || !url.startsWith("https://") || !/^[0-9a-f]{64}$/.test(sha256)) {
            throw new Error(`unexpected entry in SD_WEB_DOWNLOADS: ${entry}`);
        }
        return { path, url, sha256 };
    });
}

const sha256Of = (bytes) => createHash("sha256").update(bytes).digest("hex");

async function main() {
    const at = process.argv.indexOf("--out");
    const out = at > 0 ? process.argv[at + 1] : undefined;
    if (!out || process.argv.length !== 4) {
        console.error("usage: node tools/fetch-vendor.mjs --out <dir>");
        process.exit(2);
    }
    const files = pinnedDownloads();
    let failed = 0;
    for (const { path, url, sha256 } of files) {
        const target = join(out, path);
        if (existsSync(target) && sha256Of(readFileSync(target)) === sha256) {
            console.log(`ok       ${path}`);
            continue;
        }
        try {
            const response = await fetch(url);
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const bytes = Buffer.from(await response.arrayBuffer());
            const actual = sha256Of(bytes);
            if (actual !== sha256) throw new Error(`SHA-256 ${actual}, expected ${sha256}`);
            mkdirSync(dirname(target), { recursive: true });
            writeFileSync(`${target}.part`, bytes);
            renameSync(`${target}.part`, target);
            console.log(`fetched  ${path} (${bytes.length} bytes)`);
        } catch (e) {
            failed++;
            console.error(`FAILED   ${path} from ${url}: ${e.message}`);
        }
    }
    console.log(failed ? `${failed} of ${files.length} files failed` : `${files.length} files in ${resolve(out)}`);
    process.exit(failed ? 1 : 0);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
