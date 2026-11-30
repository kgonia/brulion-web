"""Serves the page from this source folder with the engine from a web build, for development.

    python tools/serve.py --engine <build-wasm64/bin> [--port 8765]

The page files that ship (ui-files.cmake, worker.js, pl/index.html) come from examples/web, so
edits show on reload; anything else (sd-web.js, sd-web.wasm, vendor/, trustmark/,
model-licenses/, models/) comes from the engine folder. Nothing outside those two folders is
served. /pl/ is routed like the deployment's nginx rule (stage 5's nginx-pl-rule.conf): /pl and
/pl/index.html redirect to /pl/, /pl/ is pl/index.html (index.html until that file exists),
/pl/pl/<anything> is 404, and every other /pl/<path> is matched again as /<path>. /privacy and
/pl/privacy are privacy.html and pl/privacy.html, as in the deployment. POST /api/log answers 204
and prints its size, so diagnostics can be watched without a collector; POST /api/waitlist answers
{"status": "subscribed"} and prints the field names and the source, never the address.

At start it checks that the engine was built from the same sd_web.cpp and worker.js as this
folder, and prints the engine's date and hash, so a newer or older engine build is not taken
for a page bug.
"""
import argparse
import hashlib
import http.server
import re
import sys
import time
import urllib.parse
from pathlib import Path

PAGE = Path(__file__).resolve().parent.parent
TYPES = {".js": "text/javascript", ".mjs": "text/javascript", ".wasm": "application/wasm", ".json": "application/json",
         ".css": "text/css", ".html": "text/html; charset=utf-8", ".txt": "text/plain; charset=utf-8",
         ".md": "text/plain; charset=utf-8", ".pdf": "application/pdf", ".png": "image/png", ".svg": "image/svg+xml"}
# A path segment that can only name an entry inside the folder it is joined to: no separators,
# drives, parent or hidden entries, wildcards or Windows device names, and no trailing dot or
# space, which Windows drops ("main.js." would open main.js).
UNSAFE_SEGMENT = re.compile(r'^\.|[. ]$|[\\/:*?"<>|\x00-\x1f]|^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$', re.IGNORECASE)


def page_files() -> set:
    cmake = (PAGE / "ui-files.cmake").read_text(encoding="utf-8")
    listed = re.search(r"set\(SD_WEB_UI_FILES([^)]*)\)", cmake).group(1).split()
    return {*listed, "worker.js", "pl/index.html", "privacy.html", "pl/privacy.html"}


def safe_relative(path: str):
    """The URL path as a relative path that stays inside any folder it is joined to, or None."""
    parts = [part for part in path.split("/") if part]
    if not parts or any(UNSAFE_SEGMENT.search(part) for part in parts):
        return None
    return "/".join(parts)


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
    # Visible at once when the output is a pipe or a log file, not a terminal.
    sys.stdout.reconfigure(line_buffering=True)
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--engine", required=True, type=Path, help="a web build's bin folder (sd-web.js, sd-web.wasm)")
    parser.add_argument("--port", type=int, default=8765)
    args = parser.parse_args()
    engine = args.engine.resolve()
    engine_report(engine)
    # Requests must name this server, so a page on another site can't reach it by DNS rebinding.
    hosts = {f"127.0.0.1:{args.port}", f"localhost:{args.port}"}

    class Handler(http.server.SimpleHTTPRequestHandler):
        def redirect(self, location):
            self.send_response(301)
            self.send_header("Location", location)
            self.send_header("Content-Length", "0")
            self.end_headers()

        def route(self):
            path = urllib.parse.unquote(urllib.parse.urlsplit(self.path).path)

            def exact(path):
                if path in ("/pl", "/pl/index.html"):
                    return None, "/pl/"
                if path in ("/privacy", "/pl/privacy"):
                    return path[1:] + ".html", None
                if path in ("/privacy.html", "/pl/privacy.html"):
                    return None, path[:-5]
                if path == "/pl/":
                    return ("pl/index.html" if (PAGE / "pl" / "index.html").is_file() else "index.html"), None
                return None

            if found := exact(path):
                return found
            if path.startswith("/pl/pl/"):
                return None, None
            if path.startswith("/pl/"):
                # nginx's "rewrite … last" matches the shortened path again, exact locations first.
                path = path[3:]
                if found := exact(path):
                    return found
            return ("index.html" if path == "/" else safe_relative(path)), None

        def resolve(self, relative):
            if relative is None:
                return None
            files = page_files()
            if relative in files:
                return PAGE / relative if (PAGE / relative).is_file() else None
            # Windows names ignore case: /MAIN.JS would open the engine folder's older copy.
            if relative.lower() in {name.lower() for name in files}:
                return None
            # The engine folder's own entries may be junctions (models/), so it isn't resolved first.
            return engine / relative if (engine / relative).is_file() else None

        def send_head(self):
            if self.headers.get("Host") not in hosts:
                self.send_error(403)
                return None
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
            size = int(self.headers.get("Content-Length") or 0)
            if self.headers.get("Host") not in hosts or size > 1 << 20:
                self.send_error(403)
                return
            relative, _ = self.route()
            body = self.rfile.read(size)
            if relative == "api/waitlist":
                form = urllib.parse.parse_qs(body.decode("utf-8", "replace"), keep_blank_values=True)
                print(f"api/waitlist: {sorted(form)} source={form.get('source', ['?'])[0]}")
                answer = b'{"status": "subscribed"}'
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(answer)))
                self.end_headers()
                self.wfile.write(answer)
            elif relative == "api/log":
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
