// A saved PNG's settings name no folder of the user's disk (DECISIONS.md P1).
import assert from "node:assert/strict";
import { test } from "node:test";

globalThis.self ??= globalThis;
const { a1111Parameters, shareableParams } = await import("../gallery.js");

const params = {
    prompt: "a cat", seed: 42, preset: "custom", presetName: "C:\\Users\\someone\\models\\my-model.gguf",
    loras: [
        { name: "style.safetensors", path: "C:\\Users\\someone\\loras\\style.safetensors", multiplier: 0.8 },
        { name: "web.safetensors", url: "https://huggingface.co/x/y/resolve/main/web.safetensors", multiplier: 1 },
        { name: "site.safetensors", url: "models/site.safetensors", multiplier: 1 },
        { name: "/home/someone/lora.safetensors", path: "/home/someone/lora.safetensors", multiplier: 1 },
        { name: "relay.safetensors", url: "/hf/x/relay.safetensors", multiplier: 1 },
        { name: "share.safetensors", url: "\\\\server\\someone\\share.safetensors", multiplier: 1 },
        { name: "typed.safetensors", url: "file:///C:/Users/someone/typed.safetensors", multiplier: 1 },
    ],
};

test("no local path survives in the saved settings", () => {
    const shared = shareableParams(params);
    const text = JSON.stringify(shared) + a1111Parameters(shared);
    assert.doesNotMatch(text, /someone|Users|home/);
    assert.equal(shared.presetName, "my-model.gguf");
    assert.deepEqual(shared.loras.map((l) => l.name),
                     ["style.safetensors", "web.safetensors", "site.safetensors", "lora.safetensors", "relay.safetensors",
                      "share.safetensors", "typed.safetensors"]);
});

test("web addresses, preset names and the other settings stay", () => {
    const shared = shareableParams({ ...params, presetName: "SDXL Lightning / Animagine" });
    assert.equal(shared.presetName, "SDXL Lightning / Animagine");
    assert.equal(shared.loras[1].url, "https://huggingface.co/x/y/resolve/main/web.safetensors");
    assert.equal(shared.loras[2].url, "models/site.safetensors");
    assert.equal(shared.loras[4].url, "/hf/x/relay.safetensors", "a path on the page's own site");
    assert.equal(shared.loras[0].url, undefined);
    assert.equal(shared.loras[0].multiplier, 0.8);
    assert.equal(shared.prompt, "a cat");
    assert.equal(shared.seed, 42);
    assert.equal(params.loras[0].path, "C:\\Users\\someone\\loras\\style.safetensors", "the gallery's record is not changed");
});
