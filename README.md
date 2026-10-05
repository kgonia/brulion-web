# Brulion Web

Brulion runs [stable-diffusion.cpp](https://github.com/leejet/stable-diffusion.cpp) entirely in the browser using WebAssembly and WebGPU. Models are cached in the browser's Origin Private File System (OPFS), images are generated locally on your GPU, and prompts never leave your machine.

- Live web app: [brulion.si](https://brulion.si)
- Android app: [Google Play](https://play.google.com/store/apps/details?id=si.brulion.app)
- Community: [Discord](https://discord.gg/9YGf48twy)

The code is MIT-licensed; the Brulion name and logo are not. See [License & forking](#license--forking).

## Requirements

- Chrome or Edge 137+ (WebGPU, WebAssembly JSPI, and Memory64)
- A GPU with `shader-f16`
- On dual-GPU laptops, Chrome should use the discrete GPU (the Setup panel explains the Windows setting)

## Run locally

Each GitHub release attaches the matching WebAssembly engine package (`brulion-engine-wasm64-<tag>.tar.gz`: `sd-web.js`, `sd-web.wasm`, and `THIRD_PARTY_LICENSES.txt`), so you can run and develop the web app with no C++ toolchain:

```shell
git clone https://github.com/kgonia/brulion-web.git
cd brulion-web
mkdir ../brulion-engine
tar -xzf brulion-engine-wasm64-<tag>.tar.gz -C ../brulion-engine
node tools/fetch-vendor.mjs --out ../brulion-engine
python tools/serve.py --engine ../brulion-engine
```

Open `http://127.0.0.1:8765/`.

`tools/fetch-vendor.mjs` downloads and SHA-256-verifies the pinned browser runtime files (ONNX Runtime Web, TrustMark models, and c2pa-web, ~88 MB) from `SD_WEB_DOWNLOADS` in `CMakeLists.txt`.

## Develop & test

The app is plain HTML, CSS, and ES modules — no bundler and no npm dependencies. Edit files and reload `tools/serve.py`.

Before opening a pull request (see [CONTRIBUTING.md](CONTRIBUTING.md)):

```shell
node tools/build-pl.mjs   # after editing index.html: regenerates pl/index.html
node tools/check.mjs      # i18n keys, untranslated HTML, catalog & shipped modules
node --test               # unit tests in tests/
```

With a local WASM engine build folder, you can also run `SD_WEB_BUILD=<build-wasm64> node --test` to verify WebAssembly C++ exception handling.

## Static hosting basics

To host the built files on any static web server:

- **HTTPS** (required by WebGPU, OPFS, Web Locks, and `crypto.subtle`; `127.0.0.1`/`localhost` are secure for local dev).
- **MIME types:** `.wasm` as `application/wasm`, `.js` and `.mjs` as `text/javascript`.
- **`Cache-Control: no-cache`** so HTML, JS, and WASM stay in lockstep across updates.
- **No COOP/COEP required:** both `sd-web.wasm` and ONNX Runtime run single-threaded (`SharedArrayBuffer` is not used).
- **`/pl/` routing:** serve `pl/index.html` at `/pl/` and fall back `/pl/<asset>` to `/<asset>` (`tools/serve.py` mirrors this locally).

## Privacy, AI marking & diagnostics

- **Local-only generation:** models download directly from Hugging Face (or a user-provided URL/local file), are SHA-256-verified while streaming (`sha256.js`) for catalogue entries, and stay in local OPFS. Gallery images stay in local IndexedDB.
- **AI marking (`provenance.js`):** every generated image is marked locally in the browser with C2PA Content Credentials, an invisible TrustMark watermark, and IPTC XMP metadata. The About/Verify panel lets you inspect any PNG.
- **Opt-in diagnostics (`telemetry.js`):** nothing is sent without answering the consent prompt, and prompts, custom file paths, and custom model URLs/tokens are stripped before sending. On a plain static server (or when `api/log` does not answer), the first failed request turns sending off automatically.
- **Safety filter (`safety.js`):** models whose licence requires output filtering (e.g. Krea 2 Turbo) run local prompt/image checks in the browser.

## License & forking

Code is licensed under the [MIT License](LICENSE). Third-party software and model licences are listed in [THIRD_PARTY.md](THIRD_PARTY.md) and `licenses/models/NOTICE.txt`.

The "Brulion" name and logo are not covered by the MIT License. If you deploy a fork under your own name, update `config.js` (`SITE.name`, `SITE.domain`, URLs), `index.html`, `i18n.js`, and `PAYLOAD` in `provenance.js`.
