// Checks catalog.json (schema 2) through adaptCatalog(): file hashes, decimal GB sizes,
// /hf/ rewriting, version inheritance, and invalid-catalog rejection.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { adaptCatalog, SCHEMA } from "../catalog-schema.js";

// storage.js resolves URLs against the page, as in a worker.
globalThis.self ??= { location: new URL("https://brulion.si/") };
const { cacheName } = await import("../storage.js");

const json = JSON.parse(readFileSync(new URL("../catalog.json", import.meta.url), "utf8"));

test("every web model in catalog.json adapts cleanly with valid fields and cache names", () => {
    const catalog = adaptCatalog(json);
    assert.ok(Object.keys(catalog).length >= 10, "expected catalogue models");
    for (const [key, entry] of Object.entries(catalog)) {
        assert.ok(entry.platforms.includes("web"), `${key}: expected web platform`);
        assert.ok(entry.licenses.length > 0, `${key}: missing licenses`);
        for (const url of [...Object.values(entry.urls), ...(entry.loras ?? []).map((l) => l.url)]) {
            const name = decodeURIComponent(url.slice(url.lastIndexOf("/") + 1));
            assert.ok(entry.files[name], `${key}: ${name} missing in files`);
            const [size, sha] = entry.files[name];
            assert.ok(Number.isInteger(size) && size > 0, `${key}: ${name} bad size`);
            assert.match(sha, /^[0-9a-f]{64}$/, `${key}: ${name} bad sha256`);
        }
    }
    assert.equal(cacheName(catalog.qteamix.urls.model), "QteaMix-Ω.safetensors");
});

test("gb is the decimal size of the entry's files", () => {
    for (const [key, entry] of Object.entries(adaptCatalog(json))) {
        const bytes = Object.values(entry.files).reduce((sum, [size]) => sum + size, 0);
        assert.ok(Math.abs(entry.gb - bytes / 1e9) <= 0.05, `${key}: gb ${entry.gb}, files ${(bytes / 1e9).toFixed(3)} GB`);
    }
});

test("the URLs the bench rewrites to /hf/ are accepted", () => {
    const rewritten = JSON.parse(JSON.stringify(json).replaceAll("https://huggingface.co", "/hf"));
    const catalog = adaptCatalog(rewritten);
    assert.ok(catalog["sd-turbo"].urls.model.startsWith("/hf/"));
});

test("a broken catalogue is refused with a clear error", () => {
    const broken = (change) => {
        const copy = structuredClone(json);
        change(copy.models);
        return () => adaptCatalog(copy);
    };
    assert.throws(() => adaptCatalog({ ...json, schema: SCHEMA - 1 }), /schema 1 is not supported/);
    assert.throws(broken((m) => { m["sd-turbo"].gen.seed = 1; }), /sd-turbo: unknown gen key "seed"/);
    assert.throws(broken((m) => { m["sd-turbo"].load.threads = 1; }), /unknown load key "threads"/);
    assert.throws(broken((m) => { m["sd-turbo"].urls.vae = "https://huggingface.co/x/missing.safetensors"; }), /missing.safetensors is not in files/);
    assert.throws(broken((m) => { m["sdxl-lightning"].loras[0].url = "https://huggingface.co/x/other-lora.safetensors"; }), /other-lora.safetensors is not in files/);
    assert.throws(broken((m) => { delete m["sd-turbo"].gen; }), /sd-turbo: gen is missing/);
    assert.throws(broken((m) => { delete m["sd-turbo"].folder; }), /sd-turbo: folder is missing/);
    assert.throws(broken((m) => { delete m["sd-turbo"].urls; }), /sd-turbo: urls is missing/);
    assert.doesNotThrow(broken((m) => { m.constructor = structuredClone(m["sd-turbo"]); }));
});
