// Run with node --test from examples/web. A stub modelContext and a stub page stand in for the browser.
import assert from "node:assert/strict";
import { test } from "node:test";
import { checkSettings, imageFromDataUrl, LIMITS, registerTools, toolDefinitions } from "../webmcp.js";

function stubPage() {
    const calls = [];
    const record = (name, result) => (...args) => {
        calls.push([name, ...args]);
        return result;
    };
    return {
        calls,
        models: () => [{ id: "sd-turbo", name: "SD-Turbo" }, { id: "flux2-klein-4b", name: "FLUX.2 Klein 4B", inputImage: "ref" }],
        chooseModel: record("chooseModel", { model: "sd-turbo" }),
        setSettings: record("setSettings", { steps: 4 }),
        generate: record("generate", { images: [{ id: 1, seed: 7 }] }),
        readGallery: record("readGallery", { total: 0, images: [] }),
    };
}

async function tools(page = stubPage()) {
    const registered = [];
    const modelContext = { registerTool: async (tool, options) => registered.push({ tool, options }) };
    const names = await registerTools(modelContext, page);
    const byName = Object.fromEntries(registered.map(({ tool }) => [tool.name, tool]));
    return { page, names, registered, byName, run: (name, input) => byName[name].execute(input, { signal: new AbortController().signal }) };
}

test("the five tools register, with valid names, and none deletes or overwrites (NFR-S3)", async () => {
    const { names, registered } = await tools();
    assert.deepEqual(names, ["list_models", "choose_model", "set_settings", "generate", "read_gallery"]);
    for (const { tool } of registered) {
        assert.match(tool.name, /^[A-Za-z0-9_.-]{1,128}$/, "the spec's name rule");
        assert.ok(tool.description.length > 20 && tool.title);
        assert.equal(tool.inputSchema.type, "object");
        assert.equal(typeof tool.execute, "function");
        assert.doesNotMatch(tool.name, /delete|remove|clear|erase/);
        assert.doesNotThrow(() => JSON.stringify(tool.inputSchema));
    }
});

test("annotations: reading is read-only, the gallery is untrusted content, generating is consequential", async () => {
    const { byName } = await tools();
    assert.equal(byName.list_models.annotations.readOnlyHint, true);
    assert.equal(byName.read_gallery.annotations.readOnlyHint, true);
    assert.equal(byName.read_gallery.annotations.untrustedContentHint, true);
    assert.equal(byName.generate.annotations.consequentialHint, true);
});

test("an abort signal is passed on, so the tools can be unregistered", async () => {
    const registered = [];
    const signal = new AbortController().signal;
    await registerTools({ registerTool: async (tool, options) => registered.push(options) }, stubPage(), { signal });
    assert.ok(registered.every((options) => options.signal === signal));
});

test("list_models and choose_model", async () => {
    const { run, page, byName } = await tools();
    assert.deepEqual((await run("list_models", {})).models.map((m) => m.id), ["sd-turbo", "flux2-klein-4b"]);
    assert.deepEqual(byName.choose_model.inputSchema.properties.model.enum, ["sd-turbo", "flux2-klein-4b"]);
    assert.match((await run("choose_model", { model: "nope" })).error, /must be one of/);
    assert.deepEqual(await run("choose_model", { model: "sd-turbo" }), { model: "sd-turbo" });
    assert.deepEqual(page.calls, [["chooseModel", "sd-turbo"]]);
});

test("set_settings checks every value before the form changes", async () => {
    const { run, page } = await tools();
    for (const [input, message] of [[{ width: 100 }, /multiple of 64/], [{ width: 4096 }, /between/], [{ steps: 0 }, /between/],
                                    [{ steps: 2.5 }, /whole number/], [{ cfg: "7" }, /number/], [{ seed: -1 }, /between/],
                                    [{ count: 17 }, /between/], [{ randomSeed: "yes" }, /true or false/],
                                    [{ negativePrompt: 5 }, /string/]]) {
        assert.match((await run("set_settings", input)).error, message, JSON.stringify(input));
    }
    assert.equal(page.calls.length, 0, "nothing reached the page");
    await run("set_settings", { width: 768, height: 512, steps: 4, cfg: 1.5, seed: 3, randomSeed: false, count: 2, negativePrompt: "blur", other: 1 });
    assert.deepEqual(page.calls, [["setSettings", { width: 768, height: 512, steps: 4, cfg: 1.5, seed: 3, randomSeed: false, count: 2, negativePrompt: "blur" }]]);
});

test("generate needs a prompt, checks its values and decodes the input image", async () => {
    const { run, page } = await tools();
    assert.match((await run("generate", {})).error, /prompt is required/);
    assert.match((await run("generate", { prompt: "   " })).error, /prompt is required/);
    assert.match((await run("generate", { prompt: "x".repeat(LIMITS.prompt + 1) })).error, /at most/);
    assert.match((await run("generate", { prompt: "a fox", count: 0 })).error, /between/);
    assert.match((await run("generate", { prompt: "a fox", strength: 2 })).error, /strength/);
    assert.match((await run("generate", { prompt: "a fox", inputImage: "https://example.test/a.png" })).error, /data URL/);
    assert.equal(page.calls.length, 0);
    assert.deepEqual(await run("generate", { prompt: "a fox", steps: 2, seed: 9 }), { images: [{ id: 1, seed: 7 }] });
    const png = `data:image/png;base64,${Buffer.from([137, 80, 78, 71]).toString("base64")}`;
    await run("generate", { prompt: "a fox", inputImage: png, strength: 0.4, count: 3 });
    const [, sent] = page.calls.at(-1);
    assert.equal(sent.inputImage.type, "image/png");
    assert.equal(sent.inputImage.size, 4);
    assert.deepEqual({ ...sent, inputImage: null }, { prompt: "a fox", count: 3, strength: 0.4, inputImage: null });
    assert.deepEqual(page.calls[0][1], { prompt: "a fox", steps: 2, seed: 9, count: 1, strength: undefined, inputImage: null });
});

test("read_gallery pages and limits the images it returns", async () => {
    const { run, page } = await tools();
    assert.match((await run("read_gallery", { limit: 51 })).error, /limit/);
    assert.match((await run("read_gallery", { offset: -1 })).error, /offset/);
    assert.match((await run("read_gallery", { withImages: true, limit: 5 })).error, /at most 4/);
    await run("read_gallery", {});
    await run("read_gallery", { limit: 4, offset: 8, withImages: true });
    assert.deepEqual(page.calls, [["readGallery", { limit: 10, offset: 0, withImages: false }], ["readGallery", { limit: 4, offset: 8, withImages: true }]]);
});

test("an exception in the page reaches the agent as a message", async () => {
    const page = stubPage();
    page.generate = async () => { throw new Error("the GPU went away"); };
    const { run } = await tools(page);
    assert.deepEqual(await run("generate", { prompt: "a fox" }), { error: "the GPU went away" });
});

test("helpers", () => {
    assert.deepEqual(checkSettings({}), { values: {} });
    assert.match(imageFromDataUrl("data:image/gif;base64,R0lG").error, /PNG, JPEG or WebP/);
    assert.match(imageFromDataUrl("data:image/png;base64,@@@").error, /data URL/);
    assert.equal(imageFromDataUrl("data:image/jpeg;base64,/9j/").blob.type, "image/jpeg");
    assert.deepEqual(toolDefinitions({ models: () => [] }).map((tool) => tool.name).length, 5);
});
