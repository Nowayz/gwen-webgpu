"""Shared helpers for the browser tools: a static file server and headless Chrome with WebGPU."""
import os, sys, base64, io, socket, threading, functools, contextlib
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if sys.platform == "win32":
    _DEFAULT_CHROME = next((p for p in (
        r"C:\Program Files\Google\Chrome\Application\chrome.exe",
        r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
        r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
        r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
    ) if os.path.exists(p)), None)
    ARGS = ["--enable-unsafe-webgpu", "--ignore-gpu-blocklist", "--no-sandbox"]
else:
    _DEFAULT_CHROME = "/usr/bin/google-chrome"
    # Flags that give headless Chrome a software WebGPU adapter; drop them on a machine with a real GPU.
    ARGS = ["--enable-unsafe-webgpu", "--enable-features=Vulkan,WebGPU", "--use-angle=swiftshader", "--use-webgpu-adapter=swiftshader",
            "--ignore-gpu-blocklist", "--no-sandbox", "--disable-gpu-sandbox"]
CHROME = os.environ.get("CHROME") or _DEFAULT_CHROME
OUT = os.path.join(ROOT, "tools", "out")
os.makedirs(OUT, exist_ok=True)


def free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


class _QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass


class _Server(ThreadingHTTPServer):
    # Windows defaults to a 5-connection backlog, which drops parallel ES-module fetches.
    request_queue_size = 128
    daemon_threads = True


@contextlib.contextmanager
def server(root=ROOT):
    handler = functools.partial(_QuietHandler, directory=root)
    httpd = _Server(("127.0.0.1", 0), handler)
    port = httpd.server_address[1]
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    try:
        yield f"http://127.0.0.1:{port}"
    finally:
        httpd.shutdown()
        httpd.server_close()


@contextlib.asynccontextmanager
async def page(url, width=1024, height=768, dpr=1, ready="globalThis.app || globalThis.startupError || globalThis.ready"):
    async with async_playwright() as p:
        browser = await p.chromium.launch(executable_path=CHROME, headless=True, args=ARGS)
        ctx = await browser.new_context(viewport={"width": width, "height": height}, device_scale_factor=dpr)
        pg = await ctx.new_page()
        pg.errors = []
        pg.on("pageerror", lambda e: pg.errors.append(str(e)))
        pg.on("console", lambda m: pg.errors.append(m.text) if m.type in ("error", "warning") and "404" not in m.text and "willReadFrequently" not in m.text else None)
        await pg.goto(url)
        await pg.wait_for_function(ready, timeout=60000)
        await pg.add_script_tag(path=os.path.join(ROOT, "tools", "snap.js"))
        try:
            yield pg
        finally:
            await browser.close()


async def snap(pg, path=None):
    """Renders the GUI offscreen and returns (and optionally saves) the PNG bytes."""
    url = await pg.evaluate("snap()")
    data = base64.b64decode(url.split(",", 1)[1])
    if path:
        with open(path, "wb") as f:
            f.write(data)
    return data
