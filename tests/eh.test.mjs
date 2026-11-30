// C++ exceptions are caught in the wasm build (tests/eh/eh_check.cpp, built with the engine's flags).
// Run with SD_WEB_BUILD=<the web build folder> node --test, from examples/web; skipped without it.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";

const module = process.env.SD_WEB_BUILD && join(process.env.SD_WEB_BUILD, "tests", "sd-web-eh-check.mjs");
const skip = !module ? "set SD_WEB_BUILD to the web build folder" : !existsSync(module) && `${module} not built`;

test("a C++ catch works in the wasm build", { skip }, async () => {
    const { default: create } = await import(pathToFileURL(module).href);
    const checks = await create();
    const result = async (call) => {
        try {
            return await call();
        } catch (e) {
            return `escaped as ${e?.constructor?.name}`;
        }
    };
    assert.equal(await result(() => checks.syncCatch(1)), 2, "plain export");
    assert.equal(await result(() => checks.asyncCatchBefore(1)), 2, "JSPI export, before it suspends");
    assert.equal(await result(() => checks.asyncCatchAfter(1)), 2, "JSPI export, after it suspends");
    assert.equal(await result(() => checks.asyncCatchAfter(0)), 1, "no exception");
});
