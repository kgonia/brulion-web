// Machine-readable AI-generation marking for the EU AI Act, Article 50(2). See wiki/ai-act.md.

// ---------- invisible watermark: TrustMark (Adobe, MIT), variant Q ----------
//
// Every Brulion image carries the same 100-bit packet: the text "Brulion" in TrustMark's BCH_5
// schema (61 data bits, 35 ECC bits, 4 version bits), computed once with TrustMark's Python
// DataLayer. A fixed packet needs no BCH code here: detection counts the bits that differ.
const PAYLOAD = "1000010111001011101011101100110100111011111101110000000000000100001011011100101110000111000000100001";
const MAX_BIT_ERRORS = 10; // chance that an unmarked image matches: about 1e-17
const RES = 256;

let ortModule;
const loadOrt = () => (ortModule ??= import("./vendor/ort/ort.wasm.min.mjs").then((ort) => {
    ort.env.wasm.numThreads = 1; // the page is not cross-origin isolated
    return ort;
}));

async function cachedBytes(path) {
    let cache = null;
    try {
        cache = await caches.open("brulion-trustmark-v1");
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

// RGB in [-1, 1], planar, at the model's resolution.
async function modelInput(image) {
    const canvas = new OffscreenCanvas(RES, RES);
    const ctx = canvas.getContext("2d");
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(await createImageBitmap(image), 0, 0, RES, RES);
    const { data } = ctx.getImageData(0, 0, RES, RES);
    const n = RES * RES;
    const x = new Float32Array(3 * n);
    for (let i = 0; i < n; i++) {
        for (let c = 0; c < 3; c++) {
            x[c * n + i] = data[i * 4 + c] / 127.5 - 1;
        }
    }
    return x;
}

// Port of TrustMark's Python encode(): the encoder works at 256x256, and only its change to the
// image, minus each channel's mean, is scaled back up and added at full resolution.
export async function watermark(image) {
    const [ort, encoder] = await Promise.all([loadOrt(), session("encoder_Q")]);
    const cover = await modelInput(image);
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
    const { width: w, height: h, data } = image;
    const out = new Uint8ClampedArray(data.length);
    for (let y = 0; y < h; y++) {
        const sy = Math.min(RES - 1, Math.max(0, (y + 0.5) * RES / h - 0.5));
        const y0 = Math.floor(sy), y1 = Math.min(RES - 1, y0 + 1), fy = sy - y0;
        for (let x = 0; x < w; x++) {
            const sx = Math.min(RES - 1, Math.max(0, (x + 0.5) * RES / w - 0.5));
            const x0 = Math.floor(sx), x1 = Math.min(RES - 1, x0 + 1), fx = sx - x0;
            const p = (y * w + x) * 4;
            for (let c = 0; c < 3; c++) {
                const r = residual.subarray(c * n, (c + 1) * n);
                const top = r[y0 * RES + x0] * (1 - fx) + r[y0 * RES + x1] * fx;
                const bottom = r[y1 * RES + x0] * (1 - fx) + r[y1 * RES + x1] * fx;
                const v = Math.min(1, Math.max(-1, data[p + c] / 127.5 - 1 + top * (1 - fy) + bottom * fy));
                out[p + c] = v * 127.5 + 127.5;
            }
            out[p + 3] = data[p + 3];
        }
    }
    return new ImageData(out, w, h);
}

// The decoder model is 47 MB, so only the detection page loads it.
export async function detectWatermark(image) {
    const [ort, decoder] = await Promise.all([loadOrt(), session("decoder_Q")]);
    const outputs = await decoder.run({ image: new ort.Tensor("float32", await modelInput(image), [1, 3, RES, RES]) });
    const logits = outputs[decoder.outputNames[0]].data;
    let errors = 0;
    for (let i = 0; i < PAYLOAD.length; i++) {
        errors += (logits[i] > 0 ? "1" : "0") !== PAYLOAD[i];
    }
    return { found: errors <= MAX_BIT_ERRORS, errors };
}

const escapeXml = (text) => String(text).replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);

// XMP packet for the PNG "XML:com.adobe.xmp" chunk. IPTC's digital source type
// "trainedAlgorithmicMedia" is the standard flag for images made by a generative model.
export function aiXmp({ model, created }) {
    const when = new Date(created).toISOString();
    return `<?xpacket begin="\u{FEFF}" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about=""
    xmlns:Iptc4xmpExt="http://iptc.org/std/Iptc4xmpExt/2008-02-29/"
    xmlns:dc="http://purl.org/dc/elements/1.1/"
    xmlns:xmp="http://ns.adobe.com/xap/1.0/"
    Iptc4xmpExt:DigitalSourceType="http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia"
    Iptc4xmpExt:AISystemUsed="${escapeXml(model)}"
    xmp:CreatorTool="Brulion (brulion.si)"
    xmp:CreateDate="${when}">
   <dc:description><rdf:Alt><rdf:li xml:lang="x-default">AI-generated image</rdf:li></rdf:Alt></dc:description>
  </rdf:Description>
 </rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>`;
}
