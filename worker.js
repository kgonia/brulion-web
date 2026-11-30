import createSdModule from "./sd-web.js";
import { cacheName, modelDir } from "./storage.js";

const MODEL_DIR = "/models";
const LORA_DIR = "/loras";

let modulePromise = null;
let busy = false;

function getModule() {
    modulePromise ??= createSdModule({
        print: (text) => postMessage({ type: "log", level: 2, text }),
        printErr: (text) => postMessage({ type: "log", level: 4, text }),
        onLog: (level, text) => postMessage({ type: "log", level, text }),
        onProgress: (step, steps, time) => postMessage({ type: "progress", step, steps, time }),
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

// Copies a File or URL into OPFS once, keyed by name and size, so later
// visits skip the download and reads never go through Blobs.
async function cacheInOpfs(dir, name, source) {
    let size, body;
    if (typeof source === "string") {
        const controller = new AbortController();
        const response = await fetch(source, { signal: controller.signal });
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
    const fileHandle = await dir.getFileHandle(name, { create: true });
    await body.pipeThrough(countingStream(name, size)).pipeTo(await fileHandle.createWritable());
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
    } catch (e) {
        // A sync access handle locks its file: one left open by a failed or cancelled later file
        // would make the next load of the same model, and Delete, fail until the page reloads.
        for (const handle of handles) handle.close();
        throw e;
    }

    FS.mount(FS.filesystems.WORKERFS, { blobs }, mountPoint);
    mounts.set(mountPoint, handles);
    return paths;
}

async function handle(msg) {
    const Module = await getModule();
    switch (msg.type) {
        case "load": {
            const paths = await mountSources(Module, MODEL_DIR, msg.sources);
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
        (await getModule()).cancel();
        return;
    }
    if (busy) {
        postMessage({ type: "result", id: msg.id, error: "worker is busy" });
        return;
    }
    busy = true;
    try {
        const result = await handle(msg);
        const transfer = result.image ? [result.image.data.buffer] : [];
        postMessage({ type: "result", id: msg.id, result }, transfer);
    } catch (e) {
        // Emscripten's file system errors are plain objects: name their code instead of "[object Object]".
        const text = e?.stack ?? (e?.errno !== undefined ? `file system error ${e.code ?? e.errno}` : String(e));
        postMessage({ type: "result", id: msg.id, error: text });
    } finally {
        busy = false;
    }
};
