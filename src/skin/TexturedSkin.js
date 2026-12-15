import { Color, Colors, Margin, Pos, grayLevel } from '../core/types.js';
import { Skin } from './Skin.js';

/** Width of the GWEN sheet layout in layout units; sheets of other widths are scaled to it. */
const LAYOUT_SIZE = 512;

/**
 * Draws one slice of the sheet. Sampling is clamped to the slice (half a
 * texel inside it), so bilinear filtering at fractional scales never picks up
 * neighbouring sprites.
 */
function slice(r, texture, x, y, w, h, u0, v0, u1, v1) {
	r.uvClamp = [u0, v0, u1, v1];
	r.drawTexturedRect(texture, x, y, w, h, u0, v0, u1, v1);
	r.uvClamp = null;
}

/** One sprite on the skin sheet. Coordinates are in layout units. */
class Single {
	constructor(texture, scale, x, y, w, h) {
		this.texture = texture;
		this.u0 = (x * scale) / texture.width;
		this.v0 = (y * scale) / texture.height;
		this.u1 = ((x + w) * scale) / texture.width;
		this.v1 = ((y + h) * scale) / texture.height;
		this.width = w;
		this.height = h;
	}
	draw(r, x, y, w, h, color = Colors.White) {
		r.setDrawColor(color);
		slice(r, this.texture, x, y, w, h, this.u0, this.v0, this.u1, this.v1);
	}
	/** Draws at natural size, centred inside the given bounds. */
	drawCenter(r, b, color = Colors.White) {
		this.draw(r, b.x + Math.trunc((b.w - this.width) * 0.5), b.y + Math.trunc((b.h - this.height) * 0.5), this.width, this.height, color);
	}
}

const ALL = 0x1ff;

/** A nine-slice sprite: corners keep their size, edges and centre stretch. */
class Bordered {
	constructor(texture, scale, x, y, w, h, margin, drawMarginScale = 1) {
		this.texture = texture;
		const tw = texture.width / scale, th = texture.height / scale;
		const xs = [x, x + margin.left, x + w - margin.right, x + w];
		const ys = [y, y + margin.top, y + h - margin.bottom, y + h];
		this.us = xs.map(v => v / tw);
		this.vs = ys.map(v => v / th);
		this.margin = margin.scaled(drawMarginScale);
	}

	/** @param mask bit i draws slice i (row-major, 0 = top-left … 8 = bottom-right) */
	draw(r, x, y, w, h, color = Colors.White, mask = ALL) {
		const m = this.margin, us = this.us, vs = this.vs;
		r.setDrawColor(color);
		// When the rectangle is smaller than the borders, shrink the borders to fit
		// (GWEN let them overlap).
		const sx = Math.min(1, w / (m.left + m.right)), sy = Math.min(1, h / (m.top + m.bottom));
		const xs = [x, x + Math.round(m.left * sx), x + w - Math.round(m.right * sx), x + w];
		const ys = [y, y + Math.round(m.top * sy), y + h - Math.round(m.bottom * sy), y + h];
		for (let row = 0, bit = 1; row < 3; row++) {
			for (let col = 0; col < 3; col++, bit <<= 1) {
				if (mask & bit) {
					slice(r, this.texture, xs[col], ys[row], xs[col + 1] - xs[col], ys[row + 1] - ys[row], us[col], vs[row], us[col + 1], vs[row + 1]);
				}
			}
		}
	}
}

/** How much darker than its brightness a fully saturated colour of the sheet comes out in a gray skin. */
const GRAY_EMPHASIS = 0.45;

/**
 * Takes the colour out of pixels, in place (see grayLevel): what a skin sheet goes through for
 * `TexturedSkin.load(…, { grayscale: true })`.
 * @param {{ data: Uint8ClampedArray|Uint8Array }} pixels RGBA bytes, as in ImageData
 * @param {number} [emphasis] how much darker saturated colours come out; 0 keeps every pixel as bright as it was
 */
export function grayscalePixels(pixels, emphasis = GRAY_EMPHASIS) {
	const d = pixels.data;
	for (let i = 0; i < d.length; i += 4) {
		const r = d[i], g = d[i + 1], b = d[i + 2];
		if (r !== g || g !== b) d[i] = d[i + 1] = d[i + 2] = grayLevel(r, g, b, emphasis);
	}
}

/** Where the fill of the progress bar is on the sheet, in layout units: x, y, width, height. */
const PROGRESS_FILL = [416, 0, 32, 32];

/**
 * A whole GWEN sheet in gray. As grayscalePixels(), except for the fill of the progress bar:
 * it is the one coloured part of the sheet that has dark text written on it (a percentage)
 * where the others have white, so it is darkened less than half as much and stays light
 * enough to read that text on.
 */
function graySheet(pixels, emphasis) {
	const { data, width } = pixels, k = width / LAYOUT_SIZE, [x0, y0, w, h] = PROGRESS_FILL.map(v => Math.round(v * k));
	for (let y = y0; y < y0 + h; y++) {
		for (let i = (y * width + x0) * 4, end = i + w * 4; i < end; i += 4) data[i] = data[i + 1] = data[i + 2] = grayLevel(data[i], data[i + 1], data[i + 2], emphasis * 0.45);
	}
	// The rest; what is gray by now is left as it is.
	grayscalePixels(pixels, emphasis);
}

/** How far apart two gray levels are for the eye: the contrast ratio of WCAG, 1 (the same) to 21 (black on white). */
function contrast(a, b) {
	const light = v => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
	return (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05);
}

/**
 * A gray for text that can be read on `background`: `text` itself if it stands out by `least`
 * (4.5, what WCAG asks of body text), otherwise moved as little as that takes, further the way
 * it leans if that is enough and to the other side of the background if it is not. White on a
 * mid gray cannot be made to stand out, so there the text turns dark.
 */
function legible(text, background, least = 4.5) {
	const t = text.r, b = background.r;
	if (contrast(t, b) >= least) return text;
	const leaning = t >= b ? 255 : 0, other = 255 - leaning;
	const end = contrast(leaning, b) >= least ? leaning : contrast(other, b) >= least ? other : contrast(255, b) > contrast(0, b) ? 255 : 0;
	let v = end === leaning ? t : b;
	while (v !== end && contrast(v, b) < least) v += end > v ? 1 : -1;
	return new Color(v, v, v, text.a);
}

const M = (l, t, r, b) => new Margin(l, t, r, b);
const FADED = new Color(255, 255, 255, 50);
const FADED_MINI = new Color(255, 255, 255, 100);
const NOTCH = new Color(0, 0, 0, 100);
/** The fill of a value bar: a progress bar's, light enough for the value written over it. */
const VALUE_FILL = new Color(255, 255, 255, 150);

/**
 * Skin driven by a GWEN skin sheet such as DefaultSkin.png
 * (Gwen::Skin::TexturedBase). Any sheet that follows the GWEN layout works.
 */
export class TexturedSkin extends Skin {
	/**
	 * Loads a sheet and builds the skin.
	 *
	 * A sheet may be drawn at any resolution: its width relative to the 512
	 * unit GWEN layout gives its scale, so a 1024×1024 sheet is a 2× sheet
	 * that stays sharp on high-density displays. Pass `{ 1: url, 2: url2x }`
	 * to choose by the renderer's current density (scale × pixel ratio).
	 *
	 * With `grayscale`, the sheet is drawn without its colour: the same shading and gradients in
	 * grays, and the colours the skin adds for the newer controls in gray as well. The sheet
	 * marks selections, headers and highlights with colour, so those come out darker than their
	 * brightness alone would make them (`emphasis`, 0.45 unless given; 0 keeps every pixel
	 * exactly as bright as it was, and white text on a selection hard to read). What a control
	 * shows of your data keeps its colours: plot lines, colour swatches, the red of an error.
	 *
	 * @param {import('../render/Renderer.js').Renderer} renderer
	 * @param {string|ImageBitmap|HTMLImageElement|Blob|Record<number, string|ImageBitmap|Blob>} source
	 * @param {{ grayscale?: boolean, emphasis?: number }} [options]
	 */
	static async load(renderer, source, options = {}) {
		if (source && typeof source === 'object' && !(source instanceof Blob) && !('width' in source)) {
			const density = (renderer.scale ?? 1) * (renderer.pixelRatio ?? 1);
			const scales = Object.keys(source).map(Number).filter(n => n > 0).sort((a, b) => a - b);
			const pick = scales.find(s => s >= density - 0.01) ?? scales.at(-1);
			source = source[pick];
		}
		const emphasis = options.emphasis ?? GRAY_EMPHASIS;
		const texture = renderer.loadTexture(source, { readable: true, filter: options.grayscale ? pixels => graySheet(pixels, emphasis) : null });
		await texture.ready;
		if (texture.failed) throw new Error(`Could not load skin texture: ${texture.error?.message ?? source}`);
		return new TexturedSkin(renderer, texture, options);
	}

	/**
	 * @param renderer
	 * @param texture the sheet, loaded readable (and through grayscalePixels for a gray skin: see load())
	 * @param {{ grayscale?: boolean, emphasis?: number }} [options]
	 */
	constructor(renderer, texture, options = {}) {
		super(renderer);
		this.texture = texture;
		/** The skin is drawn without colour (see load()). */
		this.grayscale = !!options.grayscale;
		this._emphasis = options.emphasis ?? GRAY_EMPHASIS;
		/** Sheet pixels per layout unit (2 for a 1024-wide sheet). */
		this.sheetScale = texture.width / LAYOUT_SIZE;
		this.setDefaultFont('Ubuntu', 12);
		this.#readColours();
		this.#sliceTextures();
		if (this.grayscale) this.#makeLegible();
		else this.#fixHeaderContrast();
	}

	/**
	 * `DefaultSkin.png` stores translucent white swatches for `category.header` and
	 * `category.headerClosed` over a light sky-blue bar, giving ~1.3:1 contrast.
	 * If a sheet's category header swatches fall below 4.5:1 against their header
	 * sprite, replace them with high-contrast ink matched to the bar's lightness.
	 */
	#fixHeaderContrast() {
		const r = this.renderer, sheet = this.texture, t = this.textures, k = this.colors;
		const at = (sprite, top = false) => {
			const u = sprite.us ? (sprite.us[1] + sprite.us[2]) / 2 : (sprite.u0 + sprite.u1) / 2;
			const v = sprite.vs ? (top ? (sprite.vs[0] + sprite.vs[1]) / 2 : (sprite.vs[1] + sprite.vs[2]) / 2) : (sprite.v0 + sprite.v1) / 2;
			return r.pixelColour(sheet, Math.floor(u * sheet.width), Math.floor(v * sheet.height), Colors.White);
		};
		const lum = c => {
			const f = v => { const u = v / 255; return u <= 0.04045 ? u / 12.92 : ((u + 0.055) / 1.055) ** 2.4; };
			return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
		};
		const ratio = (fg, bg) => {
			const a = fg.a / 255;
			const blended = new Color(Math.round(fg.r * a + bg.r * (1 - a)), Math.round(fg.g * a + bg.g * (1 - a)), Math.round(fg.b * a + bg.b * (1 - a)));
			const l1 = lum(blended), l2 = lum(bg);
			return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
		};
		const openBg = at(t.categoryList.inner, true);
		if (ratio(k.category.header, openBg) < 4.5) {
			k.category.header = lum(openBg) > 0.35 ? new Color(24, 52, 74) : new Color(255, 255, 255);
		}
		const closedBg = at(t.categoryList.header);
		if (ratio(k.category.headerClosed, closedBg) < 4.5) {
			k.category.headerClosed = lum(closedBg) > 0.35 ? new Color(56, 84, 104) : new Color(210, 220, 230);
		}
	}

	/**
	 * In gray, text has only its brightness to stand out by. The sheet's text colours were chosen
	 * against coloured backgrounds (white on a blue header, on a yellow highlight), and several
	 * of them are lost on the grays those became. Every text colour is checked against the
	 * background it is written on, read from the sheet, and moved until it can be read there.
	 */
	#makeLegible() {
		const t = this.textures, k = this.colors, r = this.renderer, sheet = this.texture;
		// The gray in the middle of a sprite, or of its top band (the title of a window, of an open category).
		const at = (sprite, top = false) => {
			const u = sprite.us ? (sprite.us[1] + sprite.us[2]) / 2 : (sprite.u0 + sprite.u1) / 2;
			const v = sprite.vs ? (top ? (sprite.vs[0] + sprite.vs[1]) / 2 : (sprite.vs[1] + sprite.vs[2]) / 2) : (sprite.v0 + sprite.v1) / 2;
			return r.pixelColour(sheet, Math.floor(u * sheet.width), Math.floor(v * sheet.height), Colors.White);
		};
		// A colour that lets what is under it through counts as what the two give together.
		const over = (c, under) => { const a = c.a / 255, v = Math.round(c.r * a + under.r * (1 - a)); return new Color(v, v, v); };
		const fix = (holder, key, background) => { holder[key] = legible(holder[key], background); };
		const panel = at(t.panel.normal), list = at(t.categoryList.outer);
		fix(k.window, 'titleActive', at(t.window.normal, true));
		fix(k.window, 'titleInactive', at(t.window.inactive, true));
		fix(k.button, 'normal', at(t.input.button.normal));
		fix(k.button, 'hover', at(t.input.button.hovered));
		fix(k.button, 'down', at(t.input.button.pressed));
		for (const state of ['normal', 'hover', 'down']) {
			fix(k.tab.active, state, at(t.tab.top.active));
			fix(k.tab.inactive, state, at(t.tab.top.inactive));
		}
		fix(k.label, 'default', panel);
		fix(k.label, 'dark', panel);
		fix(k.tree, 'normal', at(t.tree.background));
		fix(k.tree, 'hover', at(t.tree.background));
		fix(k.tree, 'selected', at(t.selection));
		const p = k.properties;
		fix(p, 'labelNormal', over(p.lineNormal, panel));
		fix(p, 'labelSelected', over(p.lineSelected, panel));
		fix(p, 'labelHover', over(p.lineHover, panel));
		fix(k, 'tooltipText', at(t.tooltip));
		fix(k, 'selectionText', at(t.input.listBox.evenLineSelected));
		fix(k.category, 'header', at(t.categoryList.inner, true));
		fix(k.category, 'headerClosed', at(t.categoryList.header));
		for (const line of [k.category.line, k.category.lineAlt]) {
			fix(line, 'text', over(line.button, list));
			fix(line, 'textHover', over(line.buttonHover, list));
			fix(line, 'textSelected', over(line.buttonSelected, list));
		}
	}

	dispose() { this.renderer.freeTexture(this.texture); }

	#readColours() {
		// The palette lives in a strip of 8×8 swatches along the bottom of the sheet.
		const s = this.sheetScale;
		const px = (column, row) => this.renderer.pixelColour(this.texture, Math.floor((4 + 8 * column) * s), Math.floor((row ? 500 : 508) * s), Colors.Yellow);
		const k = this.colors;
		k.window.titleActive = px(0, 0); k.window.titleInactive = px(1, 0);
		k.button.normal = px(2, 0); k.button.hover = px(3, 0); k.button.down = px(2, 1); k.button.disabled = px(3, 1);
		k.tab.active.normal = px(4, 0); k.tab.active.hover = px(5, 0); k.tab.active.down = px(4, 1); k.tab.active.disabled = px(5, 1);
		k.tab.inactive.normal = px(6, 0); k.tab.inactive.hover = px(7, 0); k.tab.inactive.down = px(6, 1); k.tab.inactive.disabled = px(7, 1);
		k.label.default = px(8, 0); k.label.bright = px(9, 0); k.label.dark = px(8, 1); k.label.highlight = px(9, 1);
		k.tree.lines = px(10, 0); k.tree.normal = px(11, 0); k.tree.hover = px(10, 1); k.tree.selected = px(11, 1);
		const p = k.properties;
		p.lineNormal = px(12, 0); p.lineSelected = px(13, 0); p.lineHover = px(12, 1); p.title = px(13, 1);
		p.columnNormal = px(14, 0); p.columnSelected = px(15, 0); p.columnHover = px(14, 1); p.border = px(15, 1);
		p.labelNormal = px(16, 0); p.labelSelected = px(17, 0); p.labelHover = px(16, 1);
		k.modalBackground = px(18, 0); k.tooltipText = px(19, 0);
		k.category.header = px(18, 1); k.category.headerClosed = px(19, 1);
		const l = k.category.line, a = k.category.lineAlt;
		l.text = px(20, 0); l.textHover = px(21, 0); l.textSelected = px(20, 1); l.button = px(21, 1);
		l.buttonHover = px(22, 0); l.buttonSelected = px(23, 0);
		a.text = px(22, 1); a.textHover = px(23, 1); a.textSelected = px(24, 0); a.button = px(25, 0);
		a.buttonHover = px(24, 1); a.buttonSelected = px(25, 1);

		// The sheet predates the newer controls; give them colours that sit well with it.
		k.accent = new Color(48, 140, 230);
		k.surface = new Color(242, 242, 242);
		k.surfaceHover = new Color(252, 252, 252);
		k.surfaceDown = new Color(214, 214, 214);
		k.border = new Color(140, 140, 140);
		k.track = new Color(205, 205, 205);
		k.textDim = new Color(110, 110, 110);
		if (this.grayscale) {
			// The palette was read from a sheet that is gray by now; these are the colours that were not on it.
			const e = this._emphasis;
			k.accent = k.accent.toGray(e);
			k.accentText = k.accentText.toGray(e);
			k.shadow = k.shadow.toGray(e);
			k.selectionText = k.selectionText.toGray(e);
			k.toast.background = k.toast.background.toGray(e);
		}
	}

	#sliceTextures() {
		const t = this.texture, k = this.sheetScale;
		const S = (x, y, w, h) => new Single(t, k, x, y, w, h);
		const B = (x, y, w, h, m) => new Bordered(t, k, x, y, w, h, m);
		const m8 = M(8, 8, 8, 8), m4 = M(4, 4, 4, 4), m16 = M(16, 16, 16, 16), m2 = M(2, 2, 2, 2), mCombo = M(8, 8, 32, 8);
		const states = (f, x, y, dx, dy) => ({ normal: f(x, y), hover: f(x + dx, y + dy), down: f(x + 2 * dx, y + 2 * dy), disabled: f(x + 3 * dx, y + 3 * dy) });
		const four = (x, y) => [0, 1, 2, 3].map(i => B(x, y + i * 16, 15, 15, m2));

		this.textures = {
			shadow: B(448, 0, 31, 31, m8),
			tooltip: B(128, 320, 127, 31, m8),
			statusBar: B(128, 288, 127, 31, m8),
			selection: B(384, 32, 31, 31, m4),
			groupBox: B(0, 448, 31, 31, m8),
			panel: { normal: B(256, 0, 63, 63, m16), bright: B(320, 0, 63, 63, m16), dark: B(256, 64, 63, 63, m16), highlight: B(320, 64, 63, 63, m16) },
			window: {
				normal: B(0, 0, 127, 127, M(8, 32, 8, 8)), inactive: B(128, 0, 127, 127, M(8, 32, 8, 8)),
				close: S(32, 448, 31, 31), closeHover: S(64, 448, 31, 31), closeDown: S(96, 448, 31, 31),
				mini: S(130, 448, 31, 31), miniHover: S(162, 448, 31, 31), miniDown: S(194, 448, 31, 31),
				maxi: S(224, 448, 31, 31), maxiHover: S(256, 448, 31, 31), maxiDown: S(288, 448, 31, 31),
				restore: S(224, 480, 31, 31), restoreHover: S(256, 480, 31, 31), restoreDown: S(288, 480, 31, 31),
			},
			checkbox: { active: { checked: S(448, 32, 15, 15), normal: S(464, 32, 15, 15) }, disabled: { checked: S(448, 48, 15, 15), normal: S(464, 48, 15, 15) } },
			radioButton: { active: { checked: S(448, 64, 15, 15), normal: S(464, 64, 15, 15) }, disabled: { checked: S(448, 80, 15, 15), normal: S(464, 80, 15, 15) } },
			textBox: { normal: B(0, 150, 127, 21, m4), focus: B(0, 172, 127, 21, m4), disabled: B(0, 194, 127, 21, m4) },
			tree: { background: B(256, 128, 127, 127, m16), plus: S(448, 96, 15, 15), minus: S(464, 96, 15, 15) },
			progressBar: { back: B(384, 0, 31, 31, m8), front: B(416, 0, 31, 31, m8) },
			scroller: {
				trackV: B(384, 208, 15, 127, m4),
				barV: states((x, y) => B(x, y, 15, 127, m4), 400, 208, 16, 0),
				trackH: B(384, 128, 127, 15, m4),
				barH: states((x, y) => B(x, y, 127, 15, m4), 384, 144, 0, 16),
				// Indexed left, top, right, bottom.
				button: { normal: four(464, 208), hover: four(480, 208), down: four(464, 272), disabled: four(480, 272) },
			},
			menu: {
				rightArrow: S(464, 112, 15, 15), check: S(448, 112, 15, 15),
				strip: B(0, 128, 127, 21, M(1, 1, 1, 1)),
				backgroundWithMargin: B(128, 128, 127, 63, M(24, 8, 8, 8)),
				background: B(128, 192, 127, 63, m8),
				hover: B(128, 256, 127, 31, m8),
			},
			input: {
				button: { normal: B(480, 0, 31, 31, m8), hovered: B(480, 32, 31, 31, m8), disabled: B(480, 64, 31, 31, m8), pressed: B(480, 96, 31, 31, m8) },
				listBox: {
					background: B(256, 256, 63, 127, m8), hovered: B(320, 320, 31, 31, m8),
					evenLine: B(352, 256, 31, 31, m8), oddLine: B(352, 288, 31, 31, m8),
					evenLineSelected: B(320, 256, 31, 31, m8), oddLineSelected: B(320, 288, 31, 31, m8),
				},
				upDown: { up: states((x, y) => S(x, y, 7, 7), 384, 112, 8, 0), down: states((x, y) => S(x, y, 7, 7), 384, 120, 8, 0) },
				comboBox: {
					...states((x, y) => B(x, y, 127, 31, mCombo), 384, 336, 0, 32),
					button: states((x, y) => S(x, y, 15, 15), 496, 272, 0, 16),
				},
				slider: { h: states((x, y) => S(x, y, 15, 15), 416, 32, 0, 16), v: states((x, y) => S(x, y, 15, 15), 432, 32, 0, 16) },
			},
			tab: {
				control: B(0, 256, 127, 127, m8), headerBar: B(128, 352, 127, 31, m4),
				top: { active: B(0, 384, 63, 31, m8), inactive: B(128, 384, 63, 31, m8) },
				bottom: { active: B(0, 416, 63, 31, m8), inactive: B(128, 416, 63, 31, m8) },
				left: { active: B(64, 384, 31, 63, m8), inactive: B(192, 384, 31, 63, m8) },
				right: { active: B(96, 384, 31, 63, m8), inactive: B(224, 384, 31, 63, m8) },
			},
			categoryList: { outer: B(256, 384, 63, 63, m8), inner: B(320, 384, 63, 63, M(8, 21, 8, 8)), header: B(320, 352, 63, 31, m8) },
		};
	}

	#draw(sprite, control, color) {
		const b = control.renderBounds;
		sprite.draw(this.renderer, b.x, b.y, b.w, b.h, color);
	}

	drawButton(c, depressed, hovered, disabled) {
		const t = this.textures.input.button;
		this.#draw(disabled ? t.disabled : depressed ? t.pressed : hovered ? t.hovered : t.normal, c);
	}

	drawMenuItem(c, submenuOpen, checked) {
		const b = c.renderBounds;
		if (submenuOpen || (c.isHighlighted ?? c.isHovered)) this.#draw(this.textures.menu.hover, c);
		if (checked) this.textures.menu.check.draw(this.renderer, b.x + 4, b.y + Math.trunc((b.h - 15) * 0.5), 15, 15);
	}

	drawMenuStrip(c) { this.#draw(this.textures.menu.strip, c); }
	drawMenu(c, paddingDisabled) { this.#draw(paddingDisabled ? this.textures.menu.background : this.textures.menu.backgroundWithMargin, c); }
	drawMenuRightArrow(c) { this.textures.menu.rightArrow.drawCenter(this.renderer, c.renderBounds); }

	drawShadow(c) {
		const b = c.renderBounds;
		this.textures.shadow.draw(this.renderer, b.x - 4, b.y - 4, b.w + 10, b.h + 10);
	}

	drawRadioButton(c, selected, _depressed) {
		const set = this.textures.radioButton[c.disabled ? 'disabled' : 'active'];
		(selected ? set.checked : set.normal).drawCenter(this.renderer, c.renderBounds);
	}

	drawCheckBox(c, selected, _depressed) {
		const set = this.textures.checkbox[c.disabled ? 'disabled' : 'active'];
		(selected ? set.checked : set.normal).drawCenter(this.renderer, c.renderBounds);
	}

	drawGroupBox(c, textStart, textHeight, textWidth) {
		const b = c.renderBounds, t = this.textures.groupBox, r = this.renderer;
		const y = b.y + Math.trunc(textHeight * 0.5), h = b.h - Math.trunc(textHeight * 0.5);
		if (textWidth <= 0) {
			t.draw(r, b.x, y, b.w, h, Colors.White);
			return;
		}
		// Everything but the top edge, then the top edge to the right of the caption.
		t.draw(r, b.x, y, b.w, h, Colors.White, ALL & ~0b010);
		const skip = textStart + textWidth - 4;
		if (b.w - skip > 8) t.draw(r, b.x + skip, y, b.w - skip, h, Colors.White, 0b010);
	}

	drawTextBox(c) {
		const t = this.textures.textBox;
		this.#draw(c.disabled ? t.disabled : c.hasFocus ? t.focus : t.normal, c);
	}

	drawTabButton(c, active, dir) {
		const b = c.renderBounds, t = this.textures.tab, r = this.renderer;
		if (!active) {
			const side = dir === Pos.Bottom ? t.bottom : dir === Pos.Left ? t.left : dir === Pos.Right ? t.right : t.top;
			return this.#draw(side.inactive, c);
		}
		// The active tab overlaps the page by 8px so that the two join seamlessly.
		if (dir === Pos.Bottom) t.bottom.active.draw(r, b.x, b.y - 8, b.w, b.h + 8);
		else if (dir === Pos.Left) t.left.active.draw(r, b.x, b.y, b.w + 8, b.h);
		else if (dir === Pos.Right) t.right.active.draw(r, b.x - 8, b.y, b.w + 8, b.h);
		else t.top.active.draw(r, b.x, b.y, b.w, b.h + 8);
	}

	drawTabControl(c) { this.#draw(this.textures.tab.control, c); }
	drawTabTitleBar(c) { this.#draw(this.textures.tab.headerBar, c); }
	drawGenericPanel(c) { this.#draw(this.textures.panel.normal, c); }
	drawWindow(c, _topHeight, inFocus) { this.#draw(inFocus ? this.textures.window.normal : this.textures.window.inactive, c); }
	drawScrollBar(c, horizontal, _depressed) { this.#draw(horizontal ? this.textures.scroller.trackH : this.textures.scroller.trackV, c); }

	drawScrollBarBar(c, depressed, hovered, horizontal) {
		const t = horizontal ? this.textures.scroller.barH : this.textures.scroller.barV;
		this.#draw(c.disabled ? t.disabled : depressed ? t.down : hovered ? t.hover : t.normal, c);
	}

	// The sheet predates the next three controls. They are drawn from the sprites it has for their
	// nearest relatives, so that they carry the shading of everything around them (the bevel of a
	// button, the inset shadow of a text box) instead of being flat shapes among shaded ones.

	/** A column header: a button without its ends, so that the cells of a header join into one bar. */
	drawColumnHeader(c, hovered, depressed, sort) {
		const r = this.renderer, t = this.textures.input.button, w = c.width, h = c.height;
		const sprite = depressed ? t.pressed : hovered ? t.hovered : t.normal, m = sprite.margin;
		r.pushClip();
		r.clipTo(0, 0, w, h);
		// The middle column of the nine slices: gradient, highlight under the top edge, line at the bottom.
		sprite.draw(r, -m.left, 0, w + m.left + m.right, h, Colors.White, 0b010010010);
		r.popClip();
		r.setDrawColor(this.colors.border.withAlpha(110));
		r.drawFilledRect(w - 1, 3, 1, h - 6);
		if (sort) this.drawChevron(w - 12, h / 2, 7, sort > 0 ? 'up' : 'down', this.colors.textDim);
	}

	/** A value bar: a text box, inset as they are, filled up to the value as a progress bar is. */
	drawValueBar(c, fraction, _hovered, focused, disabled) {
		const r = this.renderer, t = this.textures, w = c.width, h = c.height;
		(disabled ? t.textBox.disabled : focused ? t.textBox.focus : t.textBox.normal).draw(r, 0, 0, w, h);
		const fill = Math.round(Math.max(0, Math.min(1, fraction)) * (w - 2));
		if (fill <= 0) return;
		r.pushClip();
		r.clipTo(1, 1, fill, h - 2);
		t.progressBar.front.draw(r, 1, 1, w - 2, h - 2, disabled ? FADED_MINI : VALUE_FILL);
		r.popClip();
	}

	/** A switch: the well of a progress bar, filled when it is on, with the handle of a slider in it. */
	drawToggleSwitch(c, t, hovered, disabled) {
		const r = this.renderer, tex = this.textures;
		const handle = hovered && !disabled ? tex.input.slider.h.hover : tex.input.slider.h.normal;
		const h = Math.min(c.height, handle.height + 2), w = Math.min(c.width, Math.round(h * 1.9)), y = Math.round((c.height - h) / 2);
		r.pushOpacity(disabled ? 0.45 : 1);
		tex.progressBar.back.draw(r, 0, y, w, h);
		if (t > 0) tex.progressBar.front.draw(r, 0, y, w, h, new Color(255, 255, 255, Math.round(255 * t)));
		// The handle at the size it was drawn at, so that it stays as sharp as the slider's.
		handle.draw(r, Math.round(1 + (w - handle.width - 2) * t), y + Math.round((h - handle.height) / 2), handle.width, handle.height);
		r.popOpacity();
	}

	drawProgressBar(c, horizontal, progress) {
		const b = c.renderBounds, t = this.textures.progressBar, r = this.renderer;
		t.back.draw(r, b.x, b.y, b.w, b.h);
		if (horizontal) {
			const w = Math.trunc(b.w * progress);
			if (w > 0) t.front.draw(r, b.x, b.y, w, b.h);
		} else {
			const inv = Math.trunc(b.h * (1 - progress));
			if (b.h - inv > 0) t.front.draw(r, b.x, b.y + inv, b.w, b.h - inv);
		}
	}

	drawListBox(c) { this.#draw(this.textures.input.listBox.background, c); }

	drawListBoxLine(c, selected, even) {
		const t = this.textures.input.listBox;
		this.#draw(selected ? (even ? t.evenLineSelected : t.oddLineSelected) : c.isHovered ? t.hovered : even ? t.evenLine : t.oddLine, c);
	}

	drawSlider(c, horizontal, numNotches, barSize) {
		const b = c.renderBounds, r = this.renderer, half = Math.trunc(barSize * 0.5);
		r.setDrawColor(NOTCH);
		if (horizontal) {
			const x = b.x + half, w = b.w - barSize, y = b.y + Math.trunc(b.h * 0.5) - 1;
			for (let i = 0; numNotches && i <= numNotches; i++) r.drawFilledRect(Math.round(x + (w / numNotches) * i), y + half - 2, 1, 5);
			r.drawFilledRect(x, y, w, 1);
		} else {
			const y = b.y + half, h = b.h - barSize, x = b.x + Math.trunc(b.w * 0.5) - 1;
			for (let i = 0; numNotches && i <= numNotches; i++) r.drawFilledRect(x + Math.trunc(barSize * 0.4) - 1, Math.round(y + (h / numNotches) * i), 5, 1);
			r.drawFilledRect(x, y, 1, h);
		}
	}

	drawSlideButton(c, depressed, horizontal) {
		const t = horizontal ? this.textures.input.slider.h : this.textures.input.slider.v;
		(c.disabled ? t.disabled : depressed ? t.down : c.isHovered ? t.hover : t.normal).drawCenter(this.renderer, c.renderBounds);
	}

	drawComboBox(c, down, menuOpen) {
		const t = this.textures.input.comboBox;
		this.#draw(c.disabled ? t.disabled : down || menuOpen ? t.down : c.isHovered ? t.hover : t.normal, c);
	}

	drawComboDownArrow(c, hovered, down, open, disabled) {
		const t = this.textures.input.comboBox.button;
		(disabled ? t.disabled : down || open ? t.down : hovered ? t.hover : t.normal).drawCenter(this.renderer, c.renderBounds);
	}

	drawToolTip(c) { this.#draw(this.textures.tooltip, c); }

	drawScrollButton(c, direction, depressed, hovered, disabled) {
		const i = direction === Pos.Top ? 1 : direction === Pos.Right ? 2 : direction === Pos.Bottom ? 3 : 0;
		const t = this.textures.scroller.button;
		this.#draw((disabled ? t.disabled : depressed ? t.down : hovered ? t.hover : t.normal)[i], c);
	}

	drawNumericUpDownButton(c, depressed, up) {
		const t = this.textures.input.upDown[up ? 'up' : 'down'];
		(c.disabled ? t.disabled : depressed ? t.down : c.isHovered ? t.hover : t.normal).drawCenter(this.renderer, c.renderBounds);
	}

	drawStatusBar(c) { this.#draw(this.textures.statusBar, c); }
	drawTreeButton(c, open) { (open ? this.textures.tree.minus : this.textures.tree.plus).drawCenter(this.renderer, c.renderBounds); }
	drawTreeControl(c) { this.#draw(this.textures.tree.background, c); }

	drawTreeNode(c, open, selected, labelHeight, labelWidth, halfWay, lastBranch, isRoot) {
		if (selected) this.textures.selection.draw(this.renderer, 17, 0, labelWidth + 2, labelHeight - 1);
		super.drawTreeNode(c, open, selected, labelHeight, labelWidth, halfWay, lastBranch, isRoot);
	}

	drawMenuDivider(c) {
		const b = c.renderBounds;
		this.renderer.setDrawColor(NOTCH);
		this.renderer.drawFilledRect(b.x, b.y, b.w, b.h);
	}

	#windowButton(c, normal, hover, down, depressed, hovered, disabled, faded = FADED) {
		const b = c.renderBounds;
		const sprite = disabled ? normal : depressed ? down : hovered ? hover : normal;
		sprite.draw(this.renderer, b.x, b.y, 31, 31, disabled ? faded : Colors.White);
	}

	drawWindowCloseButton(c, depressed, hovered, disabled) {
		const w = this.textures.window;
		this.#windowButton(c, w.close, w.closeHover, w.closeDown, depressed, hovered, disabled);
	}

	drawWindowMaximizeButton(c, depressed, hovered, disabled, maximized) {
		const w = this.textures.window;
		if (maximized) this.#windowButton(c, w.restore, w.restoreHover, w.restoreDown, depressed, hovered, disabled);
		else this.#windowButton(c, w.maxi, w.maxiHover, w.maxiDown, depressed, hovered, disabled);
	}

	drawWindowMinimizeButton(c, depressed, hovered, disabled) {
		const w = this.textures.window;
		this.#windowButton(c, w.mini, w.miniHover, w.miniDown, depressed, hovered, disabled, FADED_MINI);
	}

	drawCategoryHolder(c) { this.#draw(this.textures.categoryList.outer, c); }
	drawCategoryInner(c, collapsed) { this.#draw(collapsed ? this.textures.categoryList.header : this.textures.categoryList.inner, c); }
}
