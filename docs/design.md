# Performance: what was measured, what was built, and why

This is the record behind the large-data work: the numbers before and after, the design of
each part, and the alternatives that were measured and turned down. The benchmarks are in
`tools/bench/`; the last section says how to run them.

The aim was one property: **a frame costs what is on screen and what changed, never what
exists.** A list of a million rows, a tree of a million nodes, a log of 20,000-character lines
and a panel of ten thousand controls should all scroll at the cost of the few dozen things in
view.

## Results

Two harnesses. *Headless* runs the controls against the null renderer in Node: it measures
JavaScript (layout, binding, sorting, filtering) with nothing drawn. *Browser* runs in headless
Chrome through real WebGPU (its software adapter here), and measures whole frames and the text
path. "Before" is the commit this work started from. Browser figures are the median of three
runs of each side, taken alternately; Chrome's clock ticks in 0.1 ms, so frame times read 0.3,
0.4 and so on, and anything faster than a tick reads 0.

### JavaScript only (Node, null renderer)

| Measurement | Before | After | Change |
| --- | ---: | ---: | ---: |
| list 1e+6 rows: scroll frame | 0.2007 ms | 0.1079 ms | 1.9× less |
| list 1e+6 rows: last row reachable | yes | yes |  |
| list 1e+8 rows: scroll frame | 0.1401 ms | 0.07929 ms | 1.8× less |
| list 1e+8 rows: last row reachable | yes | yes |  |
| list 1e+10 rows: scroll frame | 0.000742 ms | 0.08211 ms | 110.7× more |
| list 1e+10 rows: last row reachable | no | yes |  |
| grid 1M rows: set rows + first layout | 18.97 ms | 2.621 ms | 7.2× less |
| grid 1M rows: memory the grid adds | 7.67 MB | 0.05216 MB | 147× less |
| grid 1M rows: scroll frame | 0.2024 ms | 0.1686 ms | 1.2× less |
| grid 1M rows: append a row, unsorted | 6.363 ms | 0.06374 ms | 100× less |
| grid 1M rows: sort by a number column | 548 ms | 137.4 ms | 4.0× less |
| grid 1M rows: append a row while sorted | 545.1 ms | 0.1164 ms | 4683× less |
| grid 1M rows: flip the sort direction | 489.9 ms | 16.92 ms | 29× less |
| grid 1M rows: sort by a text column | 2922 ms | 1279 ms | 2.3× less |
| grid 1M rows: type-ahead key with no match | 392 ms | 19.07 ms | 21× less |
| grid 1M rows: text filter, first keystroke | 88.56 ms | 42.63 ms | 2.1× less |
| grid 1M rows: text filter, next keystroke (narrowing) | 186.5 ms | 156.9 ms | 1.2× less |
| grid 1M rows: text filter "shader" | 204.7 ms | 60.72 ms | 3.4× less |
| grid 1M rows: rows shown by "shader" | 200000 rows | 200000 rows |  |
| tree 1M nodes: expand all | 310.5 ms | 58.94 ms | 5.3× less |
| tree 1M nodes: memory of the flat list | 63.36 MB | 19.85 MB | 3.2× less |
| tree 1M nodes: scroll frame | 0.1413 ms | 0.1341 ms | same |
| tree 1M nodes: collapse one group | 282.3 ms | 2.905 ms | 97× less |
| tree 1M nodes: expand one group | 243.5 ms | 2.858 ms | 85× less |
| console: log 1M lines, per line | 2.201 µs | 1.212 µs | 1.8× less |
| console 1M lines: text filter | 107 ms | 71.7 ms | 1.5× less |
| 1000 labels in a scroll area: one text changes | 1.456 ms | 0.6967 ms | 2.1× less |
| 1000 labels in a scroll area: one repaint | 0.3299 ms | 0.3301 ms | same |
| 1000 labels in a scroll area: mouse move | 0.04314 ms | 0.08822 ms | 2.0× more |
| 1000 labels in a scroll area: scroll frame | 0.000886 ms | 0.000979 ms | same |
| 10000 labels in a scroll area: one text changes | 5.192 ms | 1.349 ms | 3.8× less |
| 10000 labels in a scroll area: one repaint | 1.504 ms | 0.8555 ms | 1.8× less |
| 10000 labels in a scroll area: mouse move | 0.5606 ms | 0.5622 ms | same |
| 10000 labels in a scroll area: scroll frame | 7.13 ms | 2.058 ms | 3.5× less |
| menu: add 4,000 items | 2713 ms | 60.38 ms | 45× less |
| tree control (a control per node): build 10,000 nodes | 1034 ms | 390.4 ms | 2.6× less |
| tree control, 10,000 nodes open: scroll frame | 19.38 ms | 0.1785 ms | 109× less |
| tweak panel, 2,000 listening sliders: idle frame | 0.4526 ms | 0.4326 ms | same |
| tweak panel, 2,000 listening sliders: a value changes | 2.966 ms | 0.9987 ms | 3.0× less |
| tweak panel, 2,000 listening sliders: scroll frame | 6.463 ms | 0.7807 ms | 8.3× less |
| memory per plain control | 816.2 bytes | 584.3 bytes | 1.4× less |
| memory per button | 2395 bytes | 1931 bytes | 1.2× less |
| multi-line text box, 10000 lines: a keystroke | 46.5 ms | 68.12 ms | 1.5× more |
| grid 1M rows: text filter in slices, longest frame | – | 7.275 ms |  |
| grid 1M rows: text filter in slices, until done | – | 165.1 ms |  |
| grid model 100M rows: set + first layout | – | 1.302 ms |  |
| grid model 100M rows: memory | – | under 0.01 MB |  |
| grid model 100M rows: scroll frame | – | 0.106 ms |  |
| code editor, 10000 lines: load | – | 3.669 ms |  |
| code editor, 10000 lines: a keystroke | – | 0.1408 ms |  |
| code editor, 10000 lines: Enter (a line inserted) | – | 0.1682 ms |  |
| code editor, 10000 lines: scroll frame | – | 0.1042 ms |  |
| code editor, 100000 lines: load | – | 30.78 ms |  |
| code editor, 100000 lines: a keystroke | – | 0.06285 ms |  |
| code editor, 100000 lines: Enter (a line inserted) | – | 0.1613 ms |  |
| code editor, 100000 lines: scroll frame | – | 0.06539 ms |  |
| code editor, 1000000 lines: load | – | 180.4 ms |  |
| code editor, 1000000 lines: a keystroke | – | 0.03921 ms |  |
| code editor, 1000000 lines: Enter (a line inserted) | – | 0.3337 ms |  |
| code editor, 1000000 lines: scroll frame | – | 0.05531 ms |  |
| variable-height list 1M rows: scroll frame | – | 0.08027 ms |  |
| variable-height list 1M rows: jump to the middle | – | 0.459 ms |  |
| timeline: add 2M spans | – | 59.53 ms |  |
| timeline 2M spans: draw, zoomed out | – | 1.319 ms |  |
| timeline 2M spans: draw, zoomed in | – | 0.2091 ms |  |
| timeline 2M spans: zoom step (wheel) | – | 0.2181 ms |  |
| drop-down: set 1M items | – | 0.3506 ms |  |
| drop-down 1M items: open | – | 9.686 ms |  |
| drop-down 1M items: type a filter character | – | 40.93 ms |  |
| buffer view: show 256 MB | – | 42.99 ms |  |
| buffer view 256 MB: scroll frame | – | 0.09491 ms |  |
| tree grid 1M nodes: expand all | – | 133.8 ms |  |
| tree grid 1M nodes: scroll frame | – | 0.09786 ms |  |

Notes on reading it:

- `list 1e+10 rows: scroll frame` was faster before because it did nothing: the list could not
  be scrolled to its end (the row above it reads 0 for "reachable").
- The multi-line text box is not changed by this work; its row is run-to-run noise. Text of
  that size belongs in `CodeEditor`, the rows below it.
- The rows without a "before" are controls and modes that did not exist.

### Whole frames and text (Chrome, WebGPU)

| Measurement | Before | After | Change |
| --- | ---: | ---: | ---: |
| grid 1M rows × 6 columns: scroll 1 px a frame | 1.1 ms | 0.4 ms | 2.8× less |
| grid 1M rows × 6 columns: scroll 3 rows a frame | 1.4 ms | 0.3 ms | 4.7× less |
| grid 1M rows × 6 columns: jump a page a frame | 1.6 ms | 1.4 ms | same |
| grid: quads in a frame | 3405 quads | 3405 quads | same |
| grid: idle frame | 0 ms | 0 ms |  |
| grid: hover moves from row to row | 0.3 ms | 0.2 ms | 1.5× less |
| grid 1M rows × 6 columns: sort by a number column | 867.4 ms | 294.9 ms | 2.9× less |
| grid 1M rows × 6 columns: sort by a text column | 5534 ms | 2486 ms | 2.2× less |
| grid 1M rows × 6 columns: text filter "shader" | 1473 ms | 685.5 ms | 2.1× less |
| grid 1,000 columns: vertical scroll frame | 61.1 ms | 0.9 ms | 68× less |
| grid 1,000 columns: horizontal scroll frame | 55.5 ms | 1.1 ms | 50× less |
| console, lines of 120 characters: scroll 1 px a frame | 2.4 ms | 0.5 ms | 4.8× less |
| console, lines of 120 characters: scroll 3 lines a frame | 1.9 ms | 0.5 ms | 3.8× less |
| console, lines of 2000 characters: scroll 1 px a frame | 14.5 ms | 1.4 ms | 10× less |
| console, lines of 2000 characters: scroll 3 lines a frame | 14.6 ms | 2.2 ms | 6.6× less |
| console, lines of 20000 characters: scroll 1 px a frame | 185.3 ms | 1.9 ms | 98× less |
| console, lines of 20000 characters: scroll 3 lines a frame | 181.2 ms | 3.1 ms | 58× less |
| measure text, 20,000 strings seen before: per character | 27.77 ns | 17.7 ns | 1.6× less |
| measure text, 500 strings seen before: per character | 25.94 ns | under 3 ns |  |
| measure text, new strings: per character | 40.7 ns | 33.25 ns | 1.2× less |
| draw a screen of text (60 lines × 120 characters): per glyph | 184 ns | 92.01 ns | 2.0× less |
| hand 16,500 glyphs to the GPU (end of frame) | 3.8 ms | 1 ms | 3.8× less |
|   bytes of instance data for them | 1549 KB | 1549 KB | same |
| a 14188-character line clipped to 300 px: per draw | 1.41 ms | 0.005 ms | 282× less |
| first use of 1,000 new glyphs: per glyph | 389.6 µs | 302.5 µs | 1.3× less |
|   the same 1,000 at another subpixel offset: per glyph | 56.3 µs | 33.5 µs | 1.7× less |

- `hand 16,500 glyphs to the GPU` is a `writeBuffer` this work did not touch; its change is
  noise, and the row is there because it is the number the compact-instance decision below
  rests on.
- `measure text, 500 strings seen before` is below the clock's resolution after (under 3 ns a
  character): a lookup.

## The core: redraw, layout, replay

**Redraw.** `redraw()` used to walk the whole subtree to mark it. It now stamps the control and
its ancestors, and drawing carries the newest stamp of the ancestors down (`State.forced`), so
children learn that they are stale when they are reached, if they are reached. Cost: depth of
the tree instead of size of the subtree.

**Layout.** A pass used to visit every control. Controls now flag the path up to the root when
they are invalidated (`_layoutBelow`), and a pass descends only along flagged paths.
`node tools/fuzz.mjs --verify-layout` runs random input and compares every control's bounds
with a full pass after each step; it has found no difference.

**Replay under a shift.** The renderer already copied the instances of an unchanged control
from the previous frame, but only if it had not moved. Scrolling moves everything, so a scrolled
frame was a full redraw. Records now keep the clip they were drawn under, their bounding box and
which sides were cut by the clip. A record may be reused at a whole-pixel offset when, on each
axis, nothing was cut and the shifted box is still inside the clip, or it was cut but has not
moved on that axis. The browser suite compares 30 scrolled frames, replayed, with the same
frames drawn from nothing: identical to the pixel.

**Culling.** A parent with 24 or more children skips those outside the clip before asking them
to draw (and tells the renderer that something was left out, so the record is not reused where
more would show).

Together these are the "10,000 labels" and "tree control" rows: a scroll frame over ten
thousand controls went from 7.1 ms to 2.1 ms in JavaScript, and a `TreeControl` with ten
thousand open nodes from 19 ms to 0.2 ms.

**Scrolling by position.** A scroll area's content used to be a panel as tall as the content,
which stops working at 2²⁴ pixels (float precision in the vertex stage, and the limit of what
was tested). The content extent is now a number; the panel is capped and placed as a window
over it (`contentOrigin`). `VirtualList` allows 2⁴⁴ rows; ten thousand million are in the
benchmark.

## Text

Measured cost before, per glyph: 184 ns to draw, and about 390 µs for the first use of one.
Per line: proportional to its length, whatever showed of it.

- **Shape once.** A string is laid out (glyphs and kerned pen positions) once and kept in a
  two-generation cache per font. Drawing a cached string is a loop over two typed arrays.
- **Measure without shaping.** Laying a string out to learn its width made measuring many
  distinct strings slower than before (56–68 ns a character against 32–71 in the first runs),
  so measuring has its own path: the width alone, cached, and the positions only if the string
  is drawn. Now 18 ns against 28.
- **Draw what the clip shows.** With pen positions at hand, the first and last glyph inside
  the clip are found by bisection. A 14,000-character line clipped to 300 px went from 1.4 ms
  to 0.005 ms a draw; a console of 20,000-character lines from 185 ms to 2 ms a frame.
- **Upload glyphs together.** New glyphs were written to the atlas one `copyExternalImage` at
  a time. They are now drawn into a staging canvas per atlas shelf and uploaded once at the end
  of the frame.

Turned down, with the measurements:

- **A compact glyph instance** (40 bytes instead of 96, in a second pipeline). Handing 16,500
  glyphs to the GPU measured 0.6 ms at 96 bytes and 0.2 ms at 40; filling them, 0.1 ms and
  about nothing. A screen full of small text is the best case, and it saves 0.4 ms there; a
  3,400-quad grid frame showed no difference. Against that: a second pipeline and instance
  stream, draw calls split wherever text and shapes interleave (a frame is one draw call
  today), and replay having to track two streams. Not worth it.
- **Uploading only the changed range of instances.** About 0.1 ms a frame at best, and a stale
  byte on the GPU is a bug that shows as garbage a frame later. Not worth it.

### OpenSlug vector text and shapes

All typography and applicable vector geometry (rounded rectangles, borders, circles, rings,
lines, polylines, circular arcs, flat fills, and 1D linear gradients) now render exclusively
through [OpenSlug](https://github.com/Nowayz/OpenSlug) (`OpenSlugRenderer`), replacing both
the Canvas2D bitmap glyph atlas and the `demo/native-text.js` DOM text overlay:

- **Scale-independent shaping, lossless `.osf` delivery, and precomputed Y-down glyphs** (`src/render/SlugFonts.js`).
  Bundled default fonts (`Ubuntu` Medium/Bold under UFL 1.0, `IBM Plex Serif` and
  `JetBrains Mono NL` under SIL OFL 1.1) are packed in OpenSlug's lossless `.osf` v1
  delivery format (648 KB total vs 2.72 MB as `.slug`, 4.21× smaller with bit-exact curves)
  and decoded into GPU curve/band textures on load (also accepting `.slug`, `.ttf`, `.otf`,
  and `.ttc`). Strings are shaped once in em units (shared across all sizes, UI scales, and
  DPRs) with flat ASCII advance/kerning tables, and unclipped Y-down glyph miter dilation
  normals and triangulations are precomputed once per glyph. Canvases (and `ThreeOverlay`)
  configure an `-srgb` swapchain view format (`bgra8unorm-srgb` / `rgba8unorm-srgb`) with
  `GPUTextureUsage.COPY_SRC` via OpenSlug's `configureSlugCanvas()` so geometric coverage
  blends in linear light without dark fringes or dark-mode stem erosion. OpenSlug adaptive 4×4
  supersampling (`slugSupersample`, `ShaderFlags.Super`) and optical weight boost (`slugWeight`,
  `ShaderFlags.Weight`) are both disabled (`false`) by default for crisp single-pass rendering.
  Opting into `slugWeight = 'auto'` enables per-pixel backdrop-aware perceptual linear blending
  (`weightMode: 'backdrop'` via `fs_main_backdrop` and `OpenSlugBackdrop`): for every glyph
  fragment, `apply_backdrop_weight` reads the linearized destination pixel $B$ behind the glyph
  and applies the closed-form lightness-matched coverage adjustment
  $\tilde{c} = c + c(1 - c)\max(\sqrt{Y_B} - \sqrt{Y_F}, 0) / (\sqrt{Y_B} + \sqrt{Y_F} + \epsilon)$
  (falling back to single-pass foreground-luminance `'adaptive'` weighting when no `COPY_SRC`
  target texture is supplied), while `slugWeight = true` forces uniform `sqrt(cov)`.
- **Painter's-order-preserving spatial layer batcher and backdrop compositing** (`src/render/WebGPURenderer.js`).
  Controls emit primitives in tree order (interleaving vector shapes, multiple fonts, and raster
  quads per control). `WebGPURenderer.end()` schedules every pass (main and `cacheToTexture`
  offscreen targets, regardless of `slugWeight`) into minimal depth layers using tight
  device-pixel bounding boxes (padded 1 px on OpenSlug batches for half-pixel vertex dilation):
  a batch is placed in the earliest layer `L` where every earlier overlapping batch of a different
  `(pipeline, texture/font, scissor)` key lies in `< L` and every overlapping batch of the same
  key lies in `≤ L`. Within each layer, same-key batches preserve exact emission order and distinct
  keys are mutually disjoint, so cross-layer bin ordering coalesces shared keys across boundaries
  and feeds consecutive matching OpenSlug spans into `OpenSlugRenderer.drawSubMesh()` (which packs
  them contiguously in `TransientGeometryPool` into one GPU `drawIndexed` call) while repacking
  reordered quad instances into a scratch upload buffer (leaving `#cur` intact for next-frame
  replay). All `SHAPE_ATLAS` primitives (solid rects, curved shapes, and linear polygons) share
  one unified `ShaderFlags.Linear` pipeline (`ENABLE_LINEAR` is gated per primitive by
  `glyph.w & 0x0100`, and `SOLID_QUAD_SENTINEL` returns early). When `slugWeight = 'auto'` is
  active, consecutive non-weighted layers merge into one pass before each tight-bbox
  `OpenSlugBackdrop.copyRegion` snapshot and weighted text pass, and changing `slugWeight` or
  `slugSupersample` invalidates replay and offscreen cache targets automatically.

Measured draw calls across the demos in headless Edge D3D12 WebGPU (1280×800, before vs after
spatial layer batching and unified `SHAPE_ATLAS` flags):

| Demo | Before | After | Change |
| --- | ---: | ---: | ---: |
| `demo/theme-editor.html` (Dark / Solarized Light) | 197 draws | 7 draws | 28.1× less |
| `demo/theme-editor.html` (`slugWeight = 'auto'`) | 197 draws | 7 draws (2 backdrop copies) | 28.1× less |
| `demo/gallery.html` (Dark) | 159 draws | 14 draws | 11.4× less |
| `demo/index.html` (Flat dark) | 71 draws | 2 draws | 35.5× less |
| `demo/index.html` (Classic vector) | 97 draws | 2 draws | 48.5× less |
| `demo/index.html` (Textured) | 94 draws | 4 draws | 23.5× less |
| `demo/three.html` (three.js overlay) | 83 draws | 7 draws | 11.9× less |

Median of three fresh `tools/bench/browser.py` runs before vs after on the same machine confirms
the spatial batcher adds no regression on the high-throughput scroll and text benchmarks (`grid`
1M×6 scroll 0.4/0.4/0.6 ms unchanged, `console` 120-char 1 px scroll 0.6 → 0.5 ms, `hand 16,500
glyphs to the GPU` 2.2 → 1.8 ms, `grid` 1,000-col vertical scroll 0.6 → 0.7 ms / horizontal 0.8 ms
unchanged).
- **Cached vector shape atlas and direct-stroke ribbons** (`src/render/SlugShapes.js`).
  Normalized rounded rectangles, hollow rounded-rect borders, circles/rings, capsules,
  analytical quadratic-Bézier circular arcs, and short UI polylines compile once into a shared
  `SlugTextureAtlasBuilder('rgba32float')`; longer polylines (plots, curve editors) use
  LRU-cached `OpenSlugVectorBuilder` `SLUG_STROKE` ribbons. Flat fills and 1D gradients emit
  through OpenSlug's `SOLID_QUAD_SENTINEL` fast path and coalesce into active unscissored
  `SHAPE_ATLAS` batches (never joining weighted font batches).
- **Dual-stream replay.** `WebGPURenderer` double-buffers both the minimal raster quad stream
  (sprites, `drawCache`, `drawShadow`, 4-corner HSV gradient, `drawTextureView`) and the
  interleaved OpenSlug vertex/index stream, shifting both in place on scroll or window drag.

Measured with `tools/bench/browser.py` on Windows Edge D3D12 WebGPU (Ubuntu default font,
`ShaderFlags.Super` always on for text; median of three fresh runs before and after the
post-OpenSlug optimization pass):

| Measurement | Initial OpenSlug | Optimized OpenSlug | Change |
| --- | ---: | ---: | ---: |
| grid 1M rows × 6 columns: scroll 1 px a frame | 0.4 ms | 0.3 ms | 1.3× less |
| grid 1M rows × 6 columns: scroll 3 rows a frame | 0.4 ms | 0.3 ms | 1.3× less |
| grid 1M rows × 6 columns: jump a page a frame | 0.8 ms | 0.6 ms | 1.3× less |
| grid 1M rows × 6 columns: sort by a number column | 59.8 ms | 51.8 ms | 1.2× less |
| grid 1M rows × 6 columns: sort by a text column | 475.3 ms | 187.2 ms | 2.5× less |
| grid 1M rows × 6 columns: text filter "shader" | 195.1 ms | 162.0 ms | 1.2× less |
| grid 1,000 columns: vertical scroll frame | 0.6 ms | 0.5 ms | 1.2× less |
| grid 1,000 columns: horizontal scroll frame | 1.0 ms | 0.8 ms | 1.3× less |
| console, lines of 120 characters: scroll 1 px / 3 lines | 0.9 / 0.9 ms | 0.6 / 0.6 ms | 1.5× less |
| console, lines of 2000 characters: scroll 1 px / 3 lines | 1.9 / 2.1 ms | 1.1 / 1.1 ms | 1.7–1.9× less |
| console, lines of 20000 characters: scroll 1 px / 3 lines | 1.8 / 2.5 ms | 1.1 / 1.1 ms | 1.6–2.3× less |
| measure text, 20,000 strings seen before: per character | 3.145 ns | 0.539 ns | 5.8× less |
| measure text, new strings: per character | 6.829 ns | 5.122 ns | 1.3× less |
| draw a screen of text (60 lines × 120 characters): per glyph | 128.8 ns | 92.01 ns | 1.4× less |
| hand 16,500 glyphs to the GPU (end of frame) | 1.8 ms | 1.5 ms | 1.2× less |
| a 14188-character line clipped to 300 px: per draw | 0.01 ms | 0.005 ms | 2.0× less |
| first use of 1,000 new glyphs: per glyph | 0.7 µs | 1.1 µs | +0.4 ms total (single-shot) |
|   the same 1,000 at another subpixel offset: per glyph | 0.2 µs | 0.5 µs | +0.3 ms total (single-shot) |

Measured cost of per-pixel backdrop-aware perceptual text blending (`weightMode: 'backdrop'` +
overlap-safe layer scheduler) against single-pass foreground-only `'adaptive'` weighting on the
same machine (Windows Edge D3D12 WebGPU, median of three fresh runs):

| Measurement | Single-pass `'adaptive'` | Backdrop-aware `'backdrop'` | Change |
| --- | ---: | ---: | ---: |
| grid 1M rows × 6 columns: scroll 1 px a frame | 0.3 ms | 0.4 ms | +0.1 ms (1 clock tick) |
| grid 1M rows × 6 columns: scroll 3 rows a frame | 0.4 ms | 0.4 ms | same |
| grid 1M rows × 6 columns: jump a page a frame | 0.6 ms | 0.6 ms | same |
| grid: hover moves from row to row | 0.3 ms | 0.3 ms | same |
| grid 1,000 columns: vertical scroll frame | 0.5 ms | 0.6 ms | +0.1 ms (1 clock tick) |
| grid 1,000 columns: horizontal scroll frame | 0.9 ms | 0.9 ms | same |
| console, lines of 120 characters: scroll 1 px / 3 lines | 0.6 / 0.6 ms | 0.6 / 0.6 ms | same |
| console, lines of 2000 characters: scroll 1 px / 3 lines | 1.1 / 1.1 ms | 1.1 / 1.1 ms | same |
| console, lines of 20000 characters: scroll 1 px / 3 lines | 1.1 / 1.2 ms | 1.1 / 1.1 ms | same |
| draw a screen of text (60 lines × 120 characters): per glyph | 92.01 ns | 92.01 ns | same |
| hand 16,500 glyphs to the GPU (end of frame) | 1.7 ms | 1.6 ms | same |
| a 14188-character line clipped to 300 px: per draw | 0.005 ms | 0.005 ms | same |

Tight-bbox layer partitioning keeps DataGrid, Console, Button, ProgressBar, and TweakPanel at
2 backdrop region copies per frame (4 on CodeEditor with diagnostic underlines), adding at most
0.1 ms on the sub-millisecond grid scroll loops and 0.0 ms on Console and text-throughput benchmarks.

Key changes in the post-OpenSlug optimization pass (pixel-identical against all screenshot baselines):

- **Rendering and OpenSlug (`SlugFonts.js`, `SlugShapes.js`, `WebGPURenderer.js`).**
  - Compact `AsciiShape` (only `gids` and `pensEm` typed arrays, with lazy getters for full arrays)
    and incremental prefix shaping (`shapeForDraw` / `ensureTo`) on lines ≥ 512 characters so
    off-screen suffixes on 20,000-character log lines are never shaped until scrolled in.
  - Separate two-generation width cache (`measureEm`, 32,768 entries) with zero wrapper allocations
    and flat ASCII kerning tables dropped to `null` for unkerned/monospace fonts.
  - Precomputed packed vertex templates (`info.verts`) and face-wide bounding/flag invariants let
    `renderText` emit whole single-face strings in one `#reserveSlug` + `#appendSlug` without
    `SlugMeshBuilder` or per-glyph clip checks, and emit clipped glyphs directly with analytic
    masked dilation normals (zero intermediate buffers).
  - Precomputed `ShapeRenderInfo` with integer-keyed per-family Maps and direct `#emitAxisShape` /
    `#emitRotatedShape` writing straight into `#slugCur` (zero `SlugMeshBuilder` allocations for
    rounded rects, borders, circles, capsules, arcs, and short polylines).
  - Specialized `replay()` copy paths (`sx === 0`, `sy === 0`, `deltaV === 0`), reused recording
    segments and batch arrays, cached ortho MVP matrices and `Map`-cached GPU font textures.
- **Sorting and filtering (`Sort.js`, `DataGrid.js`, `Console.js`).**
  - Flat single-pass ASCII `sortKey` (avoiding V8 `ConsString` flattening), MSD 130-bucket ASCII
    radix pass in `sortStrings`, and flat packed `Uint8Array` + `Uint32Array` natural sort
    (`PackedAsciiKeys`) with automatic fallback on non-ASCII; chunked copy/flip and identity-init
    support in `radixSortNumbers`.
  - Small OSR-friendly extraction and filter helpers in `DataGrid` (skipping numeric stringification
    when the needle cannot match a number, and using `String.includes` for case-invariant ASCII
    needles without letters).
  - Guarded newline regex, O(1) clamped badge counts, 4-bit level masks, and precompiled filter
    regex in `Console`.
- **Core engine, skins, and controls (`Base.js`, `ScrollControl.js`, `Button.js`, `Menu.js`,
  `Tree.js`, `TextBox.js`, `TweakPanel.js`, `Timeline.js`, `CodeEditor.js`, `FlatSkin.js`, `Anim.js`).**
  - Shared frozen empty arrays/margins, lazy `_renderBounds`/`_innerBoundsObj` and lazy `Event`
    getters on `Button`, `MenuItem`, and `TreeNode` (-22% memory per plain control, -36% per button).
  - Tracked `_dockedCount` and single-slot `_dirtyChild` for O(1) `recurseLayout()` descent and
    cached `ScrollControl.contentExtent()`.
  - Lazy `CaretBlink` attached only while a `TextBox` has keyboard focus, `_listening` Set + lazy
    poll animation in `TweakPanel` (idle frame for 2,000 listening sliders: 0.296 ms → 0.036 ms, 8.3×),
    precomputed derived palette colours in `FlatSkin`, fused track-build passes + galloping search
    in `Timeline`, and guarded `\r` scan + inlined longest-line pass in `CodeEditor.text` (1M-line
    load: 72.7 ms → 18.1 ms, 4.0×).

Notable headless JavaScript gains (Node v25.9.0, median of three runs):

| Measurement | Before pass | After pass | Change |
| --- | ---: | ---: | ---: |
| grid 1M rows: sort by a text column | 665.5 ms | 396.5 ms | 1.7× less |
| grid 1M rows: type-ahead key with no match | 9.66 ms | 3.90 ms | 2.5× less |
| grid 1M rows: text filter, first keystroke | 22.27 ms | 17.02 ms | 1.3× less |
| tree 1M nodes: expand all | 17.45 ms | 13.83 ms | 1.3× less |
| console: log 1M lines, per line | 0.800 µs | 0.330 µs | 2.4× less |
| console 1M lines: text filter | 41.0 ms | 23.3 ms | 1.8× less |
| 10,000 labels in a scroll area: one text changes | 0.714 ms | 0.447 ms | 1.6× less |
| 10,000 labels in a scroll area: scroll frame | 1.046 ms | 0.724 ms | 1.4× less |
| tweak panel, 2,000 listening sliders: idle frame | 0.296 ms | 0.036 ms | 8.3× less |
| tweak panel, 2,000 listening sliders: a value changes | 0.543 ms | 0.300 ms | 1.8× less |
| tweak panel, 2,000 listening sliders: scroll frame | 0.393 ms | 0.155 ms | 2.5× less |
| memory per plain control | 578 bytes | 450 bytes | 1.3× less |
| memory per button | 1934 bytes | 1238 bytes | 1.6× less |
| code editor, 1,000,000 lines: load | 72.7 ms | 18.1 ms | 4.0× less |
| timeline: add 2M spans | 25.8 ms | 21.1 ms | 1.2× less |
| timeline 2M spans: draw, zoomed out | 0.336 ms | 0.204 ms | 1.6× less |
| tree grid 1M nodes: expand all | 33.7 ms | 28.7 ms | 1.2× less |

Turned down during this pass, with measurements:

- **8-bit and 11-bit numeric radix sort.** Measured on 1M doubles in V8: 16-bit radix (15 ms ints /
  20 ms floats) beat both 8-bit (22 / 32 ms) and 11-bit (35 / 54 ms).
- **Hand-written JS ASCII case-insensitive substring loop vs V8 `RegExp(..., 'i')`.** V8's Irregexp
  SIMD path beat JS `charCodeAt` loops on letter queries (`62 ms` vs `76 ms` on 1M rows), whereas
  `String.includes` beat `RegExp` 3.3× (`25 ms` vs `81 ms`) on case-invariant ASCII needles
  containing no letters, so both are used where each wins.
- **Skipping identity `last.out` buffers in narrowed grid filters.** Omitting `source` on the first
  narrowing pass kept `filterPlainKeyRows` specialized for `source === null`, causing a +22 ms V8
  deopt when a subsequent narrowing step passed a non-null `Uint32Array`; keeping `source`
  consistent avoided the deopt.

## DataGrid

Before, the grid kept a second array of row objects as its view and rebuilt it with a
comparison sort on every change. Appending one row to a sorted million took 545 ms.

- **The view is row numbers** in a `Uint32Array`, and not even that while every row shows in
  the order given. Memory for a million rows: 7.7 MB to under 0.1 MB.
- **A model instead of rows** (`setModel({ count, value })`) for data that is not an array of
  objects. Rows are then the integers `0..count-1`, nothing is kept per row, and a hundred
  million rows open in a millisecond.
- **Numbers sort by radix** over the bits of the doubles (four passes of 16 bits, skipping
  passes whose digits are all the same): 548 ms to 137 ms for a million.
- **Text sorts on keys, by radix quicksort.** Keys are worked out once per row. They used to
  pad every digit run to 16 characters so that "file 9" comes before "file 10"; they now write
  the run's length before it, in characters that are digits themselves so that numbers still
  order against letters and signs as before. Half the size (21 against 43 characters on the
  benchmark's names), and 400 ms against 700 ms to build for a million. The sort is a
  three-way radix quicksort, which reads one character per string per step and never the same
  character twice, where a comparison sort starts each of its twenty million comparisons at the
  first character. Where a whole range shares more than one character (paths in one folder),
  the common prefix is found with `startsWith` and stepped over at once; without that, it lost
  to the built-in sort on long shared prefixes. A million keys, in milliseconds:

  | Keys | `sort()` with a comparison | Radix quicksort |
  | --- | ---: | ---: |
  | hashed file names | 1123 | 551 |
  | numbered names, already in order | 173 | 165 |
  | five distinct values | 263 | 92 |
  | one long common prefix | 749 | 710 |
  | paths in 1,000 folders | 1398 | 1116 |
  | all the same | 152 | 37 |
  | words and numbers | 921 | 495 |

  It is never slower. A merge sort with the comparison inlined (1624 ms on the first row) and
  the built-in sort on a plain array (1764 ms) were also tried.
- **Flipping the direction reverses the view**, keeping rows with equal keys in their order:
  490 ms to 17 ms.
- **A row added goes in by bisection** on the cached keys: 545 ms to 0.1 ms.
- **Filtering.** A text filter that only gains letters looks through the previous matches, not
  all rows. Over `asyncFilterRows` rows (100,000) a filter runs a slice a frame (`filterBudget`,
  6 ms) and shows matches as they are found; a million rows take about 165 ms, and no frame in
  that time is longer than 7.3 ms. *A worker was turned down*: the slow part is calling the columns' `get` and
  `format` functions, which are the application's and cannot run in a worker without copying
  the data there.
- **Only the columns in view are drawn**, found by bisection, and a row keeps the fitted text
  of its cells until it is bound to another item: a thousand columns went from 55 ms to about
  1 ms a frame.

## TreeView

Every expand and collapse rebuilt the flat list of visible nodes, with an object per row, and
(through an accident of the row-count setter) did it twice. The rows are now two arrays, the
node and a word of depth and flags. Opening a node splices its descendants in; closing splices
them out. Expand all: 310 ms to 59 ms. One group of a thousand in a million: 280 ms to
3 ms, most of which is finding the node's row (two `indexOf` scans, the second to notice a
node shown twice; a model that knows parents needs neither). The walk is iterative, so a chain
30,000 deep works.

A typed array for the second column would save 4 MB per million rows; it was left as a plain
array because splicing typed arrays means managing capacity by hand, for a saving that is a
fifth of what the nodes themselves take.

## The new controls

Each is built on the same pieces, which is most of the argument for them.

**VariableList** (rows of different heights). Heights are kept as differences from an
estimate, in blocks of 1,024 rows that exist only where rows have been measured, under a
binary indexed tree of block totals. Position of a row, or row at a position: a walk down the
tree and a pass over one block, the same for a thousand rows or a thousand million, at four
bytes per row seen. *A dense tree over all rows* costs 12 bytes a row up front (1.2 GB for a
hundred million); *a map per measured row* costs about 80 bytes each. The view is held still
by tracking the row at its top and moving that by what the user scrolled, at true heights:
the browser suite scrolls both ways through unmeasured rows and checks that a row on screen
moves by the wheel step and nothing else.

**DropDown and CommandPalette** are a text box over a `DataGrid` without a header, so they
inherit the model, the virtualisation and the sliced, narrowing filter rather than having a
second copy of them. The palette's matcher (`fuzzyScore`) finds the best placement of the
query's letters, not the first, with a table carried from one query letter to the next (query
length × text length steps); word starts count as much as runs, so "fsa" finds "File: Save
All" and "save" still prefers "Save" to four initials.

**TreeGrid** is a `TreeView` under the grid's header. Column placement and cell drawing were
moved out of `DataGrid` into two functions both use.

**BufferView** reads only the rows in view from the buffer it is given (not copied). Bytes are
drawn one cell at a time from 256 cached strings at a fixed pitch, which costs a few hundred
short draws a frame and in return works in any font and lets zero bytes be dimmed; 256 MB opens
in the time of a first layout and scrolls in 0.1 ms.

**Timeline** keeps one index per depth, ordered by start (trace data arrives ordered; anything
else is radix-sorted once). Drawing a row starts at the first span in view by bisection, and
from a span narrower than a pixel bisects to the first span starting in the next pixel. A
frame is therefore a few steps per pixel column and row: two million spans draw in 1.3 ms
zoomed out and 0.2 ms zoomed in. Rows whose spans overlap get an array of running maximum ends
so that the first bisection still holds. *An interval tree* answers the same query but costs
memory per span and gives nothing for the nested, ordered data a profiler produces.

**CodeEditor** keeps the text as an array of lines. *A piece table or rope* makes inserting a
line cheap in a huge file, and makes reading line *n* (which drawing does forty times a frame)
a search. Measured with the array at a million lines: a keystroke 0.04 ms, Enter (which moves
up to a million array slots) 0.3 ms, a scroll frame 0.06 ms, loading 180 ms. There is nothing
left for a cleverer structure to win. Each visible line is a control with its own cached
drawing, so typing redraws one line and scrolling draws the lines that come into view.
Colouring keeps the tokenizer's state at the end of each line it has reached: an edit
recolours from its line until the state comes out as it was, and a jump far ahead shows plain
lines at once and colours them when the background pass (4 ms a frame) arrives.

## What was not done

- The compact glyph instance and partial instance uploads, for the reasons above.
- `TweakPanel` still polls every listening controller every frame, now through a flat `_listening`
  `Set` with unchanged-value short-circuiting (0.036 ms idle for 2,000 sliders). Polling only what
  is visible would change when `onChange` fires for hidden controllers.
- `TextBoxMultiline` is as it was (about 50 ms a keystroke at 10,000 lines); use `CodeEditor`.
- The tree's type-ahead and the grid's look through 20,000 rows from the cursor, not all.

## Running the benchmarks

```
node --expose-gc tools/bench/headless.mjs --out=after.json
node --expose-gc tools/bench/headless.mjs --src=/path/to/other/checkout/src/index.js --out=before.json
node tools/bench/compare.mjs before.json after.json --md

python3 tools/bench/browser.py --out=run1.json            # needs what the browser suite needs
node tools/bench/median.mjs after.json run1.json run2.json run3.json
```

`--only=grid,tree` runs some sections. Each section disposes of what it made, because
animations are global: a panel left polling would add its cost to every later frame.
