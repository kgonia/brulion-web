// The development server serves only the page files and the engine folder (tools/serve.py).
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";

const page = join(dirname(fileURLToPath(import.meta.url)), "..");
const python = ["python", "python3"].find((cmd) => spawnSync(cmd, ["--version"]).status === 0);
const port = 20000 + Math.floor(Math.random() * 20000);
let server, engine;

// fetch() normalizes "..", "%5C" and the Host header, so requests go out byte for byte.
function get(path, { method = "GET", host = `127.0.0.1:${port}` } = {}) {
    return new Promise((resolve, reject) => {
        const req = request({ host: "127.0.0.1", port, method, path, headers: { Host: host } }, (res) => {
            res.resume();
            res.on("end", () => resolve({ status: res.statusCode, location: res.headers.location }));
        });
        req.on("error", reject);
        req.end();
    });
}

before(async () => {
    if (!python) return;
    engine = mkdtempSync(join(tmpdir(), "serve-test-"));
    writeFileSync(join(engine, "sd-web.wasm"), "wasm");
    writeFileSync(join(engine, "main.js"), "stale copy in the engine folder");
    mkdirSync(join(engine, "vendor"));
    writeFileSync(join(engine, "vendor", "x.mjs"), "export {};");
    server = spawn(python, [join(page, "tools", "serve.py"), "--engine", engine, "--port", String(port)], { stdio: "pipe" });
    let output = "";
    server.stdout.on("data", (chunk) => { output += chunk; });
    for (let i = 0; i < 100 && !output.includes("serving"); i++) await new Promise((r) => setTimeout(r, 100));
    assert.match(output, /at http:\/\/127\.0\.0\.1:\d+\//, "the server reports it listens on 127.0.0.1 only");
});

after(() => {
    server?.kill();
    if (engine) rmSync(engine, { recursive: true, force: true });
});

test("serves the page files and the engine folder", { skip: !python && "no Python" }, async () => {
    assert.equal((await get("/")).status, 200);
    assert.equal((await get("/index.html")).status, 200);
    assert.equal((await get("/main.js")).status, 200);
    assert.equal((await get("/worker.js")).status, 200);
    assert.equal((await get("/sd-web.wasm")).status, 200);
    assert.equal((await get("/vendor/x.mjs")).status, 200);
    assert.equal((await get("/pl/vendor/x.mjs")).status, 200);
    assert.equal((await get("/pl/")).status, 200);
    assert.deepEqual(await get("/pl"), { status: 301, location: "/pl/" });
    assert.equal((await get("/pl/api/log", { method: "POST" })).status, 204);
});

test("a second language level is routed like the nginx rule", { skip: !python && "no Python" }, async () => {
    assert.deepEqual(await get("/pl/index.html"), { status: 301, location: "/pl/" });
    assert.deepEqual(await get("/pl/pl"), { status: 301, location: "/pl/" });
    for (const path of ["/pl/pl/", "/pl/pl/index.html", "/pl/pl/main.js", "/pl/pl/pl/pl/"]) {
        assert.equal((await get(path)).status, 404, path);
    }
    assert.equal((await get("/pl/main.js")).status, 200);
});

test("nothing else in the source folder is served", { skip: !python && "no Python" }, async () => {
    for (const path of ["/tools/serve.py", "/tools/check.mjs", "/sd_web.cpp", "/CMakeLists.txt", "/.git", "/.git/HEAD",
                        "/tests/serve.test.mjs", "/README.md"]) {
        assert.equal((await get(path)).status, 404, path);
    }
});

test("no path leaves the served folders", { skip: !python && "no Python" }, async () => {
    for (const path of [
        "/../AGENTS.md", "/..%2F..%2FAGENTS.md", "/%2e%2e/%2e%2e/AGENTS.md", "/vendor/../../AGENTS.md",
        "/..%5C..%5C..%5CREADME.md", "/x%5C..%5C..%5C..%5CAGENTS.md", "/vendor%5C..%5C..%5Cmain.js",
        "/%5CWindows%5Cwin.ini", "/C:%5CWindows%5Cwin.ini", "/C:/Windows/win.ini", "/c%3A/Windows/win.ini",
        "/%5C%5Cinvalid.invalid%5Cshare%5Cx", "//invalid.invalid/share/x", "/pl/..%5C..%5CAGENTS.md",
        "/nul", "/vendor/con.txt", "/%00", "/.%2e/AGENTS.md",
    ]) {
        assert.equal((await get(path)).status, 404, path);
    }
});

test("other spellings of a page file don't reach the engine folder's copy", { skip: !python && "no Python" }, async () => {
    for (const path of ["/MAIN.JS", "/Main.js", "/main.js.", "/main.js%20", "/main.js%2E", "/pl/MAIN.JS"]) {
        assert.equal((await get(path)).status, 404, path);
    }
});

test("requests that name another host are refused", { skip: !python && "no Python" }, async () => {
    assert.equal((await get("/", { host: "evil.example" })).status, 403);
    assert.equal((await get("/", { host: `localhost:${port}` })).status, 200);
    assert.equal((await get("/api/log", { method: "POST", host: "evil.example" })).status, 403);
});

test("the model licences come from licenses/models, without a build", { skip: !python && "no Python" }, async () => {
    assert.equal((await get("/model-licenses/NOTICE.txt")).status, 200);
    assert.equal((await get("/pl/model-licenses/creativeml-openrail-m.txt")).status, 200);
    for (const path of ["/model-licenses/unknown.txt", "/licenses/models/NOTICE.txt", "/licenses/dawn.txt"]) {
        assert.equal((await get(path)).status, 404, path);
    }
});

test("the privacy policy is the deployment's, not served from here", { skip: !python && "no Python" }, async () => {
    for (const path of ["/privacy", "/pl/privacy", "/privacy.html", "/pl/privacy.html"]) {
        assert.equal((await get(path)).status, 404, path);
    }
});
