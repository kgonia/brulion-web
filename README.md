# sd-web

Runs stable-diffusion.cpp entirely in the browser: WebAssembly for the library and
the browser's WebGPU for compute. Nothing leaves the machine; the page only needs a static
file server.

## Requirements

- Chrome or Edge 137 or newer (WebGPU, WebAssembly JSPI, and Memory64 for the 64-bit build)
- A GPU with `shader-f16`
- On laptops with two GPUs, Chrome must run on the discrete one. The page explains the
  Windows settings.

## Build

Install [emsdk](https://emscripten.org/docs/getting_started/downloads.html), then:

```shell
emcmake cmake -S . -B build-wasm64 -G Ninja -DCMAKE_BUILD_TYPE=Release \
    -DGGML_WEBGPU=ON -DGGML_WEBGPU_JSPI=ON -DGGML_OPENMP=OFF -DSD_WEBP=OFF -DSD_WEBM=OFF \
    "-DCMAKE_C_FLAGS=-fwasm-exceptions -sMEMORY64=1" \
    "-DCMAKE_CXX_FLAGS=-fwasm-exceptions -sMEMORY64=1" \
    "-DCMAKE_EXE_LINKER_FLAGS=-sMEMORY64=1"
cmake --build build-wasm64
```

Under Emscripten, only this example is built (`sd-web.js`, `sd-web.wasm`, and the page
assets in `build-wasm64/bin`).

`-sMEMORY64=1` is needed for any model file over 4 GiB. The GGUF reader uses `size_t` offsets,
so a 32-bit build fails with `size overflow` on files such as `Qwen3VL-8B-Instruct-Q4_K_M.gguf`.
Without it, the same command builds a 32-bit version that works for smaller models.

## Run

Serve the output directory with any static server, for example:

```shell
cd build-wasm64/bin
python -m http.server 8765
```

Open `http://127.0.0.1:8765/`. For each model part, pick a local file or give a URL relative
to the page. Files are copied into the browser's Origin Private File System once and read
from there later, so the second visit skips the download.

## Browser-specific behavior

- Browsers report no VRAM, only `maxBufferSize` (often 2 GiB). Auto-fit therefore defaults to
  off in the page, and weights stay on the GPU. "Max VRAM" caps usage if needed.
- ggml-webgpu has no BF16 kernels. BF16 weights (the Qwen-Image-2.1 VAE and input layers)
  are loaded as F16. See `issues/011`.
- Qwen-Image and other Wan-style VAEs need "VAE tile size" set, about 192 pixels, because row norms
  overflow the 65535-workgroup dispatch limit on large tiles. See `issues/012`.

## Diagnostics

`telemetry.js` posts diagnostics to `api/log` next to the page: browser and GPU details,
WebGPU limits, load and generate timings, output image statistics, errors, and the sd.cpp
log. Prompts are removed before sending. Visitors can untick "Send diagnostics". When
nothing answers at `api/log`, as with a plain static server, the first failed request
switches sending off.
