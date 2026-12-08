import assert from "node:assert/strict";
import { test } from "node:test";
import { BENCH_ROWS } from "../benchmarks.js";
import { backendFor, benchRow, speedUp } from "../funnel.js";

test("every web preset's figures, rounded down", () => {
    const figures = Object.fromEntries(["sd-turbo", "flux2-klein-4b", "z-image-turbo", "sdxl-lightning", "krea2-turbo"]
        .map((preset) => [preset, speedUp(BENCH_ROWS, preset)]));
    assert.deepEqual(figures, {
        "sd-turbo": { cuda: 4.1, vulkan: 1.6 }, // 0.58 / 0.14 = 4.14, 0.58 / 0.36 = 1.61
        "flux2-klein-4b": { cuda: 3.5, vulkan: 2.1 }, // 2.69 / 0.76 = 3.54, 2.69 / 1.28 = 2.10
        "z-image-turbo": { cuda: 2.8, vulkan: 2.1 }, // 5.12 / 1.77 = 2.89, 5.12 / 2.36 = 2.17
        "sdxl-lightning": { cuda: 5.4, vulkan: 2.9 }, // 7.65 / 1.4 = 5.46, 7.65 / 2.57 = 2.98
        "krea2-turbo": { cuda: 3.5, vulkan: 3.2 }, // 51.79 / 14.42 = 3.59, 51.79 / 15.96 = 3.24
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
