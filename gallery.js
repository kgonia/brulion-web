// Generated images live in IndexedDB on this device. Each PNG also carries its settings in text
// chunks: "parameters" in the A1111 format other tools read, and "sd-web" as JSON for this page.
const DB_NAME = "sd-web";
const IMAGES = "images";
const SETTINGS = "settings";
const THUMB_SIZE = 320;

let dbPromise = null;

function openDb() {
    dbPromise ??= new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, 1);
        request.onupgradeneeded = () => {
            const db = request.result;
            db.createObjectStore(IMAGES, { keyPath: "id", autoIncrement: true }).createIndex("created", "created");
            db.createObjectStore(SETTINGS);
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
    return dbPromise;
}

async function run(storeName, mode, action) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, mode);
        const request = action(tx.objectStore(storeName));
        tx.oncomplete = () => resolve(request?.result);
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
    });
}

export const getSetting = (key) => run(SETTINGS, "readonly", (s) => s.get(key));
export const setSetting = (key, value) => run(SETTINGS, "readwrite", (s) => s.put(value, key));

// Newest first, without the full-size image blobs.
export async function listImages() {
    const all = await run(IMAGES, "readonly", (s) => s.getAll());
    return all.map(({ blob, ...rest }) => rest).sort((a, b) => b.created - a.created);
}

export const getImage = (id) => run(IMAGES, "readonly", (s) => s.get(id));
export const deleteImage = (id) => run(IMAGES, "readwrite", (s) => s.delete(id));
export const clearImages = () => run(IMAGES, "readwrite", (s) => s.clear());

async function thumbnail(blob) {
    const bitmap = await createImageBitmap(blob);
    const scale = Math.min(1, THUMB_SIZE / Math.max(bitmap.width, bitmap.height));
    const canvas = new OffscreenCanvas(Math.round(bitmap.width * scale), Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    context.imageSmoothingQuality = "high";
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const size = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
    return { thumb: await canvas.convertToBlob({ type: "image/webp", quality: 0.82 }), ...size };
}

export async function addImage(blob, params, created = Date.now(), extra = {}) {
    const { thumb, width, height } = await thumbnail(blob);
    const record = { created, blob, thumb, width, height, bytes: blob.size, type: blob.type, params, ...extra };
    record.id = await run(IMAGES, "readwrite", (s) => s.add(record));
    return record;
}

export async function replaceImage(record, blob, extra = {}) {
    const { thumb } = await thumbnail(blob);
    const updated = { ...record, ...extra, blob, thumb, bytes: blob.size, type: blob.type };
    await run(IMAGES, "readwrite", (s) => s.put(updated));
    return updated;
}

// Asks the browser not to evict the gallery and cached models under storage pressure.
export async function persistStorage() {
    try {
        return (await navigator.storage.persisted()) || (await navigator.storage.persist());
    } catch {
        return false;
    }
}

// ---------- PNG text chunks ----------

const CRC_TABLE = new Uint32Array(256).map((_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) {
        c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    return c;
});

function crc32(bytes, crc = 0xffffffff) {
    for (let i = 0; i < bytes.length; i++) {
        crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    }
    return crc;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

// Uncompressed iTXt, so prompts in any language survive.
function itxtChunk(keyword, text) {
    const data = new Uint8Array([...encoder.encode(keyword), 0, 0, 0, 0, 0, ...encoder.encode(text)]);
    const chunk = new Uint8Array(12 + data.length);
    const view = new DataView(chunk.buffer);
    view.setUint32(0, data.length);
    chunk.set(encoder.encode("iTXt"), 4);
    chunk.set(data, 8);
    view.setUint32(8 + data.length, (crc32(chunk.subarray(4, 8 + data.length)) ^ 0xffffffff) >>> 0);
    return chunk;
}

const PNG_SIGNATURE_AND_IHDR = 8 + 25;

export async function withPngText(blob, entries) {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const chunks = Object.entries(entries).map(([key, text]) => itxtChunk(key, text));
    return new Blob([bytes.subarray(0, PNG_SIGNATURE_AND_IHDR), ...chunks, bytes.subarray(PNG_SIGNATURE_AND_IHDR)],
                    { type: "image/png" });
}

export async function readPngText(blob) {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const view = new DataView(bytes.buffer);
    const result = {};
    if (bytes.length < 8 || view.getUint32(0) !== 0x89504e47) {
        return result;
    }
    for (let pos = 8; pos + 12 <= bytes.length;) {
        const length = view.getUint32(pos);
        const type = decoder.decode(bytes.subarray(pos + 4, pos + 8));
        const data = bytes.subarray(pos + 8, pos + 8 + length);
        if (type === "tEXt" || type === "iTXt") {
            const keyEnd = data.indexOf(0);
            const key = decoder.decode(data.subarray(0, keyEnd));
            let textStart = keyEnd + 1;
            if (type === "iTXt") {
                const compressed = data[textStart];
                textStart += 2;
                textStart = data.indexOf(0, textStart) + 1; // language tag
                textStart = data.indexOf(0, textStart) + 1; // translated keyword
                if (compressed) {
                    pos += 12 + length;
                    continue;
                }
            }
            result[key] = type === "tEXt" ? new TextDecoder("latin1").decode(data.subarray(textStart))
                                          : decoder.decode(data.subarray(textStart));
        }
        if (type === "IEND") {
            break;
        }
        pos += 12 + length;
    }
    return result;
}

export async function pngChunkTypes(blob) {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const view = new DataView(bytes.buffer);
    const types = new Set();
    for (let pos = 8; pos + 12 <= bytes.length; pos += 12 + view.getUint32(pos)) {
        types.add(decoder.decode(bytes.subarray(pos + 4, pos + 8)));
    }
    return types;
}

// A defence: a shared image must never reveal a folder on the user's disk, which names their
// account. The browser only hands the page file names, but any absolute path that reaches the
// settings keeps only its file name. The gallery's own record keeps the full settings. A URL
// starting with "/" stays: the page fetches it from its own site, so it is no disk path. (Desktop
// images don't pass here: the host writes their PNG.)
const isDiskUrl = (value) => typeof value === "string" && /^([A-Za-z]:|file:)|\\/i.test(value);
const isLocalPath = (value) => isDiskUrl(value) || (typeof value === "string" && value.startsWith("/"));
const fileOnly = (value) => isLocalPath(value)
    ? value.slice(Math.max(value.lastIndexOf("/"), value.lastIndexOf("\\")) + 1)
    : value;

export function shareableParams(params) {
    const { loras, presetName, ...rest } = params;
    return {
        ...rest,
        presetName: fileOnly(presetName),
        loras: (loras ?? []).map(({ name, url, multiplier }) => ({
            name: fileOnly(name),
            url: isDiskUrl(url) ? undefined : url,
            multiplier,
        })),
    };
}

export function a1111Parameters(p) {
    const fields = [
        ["Steps", p.steps], ["Sampler", p.sampleMethod || "default"], ["Schedule type", p.scheduler],
        ["CFG scale", p.cfg], ["Seed", p.seed], ["Size", p.width && `${p.width}x${p.height}`],
        ["Model", p.presetName], ["Denoising strength", p.inputMode === "init" ? p.strength : ""],
        ["Lora", (p.loras ?? []).map((l) => `${l.name}:${l.multiplier}`).join(" ")],
    ].filter(([, v]) => v !== undefined && v !== null && v !== "");
    const negative = p.negativePrompt ? `\nNegative prompt: ${p.negativePrompt}` : "";
    return `${p.prompt ?? ""}${negative}\n${fields.map(([k, v]) => `${k}: ${v}`).join(", ")}`;
}

// ---------- zip export (stored, no compression: PNGs are already compressed) ----------

function dosTime(date) {
    return {
        time: (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1),
        date: ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate(),
    };
}

export async function zipBlob(files) {
    const parts = [];
    const central = [];
    let offset = 0;
    for (const { name, blob, date } of files) {
        const data = new Uint8Array(await blob.arrayBuffer());
        const nameBytes = encoder.encode(name);
        const crc = (crc32(data) ^ 0xffffffff) >>> 0;
        const { time, date: day } = dosTime(date);
        const local = new DataView(new ArrayBuffer(30));
        local.setUint32(0, 0x04034b50, true);
        local.setUint16(4, 20, true);
        local.setUint16(6, 0x0800, true); // UTF-8 names
        local.setUint16(10, time, true);
        local.setUint16(12, day, true);
        local.setUint32(14, crc, true);
        local.setUint32(18, data.length, true);
        local.setUint32(22, data.length, true);
        local.setUint16(26, nameBytes.length, true);
        parts.push(local, nameBytes, data);

        const entry = new DataView(new ArrayBuffer(46));
        entry.setUint32(0, 0x02014b50, true);
        entry.setUint16(4, 20, true);
        entry.setUint16(6, 20, true);
        entry.setUint16(8, 0x0800, true);
        entry.setUint16(12, time, true);
        entry.setUint16(14, day, true);
        entry.setUint32(16, crc, true);
        entry.setUint32(20, data.length, true);
        entry.setUint32(24, data.length, true);
        entry.setUint16(28, nameBytes.length, true);
        entry.setUint32(42, offset, true);
        central.push(entry, nameBytes);
        offset += 30 + nameBytes.length + data.length;
    }
    const centralSize = central.reduce((n, part) => n + part.byteLength, 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, files.length, true);
    end.setUint16(10, files.length, true);
    end.setUint32(12, centralSize, true);
    end.setUint32(16, offset, true);
    return new Blob([...parts, ...central, end], { type: "application/zip" });
}

// ---------- optional folder on disk (File System Access API, Chrome and Edge) ----------

export const folderSupported = "showDirectoryPicker" in self;

export async function pickFolder() {
    const handle = await showDirectoryPicker({ id: "sd-web-gallery", mode: "readwrite", startIn: "pictures" });
    await setSetting("folder", handle);
    return handle;
}

export async function forgetFolder() {
    await setSetting("folder", null);
}

export async function savedFolder() {
    try {
        return (await getSetting("folder")) ?? null;
    } catch {
        return null;
    }
}

// Permission prompts need a user gesture, so call this straight from a click handler.
export async function ensureFolderPermission(handle) {
    if ((await handle.queryPermission({ mode: "readwrite" })) === "granted") {
        return true;
    }
    return (await handle.requestPermission({ mode: "readwrite" })) === "granted";
}

export async function writeToFolder(handle, name, blob) {
    if ((await handle.queryPermission({ mode: "readwrite" })) !== "granted") {
        return false;
    }
    const writable = await (await handle.getFileHandle(name, { create: true })).createWritable();
    await writable.write(blob);
    await writable.close();
    return true;
}

export function fileName(record, type = "image/png") {
    const d = new Date(record.created);
    const pad = (n) => String(n).padStart(2, "0");
    const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
    const seed = record.params?.seed ?? "";
    return `sd-${stamp}${seed !== "" ? `-${seed}` : ""}-${record.id ?? 0}.${type.split("/")[1]?.replace("jpeg", "jpg") || "png"}`;
}
