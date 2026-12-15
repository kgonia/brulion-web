// tools/fetch-vendor.mjs reads the same pinned list as the CMake build.
import assert from "node:assert/strict";
import { test } from "node:test";
import { pinnedDownloads } from "../tools/fetch-vendor.mjs";

test("the pinned downloads from CMakeLists.txt, with the ONNX Runtime version filled in", () => {
    const files = pinnedDownloads();
    assert.equal(files.length, 11);
    assert.equal(new Set(files.map(({ path }) => path)).size, files.length, "paths are unique");
    for (const { path, url, sha256 } of files) {
        assert.match(path, /^(vendor|trustmark)\//);
        assert.ok(url.startsWith("https://") && !url.includes("${"), url);
        assert.match(sha256, /^[0-9a-f]{64}$/);
    }
    assert.ok(files.some(({ url }) => url.includes("onnxruntime-web@1.30.0/")));
});

test("an entry outside the output folder or without a hash is refused", () => {
    const cmake = (entry) => `set(SD_WEB_DOWNLOADS\n    "${entry}"\n)\n`;
    const sha = "0".repeat(64);
    assert.throws(() => pinnedDownloads(cmake(`../x.js|https://example.com/x.js|${sha}`)), /unexpected entry/);
    assert.throws(() => pinnedDownloads(cmake(`vendor/x.js|http://example.com/x.js|${sha}`)), /unexpected entry/);
    assert.throws(() => pinnedDownloads(cmake("vendor/x.js|https://example.com/x.js|abc")), /unexpected entry/);
    assert.throws(() => pinnedDownloads(cmake(`vendor/x.js|https://example.com/\${MISSING}/x.js|${sha}`)), /unknown CMake variable/);
});
