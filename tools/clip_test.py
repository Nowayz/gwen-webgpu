"""Checks that no control is cut off, in the demos and on every page of the unit test, at several window sizes.

tools/clip_audit.js walks the control tree in the page and reports text wider than what shows it, and
controls that stick out of (or lie wholly outside) the rectangle an ancestor clips them to. What a scroll
area or a scrolling tab strip can bring into view is not counted, nor is text shortened with an ellipsis.

Requires what tools/browser_test.py requires.
Run: python3 tools/clip_test.py            (or: npm run test:clip)
"""
import sys, asyncio, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from browser import ROOT, server, page

AUDIT = os.path.join(ROOT, "tools", "clip_audit.js")
# (page, width, height, device pixel ratio)
DEMOS = [("three.html", 1177, 1026, 1), ("three.html", 800, 560, 1), ("three.html", 360, 640, 2),
         ("gallery.html", 1177, 1026, 1), ("gallery.html", 1600, 900, 1.5), ("gallery.html", 420, 760, 2), ("gallery.html", 300, 700, 1)]
# (width, height, device pixel ratio, skin, interface scale) for the unit test, whose every page is checked
UNIT = [(1177, 1026, 1, "dark", 1), (800, 600, 2, "textured", 1), (1024, 768, 1, "simple", 1.5)]
# Clipping that is the point of an example: (unit test page, text of the control).
INTENDED = {("ScrollControl", "No H scroll")}

fails = []
def check(name, found):
    print(("PASS " if not found else "FAIL ") + name)
    seen = set()
    for f in found:
        key = (f["what"], f["path"], f["text"])
        if key in seen: continue
        seen.add(key)
        print(f"       {f['what']:8} cut by {f['cut']}  {f['path']}  {f['text']!r}  at {f['at']}")
    if found: fails.append(name)

async def demo(base, html, width, height, dpr):
    async with page(f"{base}/demo/{html}", width=width, height=height, dpr=dpr) as pg:
        await pg.add_script_tag(path=AUDIT)
        # Long enough for the toasts the gallery opens with to have gone.
        await pg.wait_for_timeout(7000 if html == "gallery.html" else 1200)
        found = await pg.evaluate("clipAudit(globalThis.canvas ?? gui.canvas, G)")
        check(f"{html} at {width}×{height} @{dpr}x: nothing cut off", found)
        if pg.errors: check(f"{html} at {width}×{height}: no page errors", [{"what": "error", "path": e, "text": "", "cut": [], "at": []} for e in pg.errors[:3]])

async def unit(base, width, height, dpr, skin, scale):
    async with page(f"{base}/demo/index.html", width=width, height=height, dpr=dpr) as pg:
        await pg.add_script_tag(path=AUDIT)
        await pg.evaluate(f"setSkin('{skin}'); canvas.scale = {scale}; host.resize()")
        found = []
        for name in await pg.evaluate("Object.keys(app.pages)"):
            await pg.evaluate(f"app.select({name!r})")
            await pg.wait_for_timeout(250)
            try:
                await pg.wait_for_function("!canvas._layoutWanted", timeout=8000)
            except Exception:
                pass  # a page that changes every frame (Performance) never rests
            await pg.wait_for_timeout(60)
            for f in await pg.evaluate("clipAudit(canvas, G)"):
                if f["path"].startswith("gwen-inspector") or (name, f["text"]) in INTENDED: continue
                found.append({**f, "path": f"[{name}] {f['path']}"})
        check(f"unit test, every page, at {width}×{height} @{dpr}x, {skin} skin, scale {scale}: nothing cut off", found)

async def main():
    have_three = os.path.exists(os.path.join(ROOT, "node_modules", "three", "build", "three.webgpu.js"))
    with server() as base:
        for html, width, height, dpr in DEMOS:
            if html == "three.html" and not have_three:
                print("SKIP three.html (run npm install)")
                continue
            await demo(base, html, width, height, dpr)
        for config in UNIT:
            await unit(base, *config)
    print(f"\n{len(fails)} failed" if fails else "\nall passed")
    sys.exit(1 if fails else 0)

asyncio.run(main())
