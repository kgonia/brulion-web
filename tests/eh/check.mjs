// Checks that a C++ catch works in a wasm build: eh_check.cpp, built with the engine's flags. LTO
// once dropped every catch, so a cancelled generation escaped the engine's cleanup.
// Usage: node tests/eh/check.mjs <sd-web-eh-check.mjs>. The web build runs it after linking sd-web,
// and tests/eh.test.mjs runs it when SD_WEB_BUILD is set.
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const JSPI_FLAG = "--experimental-wasm-jspi";

export const hasJspi = () => typeof WebAssembly.Suspending === "function";

// The checks that failed, as "what: got, expected"; empty when every catch works.
export async function failedCatches(modulePath) {
    const { default: create } = await import(pathToFileURL(modulePath).href);
    const checks = await create();
    const cases = [
        ["plain export", () => checks.syncCatch(1), 2],
        ["JSPI export, before it suspends", () => checks.asyncCatchBefore(1), 2],
        ["JSPI export, after it suspends", () => checks.asyncCatchAfter(1), 2],
        ["no exception", () => checks.asyncCatchAfter(0), 1],
    ];
    const failed = [];
    for (const [name, call, expected] of cases) {
        let got;
        try {
            got = await call();
        } catch (e) {
            got = `escaped as ${e?.constructor?.name}`;
        }
        if (got !== expected) failed.push(`${name}: ${got}, expected ${expected}`);
    }
    return failed;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    // emsdk's Node 24 has JSPI behind a flag; Node 26 has it on and rejects the flag.
    if (!hasJspi() && !process.execArgv.includes(JSPI_FLAG)) {
        const run = spawnSync(process.execPath, [JSPI_FLAG, ...process.argv.slice(1)], { stdio: "inherit" });
        process.exit(run.status ?? 1);
    }
    const failed = await failedCatches(process.argv[2]);
    if (failed.length) {
        console.error(`C++ exceptions escape their catch in this wasm build (${process.argv[2]}):\n  ${failed.join("\n  ")}\n` +
            "A cancelled generation would leave the engine busy. Is -Wl,-mllvm,-wasm-enable-eh linked (root CMakeLists.txt, SD_WASM_HARDEN)?");
        process.exit(1);
    }
    console.log("C++ exceptions are caught in this wasm build.");
}
