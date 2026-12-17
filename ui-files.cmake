# The page's files, shared by the web build and the desktop app (examples/desktop), which shows the
# same page in a native window. worker.js is web-only: the desktop app runs the engine itself.
set(SD_WEB_UI_FILES index.html styles.css main.js catalog.js host.js telemetry.js storage.js gallery.js i18n.js benchmarks.js
    config.js changelog.js provenance.js safety.js composer.js
    catalog-schema.js catalog.json queue.js queue-store.js funnel.js device.js webmcp.js waitlist.js sha256.js favicon.ico)
# License copies and notices for the preset models, linked from the About page.
set(SD_WEB_MODEL_LICENSES NOTICE.txt apache-2.0.txt creativeml-openrail-m.txt creativeml-openrail-pp-m.md hyper-sd.md krea-2-community-license.pdf
    stability-ai-community-license.md)
