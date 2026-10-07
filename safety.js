// Content filter for presets whose model license requires one (Krea 2 Community License, section
// 4.2): a prompt check and an image classifier, both run in the browser before an image is shown
// or saved. Someone can bypass checks that run in their own browser, so this is the "reasonable
// and appropriate" measure the license asks for, not a guarantee; the terms of use forbid
// circumventing it.

import { cachedBytes, loadOrt } from "./provenance.js";

// Explicit sexual terms, English and Polish. \b does not see Polish letters, hence \p{L}.
const SEXUAL = new RegExp(`(?<!\\p{L})(?:${[
    "nsfw", "porn\\p{L}*", "sex(?:ual\\p{L}*|y)?", "nud(?:e|es|ity)", "naked", "topless", "bottomless",
    "erotic\\p{L}*", "explicit", "hentai", "xxx", "genital\\p{L}*", "nipples?", "undress\\p{L}*",
    "lingerie", "orgasm\\p{L}*", "masturbat\\p{L}*", "fetish\\p{L}*",
    "nag(?:i|a|ie|o|ość|ości|ą)", "seks\\p{L}*", "porno\\p{L}*", "erotycz\\p{L}*", "rozebran\\p{L}*",
].join("|")})(?!\\p{L})`, "iu");

export const promptAllowed = (text) => !SEXUAL.test(text);

// Falconsai/nsfw_image_detection (ViT, Apache-2.0), int8 ONNX export by onnx-community. The
// Krea 2 license names this classifier as an example. Labels: 0 normal, 1 nsfw.
const CLASSIFIER = "https://huggingface.co/onnx-community/nsfw_image_detection-ONNX/resolve/" +
    "1ceb3c7fe1e9f3f2507e6df577437f23a9149fd5/onnx/model_int8.onnx";
const RES = 224;
const NSFW_THRESHOLD = 0.5;

let classifier;
function session() {
    classifier ??= (async () => {
        const ort = await loadOrt();
        return ort.InferenceSession.create(await cachedBytes(CLASSIFIER, "brulion-safety-v1"), { executionProviders: ["wasm"] });
    })().catch((e) => {
        classifier = undefined;
        throw e;
    });
    return classifier;
}

// `image` is the worker's result: { width, height, channel, data }.
export async function imageAllowed({ width, height, channel, data }) {
    const rgba = new Uint8ClampedArray(width * height * 4);
    for (let i = 0, j = 0; i < width * height; i++, j += channel) {
        rgba[i * 4] = data[j];
        rgba[i * 4 + 1] = data[j + 1];
        rgba[i * 4 + 2] = data[j + 2];
        rgba[i * 4 + 3] = 255;
    }
    const canvas = new OffscreenCanvas(RES, RES);
    const ctx = canvas.getContext("2d");
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(await createImageBitmap(new ImageData(rgba, width, height)), 0, 0, RES, RES);
    const pixels = ctx.getImageData(0, 0, RES, RES).data;
    const n = RES * RES;
    const x = new Float32Array(3 * n);
    for (let i = 0; i < n; i++) {
        for (let c = 0; c < 3; c++) {
            x[c * n + i] = pixels[i * 4 + c] / 127.5 - 1; // (v / 255 - 0.5) / 0.5
        }
    }
    const [ort, model] = await Promise.all([loadOrt(), session()]);
    const outputs = await model.run({ pixel_values: new ort.Tensor("float32", x, [1, 3, RES, RES]) });
    const [normal, nsfw] = outputs.logits.data;
    const p = 1 / (1 + Math.exp(normal - nsfw));
    return { allowed: p < NSFW_THRESHOLD, nsfw: p };
}
