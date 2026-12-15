# Brulion (sd-web)

Brulion runs stable-diffusion.cpp entirely in the browser: WebAssembly for the library and
the browser's WebGPU for compute. Nothing leaves the machine; the page only needs a static
file server. It is live at [brulion.si](https://brulion.si).

The code is MIT-licensed; the Brulion name is not. See
[License, trademark & forking](#license-trademark--forking).

## Where it builds

This repository holds the web app only: the page (HTML, CSS, plain ES modules, no bundler)
and `sd_web.cpp`, the bridge between the page and the stable-diffusion.cpp C API. It is
built as the `examples/web` submodule of a stable-diffusion.cpp checkout.

The page only uses the public C API (`include/stable-diffusion.h`), which matches
[upstream stable-diffusion.cpp](https://github.com/leejet/stable-diffusion.cpp). Running in a
browser also needs engine changes that are not upstream yet:

- ggml's WebGPU backend: missing ops (`GROUP_NORM`, `TIMESTEP_EMBEDDING`, `IM2COL_3D`),
  some large dispatches split into a 2D grid to fit the 65535-workgroup limit, flash attention and matmul kernels for
  devices without subgroup matrices, and a longer queue wait timeout;
- stable-diffusion.cpp: WebGPU objects used only on the thread that created them, BF16 weights
  loaded as F16, the buffer limit reported as the memory size, and the CMake glue that builds
  this example and collects the license notices.

Those changes live in a fork that is not public yet, so for now the app can only be built
there. To run the page without building it, use the engine from a release package (see
[Run](#run)).

## Requirements

- Chrome or Edge 137 or newer (WebGPU, WebAssembly JSPI, and Memory64 for the 64-bit build)
- A GPU with `shader-f16`
- On laptops with two GPUs, Chrome must run on the discrete one. The page explains the
  Windows settings.

## Build

Install [emsdk](https://emscripten.org/docs/getting_started/downloads.html), then, from the
root of the stable-diffusion.cpp checkout:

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

The license notices come from the checkout's `cmake/third-party-licenses.cmake`. Without that
file the build warns and writes no `THIRD_PARTY_LICENSES.txt`; a deployment must still ship the
notices of everything compiled into `sd-web.wasm` (`THIRD_PARTY.md`).

## Run

### From a release package

Each release attaches the engine built for it as `brulion-engine-wasm64-<tag>.tar.gz`:
`sd-web.js`, `sd-web.wasm` and `THIRD_PARTY_LICENSES.txt`. With a checkout of the same tag it
needs neither CMake nor emsdk:

```shell
git clone --branch <tag> https://github.com/kgonia/brulion-web.git
cd brulion-web
mkdir ../brulion-engine
tar -xzf brulion-engine-wasm64-<tag>.tar.gz -C ../brulion-engine
node tools/fetch-vendor.mjs --out ../brulion-engine
python tools/serve.py --engine ../brulion-engine
```

`tools/fetch-vendor.mjs` downloads the 11 files the page uses to mark images (ONNX Runtime Web,
the TrustMark models and c2pa-web, about 88 MB) and checks each one's SHA-256. It reads the
list from `SD_WEB_DOWNLOADS` in `CMakeLists.txt`, the list the build uses. A file that doesn't
match is not written, and files already there with the right hash are kept. Use the page from the
release's tag: `serve.py` can compare an engine with the page only inside a stable-diffusion.cpp
checkout.

### From a build

Serve the output directory with any static server, for example:

```shell
cd build-wasm64/bin
python -m http.server 8765
```

or serve this folder with the build's engine, as in [Develop](#develop).

Then open `http://127.0.0.1:8765/`. For your own model, pick a local file or give a URL for each
model part. Files are copied into the browser's Origin Private File System once and read from
there later, so the second visit skips the download.

## Develop

While working on the page, serve this folder with the engine from an existing build, so edits
show on reload without rebuilding:

```shell
python tools/serve.py --engine ../../build-wasm64/bin
```

It serves `/pl/` the way the deployment does, the model licences from `licenses/models/` at
`model-licenses/`, answers `api/log` locally, and warns when the engine was built from a different
`sd_web.cpp` or `worker.js` than this folder holds. It serves only the page files listed in
`ui-files.cmake` (plus `worker.js`) from this folder and anything in the engine folder, listens on
127.0.0.1 only, and refuses requests that name another host. It serves no privacy policy: that is
the deployment's own (see [Deploy](#deploy)).

Before committing, from this folder:

```shell
node tools/check.mjs   # text in both languages, keys, untranslated HTML, shipped modules
node --test            # unit tests in tests/
SD_WEB_BUILD=<build-wasm64> node --test   # also checks that C++ exceptions are caught in that wasm build
```

`check.mjs` fails when a text exists in one language only, a plural form is missing, a key used
by the page or a script doesn't exist, `index.html` holds text outside `data-i18n` (mark names
and symbols `translate="no"`), a module a shipped file imports is missing from
`ui-files.cmake`, or `pl/index.html` differs from what `tools/build-pl.mjs` writes.

## Deploy

The site is static files on any HTTPS server.

**Files.** A build writes `web-files.txt` into its output folder: every file a deployment copies,
one path per line, relative to that folder, so a deploy script can copy that list instead of
keeping its own. With a release package, the site's root holds:

- from a checkout of the release's tag: the page files in `SD_WEB_UI_FILES` (`ui-files.cmake`),
  `worker.js` and `pl/index.html`, and each file of `SD_WEB_MODEL_LICENSES` from
  `licenses/models/` as `model-licenses/<file>`;
- the package's `sd-web.js`, `sd-web.wasm` and `THIRD_PARTY_LICENSES.txt`;
- `vendor/` and `trustmark/` from `tools/fetch-vendor.mjs`.

**What the server must do**

- **HTTPS.** WebGPU, the Origin Private File System, Web Locks and `crypto.subtle` exist only in a
  secure context. `http://127.0.0.1` and `http://localhost` count as secure; other plain-HTTP
  addresses don't.
- **MIME types**: `.wasm` as `application/wasm`, so the browser compiles the engine while it
  downloads; `.js` and `.mjs` as `text/javascript`, since browsers refuse a module served as
  anything else (nginx's `mime.types` has no `.mjs`).
- **`Cache-Control: no-cache`** on every file. Browsers then revalidate each file, so the page,
  `sd-web.js` and `sd-web.wasm`, which change together, never mix versions; an unchanged file
  costs a `304`.
- **`/pl/`**: `/pl/` is `pl/index.html`, and any other `/pl/<path>` is the root's `<path>`, since
  the Polish page loads the same files by relative paths, `api/log` included. `/pl` and
  `/pl/index.html` redirect to `/pl/`, and `/pl/pl/…` is a 404, so crawlers don't find endless
  copies.
- **Privacy policy**: the deployment's own, not part of this repository. Serve it where you like
  (brulion.si uses `/privacy` and `/pl/privacy`) and set `SITE.privacyUrl` in `config.js` to those
  addresses. While it is empty, the footer link and the waiting-list forms are hidden.
- **No COOP/COEP.** Cross-origin isolation is not required: the engine is single-threaded and
  ONNX Runtime runs with one thread (`ort.env.wasm.numThreads = 1` in `provenance.js`), so nothing
  needs `SharedArrayBuffer`.

**Content-Security-Policy.** Recommended. The page loads a model, makes an image and marks it
under this policy in Chrome with no violation:

```text
default-src 'self'; script-src 'self' 'wasm-unsafe-eval' 'sha256-qjHMS44VO8dkcImEPSAnAZ1ugIq81f1cvOvM3euavnI='; worker-src 'self' blob:; connect-src 'self' https: blob: data:; img-src 'self' blob: data:; style-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'
```

- The import map in `index.html` is inline, so `script-src` allows it by its hash. After changing
  the import map, print the new hash with:

  ```shell
  node -e "const s = require('fs').readFileSync('index.html', 'utf8').match(/<script type=\"importmap\">(.*?)<\/script>/s)[1]; console.log('sha256-' + require('crypto').createHash('sha256').update(s).digest('base64'))"
  ```

- `connect-src https:`: models download from their hosts (Hugging Face and its CDN), and a
  custom model from any address the visitor gives. `'self'` covers `api/log` and the waiting list.
- `worker-src blob:`: ONNX Runtime and c2pa-web can start workers from `blob:` URLs.
- `'wasm-unsafe-eval'` lets the page compile WebAssembly; it doesn't allow `eval`.

`worker.js` (also as `/pl/worker.js`) runs the engine and needs its own policy, sent with
`worker.js` itself, because a worker follows the policy of its own script's response. The
engine's JavaScript bindings (embind) build functions with `new Function`, which needs
`'unsafe-eval'`, there only:

```text
default-src 'self'; script-src 'self' 'wasm-unsafe-eval' 'unsafe-eval'; worker-src 'self' blob:; connect-src 'self' https: blob: data:; object-src 'none'; base-uri 'self'
```

**nginx.** A complete server; add your certificate. brulion.si runs the same rules behind Caddy,
which terminates TLS.

```nginx
server {
    listen 443 ssl;
    http2 on;
    server_name example.org;
    # ssl_certificate and ssl_certificate_key here
    root /srv/brulion;
    index index.html;

    gzip on;
    gzip_types application/wasm application/javascript text/javascript text/css text/plain application/json;

    # A location with its own add_header drops these, so worker.js repeats them.
    add_header Cache-Control "no-cache" always;
    add_header Content-Security-Policy "<the page's policy above>" always;

    location / { try_files $uri $uri/ =404; }
    location ~ \.mjs$ { default_type text/javascript; try_files $uri =404; }
    location ~ \.wasm$ { default_type application/wasm; try_files $uri =404; }
    location = /worker.js {
        add_header Cache-Control "no-cache" always;
        add_header Content-Security-Policy "<the worker's policy above>" always;
    }

    location = /pl { absolute_redirect off; return 301 /pl/; }
    location = /pl/index.html { absolute_redirect off; return 301 /pl/; }
    location = /pl/ { try_files /pl/index.html =404; }
    # "last" matches the root path again, so the MIME, worker and api locations apply.
    location ^~ /pl/ { rewrite ^/pl/(.*)$ /$1 last; }
    location ^~ /pl/pl/ { return 404; }

    # Your privacy policy (SITE.privacyUrl).
    location = /privacy { try_files /privacy.html =404; }
    location = /pl/privacy { try_files /pl/privacy.html =404; }

    # Optional collectors, see below.
    # location = /api/log { client_max_body_size 512k; proxy_pass http://127.0.0.1:8080; }
    # location = /api/waitlist { client_max_body_size 4k; proxy_pass http://127.0.0.1:8080; }
}
```

**Caddy.** Caddy gets certificates itself, and its MIME table already has `.wasm` and `.mjs`.
Caddy in front of the nginx server above needs only `reverse_proxy`; it sends `X-Forwarded-For`
by default. Serving the files with Caddy alone is not tested here. If you do:

- send the two policies with matchers that exclude each other, so their order doesn't matter:
  `@worker path /worker.js /pl/worker.js` and `@page not path /worker.js /pl/worker.js`, each with
  its own `header`;
- route `/pl/` with `handle` blocks: `/pl/` to `pl/index.html`, your privacy pages, then
  `handle_path /pl/*`, which strips `/pl` before `file_server`;
- `header Cache-Control "no-cache"` for everything.

**Optional collectors.** Two addresses take POSTs. On a plain static server neither answers, and
the page copes:

- `api/log`, next to the page: the diagnostics from `telemetry.js` as JSON (see
  [Diagnostics](#diagnostics)). The first failed request turns sending off for the visit.
- `SITE.waitlistUrl` (`/api/waitlist` on brulion.si): sign-ups to the waiting lists.
  `waitlist.js` documents the request and the answers. With an empty `waitlistUrl` or
  `privacyUrl`, the forms are hidden.

Neither collector is part of this repository. Rate-limit both, cap their body size and keep what
they store as your privacy policy says.

## Page

- **Layout**: a rail on the left switches views (a row above the content on narrow screens); each
  view has a top bar with its title, the GPU chip, the language, the theme (auto, light, dark)
  and the coffee link.
- **Create**: the image, Recent and the log scroll above a composer pinned to the bottom of the
  window (`composer.js`): an image slot and the prompt, then chips that show the model, size,
  steps, CFG, seed, LoRA, negative prompt and advanced settings and open them in popovers above
  the chip (a panel above the composer on phones). The negative prompt opens inside the composer.
  `Ctrl+Enter` generates from anywhere in it. The handwritten notes beside the image can be put
  away into a tab at the window's edge; the choice is kept on the device.
- **Queue** (`queue.js`, `queue-store.js`): Generate adds jobs, also while one runs ("Add to
  queue"). Each job holds every setting as it was at the click, so the form can change meanwhile;
  "× N" adds N jobs as a group, with seed, seed + 1, … or, with "New seed each time", a new seed
  each. Every job can be removed, the running one cancelled. Cancel during a model download stops
  the download and removes the partial file. A failed load or generation holds the jobs waiting
  then until Continue or Clear; new jobs still run. Jobs are saved in IndexedDB when added. Each
  tab holds a Web Lock while it lives, so after a closed tab or a crash the next tab that opens
  takes its jobs over, held, while a tab that is still running its queue keeps it; a reloaded
  page gets its own jobs back.
- **Model state:** Load model downloads and checks a model ("Ready, loads with the first
  image"). The weights load with the first image: each load shows "Loading the model…" with a
  moving bar. In the browser the engine reports a load only when it has finished, so no tensor
  counts show and every part loads before sampling. The page would show a share ("… 45%") and,
  after a load inside a stage, that stage again, if an engine reported them. The model chip's dot
  turns green only when an image finishes; a cancelled or failed first image leaves it neutral.
- **AI agents** (`webmcp.js`, web only; **off** until `SITE.webmcp` is `true` in `config.js`): when
  switched on and where the browser offers WebMCP (`document.modelContext`,
  today Chrome with Experimental Web Platform features, or an origin-trial token in
  `SITE.webmcpTrialToken`), the page registers five tools: `list_models`, `choose_model`,
  `set_settings`, `generate` and `read_gallery`. None deletes or overwrites anything. An agent's
  images go through the queue with the user's rules (terms, phone notice, content filter, AI
  marking, the gallery); a bar says an agent is making images and its Cancel stops them, and a
  toast says when an agent changes the model or settings or reads the gallery. Without WebMCP
  nothing loads and the page is the same.
- **Waiting lists** (`waitlist.js`, web only): the iPhone notice and "Notify me when it's available"
  on the Desktop & Android cards post to `SITE.waitlistUrl` with an unticked consent box, the
  consent text's version, the page and a honeypot. `waitlist.js` documents the request and the
  answers, the one contract with the site's collector. The privacy policy is the deployment's own
  (`SITE.privacyUrl` per language), linked from the forms and the footer; while it is empty,
  both are hidden.
- **Phones** (`device.js`, web only): Client Hints' `mobile` where the browser has them, the user
  agent elsewhere, and a small touch screen for a phone asking for the desktop site; tablets get
  the normal page. On a phone a notice asks first, before anything downloads: Android gets the
  app (the Desktop & Android page and "coming to Google Play" until `SITE.playUrl` is set),
  iPhone "coming soon", the "I want this" vote (the waiting-list form once `SITE.waitlistUrl` and
  `SITE.privacyUrl` are set) and the web on a computer. "Run in the browser anyway" holds for the
  visit, "Don't show again on this device" for good. On an Android phone the line under a new
  image recommends the app instead of the desktop line; on an iPhone there is none.
- **Desktop line** (`funnel.js`, web only): under each new image, how much faster the desktop app
  makes it, from the benchmark table (web time ÷ desktop time, rounded down), CUDA and Vulkan in
  turn, linking to `SITE.landingUrl`.
- **Gallery**: every image is stored in IndexedDB on this device with its settings, and the page
  asks for persistent storage. Each PNG carries the settings in text chunks (`parameters` in the
  A1111 format, `sd-web` as JSON), so a downloaded image dropped back on the page restores them.
  The page writes these chunks itself from what the browser knows, which is file names, never a
  folder of the disk; `shareableParams()` also drops any absolute path, as a defence. The desktop
  app's images are different: the host writes the whole PNG (`encode_image_to_vector`) and the page
  saves it as it is.
  Chrome and Edge can also write every new image to a folder on disk (File System Access API).
  "Export all" builds an uncompressed zip in the page.
- **Benchmarks**: a table of measured times and a button that times SD-Turbo on the visitor's GPU.
- **Desktop & Android**: app cards with an "I want this" vote, counted through the diagnostics.
- **Setup panel** at the top of Create: the detected GPU and the Chrome and Windows setup steps.
  It is a slim bar that opens by itself when the browser or GPU needs attention, and otherwise
  stays as the visitor last left it (`sd-web.setupOpen`).
- **Models**: a card per model with its state (loaded, downloaded, not downloaded), download size,
  space on this device, browser speed and licences, with Load ("Download and load" when needed)
  and Delete. Load also downloads the model's LoRAs. Delete keeps files another downloaded model
  uses, and is refused while the engine holds a file of the model open (the loaded model's files,
  and the last image's LoRAs until another model loads). Beside them: storage use, the form for your own files or URLs, and the other downloaded
  files (your own models, models no longer offered). The desktop app shows its models folder
  there instead. The model chip's panel lists the same models and links here.
- **Help**: the Chrome and Windows setup steps, and privacy.
- English and Polish (`i18n.js`). On the web the address names the language: `/pl/` is Polish,
  `/` English. The top bar's language link goes to the same view in the other language and
  keeps the choice; while an image, a download or the queue runs it asks first, since the other
  page starts over (waiting images come back held). A dismissible banner offers the kept choice,
  or else the browser's language, when the page is in the other one; it never redirects. The desktop app has no addresses: its
  button switches in place and the choice is kept. `tp()` reads a text's plural forms ("2 kroki",
  "5 kroków") and `formatNumber()` writes every number shown the language's way ("0,58").
- `pl/index.html`, the page at `/pl/`, is generated from `index.html` by
  `node tools/build-pl.mjs`: it differs only in `lang`, the canonical link, the description
  (`meta.description`) and the links to the English page. Edit `index.html` and run the generator; `check.mjs` fails when the
  copy is out of date. The server sends `/pl/` that file and every other `/pl/<path>` the root's
  `<path>` (`tools/serve.py` does the same).

The build writes `THIRD_PARTY_LICENSES.txt` next to the page with the notices of everything
compiled into `sd-web.wasm` (stable-diffusion.cpp, ggml, the bundled `thirdparty/` code,
Emscripten's runtime and libc, and Dawn's WebGPU bindings). The About page shows it; keep the
file in every deployment. Texts that aren't in this repository are in `licenses/`.

`config.js` holds the app's name and domain, the copyright line, the deployment's addresses
(coffee link, Google Play, waiting list, privacy policy) and optional sponsor slots. The page loads no
third-party scripts; empty slots show a promo for the apps or the coffee link.

## Model catalogue

`catalog.json` (`"schema": 2`) lists the models the page, the WebView desktop and the Qt desktop
app offer. Each model has its name, note, desktop folder, platforms, licences, load and
generation settings, and every file with its size and SHA-256. A model with several file sets
(Animagine and Illustrious: the official file plus a LoRA on the web, a merged Q8_0 GGUF on the
desktop) lists them as `versions`. A version replaces the model's fields it sets; `load` and
`gen` merge key by key. `vramGb` is the free GPU memory a version needs, when measured.

`catalog-schema.js` turns the file into the flat `CATALOG` the page uses (one entry per file set,
under the model's key or the version's `flatKey`) and refuses a file that breaks the rules:
- every URL's file is listed in `files`;
- `gen` and `load` hold only keys the page has a control for;
- keys are unique.

`tools/check.mjs` also requires https URLs, a note in every page language for a web model, and
licence files the About page ships. `tests/catalog.test.mjs` checks that the file still gives the
entries `catalog.js` held before the move (`tests/fixtures/catalog-v1.json`).

The worker checks every catalogue download against its SHA-256 while it streams into the Origin
Private File System (`sha256.js`), also when a custom model uses a catalogue URL. A file that
doesn't match is discarded before it is stored, and the load fails with the expected and actual
hash. A file already stored is not hashed again.

## Browser-specific behavior

- Browsers report no VRAM, only `maxBufferSize` (often 2 GiB). Auto-fit therefore defaults to
  off in the page, and weights stay on the GPU. "Max VRAM" caps usage if needed.
- ggml-webgpu has no BF16 kernels. BF16 weights (the Qwen-Image-2.1 VAE and input layers)
  are loaded as F16.
- Qwen-Image and other Wan-style VAEs need "VAE tile size" set, about 192 pixels, because row norms
  overflow the 65535-workgroup dispatch limit on large tiles.

## Diagnostics

`telemetry.js` posts diagnostics to `api/log` next to the page: browser and GPU details,
WebGPU limits, load and generate timings with seconds per engine stage, output image
statistics and errors. The sd.cpp log stays in memory and is sent (its last 300 lines, as a
`log_tail` event) only with a failure: a failed load or generation, a script error, or a flat
image, which usually means NaNs. Prompts are removed before sending. A custom model's files and
URLs are sent only as their kind: a picked file as `local` and its extension, a URL as its host
and extension, since names, paths and query strings can name the visitor or carry an access
token. Addresses in log lines and errors are cut the same way, except the page's own files. On the first visit a dialog explains what is and
isn't sent; nothing goes out until the visitor answers it. Visitors whose time zone is in
Europe (or unknown) start with diagnostics off and see "Turn on diagnostics" / "No thanks";
elsewhere they start on (`diagnosticsOptIn` in `main.js`). The "Send diagnostics" checkbox
under the Generate button changes the choice later. When
nothing answers at `api/log`, as with a plain static server, the first failed request
switches sending off.

## License, trademark & forking

The code is MIT-licensed (`LICENSE`). Third-party software and the models keep their own
licences (`THIRD_PARTY.md`, `licenses/`). The name "Brulion" and its logo are not covered by the
MIT License: a fork may use the code, but a deployment of a fork uses its own name. To deploy
under your own name, change:

- `config.js`: `SITE.name` and `SITE.domain`, which the page, its Content Credentials and their
  signing certificates name; `owner` and `copyrightYear`; your own addresses or empty strings for
  `coffeeUrl`, `sponsors`, `landingUrl`, `playUrl`, `waitlistUrl`, `privacyUrl` and `tsaUrl`.
- `index.html`: the title, description, canonical and Open Graph links, the JSON-LD and the
  brand; then run `node tools/build-pl.mjs`.
- `i18n.js`: the texts that name Brulion (FAQ, terms, Verify, the app notices).
- `changelog.js`: your own changes.
- `PAYLOAD` in `provenance.js`: every image carries this TrustMark watermark, the text "Brulion"
  in TrustMark's BCH_5 schema, and Verify looks for it. Compute your own with TrustMark's Python
  `DataLayer`, or a fork's images say they come from Brulion.

Storage names such as `brulion-trustmark-v1` can stay: they are per origin, and renaming them
loses the signing keys existing visitors' browsers hold.

Each model's licence binds whoever deploys it; read `licenses/models/NOTICE.txt`. Two examples:
the Stability AI Community License (SD-Turbo) is free below USD 1M annual revenue and asks for
"Powered by Stability AI"; section 4.2 of the Krea 2 Community License requires content filtering
from anyone who deploys Krea 2, even when it runs on the visitor's GPU, so a fork that offers
Krea 2 Turbo keeps `safety.js` on for it.

`host.js` is shared with the desktop app (`examples/desktop` in the stable-diffusion.cpp fork),
which shows this page in a native webview and binds `sd*` functions to its in-process engine.
`HOST` is true only there; it replaces `worker.js` with `hostWorker()`, and the host loads, filters
and marks images natively. On the web `host.js` does nothing, but a change to the page reaches the
desktop app too: `tests/catalog.test.mjs` checks the desktop arguments each catalogue model gets.
