import { Color, Colors, Margin, Pos } from '../core/types.js';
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
		const xs = [x, x + m.left * sx, x + w - m.right * sx, x + w];
		const ys = [y, y + m.top * sy, y + h - m.bottom * sy, y + h];
		for (let row = 0, bit = 1; row < 3; row++) {
			for (let col = 0; col < 3; col++, bit <<= 1) {
				if (mask & bit) {
					slice(r, this.texture, xs[col], ys[row], xs[col + 1] - xs[col], ys[row + 1] - ys[row], us[col], vs[row], us[col + 1], vs[row + 1]);
				}
			}
		}
	}
}

const M = (l, t, r, b) => new Margin(l, t, r, b);
const FADED = new Color(255, 255, 255, 50);
const FADED_MINI = new Color(255, 255, 255, 100);
const NOTCH = new Color(0, 0, 0, 100);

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
	 * @param {import('../render/Renderer.js').Renderer} renderer
	 * @param {string|ImageBitmap|HTMLImageElement|Blob|Record<number, string|ImageBitmap|Blob>} source
	 */
	static async load(renderer, source) {
		if (source && typeof source === 'object' && !(source instanceof Blob) && !('width' in source)) {
			const density = (renderer.scale ?? 1) * (renderer.pixelRatio ?? 1);
			const scales = Object.keys(source).map(Number).filter(n => n > 0).sort((a, b) => a - b);
			const pick = scales.find(s => s >= density - 0.01) ?? scales.at(-1);
			source = source[pick];
		}
		const texture = renderer.loadTexture(source, { readable: true });
		await texture.ready;
		if (texture.failed) throw new Error(`Could not load skin texture: ${texture.error?.message ?? source}`);
		return new TexturedSkin(renderer, texture);
	}

	constructor(renderer, texture) {
		super(renderer);
		this.texture = texture;
		/** Sheet pixels per layout unit (2 for a 1024-wide sheet). */
		this.sheetScale = texture.width / LAYOUT_SIZE;
		this.setDefaultFont('Microsoft Sans Serif', 11);
		this.#readColours();
		this.#sliceTextures();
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
				mini: S(128, 448, 31, 31), miniHover: S(160, 448, 31, 31), miniDown: S(192, 448, 31, 31),
				maxi: S(224, 448, 31, 31), maxiHover: S(256, 448, 31, 31), maxiDown: S(288, 448, 31, 31),
				restore: S(224, 480, 31, 31), restoreHover: S(256, 480, 31, 31), restoreDown: S(288, 480, 31, 31),
			},
			checkbox: { active: { checked: S(448, 32, 15, 15), normal: S(464, 32, 15, 15) }, disabled: { checked: S(448, 48, 15, 15), normal: S(464, 48, 15, 15) } },
			radioButton: { active: { checked: S(448, 64, 15, 15), normal: S(464, 64, 15, 15) }, disabled: { checked: S(448, 80, 15, 15), normal: S(464, 80, 15, 15) } },
			textBox: { normal: B(0, 150, 127, 21, m4), focus: B(0, 172, 127, 21, m4), disabled: B(0, 193, 127, 21, m4) },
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
		if (checked) this.textures.menu.check.draw(this.renderer, b.x + 4, b.y + 3, 15, 15);
	}

	drawMenuStrip(c) { this.#draw(this.textures.menu.strip, c); }
	drawMenu(c, paddingDisabled) { this.#draw(paddingDisabled ? this.textures.menu.background : this.textures.menu.backgroundWithMargin, c); }
	drawMenuRightArrow(c) { this.#draw(this.textures.menu.rightArrow, c); }

	drawShadow(c) {
		const b = c.renderBounds;
		this.textures.shadow.draw(this.renderer, b.x - 4, b.y - 4, b.w + 10, b.h + 10);
	}

	drawRadioButton(c, selected, _depressed) {
		const set = this.textures.radioButton[c.disabled ? 'disabled' : 'active'];
		this.#draw(selected ? set.checked : set.normal, c);
	}

	drawCheckBox(c, selected, _depressed) {
		const set = this.textures.checkbox[c.disabled ? 'disabled' : 'active'];
		this.#draw(selected ? set.checked : set.normal, c);
	}

	drawGroupBox(c, textStart, textHeight, textWidth) {
		const b = c.renderBounds, t = this.textures.groupBox, r = this.renderer;
		const y = b.y + Math.trunc(textHeight * 0.5), h = b.h - Math.trunc(textHeight * 0.5);
		// Everything but the top edge, then the top edge to the right of the caption.
		t.draw(r, b.x, y, b.w, h, Colors.White, ALL & ~0b010);
		const skip = textStart + textWidth - 4;
		t.draw(r, b.x + skip, y, b.w - skip, h, Colors.White, 0b010);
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
		const b = c.renderBounds, r = this.renderer;
		r.setDrawColor(NOTCH);
		if (horizontal) {
			const x = b.x + barSize * 0.5, w = b.w - barSize, y = b.y + Math.trunc(b.h * 0.5) - 1;
			for (let i = 0; numNotches && i <= numNotches; i++) r.drawFilledRect(x + (w / numNotches) * i, y + barSize * 0.5 - 2, 1, 5);
			r.drawFilledRect(x, y, w, 1);
		} else {
			const y = b.y + barSize * 0.5, h = b.h - barSize, x = b.x + Math.trunc(b.w * 0.5) - 1;
			for (let i = 0; numNotches && i <= numNotches; i++) r.drawFilledRect(x + barSize * 0.4 - 1, y + (h / numNotches) * i, 5, 1);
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
		this.#draw(disabled ? t.disabled : down || open ? t.down : hovered ? t.hover : t.normal, c);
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
	drawTreeButton(c, open) { this.#draw(open ? this.textures.tree.minus : this.textures.tree.plus, c); }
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
