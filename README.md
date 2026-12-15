# GWEN for WebGPU

Garry Newman's GWEN GUI toolkit, rewritten from scratch as object-oriented
ES-module JavaScript with a batched WebGPU renderer powered by
[OpenSlug](https://github.com/Nowayz/OpenSlug) for GPU vector font glyphs and
shapes, and extended into a toolkit for real-time graphics tools: virtualised
grids, trees and logs, a tweak panel, graph and curve editors, a GPU texture
viewer, themes, and an overlay that draws into a three.js frame. No build step.

## Screenshots

| Dark tweak panel | Light data grid |
| --- | --- |
| ![Lighting controls and a live frame-time plot](docs/screenshots/dark-tweak-panel.png) | ![Virtualized data grid filtered to shader assets](docs/screenshots/light-data-grid.png) |
| **Dark input controls** | **Light curve and gradient editors** |
| ![Toggle switches, spin boxes, knobs, and a search field](docs/screenshots/dark-inputs.png) | ![Editable curve points and color gradient stops](docs/screenshots/light-curves-gradients.png) |

| **Code editor** with WGSL colours and diagnostics | **Timeline** of 67,000 spans |
| ![A shader in the code editor, with line numbers and an error underlined](docs/screenshots/dark-code-editor.png) | ![Spans of three tracks on a time axis](docs/screenshots/dark-timeline.png) |
| **Tree grid** of a frame profile | **Buffer view**: a vertex buffer as fields and as hex |
| ![A tree of frames, passes and draws with sortable columns](docs/screenshots/dark-tree-grid.png) | ![The same bytes as a table of positions and normals, and as a hex dump](docs/screenshots/light-buffer-view.png) |

| **Textured tree view** with the original GWEN skin | **The same sheet in grayscale** |
| ![Virtualized tree with expandable groups in the textured GWEN skin](docs/screenshots/textured-tree-view.png) | ![A tweak panel in the GWEN skin drawn in grays: inset text boxes, value bars, a plot](docs/screenshots/gray-tweak-panel.png) |

These are pages of the controls demo rendered directly through WebGPU with OpenSlug
vector font glyphs and vector shapes.

## Quick start

```js
import { WebGPURenderer, FlatSkin, Canvas, DomHost, Button, Pos } from 'gwen-webgpu';

const element = document.querySelector('canvas');
const renderer = await WebGPURenderer.create(element);
const canvas = new Canvas(new FlatSkin(renderer, 'dark'));   // or await TexturedSkin.load(renderer, 'assets/DefaultSkin.png')
new DomHost(element, canvas);                                 // sizing, input, clipboard, frame loop

new Button(canvas).set({ text: 'Hello', dock: Pos.Top }).onPress.add(() => console.log('pressed'));
```

Run the demos by serving this folder (`npm install` first, for `openslug` and `three`, then
`python3 -m http.server`) and opening the [controls demo](demo/index.html) (every control, with
skin and theme switching), the [gallery](demo/gallery.html) (the newer controls on one page that
wraps to the window; add `?skin=light`) or the [three.js overlay demo](demo/three.html).

## Over a three.js scene

![GWEN overlay with scene controls, a live texture preview, and a console over a three.js scene](docs/screenshots/three-overlay.png)

```js
const renderer = new THREE.WebGPURenderer();
await renderer.init();
const gui = await ThreeOverlay.create(renderer, { skin: r => new FlatSkin(r, 'dark') });

const panel = new TweakPanel(gui.canvas, { title: 'Lighting' });
panel.add(params, 'exposure', 0, 4);                 // slider + number field
panel.addColor(material, 'color');                   // three.js Colors, '#rrggbb[aa]', {r,g,b,a}, arrays
panel.add(light, 'position', -10, 10, 0.1);          // vectors
panel.addPlot('GPU ms', () => timer.get('shadows'));  // live graph

const view = new TextureView(gui.canvas);            // any render target, depth or float texture, live
view.texture = renderer.backend.get(target.texture).texture;

renderer.setAnimationLoop(() => {
	renderer.render(scene, camera);
	gui.render();                                     // same GPUDevice, same canvas, after three
});
```

The GUI shares three's device and draws into its current canvas texture: no
second canvas, no copies, and GPU textures can be shown directly. Input the
GUI does not use (the pointer over the scene, keys while no control has the
keyboard) still reaches OrbitControls and the like on the same element. The
library itself never imports three.js.

## What is in it

| Area | Classes |
| --- | --- |
| GWEN controls | `Label`, `Button`, `CheckBox`, `RadioButton`, `TextBox` (+ numeric, multi-line, password), `NumericUpDown`, `ComboBox`, `ListBox`, `Menu`/`MenuStrip`, `WindowControl`, `TabControl`, `DockBase`, `ScrollControl`, `TreeControl`, `Properties`/`PropertyTree`, sliders, colour pickers, `ProgressBar`, `GroupBox`, `PageControl`, splitters, `StatusBar`, `RichLabel`, `CollapsibleList`, file/folder pickers, layout helpers (`LayoutFlow` wraps rows like a paragraph) |
| Data | `DataGrid` (headers, sorting, filtering, column resizing, multi-selection; rows, or a model for data that is not objects), `TreeGrid` (a tree with columns), `VirtualList`, `VariableList` (rows of different heights), `TreeView`, `Console`, `DropDown` (a filterable list for many options), `CommandPalette` — all virtualised: a hundred million rows cost what the visible ones cost (see "Large data") |
| Code and bytes | `CodeEditor` (line numbers, syntax colours for WGSL, GLSL, JavaScript and C or your own tokenizer, diagnostics, undo), `BufferView` (a buffer as a hex dump or as a table of typed fields), `Timeline` (spans in tracks: flame charts, GPU passes) |
| Input | `ToggleSwitch`, `SpinBox` (drag to scrub, type `2*pi`), `Knob`, `SearchBox`, `SplitButton`, `DatePicker`, `Calendar`, `ColorEditor` (with alpha) |
| Feedback | `Toast`, `MessageBox`, `Dialogs.alert / confirm / prompt / choose` (promises) |
| Graphics tools | `TweakPanel` (lil-gui style), `Plot`, `Histogram`, `CurveEditor`, `GradientEditor`, `TextureView`, `GpuTimer` |
| Skins | `FlatSkin` (shape-drawn, `FlatThemes.light` / `.dark` / `.studioLight`, themes as JSON), `TexturedSkin` (GWEN sheets, also 2× sheets, and any sheet in grayscale), `SimpleSkin` |
| Integration | `DomHost` (with `passThrough` for overlays), `ThreeOverlay`, `WebGPURenderer` (shared devices, `output` targets, device-loss recovery) |
| Development | `Inspector` (Ctrl+Shift+I), `build()` (declarative UI), `Layout.save / restore`, `ControlFactory`, `DesignerFormat`, TypeScript declarations in `types/` |

## How the API maps from C++

- State is properties, behaviour is methods: `SetPos/Width()/Dock(Pos::Top)/SetHidden` become
  `setPos()`, `.width`, `.dock = Pos.Top`, `.hidden`. `set({...})` assigns several at once.
- `Gwen::Event::Caller` is `Event`: `button.onPress.add(fn, owner?, data?)`; listeners receive
  `(control, info)`. Subscriptions owned by a control are removed when it is disposed.
- Where C++ distinguished a virtual `OnPress()` from an `onPress` event only by case, the
  method lost the prefix: `press()`, `rightPress()`, `TabControl.loseTab()`.
- `gwen_cast<T>` is `instanceof`. `delete control` is `control.dispose()`; `DelayedDelete` is unchanged.
- Margins and paddings accept `[left, top, right, bottom]`.
- `DockBase.GetLeft()` etc. are `leftDock`, `rightDock`, `topDock`, `bottomDock`.
- `ListBox` rows are lightweight `ListBoxRow` items rather than controls (the list is virtual);
  `getText`, `setCellText`, `setCellContents`, `setSelected` and `listBox.table` work as before,
  and `listBox.controlForRow(row)` returns the control drawing a visible row.
- `TreeControl` stays a control per node, because `PropertyTree` and custom node contents need
  that; for large hierarchies use the new virtual `TreeView`.

## Rendering

All typography and applicable vector geometry render exclusively through
[OpenSlug](https://github.com/Nowayz/OpenSlug) (`OpenSlugRenderer`): font glyphs,
rounded rectangles and borders, circles and rings, lines, polylines (chevrons,
checkmarks, plots, curve editors), circular arcs, flat filled rectangles, and
1D linear gradients are evaluated directly from GPU quadratic Bézier curve/band
textures and direct-stroke ribbons (`SLUG_STROKE`) — resolution-independent at
any UI scale or display pixel ratio, with zero Canvas2D glyph rasterisation and
no DOM text overlay.

Non-applicable raster operations — bitmap sprites and images (`drawTexturedRect`,
`TexturedSkin`, `ImagePanel`), cached offscreen control textures (`drawCache`),
soft multi-pixel blurred drop shadows (`drawShadow`), 4-corner bilinear gradients
(the HSV saturation/value box), and GPU texture previews (`drawTextureView`) —
share a minimal instanced quad pipeline interleaved in painter's order with
OpenSlug batches.

- **Spatial batching & compositing.** At frame end `WebGPURenderer` schedules
  each pass into minimal painter's-order-preserving depth layers by tight
  device-pixel bounds and coalesces non-overlapping primitives with matching
  `(pipeline, texture/font, scissor)` keys across controls into shared OpenSlug
  `TransientGeometryPool` draws and repacked quad draws (with a unified
  `ShaderFlags.Linear` pipeline for all `SHAPE_ATLAS` vector shapes and solid
  fills), reducing complex dashboards from ~200 draw calls to ~2–14 while
  preserving exact pixel order and minimal tight-bbox `OpenSlugBackdrop` copies
  when `slugWeight = 'auto'`.
- **Replay.** A control whose subtree has not changed since the last frame
  has both its quad instances and OpenSlug vertices/indices copied from the
  previous frame instead of being generated again, also when it has moved by
  whole pixels under the same clip: a scrolled list is a copy of what was there
  plus the rows that came into view. Over a live 3D scene the GUI is redrawn
  every frame, and most of it is a memory copy. Layout visits only what was
  invalidated and the path to it; an idle standalone GUI does no work at all.
- **Text.** `WebGPURenderer.create()` and `ThreeOverlay.create()` automatically
  load pre-compiled lossless `.osf` v1 OpenSlug default fonts from `assets/fonts/`
  (Ubuntu Medium/Bold at 12 px as the default interface font, IBM Plex Serif, JetBrains Mono
  NL; 648 KB total vs 2.72 MB as raw `.slug`). Additional `.osf`, `.slug`, `.ttf`,
  `.otf`, or `.ttc` fonts can be loaded at runtime via
  `renderer.loadFont(name, urlOrBuffer, { bold, fallback })`,
  `renderer.registerFont(...)`, or `renderer.addFallbackFont(...)`. Strings are
  shaped once in scale-independent em space with kerning and cached per face,
  and only the glyphs inside the clip rectangle are emitted by bisection, so a
  line of 20,000 characters costs what shows of it. Complex scripts (combining
  marks, RTL BiDi, Arabic joining) use OpenSlug's `layoutText` pipeline. Both
  OpenSlug adaptive 4×4 supersampling (`renderer.slugSupersample`,
  `ShaderFlags.Super`) and optical weight boost (`renderer.slugWeight`,
  `ShaderFlags.Weight`) are disabled (`false`) by default; setting
  `renderer.slugWeight = 'auto'` enables per-pixel backdrop-aware perceptual
  linear blending (`weightMode: 'backdrop'` via `OpenSlugBackdrop` and an
  overlap-safe layer scheduler) on linear-light `*-srgb` targets (falling back
  to single-pass `'adaptive'` when `COPY_SRC` is unavailable), and `true`
  forces uniform `sqrt(cov)`.
- **Opacity.** `control.opacity`, `fadeIn()` and `fadeOut()` apply to whole subtrees.
- **Sprites** of textured skins are sampled half a texel inside their slice,
  so fractional scales never bleed in neighbouring sprites.
- **Colour space.** `WebGPURenderer.create()` (and `ThreeOverlay.create()`)
  configure an `-srgb` swapchain view format (`bgra8unorm-srgb` /
  `rgba8unorm-srgb`, with `GPUTextureUsage.COPY_SRC` for backdrop snapshots)
  by default so OpenSlug coverage and antialiased shapes blend in physically
  linear light against dark, coloured, and 3D backgrounds.
  `renderer.colorSpace` is `'auto'` (linear for `*-srgb` targets), `'srgb'`
  (opts out of `-srgb` view formats) or `'linear'`, for sRGB, float and HDR
  targets.
- **Device loss.** A device the renderer created is replaced and every resource
  (including OpenSlug font and shape GPU textures) is rebuilt; for a shared
  device, call `setDevice()`.
- **Your textures.** `renderer.drawTextureView(gpuTexture, …, { channels, exposure, mip, layer, rangeMin, rangeMax, srgb, checker })`
  shows float, integer and depth formats, 3D slices and multisampled textures.

To draw over your own WebGPU frame without three.js:

```js
renderer.output = { view, texture, width, height, format, encoder, clearColor: null };
canvas.doThink();
canvas.renderCanvas();           // records into `encoder`; you submit (omit `texture` for single-pass fallback)
```

## Large data

A frame costs what is on screen and what changed, not what exists. Measured in
`tools/bench` (JavaScript in Node v25; frames in headless Edge on D3D12 WebGPU, median of three runs):

| | |
| --- | --- |
| `VirtualList`, 10,000,000,000 rows | scroll frame 0.03 ms; the last row can be reached |
| `DataGrid`, 1,000,000 rows | scroll frame 0.4 ms with drawing; sort by a number column 53 ms (browser) / 60 ms (Node), by text 191 ms (browser) / 397 ms (Node); a row added while sorted 0.06 ms; a filter runs 7 ms a frame and shows matches as it finds them |
| `DataGrid` with a model, 100,000,000 rows | opens in 1.3 ms, uses no memory per row |
| `DataGrid`, 1,000 columns | scroll frame 0.6–0.9 ms: only the columns in view are drawn |
| `TreeView`, 1,000,000 nodes | expand all 14 ms; open or close one group 1 ms |
| `Console`, lines of 20,000 characters | scroll frame 1.1 ms |
| `CodeEditor`, 1,000,000 lines | loads in 18 ms; a keystroke 0.02 ms, Enter 0.1 ms, scroll frame 0.03 ms |
| `Timeline`, 2,000,000 spans | 0.2 ms zoomed out, 0.05 ms zoomed in |
| `BufferView`, 256 MB | scroll frame 0.05 ms; the buffer is not copied |
| 10,000 controls in a scroll area | scroll frame 0.7 ms of JavaScript |

```js
// Data that is not an array of objects: a model. Rows are the integers 0..count-1.
grid.columns = [{ title: 'Time', key: 't' }, { title: 'Value', key: 'v' }];
grid.setModel({ count: samples.length / 2, value: (row, column) => samples[row * 2 + (column.key === 'v' ? 1 : 0)] });

// Rows of different heights, measured when they first show.
list.onMeasureRow = (index, width) => 8 + lineCount(messages[index], width) * 16;

// A shader with its compile errors.
editor.language = 'wgsl';
editor.text = source;
editor.markers = errors.map(e => ({ line: e.lineNum - 1, col: e.linePos - 1, message: e.message }));

// A flame chart from typed arrays.
timeline.addTrack('Main thread', { start, end, depth, name: i => names[id[i]] });
```

[`docs/design.md`](docs/design.md) has every measurement before and after, how each part
works, and the alternatives that were measured and turned down.

## Keyboard, mouse and touch

Tab / Shift+Tab (with `tabIndex`; focused controls scroll into view; modal
windows keep Tab inside), Escape closes menus, popups and modal windows, Alt
or F10 activates the menu bar and arrows walk it, accelerators such as
`F5`, `Alt+F` or `Ctrl+Shift+S`, Page Up/Down. Text fields have undo and redo,
word-wise movement and deletion with Ctrl, double-click for a word and
triple-click for the line. Wheels scroll in both directions (Shift turns a
vertical wheel sideways); at the end of its range the wheel passes on to the
outer scroll area. A finger drags scroll areas with momentum, a long press is a
right click, and tooltips wait half a second.

- **Shortcuts.** `control.addAccelerator('Ctrl + S', fn)`. A bare key works too
  (`'F'`, `'Shift + F'`, `'?'`) and fires whenever the key is not being typed
  into a text field or used by a list's type-ahead. A modal window keeps
  shortcuts, like Tab and the mouse, to itself.
- **Key repeat** in the browser is the system's own, at the user's rate and
  delay. Space, Return and Escape act once per press however long they are
  held, and a key released after the focus moved is not passed to the newly
  focused control. Other hosts leave `Input.generateKeyRepeat` on, or pass
  `canvas.inputKey(key, true, true)` for each repeat.
- **Disabled** means out of reach: `control.disabled = true` stops clicks,
  focus, typing and shortcuts for the control and everything inside it, and
  reading `disabled` reports whether the control or an ancestor is disabled.
  The wheel over a disabled control still scrolls the list around it.
- **Hidden** controls cost nothing: changes to a control that is hidden (or
  sits in a hidden tab or collapsed folder) neither lay out nor redraw the
  canvas until it shows, so a graph may be fed every frame wherever it is.
- **Scrolling** keeps its place in pixels when rows are added, a node is
  expanded or the control is resized. `scrollToBottom()` follows growing
  content until the user scrolls away.
- **Menus** open where they fit: context menus and drop-downs move up or open
  upwards near the bottom edge, submenus open to the left near the right edge.
- **Tooltips** cover a control and everything inside it, and work on controls
  that let the mouse through, such as labels.

## When there is not enough room

Nothing should end in half a letter or slide out of its panel. What a control
does instead depends on what it holds:

- **Rows of controls wrap.** `LayoutFlow` lays its children out in a row and
  starts a new one when the next child does not fit; it is as tall as its rows,
  so dock it to the top or bottom of what it belongs to. Per child:
  `flowStretch` (take the room left over), `flowBasis` (the width needed before
  stretching), `flowKeepWithNext` (a caption stays with its field) and
  `flowFullRow`. The tool bars of `TextureView` and `Console` are flows.

  ```js
  const bar = new LayoutFlow(panel);
  bar.dock = Pos.Top;
  const status = new Label(bar);
  status.flowStretch = true;          // the buttons after it wrap below when the panel is narrow
  status.ellipsis = true;
  ```
- **Text is shortened.** `label.ellipsis = true` ends text that does not fit in
  "…" (`label.truncated` tells when); `StatusBar` and the names in a
  `TweakPanel` do this, and a shortened name shows in full as a tooltip.
- **Pages scroll.** `scroll.fitWidth = true` gives scrolled content the width
  of the view, for content that wraps and scrolls one way (`demo/gallery.html`
  is a `LayoutFlow` in such a scroll area). Tab strips along the top or bottom
  scroll by two arrows when their tabs do not fit, toasts are never wider than
  the canvas, and a progress bar too small for its percentage shows none.
- `npm run test:clip` loads the demos and every page of the unit test at
  several window sizes, pixel ratios and interface scales, and reports any
  control or text that is cut off (`tools/clip_audit.js` can be loaded into
  your own page: `clipAudit(canvas, G)` returns what it finds).

## Themes

```js
const skin = new FlatSkin(renderer, 'dark');
skin.applyTheme({ palette: { accent: '#ff7a1a' }, metrics: { radius: 6 } });   // canvases follow at once
localStorage.theme = JSON.stringify(skin.theme());
```

The GWEN sheet can be drawn without its colour, with the shading and gradients it has:

```js
const skin = await TexturedSkin.load(renderer, 'assets/DefaultSkin.png', { grayscale: true });
```

The sheet marks selections, headers and highlights with colour, and a plain desaturation would
leave white text on grays as light as the blue and yellow were. So what was saturated comes out
darker in proportion (`emphasis`, 0.45 by default; 0 keeps every pixel exactly as bright as it
was). Everything that is nearly gray on the sheet, which is its shading, its bevels and its
inset shadows, is not touched by that and comes out at exactly its own brightness. Text colours
are then checked against the background each is written on and moved until they stand out from
it (a contrast of 4.5), so headers and list entries that were white on colour are dark on gray.
The skin's own colours are all grays; what stands for your data keeps its colour: plot lines,
colour swatches, the red of an error in the console.

The sheet is from 2011 and has no sprites for column headers, value bars and switches. Both
textured skins draw those from the sprites of their nearest relatives (a button, a text box
filled like a progress bar, a progress bar with a slider's handle), so they are shaded like
the controls around them.

Captions and status lines use `label.makeColorDim()`, the skin's secondary text
colour. (GWEN's `makeColorBright()` is still there; in the textured skin it is
white, meant for text on that skin's dark panels.)

## Development

- `npm test` – 144 headless tests (layout, input, text, Bidi caret placement, grayscale skin, sharp icon and pixel alignment, skin slice and padding checks, linear-sRGB blending helpers, OpenSlug font/shape caches, sorting/filter fast paths, Theme Studio presets/contrast/generator, every control family, the new features) against the null renderer.
- `npm run test:fuzz` – feeds the demo random clicks, drags, keys, touches and resizes headless and checks that nothing
  throws and that the canvas goes idle afterwards; a failure prints the seed that replays it.
- `npm run check` – type-checks the JavaScript through its JSDoc (`tsc --checkJs`); `npm run types` writes `types/`.
- `npm run test:browser` – drives the demos in headless Chrome/Edge through real WebGPU with real mouse and
  keyboard events (170 checks: interaction, replay correctness also while scrolling and dragging, spatial layer batching & painter's-order exactness, OpenSlug linear-sRGB & backdrop-aware blending, device-pixel text/line/border alignment, RTL carets, grayscale skin contrast, the large-data controls, Theme Studio, device loss,
  fractional pixel ratios, the three.js overlay) and compares screenshots with `test/screenshots/` (`--update` rewrites them).
- `npm run test:clip` – checks in headless Chrome/Edge that nothing is cut off (see "When there is not enough room").
- `npm run bench` – the headless benchmarks (`tools/bench/headless.mjs`); `python3 tools/bench/browser.py` measures frames
  through WebGPU, and `tools/bench/compare.mjs` puts two result files side by side. `docs/design.md` is written from them.
- `python3 tools/docs_shots.py` – copies the screenshot baselines to the gallery above, so that the browser suite keeps
  the README's pictures true. `python3 tools/three_shot.py` re-captures `docs/screenshots/three-overlay.png` from the
  three.js demo: the presented frame, scene and GUI, copied out of the GPU. `AGENTS.md` says which screenshots to refresh
  when, and how.

## Known limits

- No IME composition and no screen-reader support.
- `CodeEditor` has one caret, no word wrap and no folding; colouring is by line-based tokenizers, not a parser.
- Carets in right-to-left and joining scripts are worked out from the widths of pieces of the text, run by run (`src/render/Bidi.js`). What is left: where the direction changes, the caret stands after the character before it, and a selection across such a change is drawn as one rectangle between its ends; brackets are not paired when the direction is resolved; inside an Arabic ligature the caret goes by the widths of its letters.
- File dialogs are the browser's; "paths" are file names, with the `File` or handle in `info.data`.
- `WindowCanvas` is a floating `<canvas>` element, not an OS window.
