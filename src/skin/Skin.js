import { Color, Colors, Font } from '../core/types.js';

const rgb = (r, g, b, a = 255) => new Color(r, g, b, a);

const makeColours = () => ({
	window: { titleActive: Colors.Black, titleInactive: Colors.Black },
	label: { default: Colors.Black, bright: Colors.Black, dark: Colors.Black, highlight: Colors.Black },
	tree: { lines: Colors.Black, normal: Colors.Black, hover: Colors.Black, selected: Colors.Black },
	properties: {
		lineNormal: Colors.Black, lineSelected: Colors.Black, lineHover: Colors.Black,
		columnNormal: Colors.Black, columnSelected: Colors.Black, columnHover: Colors.Black,
		labelNormal: Colors.Black, labelSelected: Colors.Black, labelHover: Colors.Black,
		border: Colors.Black, title: Colors.Black,
	},
	button: { normal: Colors.Black, hover: Colors.Black, down: Colors.Black, disabled: Colors.Black },
	tab: {
		active: { normal: Colors.Black, hover: Colors.Black, down: Colors.Black, disabled: Colors.Black },
		inactive: { normal: Colors.Black, hover: Colors.Black, down: Colors.Black, disabled: Colors.Black },
	},
	category: {
		header: Colors.Black, headerClosed: Colors.Black,
		line: { text: Colors.Black, textHover: Colors.Black, textSelected: Colors.Black, button: Colors.Black, buttonHover: Colors.Black, buttonSelected: Colors.Black },
		lineAlt: { text: Colors.Black, textHover: Colors.Black, textSelected: Colors.Black, button: Colors.Black, buttonHover: Colors.Black, buttonSelected: Colors.Black },
	},
	modalBackground: rgb(25, 25, 25, 150),
	tooltipText: Colors.Black,

	// Colours for the controls GWEN did not have. Skins override what they need.
	/** Selection, value fills, switches that are on. */
	accent: rgb(51, 153, 255),
	/** Text drawn on the accent colour. */
	accentText: Colors.White,
	/** Surfaces of the shape-drawn controls (knob face, switch knob, column header). */
	surface: rgb(240, 240, 240),
	surfaceHover: rgb(250, 250, 250),
	surfaceDown: rgb(214, 214, 214),
	border: rgb(130, 130, 130),
	/** Unfilled part of tracks: switch off, slider bar, knob ring. */
	track: rgb(200, 200, 200),
	/** Text that is less important (placeholders, units, secondary columns). */
	textDim: rgb(120, 120, 120),
	shadow: rgb(0, 0, 0, 60),
	selectionText: Colors.White,
	graph: {
		background: rgb(255, 255, 255),
		grid: rgb(0, 0, 0, 25),
		axis: rgb(0, 0, 0, 90),
		text: rgb(90, 90, 90),
		series: [rgb(51, 153, 255), rgb(240, 110, 50), rgb(70, 180, 90), rgb(200, 70, 160), rgb(230, 190, 40), rgb(110, 110, 230)],
	},
	toast: { background: rgb(50, 50, 55, 235), text: Colors.White, info: rgb(51, 153, 255), success: rgb(70, 180, 90), warning: rgb(240, 170, 40), error: rgb(230, 70, 60) },
	console: { info: rgb(40, 40, 40), warn: rgb(170, 110, 0), error: rgb(200, 40, 30), debug: rgb(120, 120, 120) },
});

/** Leaf values of `colors` are Colors (or arrays of them); everything else is a group. */
const isGroup = v => v && typeof v === 'object' && !(v instanceof Color) && !Array.isArray(v);

function mergeColours(target, source) {
	for (const [key, value] of Object.entries(source ?? {})) {
		if (isGroup(value) && !('r' in value)) {
			if (!isGroup(target[key])) target[key] = {};
			mergeColours(target[key], value);
		} else if (Array.isArray(value) && (Array.isArray(value[0]) || typeof value[0] === 'string' || value[0] instanceof Color || isGroup(value[0]))) {
			target[key] = value.map(v => Color.from(v));
		} else {
			target[key] = Color.from(value, target[key] ?? Colors.Black);
		}
	}
}

function exportColours(source) {
	const out = {};
	for (const [key, value] of Object.entries(source)) {
		if (value instanceof Color) out[key] = value.toHex();
		else if (Array.isArray(value)) out[key] = value.map(c => c.toHex());
		else if (isGroup(value)) out[key] = exportColours(value);
	}
	return out;
}

/**
 * A skin decides how every control looks (Gwen::Skin::Base). Controls call the
 * draw* methods from their render(); the skin talks to the renderer.
 *
 * The base class implements the pieces that are identical across skins, and
 * shape-drawn defaults for the controls GWEN did not have, coloured from
 * `colors`; concrete skins override the per-control methods.
 *
 * Themes are data: applyTheme() takes a plain (JSON) object
 * `{ font: { face, size }, metrics: {...}, palette: {...}, colors: {...} }`
 * whose colours may be "#rrggbb[aa]", "rgba(...)", [r, g, b, a] or Colors, and
 * theme() returns the current one in that form. Canvases using the skin notice
 * the change and redraw by themselves.
 */
export class Skin {
	/** @param {import('../render/Renderer.js').Renderer} renderer */
	constructor(renderer) {
		this.renderer = renderer;
		this.defaultFont = new Font('Ubuntu', 10);
		/** The font family of monoFont. */
		this.monoFace = 'ui-monospace, "SF Mono", "Cascadia Mono", Menlo, Consolas, "DejaVu Sans Mono", "Liberation Mono", monospace';
		this._monoFont = null;
		this._headingFont = null;
		this.colors = makeColours();
		/** Skin-specific named colours that `colors` is derived from (see FlatSkin). */
		this.palette = {};
		/** Skin-specific sizes, e.g. corner radii. */
		this.metrics = {};
		/** Bumped by every change of appearance; canvases watch it. */
		this.revision = 0;
	}

	/**
	 * A fixed-pitch font the size of the default one, for code and data (CodeEditor, BufferView).
	 * Set `monoFace` for another family.
	 */
	get monoFont() {
		const size = this.defaultFont.size, face = this.monoFace;
		if (!this._monoFont || this._monoFont.size !== size || this._monoFont.facename !== face) this._monoFont = new Font(face, size);
		return this._monoFont;
	}

	/**
	 * Heading/title variant of `defaultFont` with OpenSlug optical weight enabled (`ShaderFlags.Weight`).
	 */
	get headingFont() {
		const d = this.defaultFont;
		if (!this._headingFont || this._headingFont.size !== d.size || this._headingFont.facename !== d.facename || this._headingFont.bold !== d.bold) {
			this._headingFont = new Font(d.facename, d.size, d.bold, true);
		}
		return this._headingFont;
	}

	setDefaultFont(facename, size = 10) {
		this.defaultFont.facename = facename;
		this.defaultFont.size = size;
		this.revision++;
	}

	/**
	 * Applies a theme (see class comment). Partial themes are fine: only what is
	 * given changes.
	 */
	applyTheme(theme) {
		if (!theme) return this;
		if (theme.font) this.setDefaultFont(theme.font.face ?? this.defaultFont.facename, theme.font.size ?? this.defaultFont.size);
		if (theme.metrics) Object.assign(this.metrics, theme.metrics);
		if (theme.palette) {
			mergeColours(this.palette, theme.palette);
			this.derivePalette();
		}
		if (theme.colors) mergeColours(this.colors, theme.colors);
		if (theme.name) this.themeName = theme.name;
		this.revision++;
		return this;
	}

	/** The current look as a JSON-serialisable theme. */
	theme() {
		return {
			name: this.themeName ?? '',
			font: { face: this.defaultFont.facename, size: this.defaultFont.size },
			metrics: { ...this.metrics },
			palette: exportColours(this.palette),
			colors: exportColours(this.colors),
		};
	}

	/** Recomputes `colors` from `palette`; skins with a palette override this. */
	derivePalette() {}

	// --- per-control drawing; overridden by concrete skins ------------------------------------

	drawGenericPanel(_c) {}
	drawButton(_c, _depressed, _hovered, _disabled) {}
	drawTabButton(_c, _active, _dir) {}
	drawTabControl(_c) {}
	drawTabTitleBar(_c) {}
	drawMenuItem(_c, _submenuOpen, _checked) {}
	drawMenuStrip(_c) {}
	drawMenu(_c, _paddingDisabled) {}
	drawMenuRightArrow(_c) {}
	drawRadioButton(_c, _selected, _depressed) {}
	drawCheckBox(_c, _selected, _depressed) {}
	drawGroupBox(_c, _textStart, _textHeight, _textWidth) {}
	drawTextBox(_c) {}
	drawWindow(_c, _topHeight, _inFocus) {}
	drawWindowCloseButton(_c, _depressed, _hovered, _disabled) {}
	drawWindowMaximizeButton(_c, _depressed, _hovered, _disabled, _maximized) {}
	drawWindowMinimizeButton(_c, _depressed, _hovered, _disabled) {}
	drawStatusBar(_c) {}
	drawShadow(_c) {}
	drawScrollBarBar(_c, _depressed, _hovered, _horizontal) {}
	drawScrollBar(_c, _horizontal, _depressed) {}
	drawScrollButton(_c, _direction, _depressed, _hovered, _disabled) {}
	drawProgressBar(_c, _horizontal, _progress) {}
	drawListBox(_c) {}
	drawListBoxLine(_c, _selected, _even) {}
	drawSlider(_c, _horizontal, _numNotches, _barSize) {}
	drawSlideButton(_c, _depressed, _horizontal) {}
	drawComboBox(_c, _down, _menuOpen) {}
	drawComboDownArrow(_c, _hovered, _down, _open, _disabled) {}
	drawToolTip(_c) {}
	drawNumericUpDownButton(_c, _depressed, _up) {}
	drawTreeButton(_c, _open) {}
	drawTreeControl(_c) {}
	drawMenuDivider(_c) {}
	drawCategoryHolder(_c) {}
	drawCategoryInner(_c, _collapsed) {}

	// --- shared implementations ----------------------------------------------------------------

	drawHighlight(control) {
		const r = this.renderer, b = control.renderBounds;
		r.setDrawColor(HIGHLIGHT);
		r.drawFilledRect(b.x, b.y, b.w, b.h);
	}

	drawKeyboardHighlight(_control, x, y, w, h, offset) {
		const r = this.renderer;
		r.setDrawColor(Colors.Black);
		r.drawDottedRect(x + offset, y + offset, w - offset * 2, h - offset * 2);
	}

	/** Fills a rectangle with a checkerboard, the backdrop of translucent colours. */
	drawChecker(x, y, w, h, cell = 4) {
		const r = this.renderer;
		r.setDrawColor(Colors.White);
		r.drawFilledRect(x, y, w, h);
		r.setDrawColor(CHECKER);
		for (let j = 0, row = 0; j < h; j += cell, row++) {
			for (let i = row & 1 ? cell : 0; i < w; i += cell * 2) r.drawFilledRect(x + i, y + j, Math.min(cell, w - i), Math.min(cell, h - j));
		}
	}

	drawColorDisplay(control, color) {
		const r = this.renderer, b = control.renderBounds;
		if (color.a !== 255) this.drawChecker(b.x, b.y, b.w, b.h, Math.max(3, Math.trunc(Math.min(b.w, b.h) / 4)));
		r.setDrawColor(color);
		r.drawFilledRect(b.x, b.y, b.w, b.h);
		r.setDrawColor(Colors.Black);
		r.drawLinedRect(b.x, b.y, b.w, b.h);
	}

	drawModalControl(control) {
		if (!control.shouldDrawBackground) return;
		const r = this.renderer, b = control.renderBounds;
		r.setDrawColor(this.colors.modalBackground);
		r.drawFilledRect(b.x, b.y, b.w, b.h);
	}

	drawTreeNode(_control, open, _selected, labelHeight, _labelWidth, halfWay, lastBranch, isRoot) {
		const r = this.renderer;
		r.setDrawColor(this.colors.tree.lines);
		if (!isRoot) r.drawFilledRect(8, halfWay, 16 - 9, 1);
		if (!open) return;
		r.drawFilledRect(14 + 7, labelHeight + 1, 1, lastBranch + halfWay - labelHeight);
	}

	drawPropertyTreeNode(control, borderLeft, borderTop) {
		const r = this.renderer, b = control.renderBounds;
		r.setDrawColor(this.colors.properties.border);
		r.drawFilledRect(b.x, b.y, borderLeft, b.h);
		r.drawFilledRect(b.x + borderLeft, b.y, b.w - borderLeft, borderTop);
	}

	drawPropertyRow(control, width, beingEdited, hovered) {
		const r = this.renderer, b = control.renderBounds, p = this.colors.properties;
		r.setDrawColor(beingEdited ? p.columnSelected : hovered ? p.columnHover : p.columnNormal);
		r.drawFilledRect(0, b.y, width, b.h);
		r.setDrawColor(beingEdited ? p.lineSelected : hovered ? p.lineHover : p.lineNormal);
		r.drawFilledRect(width, b.y, 1, b.h);
		r.drawFilledRect(b.x, b.y + b.h - 1, b.w, 1);
	}

	// --- controls GWEN did not have: shape-drawn defaults --------------------------------------

	/**
	 * Draws a toggle switch: a pill-shaped track and a round knob.
	 * @param t knob position, 0 (off) to 1 (on); animated by the control
	 */
	drawToggleSwitch(c, t, hovered, disabled) {
		const r = this.renderer, k = this.colors;
		const h = Math.min(c.height, 18), w = Math.min(c.width, Math.round(h * 1.8));
		const y = Math.round((c.height - h) / 2), rad = h / 2;
		const track = k.track.lerp(k.accent, t);
		r.pushOpacity(disabled ? 0.45 : 1);
		r.drawRoundedRect(0, y, w, h, rad, track, track.lerp(Colors.Black, 0.15), 1);
		const knob = h - 4, kx = 2 + (w - knob - 4) * t;
		r.drawShadow(kx, y + 2.5, knob, knob, knob / 2, 1.5, k.shadow);
		r.drawCircle(kx + knob / 2, y + h / 2, knob / 2, hovered ? k.surfaceHover : k.surface);
		r.popOpacity();
	}

	/**
	 * Draws a rotary knob. The value arc runs clockwise over 270°, from
	 * bottom-left to bottom-right.
	 * @param fraction value position, 0 to 1
	 */
	drawKnob(c, fraction, hovered, depressed, disabled) {
		const r = this.renderer, k = this.colors;
		const size = Math.min(c.width, c.height), cx = c.width / 2, cy = c.height / 2;
		const ring = Math.max(2, size * 0.09), radius = size / 2 - ring / 2 - 1;
		const a0 = Math.PI * 0.75, a1 = Math.PI * 2.25, a = a0 + (a1 - a0) * fraction;
		r.pushOpacity(disabled ? 0.45 : 1);
		r.drawArc(cx, cy, radius, a0, a1, ring, k.track);
		if (fraction > 0) r.drawArc(cx, cy, radius, a0, a, ring, k.accent);
		const face = radius - ring * 1.2;
		r.drawShadow(cx - face, cy - face + 1, face * 2, face * 2, face, 2, k.shadow);
		r.drawCircle(cx, cy, face, depressed ? k.surfaceDown : hovered ? k.surfaceHover : k.surface, k.border, 1);
		r.drawLine(cx + Math.cos(a) * face * 0.25, cy + Math.sin(a) * face * 0.25, cx + Math.cos(a) * face * 0.8, cy + Math.sin(a) * face * 0.8, Math.max(1.5, size * 0.05), k.label.default);
		r.popOpacity();
	}

	/**
	 * Draws a value bar: the slider of tweak panels (dat.gui / lil-gui), a
	 * field whose background fills up to the value.
	 */
	drawValueBar(c, fraction, hovered, focused, disabled) {
		const r = this.renderer, k = this.colors, w = c.width, h = c.height;
		r.pushOpacity(disabled ? 0.45 : 1);
		r.drawRoundedRect(0, 0, w, h, 3, hovered || focused ? k.surfaceHover : k.surface);
		// The fill is the same shape cut at the value, and the outline goes on top: an inset
		// shape would round differently from the border at fractional scales and cover it.
		const fw = Math.max(0, Math.min(1, fraction)) * w;
		if (fw > 0) {
			r.pushClip();
			r.clipTo(0, 0, fw, h);
			r.drawRoundedRect(0, 0, w, h, 3, k.accent.withAlpha(Math.round(k.accent.a * 0.55)));
			r.popClip();
		}
		r.drawRoundedRect(0, 0, w, h, 3, null, focused ? k.accent : k.border, 1);
		r.popOpacity();
	}

	/**
	 * Draws a column header of a data grid.
	 * @param sort 1 ascending, -1 descending, 0 not sorted on this column
	 */
	drawColumnHeader(c, hovered, depressed, sort) {
		const r = this.renderer, k = this.colors, w = c.width, h = c.height;
		const top = depressed ? k.surfaceDown : hovered ? k.surfaceHover : k.surface;
		const bottom = top.lerp(k.surfaceDown, 0.5);
		r.drawGradientRect(0, 0, w, h, top, top, bottom, bottom);
		r.setDrawColor(k.border.withAlpha(110));
		r.drawFilledRect(w - 1, 3, 1, h - 6);
		r.drawFilledRect(0, h - 1, w, 1);
		if (sort) this.drawChevron(w - 12, h / 2, 7, sort > 0 ? 'up' : 'down', k.textDim);
	}

	/** Draws one day cell of a calendar. */
	drawCalendarDay(c, selected, today, inMonth, hovered) {
		const r = this.renderer, k = this.colors, w = c.width, h = c.height;
		const s = Math.min(w, h) - 2, x = (w - s) / 2, y = (h - s) / 2;
		if (selected) r.drawRoundedRect(x, y, s, s, s / 2, k.accent);
		else if (hovered) r.drawRoundedRect(x, y, s, s, s / 2, k.accent.withAlpha(50));
		if (today && !selected) r.drawRoundedRect(x, y, s, s, s / 2, null, inMonth ? k.accent : k.textDim, 1);
	}

	/**
	 * Draws the panel of a toast notification.
	 * @param kind 'info' | 'success' | 'warning' | 'error'
	 */
	drawToast(c, kind) {
		const r = this.renderer, t = this.colors.toast, w = c.width, h = c.height;
		r.drawShadow(0, 2, w, h, 6, 8, this.colors.shadow);
		r.drawRoundedRect(0, 0, w, h, 6, t.background);
		r.pushClip();
		r.clipTo(0, 0, 4, h);
		r.drawRoundedRect(0, 0, 12, h, 6, t[kind] ?? t.info);
		r.popClip();
	}

	/** Background and grid of a plot, histogram or curve editor; `grid` is [xLines, yLines] in 0..1. */
	drawGraph(c, gridX = [], gridY = []) {
		const r = this.renderer, g = this.colors.graph, w = c.width, h = c.height;
		r.setDrawColor(g.background);
		r.drawFilledRect(0, 0, w, h);
		r.setDrawColor(g.grid);
		for (const x of gridX) r.drawFilledRect(Math.round(x * (w - 1)), 0, 1, h);
		for (const y of gridY) r.drawFilledRect(0, Math.round(y * (h - 1)), w, 1);
		r.setDrawColor(this.colors.border);
		r.drawLinedRect(0, 0, w, h);
	}

	/** Small round handle used by curve and gradient editors. */
	drawHandle(x, y, size, color, selected, hovered) {
		const r = this.renderer, k = this.colors;
		r.drawCircle(x, y, size / 2 + 1, selected ? k.accent : hovered ? k.label.default : k.border);
		r.drawCircle(x, y, size / 2 - 0.5, color ?? k.surface);
	}

	/** Outline drawn around the control under the cursor by the inspector. */
	drawInspectorHighlight(x, y, w, h, picked) {
		const r = this.renderer, a = this.colors.accent;
		r.setDrawColor(a.withAlpha(picked ? 50 : 30));
		r.drawFilledRect(x, y, w, h);
		r.setDrawColor(a.withAlpha(220));
		r.drawLinedRect(x, y, w, h);
	}

	// --- symbols -------------------------------------------------------------------------------

	/** Anti-aliased chevron centred on (x, y). dir: 'up' | 'down' | 'left' | 'right'. */
	drawChevron(x, y, size, dir, color, width = 1.5) {
		const r = this.renderer, s = size / 2, q = size / 4;
		const pts = {
			down: [x - s, y - q, x, y + q, x + s, y - q],
			up: [x - s, y + q, x, y - q, x + s, y + q],
			right: [x - q, y - s, x + q, y, x - q, y + s],
			left: [x + q, y - s, x - q, y, x + q, y + s],
		}[dir];
		r.drawPolyline(pts, width, color);
	}

	/** × symbol centred on (x, y). */
	drawCross(x, y, size, color, width = 1.5) {
		const r = this.renderer, s = size / 2;
		r.drawLine(x - s, y - s, x + s, y + s, width, color);
		r.drawLine(x - s, y + s, x + s, y - s, width, color);
	}

	/** Magnifying glass centred on (x, y). */
	drawSearchIcon(x, y, size, color, width = 1.5) {
		const r = this.renderer, rad = size * 0.32;
		const cx = x - size * 0.1, cy = y - size * 0.1;
		r.drawCircle(cx, cy, rad, null, color, width);
		r.drawLine(cx + rad * 0.7, cy + rad * 0.7, x + size / 2, y + size / 2, width, color);
	}

	/** Check mark fitted in the square at (x, y). */
	drawCheckMark(x, y, size, color, width = 2) {
		this.renderer.drawPolyline([x + size * 0.18, y + size * 0.52, x + size * 0.42, y + size * 0.76, x + size * 0.84, y + size * 0.26], width, color);
	}

	// --- symbols built from rectangles (used by SimpleSkin) -------------------------------------

	drawArrowDown(x, y, w, h) {
		const r = this.renderer, sx = w / 5, sy = h / 5;
		r.drawFilledRect(x, y + sy, sx, sy);
		r.drawFilledRect(x + sx, y + sy, sx, sy * 2);
		r.drawFilledRect(x + sx * 2, y + sy, sx, sy * 3);
		r.drawFilledRect(x + sx * 3, y + sy, sx, sy * 2);
		r.drawFilledRect(x + sx * 4, y + sy, sx, sy);
	}

	drawArrowUp(x, y, w, h) {
		const r = this.renderer, sx = w / 5, sy = h / 5;
		r.drawFilledRect(x, y + sy * 3, sx, sy);
		r.drawFilledRect(x + sx, y + sy * 2, sx, sy * 2);
		r.drawFilledRect(x + sx * 2, y + sy, sx, sy * 3);
		r.drawFilledRect(x + sx * 3, y + sy * 2, sx, sy * 2);
		r.drawFilledRect(x + sx * 4, y + sy * 3, sx, sy);
	}

	drawArrowLeft(x, y, w, h) {
		const r = this.renderer, sx = w / 5, sy = h / 5;
		r.drawFilledRect(x + sx * 3, y, sx, sy);
		r.drawFilledRect(x + sx * 2, y + sy, sx * 2, sy);
		r.drawFilledRect(x + sx, y + sy * 2, sx * 3, sy);
		r.drawFilledRect(x + sx * 2, y + sy * 3, sx * 2, sy);
		r.drawFilledRect(x + sx * 3, y + sy * 4, sx, sy);
	}

	drawArrowRight(x, y, w, h) {
		const r = this.renderer, sx = w / 5, sy = h / 5;
		r.drawFilledRect(x + sx, y, sx, sy);
		r.drawFilledRect(x + sx, y + sy, sx * 2, sy);
		r.drawFilledRect(x + sx, y + sy * 2, sx * 3, sy);
		r.drawFilledRect(x + sx, y + sy * 3, sx * 2, sy);
		r.drawFilledRect(x + sx, y + sy * 4, sx, sy);
	}

	drawCheck(x, y, w, h) {
		const r = this.renderer, sx = w / 5, sy = h / 5;
		r.drawFilledRect(x, y + sy * 3, sx * 2, sy * 2);
		r.drawFilledRect(x + sx, y + sy * 4, sx * 2, sy * 2);
		r.drawFilledRect(x + sx * 2, y + sy * 3, sx * 2, sy * 2);
		r.drawFilledRect(x + sx * 3, y + sy, sx * 2, sy * 2);
		r.drawFilledRect(x + sx * 4, y, sx * 2, sy * 2);
	}
}

const HIGHLIGHT = new Color(255, 100, 255, 255);
const CHECKER = new Color(200, 200, 200, 255);
