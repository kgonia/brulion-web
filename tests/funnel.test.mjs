import assert from "node:assert/strict";
import { test } from "node:test";
import { BENCH_ROWS } from "../benchmarks.js";
import { backendFor, benchRow, speedUp } from "../funnel.js";

test("every web preset's figures, rounded down", () => {
    const figures = Object.fromEntries(["sd-turbo", "flux2-klein-4b", "z-image-turbo", "sdxl-lightning", "krea2-turbo"]
        .map((preset) => [preset, speedUp(BENCH_ROWS, preset)]));
    assert.deepEqual(figures, {
        "sd-turbo": { cuda: 5.1, vulkan: 2.5 }, // 0.88 / 0.17 = 5.17, 0.88 / 0.35 = 2.51
        "flux2-klein-4b": { cuda: 4.3, vulkan: 3.3 }, // 4.28 / 0.98 = 4.36, 4.28 / 1.26 = 3.39
        "z-image-turbo": { cuda: 4.0, vulkan: 3.3 }, // 7.92 / 1.97 = 4.02, 7.92 / 2.38 = 3.32
        "sdxl-lightning": { cuda: 7.2, vulkan: 4.6 }, // 11.22 / 1.55 = 7.23, 11.22 / 2.39 = 4.69
        "krea2-turbo": { cuda: 4.5, vulkan: 4.0 }, // 70.16 / 15.56 = 4.50, 70.16 / 17.38 = 4.03
    });
    for (const [preset, { cuda, vulkan }] of Object.entries(figures)) {
        const row = benchRow(BENCH_ROWS, preset);
        assert.ok(cuda <= row.web / row.desktopCuda && row.web / row.desktopCuda < cuda + 0.1, `${preset} cuda`);
        assert.ok(vulkan <= row.web / row.desktopVulkan && row.web / row.desktopVulkan < vulkan + 0.1, `${preset} vulkan`);
    }
});

test("the phone file set of SD-Turbo uses SD-Turbo's row", () => {
    assert.deepEqual(speedUp(BENCH_ROWS, "sd-turbo-mobile"), speedUp(BENCH_ROWS, "sd-turbo"));
});

test("no line without a web time, for a reference row, or an unknown preset", () => {
    assert.equal(speedUp(BENCH_ROWS, "animagine"), null, "not measured in the browser");
    assert.equal(speedUp(BENCH_ROWS, "anima-turbo"), null, "reference row");
    assert.equal(speedUp(BENCH_ROWS, "custom"), null);
    const rows = [{ preset: "a", web: 1, desktopCuda: 1.2, desktopVulkan: null }];
    assert.equal(speedUp(rows, "a"), null, "the desktop isn't faster");
    assert.equal(speedUp([{ preset: "b", reference: true, web: 2, desktopCuda: 1 }], "b"), null);
});

test("CUDA and Vulkan take turns, CUDA first; a missing one gives way", () => {
    const both = { cuda: 4.1, vulkan: 1.6 };
    assert.deepEqual([0, 1, 2, 3].map((n) => backendFor(both, n)), ["cuda", "vulkan", "cuda", "vulkan"]);
    assert.deepEqual([0, 1].map((n) => backendFor({ cuda: null, vulkan: 2 }, n)), ["vulkan", "vulkan"]);
    assert.deepEqual([0, 1].map((n) => backendFor({ cuda: 3, vulkan: null }, n)), ["cuda", "cuda"]);
});
