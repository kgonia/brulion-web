// The streaming SHA-256 the worker checks model downloads with (sha256.js).
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { test } from "node:test";
import { Sha256 } from "../sha256.js";

const hex = (...chunks) => chunks.reduce((hash, chunk) => hash.update(chunk), new Sha256()).hex();
const bytes = (text) => new TextEncoder().encode(text);

test("FIPS 180-4 test vectors", () => {
    assert.equal(hex(), "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
    assert.equal(hex(bytes("abc")), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    assert.equal(hex(bytes("abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq")),
                 "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1");
    assert.equal(hex(new Uint8Array(1e6).fill(0x61)), "cdc76e5c9914fb9281a1c7e284d73e67f1809a48a497200e046d39ccc7112cd0");
});

test("every length around the padding boundaries", () => {
    const data = randomBytes(260);
    for (let n = 0; n <= data.length; n++) {
        assert.equal(hex(data.subarray(0, n)), createHash("sha256").update(data.subarray(0, n)).digest("hex"), `${n} bytes`);
    }
});

test("the same digest however the stream is cut into chunks", () => {
    const data = randomBytes(1 << 20);
    const expected = createHash("sha256").update(data).digest("hex");
    for (const sizes of [[1], [63], [64], [65], [4096], [1 << 20], [7, 1000, 1, 64, 129]]) {
        const hash = new Sha256();
        for (let at = 0, i = 0; at < data.length; i++) {
            const size = sizes[i % sizes.length];
            hash.update(data.subarray(at, at + size));
            at += size;
        }
        assert.equal(hash.hex(), expected, `chunks of ${sizes.join(", ")}`);
    }
});
