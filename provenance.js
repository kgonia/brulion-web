// Machine-readable AI-generation marking for the EU AI Act, Article 50(2).

import { SITE } from "./config.js";

// The app named in the metadata, the Content Credentials and the signing certificates.
const APP = SITE.name;
const AGENT = SITE.domain ? `${APP} (${SITE.domain})` : APP;

// ---------- invisible watermark: TrustMark (Adobe, MIT), variant Q ----------
//
// Every Brulion image carries the same 100-bit packet: the text "Brulion" in TrustMark's BCH_5
// schema (61 data bits, 35 ECC bits, 4 version bits), computed once with TrustMark's Python
// DataLayer. A fixed packet needs no BCH code here: detection counts the bits that differ.
const PAYLOAD = "1000010111001011101011101100110100111011111101110000000000000100001011011100101110000111000000100001";
const MAX_BIT_ERRORS = 10; // chance that an unmarked image matches: about 1e-17
const RES = 256;

let ortModule;
export const loadOrt = () => (ortModule ??= import("./vendor/ort/ort.wasm.min.mjs").then((ort) => {
    ort.env.wasm.numThreads = 1; // the page is not cross-origin isolated
    return ort;
}));

export async function cachedBytes(path, cacheName = "brulion-trustmark-v1") {
    let cache = null;
    try {
        cache = await caches.open(cacheName);
    } catch {}
    let response = await cache?.match(path);
    if (!response) {
        response = await fetch(path);
        if (!response.ok) {
            throw new Error(`${path}: HTTP ${response.status}`);
        }
        await cache?.put(path, response.clone()).catch(() => {});
    }
    return new Uint8Array(await response.arrayBuffer());
}

const sessions = {};
function session(name) {
    sessions[name] ??= (async () => {
        const ort = await loadOrt();
        return ort.InferenceSession.create(await cachedBytes(`trustmark/${name}.onnx`), { executionProviders: ["wasm"] });
    })().catch((e) => {
        delete sessions[name];
        throw e;
    });
    return sessions[name];
}

// As TrustMark's reference code (ASPECT_RATIO_LIM): an image more than twice as wide as it is
// tall, or the reverse, is marked and read only in its centre square.
function markedRegion(w, h) {
    if (Math.max(w, h) / Math.min(w, h) <= 2) {
        return { x: 0, y: 0, w, h };
    }
    const side = Math.min(w, h);
    return { x: (w - side) >> 1, y: (h - side) >> 1, w: side, h: side };
}

// RGB in [-1, 1], planar, at the model's resolution.
function modelInput(bitmap, { x, y, w, h }) {
    const canvas = new OffscreenCanvas(RES, RES);
    const ctx = canvas.getContext("2d");
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bitmap, x, y, w, h, 0, 0, RES, RES);
    const { data } = ctx.getImageData(0, 0, RES, RES);
    const n = RES * RES;
    const input = new Float32Array(3 * n);
    for (let i = 0; i < n; i++) {
        for (let c = 0; c < 3; c++) {
            input[c * n + i] = data[i * 4 + c] / 127.5 - 1;
        }
    }
    return input;
}

// Port of TrustMark's Python encode(): the encoder works at 256x256, and only its change to the
// image, minus each channel's mean, is scaled back up and added to the marked region, whose
// outer 1% (1 to 50 pixels) fades into the original as in TrustMark's feather_paste().
export async function watermark(image) {
    const { width: w, height: h, data } = image;
    const region = markedRegion(w, h);
    const bitmap = await createImageBitmap(image);
    const [ort, encoder] = await Promise.all([loadOrt(), session("encoder_Q")]);
    const cover = modelInput(bitmap, region);
    bitmap.close();
    const bits = Float32Array.from(PAYLOAD, Number);
    const outputs = await encoder.run({
        "onnx::Concat_0": new ort.Tensor("float32", cover, [1, 3, RES, RES]),
        "onnx::Gemm_1": new ort.Tensor("float32", bits, [1, 100]),
    });
    const stego = outputs[encoder.outputNames[0]].data;
    const n = RES * RES;
    const residual = new Float32Array(3 * n);
    for (let c = 0; c < 3; c++) {
        let sum = 0;
        for (let i = c * n; i < (c + 1) * n; i++) {
            residual[i] = Math.min(1, Math.max(-1, stego[i])) - cover[i];
            sum += residual[i];
        }
        const mean = sum / n;
        for (let i = c * n; i < (c + 1) * n; i++) {
            residual[i] -= mean;
        }
    }
    const { w: rw, h: rh } = region;
    const feather = Math.min(Math.max(1, Math.min(50, Math.floor(Math.min(rw, rh) * 0.01))), rw, rh);
    const out = new Uint8ClampedArray(data);
    for (let ly = 0; ly < rh; ly++) {
        const sy = Math.min(RES - 1, Math.max(0, (ly + 0.5) * RES / rh - 0.5));
        const y0 = Math.floor(sy), y1 = Math.min(RES - 1, y0 + 1), fy = sy - y0;
        for (let lx = 0; lx < rw; lx++) {
            const sx = Math.min(RES - 1, Math.max(0, (lx + 0.5) * RES / rw - 0.5));
            const x0 = Math.floor(sx), x1 = Math.min(RES - 1, x0 + 1), fx = sx - x0;
            // feather_paste blends rows, then columns, so the columns win in the corners.
            let alpha = 1;
            if (ly < feather) alpha = (ly + 1) / feather;
            if (rh - ly <= feather) alpha = (rh - ly) / feather;
            if (lx < feather) alpha = (lx + 1) / feather;
            if (rw - lx <= feather) alpha = (rw - lx) / feather;
            const p = ((region.y + ly) * w + region.x + lx) * 4;
            for (let c = 0; c < 3; c++) {
                const r = residual.subarray(c * n, (c + 1) * n);
                const top = r[y0 * RES + x0] * (1 - fx) + r[y0 * RES + x1] * fx;
                const bottom = r[y1 * RES + x0] * (1 - fx) + r[y1 * RES + x1] * fx;
                const v = Math.min(1, Math.max(-1, data[p + c] / 127.5 - 1 + top * (1 - fy) + bottom * fy));
                out[p + c] = alpha * (v * 127.5 + 127.5) + (1 - alpha) * data[p + c];
            }
        }
    }
    return new ImageData(out, w, h);
}

// TrustMark's own data layer (Adobe, MIT; classic scripts that define globals) corrects bit errors
// in any TrustMark packet, so the check page also recognizes the random identifiers that the
// desktop and Android apps embed.
let dataLayer;
function loadScript(path) {
    return new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = new URL(path, import.meta.url).href;
        script.onload = resolve;
        script.onerror = () => reject(new Error(`could not load ${path}`));
        document.head.append(script);
    });
}
const loadDataLayer = () => (dataLayer ??= loadScript("./vendor/trustmark/bch_ecc.min.js")
    .then(() => loadScript("./vendor/trustmark/tm_datalayer.js")));

// The decoder model is 47 MB, so only the detection page loads it. "brulion" means the web app's
// fixed packet; "trustmark" means any valid TrustMark packet, which other tools use too.
export async function detectWatermark(image) {
    const [ort, decoder] = await Promise.all([loadOrt(), session("decoder_Q"), loadDataLayer()]);
    const bitmap = await createImageBitmap(image);
    const input = modelInput(bitmap, markedRegion(bitmap.width, bitmap.height));
    bitmap.close();
    const outputs = await decoder.run({ image: new ort.Tensor("float32", input, [1, 3, RES, RES]) });
    const bits = Array.from(outputs[decoder.outputNames[0]].data.slice(0, PAYLOAD.length), (v) => v >= 0);
    let errors = 0;
    for (let i = 0; i < PAYLOAD.length; i++) {
        errors += (bits[i] ? "1" : "0") !== PAYLOAD[i];
    }
    // eslint-disable-next-line no-undef -- defined by tm_datalayer.js
    const packet = DataLayer_Decode(bits, eccengine, "Q");
    const brulion = errors <= MAX_BIT_ERRORS;
    return { brulion, trustmark: brulion || packet.valid, errors, schema: packet.schema };
}

const DIGITAL_SOURCE_TYPE = "http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia";
const EDITED_SOURCE_TYPE = "http://cv.iptc.org/newscodes/digitalsourcetype/compositeWithTrainedAlgorithmicMedia";

const escapeXml = (text) => String(text).replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);

// XMP packet for the PNG "XML:com.adobe.xmp" chunk. IPTC's digital source type
// "trainedAlgorithmicMedia" is the standard flag for images made by a generative model, and
// "compositeWithTrainedAlgorithmicMedia" for an input image edited by one.
export function aiXmp({ model, created, edited = false }) {
    const when = new Date(created).toISOString();
    return `<?xpacket begin="\u{FEFF}" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about=""
    xmlns:Iptc4xmpExt="http://iptc.org/std/Iptc4xmpExt/2008-02-29/"
    xmlns:dc="http://purl.org/dc/elements/1.1/"
    xmlns:xmp="http://ns.adobe.com/xap/1.0/"
    Iptc4xmpExt:DigitalSourceType="${edited ? EDITED_SOURCE_TYPE : DIGITAL_SOURCE_TYPE}"
    Iptc4xmpExt:AISystemUsed="${escapeXml(model)}"
    xmp:CreatorTool="${escapeXml(AGENT)}"
    xmp:CreateDate="${when}">
   <dc:description><rdf:Alt><rdf:li xml:lang="x-default">${edited ? "Image edited with AI" : "AI-generated image"}</rdf:li></rdf:Alt></dc:description>
  </rdf:Description>
 </rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>`;
}

// ---------- signed Content Credentials (C2PA), signed on the device ----------
//
// Each browser gets its own P-256 signing key from WebCrypto, stored non-extractable in IndexedDB,
// and a two-certificate chain: a local root, whose private key is discarded after it issues the
// signing certificate, and that certificate. C2PA rejects self-signed signing certificates, hence
// the root. Verifiers show the signature as valid but the signer as unknown, and nothing leaves
// the device. c2pa-web hands the claim to signClaim() and embeds the COSE_Sign1 it returns, which
// must fill exactly the reserved size because the asset hash already excludes that space.

const RESERVE = 10240;
const RESERVE_WITH_TSA = 24576;
const utf8 = new TextEncoder();

function concat(parts) {
    const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const p of parts) {
        out.set(p, at);
        at += p.length;
    }
    return out;
}

// DER for the two certificates.
function derLength(n) {
    if (n < 128) {
        return Uint8Array.of(n);
    }
    const bytes = [];
    for (; n; n = Math.floor(n / 256)) {
        bytes.unshift(n % 256);
    }
    return Uint8Array.of(0x80 | bytes.length, ...bytes);
}
const der = (tag, ...parts) => {
    const body = concat(parts);
    return concat([Uint8Array.of(tag), derLength(body.length), body]);
};
const seq = (...parts) => der(0x30, ...parts);
const set = (...parts) => der(0x31, ...parts);
const unsigned = (bytes) => {
    let i = 0;
    while (i < bytes.length - 1 && bytes[i] === 0) {
        i++;
    }
    bytes = bytes.subarray(i);
    return der(0x02, bytes[0] & 0x80 ? concat([Uint8Array.of(0), bytes]) : bytes);
};
const octets = (bytes) => der(0x04, bytes);
const bool = (value) => der(0x01, Uint8Array.of(value ? 0xff : 0));
const explicit = (n, inner) => der(0xa0 + n, inner);
function oid(text) {
    const [a, b, ...rest] = text.split(".").map(Number);
    const out = [40 * a + b];
    for (let v of rest) {
        const chunk = [v & 0x7f];
        for (v = Math.floor(v / 128); v; v = Math.floor(v / 128)) {
            chunk.unshift((v & 0x7f) | 0x80);
        }
        out.push(...chunk);
    }
    return der(0x06, Uint8Array.from(out));
}
// KeyUsage-style bit strings drop trailing zero bits.
const flags = (byte) => der(0x03, Uint8Array.of(Math.log2(byte & -byte), byte));
const bitString = (bytes) => der(0x03, Uint8Array.of(0), bytes);
const time = (date) => {
    const text = date.toISOString().replace(/[-:T]/g, "").slice(0, 14) + "Z";
    return date.getUTCFullYear() < 2050 ? der(0x17, utf8.encode(text.slice(2))) : der(0x18, utf8.encode(text));
};
const name = (cn) => seq(set(seq(oid("2.5.4.10"), der(0x0c, utf8.encode(APP)))),
                         set(seq(oid("2.5.4.3"), der(0x0c, utf8.encode(cn)))));
const extension = (id, critical, value) => seq(oid(id), ...(critical ? [bool(true)] : []), octets(value));
const ECDSA_SHA256 = seq(oid("1.2.840.10045.4.3.2"));
const SIGN = { name: "ECDSA", hash: "SHA-256" };

async function keyId(spki) {
    return new Uint8Array(await crypto.subtle.digest("SHA-256", spki)).slice(0, 20);
}

async function certificate({ issuer, subject, spki, years, extensions, issuerKey }) {
    const serial = crypto.getRandomValues(new Uint8Array(16));
    serial[0] = (serial[0] & 0x7f) | 0x01;
    const notBefore = new Date(Date.now() - 86400e3);
    const notAfter = new Date(notBefore);
    notAfter.setUTCFullYear(notAfter.getUTCFullYear() + years);
    const tbs = seq(explicit(0, der(0x02, Uint8Array.of(2))), unsigned(serial), ECDSA_SHA256, issuer,
                    seq(time(notBefore), time(notAfter)), subject, spki, explicit(3, seq(...extensions)));
    const p1363 = new Uint8Array(await crypto.subtle.sign(SIGN, issuerKey, tbs));
    const signature = seq(unsigned(p1363.slice(0, 32)), unsigned(p1363.slice(32)));
    return seq(tbs, ECDSA_SHA256, bitString(signature));
}

async function newDeviceCredentials() {
    const P256 = { name: "ECDSA", namedCurve: "P-256" };
    const root = await crypto.subtle.generateKey(P256, false, ["sign"]);
    const device = await crypto.subtle.generateKey(P256, false, ["sign"]);
    const rootSpki = new Uint8Array(await crypto.subtle.exportKey("spki", root.publicKey));
    const deviceSpki = new Uint8Array(await crypto.subtle.exportKey("spki", device.publicKey));
    const rootId = await keyId(rootSpki);
    const id = Array.from(rootId.subarray(0, 4), (b) => b.toString(16).padStart(2, "0")).join("");
    const rootName = name(`${APP} device root ${id}`);
    const rootCert = await certificate({
        issuer: rootName, subject: rootName, spki: rootSpki, years: 20, issuerKey: root.privateKey,
        extensions: [
            extension("2.5.29.19", true, seq(bool(true))),           // basicConstraints: CA
            extension("2.5.29.15", true, flags(0x06)),               // keyUsage: keyCertSign, cRLSign
            extension("2.5.29.14", false, octets(rootId)),           // subjectKeyIdentifier
        ],
    });
    const deviceCert = await certificate({
        issuer: rootName, subject: name(`${APP} in-browser signer ${id}`), spki: deviceSpki, years: 10,
        issuerKey: root.privateKey,
        extensions: [
            extension("2.5.29.19", true, seq()),                     // basicConstraints: not a CA
            extension("2.5.29.15", true, flags(0x80)),               // keyUsage: digitalSignature
            // EKU: C2PA claim signing, plus emailProtection, the one every c2pa-rs trust policy accepts
            extension("2.5.29.37", false, seq(oid("1.3.6.1.4.1.62558.2.1"), oid("1.3.6.1.5.5.7.3.4"))),
            extension("2.5.29.14", false, octets(await keyId(deviceSpki))),
            extension("2.5.29.35", false, seq(der(0x80, rootId))),   // authorityKeyIdentifier
        ],
    });
    return { key: device.privateKey, chain: [deviceCert, rootCert] };
}

function keyStore(mode, action) {
    return new Promise((resolve, reject) => {
        const open = indexedDB.open("brulion-provenance", 1);
        open.onupgradeneeded = () => open.result.createObjectStore("keys");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
            const request = action(open.result.transaction("keys", mode).objectStore("keys"));
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        };
    });
}

let credentials;
function deviceCredentials() {
    credentials ??= (async () => {
        let stored = await keyStore("readonly", (s) => s.get("device"));
        if (!stored) {
            stored = await newDeviceCredentials();
            await keyStore("readwrite", (s) => s.put(stored, "device"));
        }
        return stored;
    })().catch((e) => {
        credentials = undefined;
        throw e;
    });
    return credentials;
}

// Minimal CBOR: definite lengths only; Map for maps, { tag, value } for tags.
function head(major, n) {
    const m = major << 5;
    if (n < 24) return Uint8Array.of(m | n);
    if (n < 256) return Uint8Array.of(m | 24, n);
    if (n < 65536) return Uint8Array.of(m | 25, n >> 8, n & 255);
    return Uint8Array.of(m | 26, n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255);
}
function cbor(value) {
    if (value === null) return Uint8Array.of(0xf6);
    if (typeof value === "number") return value >= 0 ? head(0, value) : head(1, -1 - value);
    if (typeof value === "string") {
        const bytes = utf8.encode(value);
        return concat([head(3, bytes.length), bytes]);
    }
    if (value instanceof Uint8Array) return concat([head(2, value.length), value]);
    if (Array.isArray(value)) return concat([head(4, value.length), ...value.map(cbor)]);
    if (value instanceof Map) return concat([head(5, value.size), ...[...value].flatMap(([k, v]) => [cbor(k), cbor(v)])]);
    return concat([head(6, value.tag), cbor(value.value)]);
}

// ---------- optional RFC 3161 time-stamp (C2PA "sigTst2") ----------
//
// Browsers can reach a time-stamping authority only through CORS, which public TSAs don't send, so
// SITE.tsaUrl points at a same-origin proxy. Any failure leaves the manifest without a time-stamp.

const TSA_TIMEOUT_MS = 5000;

// One DER element: its tag, where its content starts, and where it ends.
function derElement(bytes, at) {
    const tag = bytes[at];
    let length = bytes[at + 1];
    let start = at + 2;
    if (length & 0x80) {
        const n = length & 0x7f;
        length = 0;
        for (let i = 0; i < n; i++) {
            length = length * 256 + bytes[start + i];
        }
        start += n;
    }
    if (start + length > bytes.length) {
        throw new Error("truncated DER");
    }
    return { tag, start, end: start + length };
}

async function timeStampToken(tsaUrl, data) {
    const imprint = new Uint8Array(await crypto.subtle.digest("SHA-256", data));
    const nonce = crypto.getRandomValues(new Uint8Array(8));
    nonce[0] = (nonce[0] & 0x7f) | 0x01;
    const request = seq(der(0x02, Uint8Array.of(1)),
                        seq(seq(oid("2.16.840.1.101.3.4.2.1"), Uint8Array.of(0x05, 0x00)), octets(imprint)),
                        der(0x02, nonce), bool(true));
    const response = await fetch(tsaUrl, {
        method: "POST",
        headers: { "Content-Type": "application/timestamp-query" },
        body: request,
        signal: AbortSignal.timeout(TSA_TIMEOUT_MS),
    });
    if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
    }
    // TimeStampResp ::= SEQUENCE { status PKIStatusInfo, timeStampToken ContentInfo }
    const bytes = new Uint8Array(await response.arrayBuffer());
    const resp = derElement(bytes, 0);
    const status = derElement(bytes, resp.start);
    const code = derElement(bytes, status.start);
    if (code.tag !== 0x02 || code.end - code.start !== 1 || bytes[code.start] > 1) {
        throw new Error("time-stamp request rejected");
    }
    if (status.end >= resp.end) {
        throw new Error("no time-stamp token");
    }
    return bytes.slice(status.end, derElement(bytes, status.end).end);
}

// COSE_Sign1 as c2pa-rs builds it: ES256 and the certificate chain (x5chain, label 33) in the
// protected header, a "pad" in the unprotected header, and the claim as detached payload. A
// sigTst2 time-stamp covers the countersignature structure of the signature (C2PA 2.x, as in
// c2pa-rs's cose_countersign_data()).
async function signClaim(claim, reserve, tsaUrl, warn) {
    const { key, chain } = await deviceCredentials();
    const protectedHeader = cbor(new Map([[1, -7], [33, chain]]));
    const toBeSigned = cbor(["Signature1", protectedHeader, new Uint8Array(0), new Uint8Array(claim)]);
    const signature = new Uint8Array(await crypto.subtle.sign(SIGN, key, toBeSigned));
    let token = null;
    if (tsaUrl) {
        try {
            token = await timeStampToken(tsaUrl, cbor(["CounterSignature", protectedHeader, new Uint8Array(0), cbor(signature)]));
        } catch (e) {
            warn(`no time-stamp: ${e.message}`);
        }
    }
    const build = (pad, withToken = token) => {
        const unprotectedHeader = new Map(withToken ? [["sigTst2", new Map([["tstTokens", [new Map([["val", withToken]])]]])]] : []);
        unprotectedHeader.set("pad", new Uint8Array(pad));
        return cbor({ tag: 18, value: [protectedHeader, unprotectedHeader, null, signature] });
    };
    if (token && build(0).length > reserve) {
        warn(`no time-stamp: the token (${token.length} bytes) does not fit`);
        token = null;
    }
    let pad = reserve - build(0).length;
    while (pad > 0 && build(pad).length > reserve) {
        pad--;
    }
    const cose = build(pad);
    if (cose.length !== reserve) {
        throw new Error(`COSE signature is ${cose.length} bytes, reserved ${reserve}`);
    }
    return cose;
}

let c2paModule;
const loadC2pa = () => (c2paModule ??= import("./vendor/c2pa/index.js").then(async (module) => ({
    module,
    c2pa: await module.createC2pa({ wasmSrc: new URL("./vendor/c2pa/c2pa_bg.wasm", import.meta.url).href }),
})));

// An img2img or reference-edit result is "c2pa.edited" from the input image. C2PA requires the
// first action to be "c2pa.created" or "c2pa.opened", so the input is the parentOf ingredient that
// "c2pa.opened" names; without its file (images saved before this existed) only its role is kept.
export async function signContentCredentials(png, { model, edited = false, input = null, tsaUrl = "", warn = () => {} }) {
    const { module, c2pa } = await loadC2pa();
    const softwareAgent = { name: AGENT };
    const inception = edited
        ? [{ action: "c2pa.opened", parameters: { ingredientIds: ["input"] } },
           { action: "c2pa.edited", digitalSourceType: EDITED_SOURCE_TYPE, softwareAgent, description: `Edited with AI (${model})` }]
        : [{ action: "c2pa.created", digitalSourceType: DIGITAL_SOURCE_TYPE, softwareAgent, description: `AI-generated with ${model}` }];
    const definition = {
        claim_generator_info: [{ name: APP, version: "web" }],
        title: `${APP} image`,
        format: "image/png",
        assertions: [{
            label: "c2pa.actions.v2",
            data: {
                actions: [...inception,
                // Not "c2pa.watermarked.bound": every web image carries the same packet, so the
                // soft binding below identifies Brulion's web app, not this one manifest.
                { action: "c2pa.watermarked", softwareAgent: { name: "TrustMark Q" } }],
            },
        },
        // C2PA requires a soft-binding assertion for a watermark action; "1*" is the BCH_5 schema.
        {
            label: "c2pa.soft-binding",
            data: { alg: "com.adobe.trustmark.Q", blocks: [{ scope: {}, value: `1*${PAYLOAD.slice(0, 61)}` }] },
        }],
    };
    const builder = await module.Builder.fromDefinition(c2pa, definition, new module.Context({ verify: { verifyAfterSign: false } }));
    try {
        if (edited) {
            const ingredient = { title: "Input image", relationship: "parentOf", label: "input" };
            let added = false;
            if (input) {
                try {
                    await builder.addIngredientFromBlob({ ...ingredient, format: input.type }, input.type, input);
                    added = true;
                } catch (e) {
                    warn(`input image not recorded as an ingredient file: ${e.message}`);
                }
            }
            if (!added) {
                await builder.addIngredient({ ...ingredient, format: input?.type || "image/png" });
            }
        }
        const reserve = tsaUrl ? RESERVE_WITH_TSA : RESERVE;
        const signer = { alg: "es256", reserveSize: async () => reserve, sign: (claim) => signClaim(claim, reserve, tsaUrl, warn) };
        const signed = await builder.sign(signer, "image/png", png);
        return new Blob([signed], { type: "image/png" });
    } finally {
        await builder.free();
    }
}

export async function readContentCredentials(blob) {
    const { module, c2pa } = await loadC2pa();
    const reader = await module.Reader.fromBlob(c2pa, blob.type || "image/png", blob);
    if (!reader) {
        return null;
    }
    try {
        return await reader.manifestStore();
    } finally {
        await reader.free();
    }
}
