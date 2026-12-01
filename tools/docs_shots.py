"""Refreshes the gallery tiles the README shows (docs/screenshots/) from the test baselines.

The tiles and the baselines of tools/browser_test.py are the same pictures: pages of the controls demo
rendered offscreen through WebGPU with the renderer's own text (tools/snap.js), with the status line and
the log left out because they change by themselves. Keeping one set as a copy of the other means the
browser suite fails when a tile no longer matches the code.

Run: python3 tools/browser_test.py --update     render the baselines again (look at tools/out/*-diff.png first)
     python3 tools/docs_shots.py                copy them to docs/screenshots/
     python3 tools/docs_shots.py --check        say which tiles differ from their baseline, and change nothing

docs/screenshots/three-overlay.png is not one of them: tools/three_shot.py captures it.
"""
import os, sys, shutil, filecmp

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASELINES, TILES = os.path.join(ROOT, "test", "screenshots"), os.path.join(ROOT, "docs", "screenshots")

def main():
    check = "--check" in sys.argv[1:]
    names = sorted(n for n in os.listdir(BASELINES) if n.endswith(".png"))
    stale = [n for n in names if not os.path.exists(os.path.join(TILES, n)) or not filecmp.cmp(os.path.join(BASELINES, n), os.path.join(TILES, n), shallow=False)]
    # A tile nobody renders any more would stay in the README as it was for ever.
    orphans = sorted(n for n in os.listdir(TILES) if n.endswith(".png") and n not in names and n != "three-overlay.png")
    for n in orphans: print(f"docs/screenshots/{n} has no baseline in test/screenshots/: nothing keeps it current")
    if check:
        for n in stale: print(f"docs/screenshots/{n} differs from its baseline")
        print("all tiles match their baselines" if not stale and not orphans else f"{len(stale)} to refresh")
        sys.exit(1 if stale or orphans else 0)
    for n in stale:
        shutil.copyfile(os.path.join(BASELINES, n), os.path.join(TILES, n))
        print(f"wrote docs/screenshots/{n}")
    if not stale: print("all tiles match their baselines")

main()
