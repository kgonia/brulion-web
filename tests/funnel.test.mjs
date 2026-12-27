import assert from "node:assert/strict";
import { test } from "node:test";
import { BENCH_ROWS } from "../benchmarks.js";
import { backendFor, benchRow, desktopFunnel, hasAndroid, speedUp } from "../funnel.js";

test("every web preset's figures, rounded down", () => {
    const figures = Object.fromEntries(["sd-turbo", "anything-v5", "qteamix", "flux2-klein-4b", "z-image-turbo", "sdxl-lightning", "animagine", "illustrious", "krea2-turbo", "moss-image-sft"]
        .map((preset) => [preset, speedUp(BENCH_ROWS, preset)]));
    assert.deepEqual(figures, {
        "sd-turbo": { cuda: 5.1, vulkan: 2.5 }, // 0.88 / 0.17 = 5.17, 0.88 / 0.35 = 2.51
        "anything-v5": { cuda: 9.1, vulkan: 7.4 }, // 19.46 / 2.12 = 9.17, 19.46 / 2.61 = 7.45
        "qteamix": { cuda: 8.5, vulkan: 6.4 }, // 17.62 / 2.07 = 8.51, 17.62 / 2.75 = 6.40
        "flux2-klein-4b": { cuda: 4.3, vulkan: 3.3 }, // 4.28 / 0.98 = 4.36, 4.28 / 1.26 = 3.39
        "z-image-turbo": { cuda: 4.0, vulkan: 3.3 }, // 7.92 / 1.97 = 4.02, 7.92 / 2.38 = 3.32
        "sdxl-lightning": { cuda: 7.2, vulkan: 4.6 }, // 11.22 / 1.55 = 7.23, 11.22 / 2.39 = 4.69
        "animagine": { cuda: 15.6, vulkan: 9.1 }, // 18.27 / 1.17 = 15.61, 18.27 / 1.99 = 9.18
        "illustrious": { cuda: 9.7, vulkan: 6.6 }, // 36.91 / 3.8 = 9.71, 36.91 / 5.51 = 6.69
        "krea2-turbo": { cuda: 4.5, vulkan: 4.0 }, // 70.16 / 15.56 = 4.50, 70.16 / 17.38 = 4.03
        "moss-image-sft": { cuda: 7.4, vulkan: 6.0 }, // 274.59 / 36.62 = 7.49, 274.59 / 45.23 = 6.07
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
    assert.equal(speedUp(BENCH_ROWS, "sd15"), null, "not offered in the browser");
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

test("hasAndroid matches presets offered in the Android app", () => {
    for (const preset of ["sd-turbo", "sd-turbo-mobile", "anything-v5", "qteamix", "flux2-klein-4b", "z-image-turbo", "sdxl-lightning", "animagine", "illustrious"]) {
        assert.equal(hasAndroid(BENCH_ROWS, preset), true, preset);
    }
    for (const preset of ["krea2-turbo", "moss-image-sft", "anima-turbo", "custom"]) {
        assert.equal(hasAndroid(BENCH_ROWS, preset), false, preset);
    }
});

test("desktopFunnel alternates Android and desktop waitlist when preset runs on Android", () => {
    const seq = [0, 1, 2, 3].map((n) => desktopFunnel(BENCH_ROWS, "sd-turbo", n));
    assert.deepEqual(seq.map((x) => x.androidModel ? "android" : x.backend), ["android", "cuda", "android", "vulkan"]);
    const desktopOnly = [0, 1, 2].map((n) => desktopFunnel(BENCH_ROWS, "krea2-turbo", n));
    assert.deepEqual(desktopOnly.map((x) => x.androidModel ? "android" : x.backend), ["cuda", "vulkan", "cuda"]);
    assert.equal(desktopFunnel(BENCH_ROWS, "custom", 0), null);
});
