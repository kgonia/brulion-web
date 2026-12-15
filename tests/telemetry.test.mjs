// Diagnostics must not carry a custom model's path, file name or access token (telemetry.js).
import assert from "node:assert/strict";
import { test } from "node:test";
import { redactError, setPrompts, sourceSummary } from "../telemetry.js";

const PAGE = new URL("https://brulion.si/pl/");

test("a picked file is sent as local and its extension", () => {
    assert.equal(sourceSummary(new File([], "Jan Kowalski private finetune.GGUF")), "local.gguf");
    assert.equal(sourceSummary(new File([], "weights")), "local");
    assert.equal(sourceSummary(new File([], "model.with-a-very-long-extension")), "local");
});

test("a URL is sent as its host and extension, without path, name, query or credentials", () => {
    assert.equal(sourceSummary("https://user:secret@files.example.com/u/jan/model.safetensors?token=abc#x"),
                 "files.example.com/*.safetensors");
    assert.equal(sourceSummary("https://cdn.example.com:8443/download?id=5&sig=xyz"), "cdn.example.com:8443/*");
    assert.equal(sourceSummary("https://huggingface.co/org/repo/resolve/main/QteaMix-%CE%A9.safetensors"),
                 "huggingface.co/*.safetensors");
});

test("a relative URL is named by the page's host", () => {
    globalThis.location = PAGE;
    try {
        assert.equal(sourceSummary("models/my-model.gguf"), "brulion.si/*.gguf");
    } finally {
        delete globalThis.location;
    }
    assert.equal(sourceSummary("models/my-model.gguf"), "<url>");
});

test("errors and log lines lose other sites' paths and tokens but keep the page's own", () => {
    globalThis.location = PAGE;
    try {
        assert.equal(redactError("failed to fetch https://files.example.com/u/jan/m.gguf?token=s3cr3t: 404"),
                     "failed to fetch files.example.com/*.gguf: 404");
        assert.equal(redactError("TypeError at load (https://brulion.si/main.js:931:17)"),
                     "TypeError at load (https://brulion.si/main.js:931:17)");
        assert.equal(redactError("see https://brulion.si/worker.js?debug=1."), "see https://brulion.si/worker.js.");
        assert.equal(redactError("two: http://a.example/x.ckpt, https://b.example/y"), "two: a.example/*.ckpt, b.example/*");
    } finally {
        delete globalThis.location;
    }
});

test("prompts are still removed", () => {
    setPrompts(["a red fox at https://example.com/fox.png"]);
    assert.equal(redactError("NaN in a red fox at https://example.com/fox.png"), "NaN in <prompt>");
    setPrompts([]);
});
