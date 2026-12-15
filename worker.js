import createSdModule from "./sd-web.js";
import { Sha256 } from "./sha256.js";
import { cacheName, modelDir } from "./storage.js";

const MODEL_DIR = "/models";
const LORA_DIR = "/loras";

let modulePromise = null;
let busy = false;
// Aborts the downloads of the message being handled; Cancel uses it.
let downloads = new AbortController();
// The catalogue's SHA-256 of each file by its URL, as the page sends them; a download must match.
const expectedSha256 = new Map();

function getModule() {
    modulePromise ??= createSdModule({
        print: (text) => postMessage({ type: "log", level: 2, text }),
        printErr: (text) => postMessage({ type: "log", level: 4, text }),
        onLog: (level, text) => postMessage({ type: "log", level, text }),
        onStage: (stage, unit, completed, total) => postMessage({ type: "stage", stage, unit, completed, total }),
        onPreview: (width, height, channel, data) => postMessage({ type: "preview", width, height, channel, data }, [data.buffer]),
    });
    return modulePromise;
}

function log(text) {
    postMessage({ type: "log", level: 2, text });
}

// WORKERFS reads Blobs through FileReaderSync, which costs tens of
// milliseconds per tensor. Nodes backed by an OPFS sync access handle read
// with a positioned native file read instead.
function installOpfsReads(FS) {
    const ops = FS.filesystems.WORKERFS.stream_ops;
    const blobRead = ops.read;
    ops.read = (stream, buffer, offset, length, position) => {
        const handle = stream.node.contents.syncHandle;
        if (!handle) {
            return blobRead(stream, buffer, offset, length, position);
        }
        return handle.read(buffer.subarray(offset, offset + length), { at: position });
    };
}

async function cachedSize(dir, name) {
    try {
        return (await (await dir.getFileHandle(name)).getFile()).size;
    } catch {
        return -1;
    }
}

function countingStream(name, total) {
    let done = 0;
    let nextLog = 0;
    let nextPost = 0;
    return new TransformStream({
        transform(chunk, controller) {
            done += chunk.byteLength;
            if (done >= nextLog) {
                log(`caching ${name}: ${(done / 2 ** 20).toFixed(0)} / ${(total / 2 ** 20).toFixed(0)} MB`);
                nextLog += 256 * 2 ** 20;
            }
            if (done >= nextPost || done === total) {
                postMessage({ type: "download", name, done, total });
                nextPost = done + 8 * 2 ** 20;
            }
            controller.enqueue(chunk);
        },
    });
}

// Fails the stream at its end when the bytes don't hash to `expected`. The error reaches the
// writable before it closes, so the file in OPFS keeps its old contents.
function verifyingStream(name, expected) {
    const hash = new Sha256();
    return new TransformStream({
        transform(chunk, controller) {
            hash.update(chunk);
            controller.enqueue(chunk);
        },
        flush() {
            const actual = hash.hex();
            if (actual !== expected) {
                throw new Error(`${name} is damaged or not the catalogue's file: its SHA-256 is ${actual}, expected ${expected}. ` +
                                "The download was discarded; try again.");
            }
            log(`${name}: SHA-256 checked`);
        },
    });
}

// Copies a File or URL into OPFS once, keyed by name and size, so later
// visits skip the download and reads never go through Blobs. A catalogue URL's download is checked
// against its SHA-256; a file already cached is not hashed again.
async function cacheInOpfs(dir, name, source) {
    let size, body;
    if (typeof source === "string") {
        const controller = new AbortController();
        const signal = AbortSignal.any([controller.signal, downloads.signal]);
        const response = await fetch(source, { signal });
        if (!response.ok) {
            throw new Error(`failed to fetch ${source}: ${response.status}`);
        }
        size = Number(response.headers.get("content-length") ?? -1);
        if (size >= 0 && (await cachedSize(dir, name)) === size) {
            controller.abort();
            log(`using cached ${name}`);
            return dir.getFileHandle(name);
        }
        body = response.body;
    } else {
        size = source.size;
        if ((await cachedSize(dir, name)) === size) {
            log(`using cached ${name}`);
            return dir.getFileHandle(name);
        }
        body = source.stream();
    }
    const expected = typeof source === "string" ? expectedSha256.get(source) : undefined;
    if (expected) body = body.pipeThrough(verifyingStream(name, expected));
    const fileHandle = await dir.getFileHandle(name, { create: true });
    try {
        await body.pipeThrough(countingStream(name, size)).pipeTo(await fileHandle.createWritable(), { signal: downloads.signal });
    } catch (e) {
        // An aborted write keeps the old contents; a file created for this download is empty.
        if ((await cachedSize(dir, name)) === 0) await dir.removeEntry(name).catch(() => {});
        throw e;
    }
    return fileHandle;
}

const mounts = new Map();

// Sources are File objects from a file picker or URL strings. Each mount point
// is replaced as a whole, so changing LoRAs leaves the model files mounted.
async function mountSources(Module, mountPoint, sources) {
    const { FS } = Module;
    if (mounts.size === 0) {
        installOpfsReads(FS);
    }
    const previous = mounts.get(mountPoint);
    if (previous) {
        FS.unmount(mountPoint);
        for (const handle of previous) {
            handle.close();
        }
    } else if (!FS.analyzePath(mountPoint).exists) {
        // A cancelled or failed download leaves the folder without a mount.
        FS.mkdir(mountPoint);
    }
    mounts.delete(mountPoint);

    const dir = await modelDir();
    const blobs = [];
    const handles = [];
    const paths = {};
    try {
        for (const [key, source] of Object.entries(sources)) {
            const name = typeof source === "string" ? cacheName(source) : source.name;
            const fileHandle = await cacheInOpfs(dir, name, source);
            const syncHandle = await fileHandle.createSyncAccessHandle();
            handles.push(syncHandle);
            blobs.push({ name, data: { size: syncHandle.getSize(), syncHandle } });
            paths[key] = `${mountPoint}/${name}`;
        }
        FS.mount(FS.filesystems.WORKERFS, { blobs }, mountPoint);
    } catch (e) {
        // A sync access handle locks its file: one left open by a failed or cancelled later file
        // would make the next load of the same model, and Delete, fail until the page reloads.
        for (const handle of handles) handle.close();
        throw e;
    }
    mounts.set(mountPoint, handles);
    return paths;
}

// Closes a mount point's files, so the page can delete them.
function unmountSources(Module, mountPoint) {
    const handles = mounts.get(mountPoint);
    if (!handles) return;
    Module.FS.unmount(mountPoint);
    for (const handle of handles) handle.close();
    mounts.delete(mountPoint);
}

async function handle(msg) {
    const Module = await getModule();
    switch (msg.type) {
        case "load": {
            // The previous model's LoRAs are mounted until the next generation; a new model ends that.
            unmountSources(Module, LORA_DIR);
            const paths = await mountSources(Module, MODEL_DIR, msg.sources);
            // The LoRAs download with the model, so the first image has nothing left to fetch.
            const dir = await modelDir();
            for (const source of msg.loras ?? []) {
                await cacheInOpfs(dir, typeof source === "string" ? cacheName(source) : source.name, source);
            }
            const t0 = performance.now();
            const ok = await Module.load({ ...msg.options, ...paths });
            return { ok, seconds: (performance.now() - t0) / 1000 };
        }
        case "generate": {
            const { loras = [], ...options } = msg.options;
            const paths = await mountSources(Module, LORA_DIR, loras.map(({ source }) => source));
            options.loras = loras.map(({ multiplier }, i) => ({ path: paths[i], multiplier }));
            const t0 = performance.now();
            const image = await Module.generate(options);
            return { image, seconds: (performance.now() - t0) / 1000 };
        }
        default:
            throw new Error(`unknown message type: ${msg.type}`);
    }
}

self.onmessage = async ({ data: msg }) => {
    if (msg.type === "cancel") {
        downloads.abort();
        (await getModule()).cancel();
        return;
    }
    if (busy) {
        postMessage({ type: "result", id: msg.id, error: "worker is busy" });
        return;
    }
    busy = true;
    downloads = new AbortController();
    for (const [url, sha256] of Object.entries(msg.sha256 ?? {})) expectedSha256.set(url, sha256);
    try {
        const result = await handle(msg);
        const transfer = result.image ? [result.image.data.buffer] : [];
        postMessage({ type: "result", id: msg.id, result }, transfer);
    } catch (e) {
        // The page shows the message; the stack goes to the log. Emscripten's file system errors
        // are plain objects: name their code instead of "[object Object]".
        if (e?.stack) postMessage({ type: "log", level: 4, text: e.stack });
        const text = e?.message || (e?.errno !== undefined ? `file system error ${e.code ?? e.errno}` : String(e));
        postMessage({ type: "result", id: msg.id, error: text });
    } finally {
        busy = false;
    }
};
