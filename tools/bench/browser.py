"""Benchmarks through the real WebGPU renderer in headless Chrome: CPU time per frame, text throughput.

Requires what tools/browser_test.py requires. Times are CPU time in the page; with the software adapter
the GPU's own work runs on the same cores, so compare runs on one machine only.
Run: python3 tools/bench/browser.py                          writes tools/out/bench-browser.json
     python3 tools/bench/browser.py --src=/other/src/index.js --root=/dir/serving/both --out=FILE
"""
import sys, asyncio, os, json, datetime
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from browser import ROOT, OUT, server, page

def arg(name, default):
    return next((a.split("=", 1)[1] for a in sys.argv if a.startswith(f"--{name}=")), default)

async def main():
    root = os.path.abspath(arg("root", ROOT))
    out = arg("out", os.path.join(OUT, "bench-browser.json"))
    src = arg("src", "")
    bench = "/" + os.path.relpath(os.path.join(ROOT, "tools", "bench", "bench.html"), root).replace(os.sep, "/")
    query = "?src=/" + os.path.relpath(os.path.abspath(src), root).replace(os.sep, "/") if src else ""
    with server(root) as base:
        async with page(base + bench + query, width=1600, height=1000, ready="globalThis.ready || globalThis.startupError") as pg:
            if await pg.evaluate("!globalThis.ready"): sys.exit(await pg.evaluate("globalThis.startupError"))
            pg.set_default_timeout(900000)
            results = await pg.evaluate("bench()")
            for name, r in results.items(): print(f"  {name:66} {r['value']:>10} {r['unit']}")
            json.dump({"src": src or "src/index.js", "date": datetime.datetime.now().isoformat(), "results": results}, open(out, "w"), indent="\t")
            print(f"\nwrote {out}")
            if pg.errors: print("page errors:", "; ".join(pg.errors[:3]))

asyncio.run(main())
