// C++ exceptions are caught in the wasm build (tests/eh/check.mjs). Every web build already runs the
// check after linking the engine; this runs it again with SD_WEB_BUILD=<the web build folder>.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { failedCatches, hasJspi } from "./eh/check.mjs";

const module = process.env.SD_WEB_BUILD && join(process.env.SD_WEB_BUILD, "tests", "sd-web-eh-check.mjs");
const skip = !module ? "set SD_WEB_BUILD to the web build folder"
    : !existsSync(module) ? `${module} not built`
    : !hasJspi() && "this Node has no JSPI; run node tests/eh/check.mjs instead";

test("a C++ catch works in the wasm build", { skip }, async () => {
    assert.deepEqual(await failedCatches(module), []);
});
