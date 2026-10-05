import createSdModule from "./sd-web.js";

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
    let nextReport = 0;
    return new TransformStream({
        transform(chunk, controller) {
            done += chunk.byteLength;
            if (done >= nextReport) {
                log(`caching ${name}: ${(done / 2 ** 20).toFixed(0)} / ${(total / 2 ** 20).toFixed(0)} MB`);
                nextReport += 256 * 2 ** 20;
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

// Files are cached by name, so generic diffusers names (vae/diffusion_pytorch_model.safetensors)
// get the Hugging Face repo prepended to keep different models apart.
function cacheName(url) {
    const parts = new URL(url, self.location.href).pathname.split("/").filter(Boolean);
    const name = parts.at(-1);
    if (!/^(diffusion_pytorch_model|model)\./.test(name) || parts.length < 2) {
        return name;
    }
    return `${parts[0]}_${parts[1]}_${name}`;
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
    } else {
        FS.mkdir(mountPoint);
    }
    mounts.delete(mountPoint);

    const root = await navigator.storage.getDirectory();
    const dir = await root.getDirectoryHandle("models", { create: true });
    const blobs = [];
    const handles = [];
    const paths = {};
    for (const [key, source] of Object.entries(sources)) {
        const name = typeof source === "string" ? cacheName(source) : source.name;
        const fileHandle = await cacheInOpfs(dir, name, source);
        const syncHandle = await fileHandle.createSyncAccessHandle();
        handles.push(syncHandle);
        blobs.push({ name, data: { size: syncHandle.getSize(), syncHandle } });
        paths[key] = `${mountPoint}/${name}`;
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
        postMessage({ type: "result", id: msg.id, error: String(e?.stack ?? e) });
    } finally {
        busy = false;
    }
};
