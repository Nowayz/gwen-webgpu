# Working in this repository

GWEN for WebGPU is a GUI toolkit in plain ES modules with a WebGPU renderer: no build step and no
runtime dependencies. `README.md` says what it does. This file says how to change it.

## Layout

| Path | What it is |
| --- | --- |
| `src/` | The library. Everything public is exported from `src/index.js`. |
| `types/` | TypeScript declarations generated from the JSDoc in `src/` (`npm run types`). Never edited by hand. |
| `demo/` | `index.html` with `unittest.js` (a page per control family), `gallery.html`, `three.html`. |
| `test/` | Headless tests (`*.test.mjs`) and the screenshot baselines (`screenshots/`). |
| `tools/` | Checks and captures that drive a real browser. |
| `docs/screenshots/` | The images the README shows. |

`node_modules/`, `tools/out/` and `__pycache__/` are produced by installing and running things. They
are not part of the repository: do not commit them.

## Checks

| Command | What it covers |
| --- | --- |
| `npm test` | Headless tests against the null renderer. |
| `npm run check` | Type-checks `src/` through its JSDoc. |
| `npm run test:fuzz` | Random input against the demo, headless. |
| `npm run test:browser` | Both demos in headless Chrome through real WebGPU, and the screenshot baselines. |
| `npm run test:clip` | Nothing is cut off, in the demos and on every unit-test page, at several window sizes. |

The last two need Chrome (`CHROME=/path/to/chrome`), `pip install playwright pillow`, and `npm install`
for three.js. Run every check your change can affect, and report which you ran and what failed. A
check you could not run is reported as not run, not as passed.

## A change is finished when nothing else here contradicts it

A branch is merged and becomes `main`, so everything on the branch has to be true of the code on the
branch. Before committing, ask what else in the repository shows, counts, describes or is generated
from the thing you changed. Find it by searching, not from memory, and update it in the same change.

| If you changed | Then also update |
| --- | --- |
| How anything looks | Every screenshot that shows it: `test/screenshots/` and `docs/screenshots/` (see below). |
| The public API | `types/` (`npm run types`), the README where it describes or lists it, the JSDoc. |
| The set of controls | The export in `src/index.js`, a page or entry in the demos, tests, the README table, `types/`. |
| What something does | The README sentences about it, and the tests that pin the old behaviour. |
| The tests | The counts in the README ("101 headless tests", "about 125 checks"). |
| A file name, a command, a script | Every mention of it: README, `package.json`, the docstrings in `tools/`, this file. |
| A bug | A test that fails without the fix. |

The other half of the rule: leave alone what the change does not affect. Compare before and after
(render both and diff them) rather than regenerating everything. A screenshot re-shot for no reason
only swaps in another machine's fonts and buries the real change in the diff.

When something needs updating and cannot be updated from where you are, say so in your report: name
the file and what is stale about it. Do not leave it silently, and do not replace it with something
that is a different kind of thing (an offscreen render in place of a capture of the page).

## Screenshots

There are two sets, and they are made differently.

**`test/screenshots/`** are baselines that `tools/browser_test.py` compares against. They are
rendered offscreen (`tools/snap.js`, atlas text) in headless Chrome on its software WebGPU adapter,
so they depend on that machine's fonts.

- When a comparison fails, look at `tools/out/<name>-diff.png` before anything else. The difference
  is either the change you meant, or a regression. Only the first is a reason to update a baseline.
- `python3 tools/browser_test.py --update` rewrites all of them. To update some, copy
  `tools/out/<name>.png` over `test/screenshots/<name>.png`, then run the suite again to confirm.
- Never update a baseline to make a failure you cannot explain go away.

**`docs/screenshots/`** are what the README shows.

- `three-overlay.png` (1280×800): `python3 tools/three_shot.py`. It copies the presented frame out
  of the GPU, so it is the scene and the GUI as the page showed them.
- The five gallery tiles (1024×734, the canvas of a 1024×768 window) show the controls demo as a
  browser displays it, with native text over the canvas (`demo/native-text.js`). `tools/snap.js`
  does not reproduce that: it renders offscreen with atlas text. Capture the tiles from the page
  itself, and capture all that you replace on one machine in one way, so that the gallery matches.

## Conventions

- **No dependencies.** The library imports nothing from outside `src/`, three.js included: the
  overlay works on the renderer it is handed. three.js is a development dependency for
  `demo/three.html` and its test.
- **No third-party code.** What the library needs is written here, from the specification or the
  original GWEN source. Other people's code may be read to compare against, not copied in.
- **Nothing is cut off.** A control that runs out of room wraps (`LayoutFlow`), shortens its text
  (`label.ellipsis`) or scrolls. After a layout change, run `npm run test:clip`.
- **Style.** JavaScript with JSDoc types, tabs, comments that say why. Match the file you are in.
- **Commits.** One change per commit, with a short imperative subject (see the history). Work on a
  branch unless asked to commit to `main`.
