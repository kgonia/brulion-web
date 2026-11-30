// catalog.json (schema 2) through adaptCatalog() gives the CATALOG the page and the WebView desktop
// used before the move (tests/fixtures/catalog-v1.json, today's catalog.js dumped once).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { adaptCatalog, desktopInstallables, SCHEMA } from "../catalog-schema.js";

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const json = read("../catalog.json");
const v1 = read("./fixtures/catalog-v1.json");

// vramGb is new; an explicit "loras": [] (a version turning the model's LoRA off) means the same as
// the old entry's absent loras.
// gb is compared with the files instead (see below): the old values weren't decimal GB.
function comparable(catalog) {
    return Object.fromEntries(Object.entries(catalog).map(([key, entry]) => {
        const { vramGb, gb, ...rest } = entry;
        if (rest.loras?.length === 0) delete rest.loras;
        return [key, rest];
    }));
}

// The memory sentence moved out of the notes into vramGb.
const MEMORY = / (Needs a GPU with about (\d+) GB of free memory|Potrzebuje karty z około (\d+) GB wolnej pamięci)\./;
function withoutMemory(entry) {
    const note = Object.fromEntries(Object.entries(entry.note).map(([lang, text]) => [lang, text.replace(MEMORY, "")]));
    const { gb, ...rest } = entry;
    return { ...rest, note };
}

test("catalog.json gives today's CATALOG, field by field", () => {
    const catalog = adaptCatalog(json);
    assert.deepEqual(Object.keys(catalog).sort(), Object.keys(v1).sort());
    for (const key of Object.keys(v1)) {
        assert.deepEqual(comparable(catalog)[key], withoutMemory(v1[key]), key);
    }
});

test("gb is the decimal size of the entry's files", () => {
    for (const [key, entry] of Object.entries(adaptCatalog(json))) {
        const bytes = Object.values(entry.files).reduce((sum, [size]) => sum + size, 0);
        assert.ok(Math.abs(entry.gb - bytes / 1e9) <= 0.05, `${key}: gb ${entry.gb}, files ${(bytes / 1e9).toFixed(3)} GB`);
    }
});

// Measured on the desktop (Vulkan, the peak GPU memory the app adds, rounded up; reports/desktop-s3.md).
// sd-turbo-mobile uses TAESD instead of the full VAE, so it has none until it is measured.
const MEASURED = { "sd-turbo": 3, "sdxl-lightning": 5, "flux2-klein-4b": 6 };

test("vramGb holds the figure the note's memory sentence gave, or the measured one", () => {
    const catalog = adaptCatalog(json);
    for (const [key, entry] of Object.entries(v1)) {
        const figure = entry.note.en.match(MEMORY)?.[2];
        assert.equal(catalog[key].vramGb, figure ? Number(figure) : MEASURED[key], key);
    }
    assert.equal(catalog["sd-turbo-mobile"].vramGb, undefined);
});

test("the desktop installs the same folders from the same entries", () => {
    const before = {};
    for (const [key, model] of Object.entries(v1)) {
        if (model.platforms.includes("desktop") && !(model.folder in before)) before[model.folder] = key;
    }
    assert.deepEqual(desktopInstallables(adaptCatalog(json)), before);
    assert.equal(before["Animagine XL 4.0"], "animagine-hyper4-gguf", "the merged GGUF, not the web files");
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
    assert.throws(broken((m) => { m.animagine.versions[1].flatKey = "sd-turbo"; }), /sd-turbo: the key is used twice/);
    assert.throws(broken((m) => { m.animagine.versions[1].platforms = ["web"]; }), /more than one version lists web/);
    assert.throws(broken((m) => { m.animagine.gb = 1; }), /belong to its versions/);
    assert.throws(broken((m) => { m.animagine.versions[1].id = "opt"; }), /repeated version id/);
    assert.throws(broken((m) => { delete m["sd-turbo"].gen; }), /sd-turbo: gen is missing/);
    assert.throws(broken((m) => { delete m["sd-turbo"].folder; }), /sd-turbo: folder is missing/);
    assert.throws(broken((m) => { delete m["sd-turbo"].urls; }), /sd-turbo: urls is missing/);
    assert.throws(broken((m) => { delete m.animagine.versions[1].label; }), /animagine: version hyper4-q8_0: label is missing/);
    // A key that is also a name on Object.prototype is an ordinary key.
    assert.doesNotThrow(broken((m) => { m.constructor = structuredClone(m["sd-turbo"]); }));
});

test("a version inherits what it doesn't set, and replaces what it does", () => {
    const catalog = adaptCatalog(json);
    const web = catalog.animagine;
    const merged = catalog["animagine-hyper4-gguf"];
    assert.equal(merged.name, web.name);
    assert.deepEqual(merged.gen, web.gen);
    assert.deepEqual(merged.loras, [], "the merged GGUF must not apply the LoRA again");
    assert.notEqual(merged.notice, web.notice);
    assert.deepEqual(Object.keys(merged.files).sort(), ["animagine-xl-4.0-opt-hyper4-Q8_0.gguf", "sdxl_vae.safetensors"]);
    assert.ok(!("comment" in merged) && !("versions" in web) && !("id" in merged) && !("flatKey" in merged));
});
