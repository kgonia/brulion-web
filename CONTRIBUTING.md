# Contributing

Issues and pull requests are welcome. By contributing you agree that your contribution is
licensed under the MIT License (`LICENSE`).

## Set up

You need Node.js 22 or newer and Python 3. There is nothing to install: the page is plain ES
modules with no bundler and no npm dependencies. To run the page you need an engine build or a
release package; see "Run" and "Develop" in the README.

## Before a pull request

From this folder:

```shell
node tools/build-pl.mjs   # after editing index.html: writes pl/index.html
node tools/check.mjs      # texts in both languages, keys, shipped modules, pl/index.html
node --test               # unit tests in tests/
```

With an engine build, also run `SD_WEB_BUILD=<build-wasm64> node --test`. CI runs `check.mjs`
and the unit tests on every push and pull request.

## Rules

- Keep one topic per pull request, and say how you checked it (tests, browser, GPU).
- Every text the visitor sees exists in English and Polish (`i18n.js`). Text in `index.html` goes
  through `data-i18n`; names and symbols are marked `translate="no"`.
- A new module the page loads goes into `ui-files.cmake`, or it won't be deployed.
- The page loads no third-party scripts. A new vendor file is pinned with its SHA-256 in
  `SD_WEB_DOWNLOADS` in `CMakeLists.txt` (the build and `tools/fetch-vendor.mjs` read that one
  list), and its licence goes into `licenses/` and the `THIRD_PARTY_LICENSES.txt` list.
- A model in `catalog.json` lists every file with its size and SHA-256, ships its licence in
  `licenses/models/` and has an entry in `licenses/models/NOTICE.txt`. Only models whose licence
  allows hosted, commercial use.
- Diagnostics never carry what identifies the visitor: prompts, file names, paths, or the
  addresses of their own models.
- Comments say why, not what: a constraint, a pitfall, a reason the code can't show.
- Text files use LF (`.gitattributes`).

`sd_web.cpp` builds only inside the stable-diffusion.cpp fork described in the README, which is
not public yet. If you change it, say so in the pull request; a maintainer builds and tests it.
