"""Serves the page from this source folder with the engine from a web build, for development.

    python tools/serve.py --engine <build-wasm64/bin> [--port 8765]

Page files (index.html, *.js, styles.css, ...) come from examples/web, so edits show on reload;
anything else (sd-web.js, sd-web.wasm, vendor/, trustmark/, model-licenses/, models/) comes from
the engine folder. /pl/ is routed like the deployment's nginx rule: /pl and /pl/index.html
redirect to /pl/, /pl/ is pl/index.html (index.html until that file exists), and every other
/pl/<path> is /<path>. POST /api/log answers 204 and prints its size, so diagnostics can be
watched without a collector.

At start it checks that the engine was built from the same sd_web.cpp and worker.js as this
folder, and prints the engine's date and hash, so a newer or older engine build is not taken
for a page bug.
"""
import argparse
import hashlib
import http.server
import posixpath
import sys
import time
import urllib.parse
from pathlib import Path

PAGE = Path(__file__).resolve().parent.parent
TYPES = {".js": "text/javascript", ".mjs": "text/javascript", ".wasm": "application/wasm", ".json": "application/json",
         ".css": "text/css", ".html": "text/html; charset=utf-8", ".txt": "text/plain; charset=utf-8",
         ".md": "text/plain; charset=utf-8", ".pdf": "application/pdf", ".png": "image/png", ".svg": "image/svg+xml"}


def engine_report(engine: Path) -> None:
    wasm = engine / "sd-web.wasm"
    if not wasm.is_file():
        sys.exit(f"{wasm} not found: --engine must be a web build's bin folder")
    digest = hashlib.sha256(wasm.read_bytes()).hexdigest()[:12]
    built = wasm.stat().st_mtime
    print(f"engine: {wasm} built {time.strftime('%Y-%m-%d %H:%M', time.localtime(built))}, sha256 {digest}")
    # The build folder sits in a stable-diffusion.cpp checkout; compare its web sources with ours.
    for checkout in engine.parents:
        source = checkout / "examples" / "web" / "sd_web.cpp"
        if source.is_file():
            break
    else:
        print("warning: no checkout found above the engine folder; sources not compared")
        return
    for name in ("sd_web.cpp", "worker.js"):
        theirs, ours = checkout / "examples" / "web" / name, PAGE / name
        if theirs.read_bytes().replace(b"\r\n", b"\n") != ours.read_bytes().replace(b"\r\n", b"\n"):
            print(f"warning: {name} differs between {checkout} and this folder")
    if (checkout / "examples" / "web" / "sd_web.cpp").stat().st_mtime > built:
        print("warning: sd_web.cpp is newer than the engine build")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--engine", required=True, type=Path, help="a web build's bin folder (sd-web.js, sd-web.wasm)")
    parser.add_argument("--port", type=int, default=8765)
    args = parser.parse_args()
    engine = args.engine.resolve()
    engine_report(engine)

    class Handler(http.server.SimpleHTTPRequestHandler):
        def redirect(self, location):
            self.send_response(301)
            self.send_header("Location", location)
            self.send_header("Content-Length", "0")
            self.end_headers()

        def route(self):
            path = urllib.parse.unquote(urllib.parse.urlsplit(self.path).path)
            if path in ("/pl", "/pl/index.html"):
                return None, "/pl/"
            if path == "/pl/":
                return ("pl/index.html" if (PAGE / "pl" / "index.html").is_file() else "index.html"), None
            if path.startswith("/pl/"):
                path = path[3:]
            return (path.lstrip("/") or "index.html"), None

        def resolve(self, relative):
            # Checked before joining, not after resolving: the engine's models/ may be a junction.
            relative = posixpath.normpath(relative)
            if relative.startswith("..") or posixpath.isabs(relative) or ":" in relative:
                return None
            for base in (PAGE, engine):
                if (base / relative).is_file():
                    return base / relative
            return None

        def send_head(self):
            relative, location = self.route()
            if location:
                self.redirect(location)
                return None
            file = self.resolve(relative)
            if file is None:
                self.send_error(404)
                return None
            stat = file.stat()
            self.send_response(200)
            self.send_header("Content-Type", TYPES.get(file.suffix.lower(), "application/octet-stream"))
            self.send_header("Content-Length", str(stat.st_size))
            self.send_header("Last-Modified", self.date_time_string(stat.st_mtime))
            # As in the deployment: revalidate every time, so a changed module is never stale.
            self.send_header("Cache-Control", "no-cache")
            self.end_headers()
            return open(file, "rb")

        def do_POST(self):
            relative, _ = self.route()
            size = int(self.headers.get("Content-Length") or 0)
            self.rfile.read(size)
            if relative == "api/log":
                print(f"api/log: {size} bytes")
                self.send_response(204)
                self.end_headers()
            else:
                self.send_error(404)

        def log_message(self, fmt, *values):
            if not str(values[1] if len(values) > 1 else "").startswith(("2", "3")):
                super().log_message(fmt, *values)

    server = http.server.ThreadingHTTPServer(("127.0.0.1", args.port), Handler)
    print(f"serving {PAGE} with the engine from {engine} at http://127.0.0.1:{args.port}/")
    server.serve_forever()


if __name__ == "__main__":
    main()
