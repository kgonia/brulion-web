// Streaming SHA-256 (FIPS 180-4). WebCrypto's digest() needs the whole input in memory at once,
// which a multi-GB model download can't give; this hashes the download chunk by chunk as it is
// written to the browser's storage.

// Int32Array throughout: values over 2^31 read from a Uint32Array are doubles, which is slower.
const K = new Int32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

export class Sha256 {
    #h = new Int32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
    #w = new Int32Array(64);
    #block = new Uint8Array(64);
    #used = 0; // bytes waiting in #block
    #length = 0; // bytes hashed so far

    update(bytes) {
        this.#length += bytes.length;
        let i = 0;
        if (this.#used > 0) {
            i = Math.min(64 - this.#used, bytes.length);
            this.#block.set(bytes.subarray(0, i), this.#used);
            this.#used += i;
            if (this.#used < 64) return this;
            this.#compress(this.#block, 0);
            this.#used = 0;
        }
        for (; i + 64 <= bytes.length; i += 64) this.#compress(bytes, i);
        if (i < bytes.length) {
            this.#block.set(bytes.subarray(i));
            this.#used = bytes.length - i;
        }
        return this;
    }

    // The digest as lowercase hex. It ends the hash: update() must not be called after it.
    hex() {
        const bits = this.#length * 8;
        const pad = new Uint8Array((this.#used < 56 ? 64 : 128) - this.#used);
        pad[0] = 0x80;
        const view = new DataView(pad.buffer);
        view.setUint32(pad.length - 8, Math.floor(bits / 2 ** 32));
        view.setUint32(pad.length - 4, bits >>> 0);
        this.update(pad);
        return Array.from(this.#h, (v) => (v >>> 0).toString(16).padStart(8, "0")).join("");
    }

    #compress(bytes, at) {
        const w = this.#w;
        for (let t = 0; t < 16; t++, at += 4) {
            w[t] = (bytes[at] << 24) | (bytes[at + 1] << 16) | (bytes[at + 2] << 8) | bytes[at + 3];
        }
        for (let t = 16; t < 64; t++) {
            const a = w[t - 15], b = w[t - 2];
            const s0 = ((a >>> 7) | (a << 25)) ^ ((a >>> 18) | (a << 14)) ^ (a >>> 3);
            const s1 = ((b >>> 17) | (b << 15)) ^ ((b >>> 19) | (b << 13)) ^ (b >>> 10);
            w[t] = (w[t - 16] + s0 + w[t - 7] + s1) | 0;
        }
        const h = this.#h;
        let a = h[0], b = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], k = h[7];
        for (let t = 0; t < 64; t++) {
            const s1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
            const t1 = (k + s1 + ((e & f) ^ (~e & g)) + K[t] + w[t]) | 0;
            const s0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
            const t2 = (s0 + ((a & b) ^ (a & c) ^ (b & c))) | 0;
            k = g;
            g = f;
            f = e;
            e = (d + t1) | 0;
            d = c;
            c = b;
            b = a;
            a = (t1 + t2) | 0;
        }
        h[0] += a;
        h[1] += b;
        h[2] += c;
        h[3] += d;
        h[4] += e;
        h[5] += f;
        h[6] += g;
        h[7] += k;
    }
}
