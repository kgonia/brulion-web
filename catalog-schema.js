// catalog.json (schema 2, shared with the Qt desktop app) as the flat, keyed CATALOG the page and
// the WebView desktop use. Pure: no imports and no top-level work, so Node tests and check.mjs read
// the same file through the same code.
export const SCHEMA = 2;

// The page applies every gen and load key to the form control with that id, so an unknown key
// would break it: a new key needs the page's support first.
const GEN_KEYS = new Set(["prompt", "negativePrompt", "width", "height", "steps", "cfg", "sampleMethod", "scheduler", "sigmas", "vaeTileSize", "inputMode"]);
const LOAD_KEYS = new Set(["prediction", "flashAttn"]);
// A version field that replaces the model's, even when it is [], "" or false.
const OVERRIDES = ["note", "notice", "licenses", "loras", "contentFilter", "extraSampleArgs"];
// Never part of a flat entry.
const NOT_COPIED = new Set(["comment", "versions", "id", "label", "flatKey", "gb", "vramGb", "urls", "files"]);

const fileName = (url) => decodeURIComponent(url.slice(url.lastIndexOf("/") + 1));
const clone = (value) => JSON.parse(JSON.stringify(value));

function fail(key, message) {
    throw new Error(`catalog.json: ${key}: ${message}`);
}

const isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
const isText = (value) => typeof value === "string" || (isObject(value) && typeof value.en === "string");
// The fields every reader relies on (schema section 7.2 and 7.3).
const MODEL_FIELDS = { name: isText, note: isText, folder: (v) => typeof v === "string" && v !== "", platforms: Array.isArray,
                       licenses: Array.isArray, load: isObject, gen: isObject, files: isObject };
const VERSION_FIELDS = { id: (v) => typeof v === "string", label: isText, platforms: Array.isArray, gb: Number.isFinite, urls: isObject };

function requireFields(key, object, fields, what) {
    for (const [field, valid] of Object.entries(fields)) {
        if (!valid(object[field])) fail(key, `${what}${field} is missing or not valid`);
    }
}

function flatEntry(key, model, version) {
    const entry = {};
    for (const [field, value] of Object.entries(model)) {
        if (!NOT_COPIED.has(field)) entry[field] = clone(value);
    }
    const source = version ?? model;
    if (version) {
        for (const field of OVERRIDES) {
            if (field in version) entry[field] = clone(version[field]);
        }
        for (const field of ["load", "gen"]) {
            if (version[field]) entry[field] = { ...entry[field], ...clone(version[field]) };
        }
        entry.platforms = clone(version.platforms);
    }
    // An inherited empty value is left out; an explicit version value is kept.
    if (!(version && "loras" in version) && entry.loras?.length === 0) delete entry.loras;
    if (!(version && "extraSampleArgs" in version) && entry.extraSampleArgs === "") delete entry.extraSampleArgs;
    entry.gb = source.gb;
    if ("vramGb" in source) entry.vramGb = source.vramGb;
    entry.urls = clone(source.urls);

    for (const [field, keys] of [["gen", GEN_KEYS], ["load", LOAD_KEYS]]) {
        for (const name of Object.keys(entry[field] ?? {})) {
            if (!keys.has(name)) fail(key, `unknown ${field} key "${name}"`);
        }
    }
    // Only the files this entry downloads; the model's map stays the one source.
    const names = [...Object.values(entry.urls), ...(entry.loras ?? []).map((lora) => lora.url)].map(fileName);
    entry.files = {};
    for (const name of names) {
        if (!model.files?.[name]) fail(key, `${name} is not in files`);
        entry.files[name] = clone(model.files[name]);
    }
    return entry;
}

// The flat CATALOG: a model without versions under its key; with versions, the web version (else
// the first) under the model's key and each other one under its flatKey, else <key>@<id>.
export function adaptCatalog(json) {
    if (json?.schema !== SCHEMA) {
        throw new Error(`catalog.json: schema ${json?.schema} is not supported (expected ${SCHEMA})`);
    }
    const models = json.models ?? {};
    const catalog = {};
    const add = (key, entry) => {
        if (Object.hasOwn(catalog, key) || (key !== entry.key && Object.hasOwn(models, key))) fail(key, "the key is used twice");
        catalog[key] = entry.value;
    };
    for (const [key, model] of Object.entries(models)) {
        requireFields(key, model, MODEL_FIELDS, "");
        if (!model.versions) {
            requireFields(key, model, { gb: VERSION_FIELDS.gb, urls: VERSION_FIELDS.urls }, "");
            add(key, { key, value: flatEntry(key, model, null) });
            continue;
        }
        if ("gb" in model || "vramGb" in model || "urls" in model) fail(key, "gb, vramGb and urls belong to its versions");
        const web = model.versions.filter((version) => version.platforms.includes("web"));
        if (web.length > 1) fail(key, "more than one version lists web");
        const primary = web[0] ?? model.versions[0];
        const ids = new Set();
        for (const version of model.versions) {
            requireFields(key, version, VERSION_FIELDS, `version ${version.id ?? "?"}: `);
            if (!/^[a-z0-9_-]+$/.test(version.id) || ids.has(version.id)) fail(key, `bad or repeated version id "${version.id}"`);
            ids.add(version.id);
            if (!version.platforms.every((platform) => model.platforms.includes(platform))) {
                fail(key, `version ${version.id} lists a platform the model doesn't`);
            }
        }
        add(key, { key, value: flatEntry(key, model, primary) });
        for (const version of model.versions) {
            if (version === primary) continue;
            const flatKey = version.flatKey ?? `${key}@${version.id}`;
            add(flatKey, { key: null, value: flatEntry(flatKey, model, version) });
        }
    }
    return catalog;
}

// The catalogue models the desktop can download, by folder: the first desktop entry for each.
// Several entries can share a folder (the web's Animagine is the official file plus a LoRA, the
// desktop's a merged GGUF).
export function desktopInstallables(catalog) {
    const byFolder = {};
    for (const [key, model] of Object.entries(catalog)) {
        if (model.platforms.includes("desktop") && !(model.folder in byFolder)) byFolder[model.folder] = key;
    }
    return byFolder;
}
