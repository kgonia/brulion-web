# Third-party software and models

This repository's own code is MIT-licensed (`LICENSE`). The page also runs other people's
software and models, which keep their own licences. A deployment ships all of them:
`THIRD_PARTY_LICENSES.txt` next to the page (written by the build, included in the release
package) and the model licences at `model-licenses/`. The About page links both.

## Compiled into the engine (`sd-web.wasm`, `sd-web.js`)

| Component | Licence | Text |
|---|---|---|
| stable-diffusion.cpp | MIT | `LICENSE` of the stable-diffusion.cpp checkout |
| ggml | MIT | `ggml/LICENSE` of that checkout |
| Oniguruma | BSD-2-Clause | `thirdparty/oniguruma/COPYING` of that checkout |
| utf8proc | MIT, with Unicode data terms | `thirdparty/utf8proc/LICENSE.md` of that checkout |
| darts-clone | BSD-2-Clause | `thirdparty/LICENSE.darts_clone.txt` of that checkout |
| JSON for Modern C++ (nlohmann/json) | MIT | `licenses/nlohmann-json.txt` |
| zip (kuba--/zip) | MIT | `licenses/kuba-zip.txt` |
| miniz | MIT | `licenses/miniz.txt` |
| Dawn's WebGPU C++ bindings | BSD-3-Clause | `licenses/dawn.txt` |
| Emscripten runtime | MIT or University of Illinois/NCSA | `licenses/emscripten.txt` |
| musl libc | MIT | `licenses/musl.txt` |
| libc++, libc++abi, compiler-rt | Apache-2.0 WITH LLVM-exception | `licenses/llvm-runtime.txt` |

The stable-diffusion.cpp checkout's `cmake/third-party-licenses.cmake` reads the first eight
texts, three of them from this folder; the build adds the rest.

## Downloaded at build time or by `tools/fetch-vendor.mjs`

Pinned by URL and SHA-256 in `SD_WEB_DOWNLOADS` in `CMakeLists.txt`.

| Component | Files | Licence | Text |
|---|---|---|---|
| ONNX Runtime Web 1.30.0 | `vendor/ort/` | MIT, plus the notices of what it compiles in | `licenses/onnxruntime.txt`, `licenses/onnxruntime-ThirdPartyNotices.txt` |
| TrustMark, variant Q (Adobe): models and the BCH helpers | `trustmark/`, `vendor/trustmark/` | MIT | `licenses/trustmark.txt` |
| c2pa-web 0.15.3 | `vendor/c2pa/` | MIT | `licenses/c2pa-js.txt` |
| c2pa-rs, compiled into `c2pa_bg.wasm` | `vendor/c2pa/c2pa_bg.wasm` | MIT | `licenses/c2pa-rs.txt` |
| The Rust crates in `c2pa_bg.wasm` | `vendor/c2pa/c2pa_bg.wasm` | MIT, Apache-2.0 and others, per crate | `licenses/c2pa-web-crates.txt`, generated with cargo-about from `licenses/c2pa-web/about.toml` and `about.hbs` |
| highgain | `vendor/c2pa/highgain.js` | ISC | `licenses/highgain.txt` |

## Downloaded by the visitor's browser

Models are not part of this repository. The browser downloads them from where their authors or
converters publish them (`catalog.json` lists every file), when the visitor loads a model.
`licenses/models/NOTICE.txt` says which licence covers which model, with the notices those
licences require; the texts are next to it:

| Text | Licence |
|---|---|
| `stability-ai-community-license.md` | Stability AI Community License (SD-Turbo) |
| `creativeml-openrail-m.txt` | CreativeML Open RAIL-M (Stable Diffusion 1.5 models) |
| `creativeml-openrail-pp-m.md` | CreativeML Open RAIL++-M (SDXL models and LoRAs) |
| `hyper-sd.md` | Hyper-SD LoRAs (ByteDance) |
| `apache-2.0.txt` | Apache-2.0 (Z-Image Turbo, FLUX.2 Klein 4B, MOSS-Image, the content filter's classifier) |
| `krea-2-community-license.pdf` | Krea 2 Community License |

The Krea 2 content filter (`safety.js`) downloads Falconsai/nsfw_image_detection, int8 ONNX
export by onnx-community, Apache-2.0.
