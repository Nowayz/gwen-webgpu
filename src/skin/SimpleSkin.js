import { Color, Colors, Pos } from '../core/types.js';
import { Skin } from './Skin.js';

const rgb = (r, g, b, a = 255) => new Color(r, g, b, a);

const C = {
	border: rgb(80, 80, 80),
	bg: rgb(248, 248, 248),
	bgDark: rgb(235, 235, 235),
	control: rgb(240, 240, 240),
	controlBright: rgb(255, 255, 255),
	controlDark: rgb(214, 214, 214),
	controlDarker: rgb(180, 180, 180),
	outlineNormal: rgb(112, 112, 112),
	outlineLight: rgb(144, 144, 144),
	outlineLighter: rgb(210, 210, 210),
	highlightBG: rgb(192, 221, 252),
	highlightBorder: rgb(51, 153, 255),
	toolTipBackground: rgb(255, 255, 225),
	toolTipBorder: rgb(0, 0, 0),
	modal: rgb(25, 25, 25, 150),
	symbol: rgb(0, 0, 0, 240),
	hoverFill: rgb(220, 242, 254),
	hoverOutline: rgb(85, 130, 164),
	hoverEdge: rgb(121, 198, 249),
	inset: rgb(0, 50, 60, 15),
	insetEdge: rgb(0, 50, 60, 50),
	radioDot: rgb(40, 230, 30),
	windowActive: rgb(87, 164, 232, 230),
	windowInactive: rgb(61, 115, 162, 230),
	windowInner: rgb(214, 214, 214, 230),
	gloss: rgb(255, 255, 255, 150),
	glossFaint: rgb(255, 255, 255, 70),
	glossEdge: rgb(255, 255, 255, 100),
	progress: rgb(0, 211, 40),
	menuStrip: rgb(246, 248, 252),
	menuStripShade: rgb(218, 224, 241, 150),
	tabTitle: rgb(177, 193, 214),
	shadow: rgb(0, 0, 0, 10),
	selection: rgb(0, 150, 255, 100),
	selectionEdge: rgb(0, 150, 255, 200),
	focusRing: rgb(50, 200, 255, 150),
	pressedCheck: rgb(100, 100, 100),
};

/**
 * The texture-free skin (Gwen::Skin::Simple): every control is built from flat
 * rectangles, so it needs no assets and batches into a single draw call.
 */
export class SimpleSkin extends Skin {
	constructor(renderer) {
		super(renderer);
		this.setDefaultFont('Ubuntu', 12);
		this.palette = { ...C };

		// The C++ Simple skin never initialised its colour table; give it one that reads well.
		const k = this.colors, text = rgb(40, 40, 40), dim = rgb(140, 140, 140);
		k.window.titleActive = Colors.White;
		k.window.titleInactive = rgb(225, 235, 245);
		Object.assign(k.label, { default: text, bright: rgb(120, 120, 120), dark: Colors.Black, highlight: rgb(0, 100, 200) });
		Object.assign(k.tree, { lines: rgb(160, 160, 160), normal: text, hover: rgb(0, 100, 200), selected: Colors.Black });
		Object.assign(k.button, { normal: text, hover: Colors.Black, down: Colors.Black, disabled: dim });
		Object.assign(k.tab.active, { normal: Colors.Black, hover: Colors.Black, down: Colors.Black, disabled: dim });
		Object.assign(k.tab.inactive, { normal: rgb(90, 90, 90), hover: text, down: text, disabled: dim });
		Object.assign(k.properties, {
			lineNormal: C.outlineLighter, lineSelected: C.highlightBorder, lineHover: C.outlineLight,
			columnNormal: C.control, columnSelected: C.highlightBG, columnHover: C.bgDark,
			labelNormal: text, labelSelected: Colors.Black, labelHover: Colors.Black,
			border: C.controlDarker, title: text,
		});
		k.category.header = text;
		k.category.headerClosed = dim;
		Object.assign(k.category.line, { text, textHover: Colors.Black, textSelected: Colors.White, button: C.controlBright, buttonHover: C.highlightBG, buttonSelected: C.highlightBorder });
		Object.assign(k.category.lineAlt, { text, textHover: Colors.Black, textSelected: Colors.White, button: C.bg, buttonHover: C.highlightBG, buttonSelected: C.highlightBorder });
		k.modalBackground = C.modal;
		k.tooltipText = Colors.Black;
	}

	#fill(color, x, y, w, h) {
		this.renderer.setDrawColor(color);
		this.renderer.drawFilledRect(x, y, w, h);
	}
	#outline(color, x, y, w, h) {
		this.renderer.setDrawColor(color);
		this.renderer.drawLinedRect(x, y, w, h);
	}
	#shaved(color, x, y, w, h, slight = false) {
		this.renderer.setDrawColor(color);
		this.renderer.drawShavedCornerRect(x, y, w, h, slight);
	}
	/** Centred 5×5 box used for the rectangle-built symbols. */
	#symbolBox(c) { return [Math.trunc(c.width / 2) - 2, Math.trunc(c.height / 2) - 2, 5, 5]; }

	#button(w, h, depressed, hovered, squared = false, toggled = false) {
		const P = this.palette;
		this.#fill(toggled ? P.highlightBG : depressed ? P.controlDark : hovered ? P.controlBright : P.control, 1, 1, w - 2, h - 2);
		if (!toggled) this.#fill(depressed ? P.controlDark : hovered ? P.control : P.controlDark, 1, h * 0.5, w - 2, h * 0.5 - 2);
		this.#shaved(toggled ? P.highlightBorder : depressed ? P.controlDarker : P.controlBright, 1, 1, w - 2, h - 2, squared);
		this.#shaved(toggled ? P.highlightBorder : P.outlineNormal, 0, 0, w, h, squared);
	}

	drawButton(c, depressed, hovered, _disabled) { this.#button(c.width, c.height, depressed, hovered, false, !c.disabled && c.isToggle && c.toggleState); }
	drawWindowCloseButton(c, depressed, hovered, disabled) {
		this.drawButton(c, depressed, hovered, disabled);
		const r = this.renderer, cx = Math.trunc(c.width / 2), cy = Math.trunc(c.height / 2);
		r.setDrawColor(this.palette.symbol);
		for (let i = -3; i <= 3; i++) { r.drawPixel(cx + i, cy + i); r.drawPixel(cx + i, cy - i); }
	}
	drawWindowMaximizeButton(c, depressed, hovered, disabled, maximized) {
		this.drawButton(c, depressed, hovered, disabled);
		const s = maximized ? 5 : 7;
		this.#outline(this.palette.symbol, Math.trunc(c.width / 2) - (s >> 1), Math.trunc(c.height / 2) - (s >> 1), s, s);
	}
	drawWindowMinimizeButton(c, depressed, hovered, disabled) {
		this.drawButton(c, depressed, hovered, disabled);
		this.#fill(this.palette.symbol, Math.trunc(c.width / 2) - 3, Math.trunc(c.height / 2) + 2, 7, 1);
	}

	drawMenuItem(c, submenuOpen, checked) {
		const b = c.renderBounds, P = this.palette;
		if (submenuOpen || (c.isHighlighted ?? c.isHovered)) {
			this.#fill(P.highlightBG, b.x, b.y, b.w, b.h);
			this.#outline(P.highlightBorder, b.x, b.y, b.w, b.h);
		}
		if (checked) {
			this.renderer.setDrawColor(Colors.Black);
			this.drawCheck(9, Math.trunc(c.height / 2) - 2, 5, 5);
		}
	}

	drawMenuStrip(c) {
		const w = c.width, h = c.height, P = this.palette;
		this.#fill(P.menuStrip, 0, 0, w, h);
		this.#fill(P.menuStripShade, 0, h * 0.4, w, h * 0.6);
		this.#fill(P.menuStripShade, 0, h * 0.5, w, h * 0.5);
	}

	drawMenu(c, paddingDisabled) {
		const w = c.width, h = c.height, P = this.palette;
		this.#fill(P.controlBright, 0, 0, w, h);
		if (!paddingDisabled) this.#fill(P.control, 1, 0, 22, h);
		this.#outline(P.outlineNormal, 0, 0, w, h);
	}

	drawMenuRightArrow(c) {
		this.renderer.setDrawColor(this.palette.symbol);
		this.drawArrowRight(...this.#symbolBox(c));
	}

	drawShadow(c) {
		const w = c.width, h = c.height, P = this.palette;
		this.#fill(P.shadow, 4, 6, w, h);
		this.#fill(P.shadow, 6, 6, w, h);
		this.#fill(P.shadow, 6, 8, w, h);
	}

	#checkFrame(c, round) {
		const b = c.renderBounds, P = this.palette, hot = c.isHovered;
		if (round) {
			this.#fill(hot ? P.hoverFill : P.controlBright, 1, 1, b.w - 2, b.h - 2);
			this.#shaved(hot ? P.hoverOutline : P.outlineLight, b.x, b.y, b.w, b.h);
		} else {
			this.#fill(hot ? P.hoverFill : P.controlBright, b.x, b.y, b.w, b.h);
			this.#outline(hot ? P.hoverOutline : P.outlineLight, b.x, b.y, b.w, b.h);
		}
		this.#fill(P.inset, b.x + 2, b.y + 2, b.w - 4, b.h - 4);
		this.#fill(P.inset, b.x + 2, b.y + 2, b.w * 0.3, b.h - 4);
		this.#fill(P.inset, b.x + 2, b.y + 2, b.w - 4, b.h * 0.3);
		this.renderer.setDrawColor(hot ? P.hoverEdge : P.insetEdge);
		if (round) {
			this.renderer.drawFilledRect(b.x + 2, b.y + 3, 1, b.h - 5);
			this.renderer.drawFilledRect(b.x + 3, b.y + 2, b.w - 5, 1);
		} else {
			this.renderer.drawFilledRect(b.x + 2, b.y + 2, 1, b.h - 4);
			this.renderer.drawFilledRect(b.x + 2, b.y + 2, b.w - 4, 1);
		}
		return b;
	}

	drawRadioButton(c, selected, _depressed) {
		const b = this.#checkFrame(c, true);
		if (selected) this.#fill(this.palette.radioDot, b.x + 2, b.y + 2, b.w - 4, b.h - 4);
	}

	drawCheckBox(c, selected, depressed) {
		this.#checkFrame(c, false);
		if (!depressed && !selected) return;
		this.renderer.setDrawColor(depressed ? this.palette.pressedCheck : Colors.Black);
		this.drawCheck(...this.#symbolBox(c));
	}

	drawGroupBox(c, textStart, textHeight, textWidth) {
		const b = c.renderBounds, r = this.renderer;
		const half = Math.trunc(textHeight * 0.5);
		const y = b.y + half, h = b.h - half;
		const leftW = textWidth > 0 ? Math.max(0, textStart - 3) : b.w - 2;
		const rightX = b.x + 1 + textStart + textWidth;
		const rightW = textWidth > 0 ? Math.max(0, b.w - textStart - textWidth - 2) : 0;
		r.setDrawColor(this.palette.gloss);
		if (leftW > 0) r.drawFilledRect(b.x + 1, y + 1, leftW, 1);
		if (rightW > 0) r.drawFilledRect(rightX, y + 1, rightW, 1);
		r.drawFilledRect(b.x + 1, y + h - 1, b.w - 2, 1);
		r.drawFilledRect(b.x + 1, y + 1, 1, h);
		r.drawFilledRect(b.x + b.w - 2, y + 1, 1, h - 1);
		r.setDrawColor(this.palette.insetEdge);
		if (leftW > 0) r.drawFilledRect(b.x + 1, y, leftW, 1);
		if (rightW > 0) r.drawFilledRect(rightX, y, rightW, 1);
		r.drawFilledRect(b.x + 1, y + h - 1, b.w - 2, 1);
		r.drawFilledRect(b.x, y + 1, 1, h - 1);
		r.drawFilledRect(b.x + b.w - 1, y + 1, 1, h - 1);
	}

	drawTextBox(c) {
		const b = c.renderBounds, r = this.renderer, P = this.palette;
		this.#fill(Colors.White, 1, 1, b.w - 2, b.h - 2);
		r.setDrawColor(P.outlineLight);
		r.drawFilledRect(b.x + 1, b.y, b.w - 2, 1);
		r.drawFilledRect(b.x, b.y + 1, 1, b.h - 2);
		r.setDrawColor(P.outlineLighter);
		r.drawFilledRect(b.x + 1, b.y + b.h - 1, b.w - 2, 1);
		r.drawFilledRect(b.x + b.w - 1, b.y + 1, 1, b.h - 2);
		if (c.hasFocus) this.#outline(P.focusRing, b.x, b.y, b.w, b.h);
	}

	drawTabButton(c, active, _dir) {
		const b = c.renderBounds, P = this.palette, hot = c.isHovered || active;
		this.#fill(hot ? P.controlBright : P.control, 1, 1, b.w - 2, b.h - 1);
		this.#fill(hot ? P.control : P.controlDark, 1, b.h * 0.5, b.w - 2, b.h * 0.5 - 1);
		this.#shaved(P.controlBright, 1, 1, b.w - 2, b.h);
		this.#shaved(P.border, 0, 0, b.w, b.h);
	}

	drawTabControl(c) {
		const b = c.renderBounds;
		this.#fill(this.palette.control, b.x, b.y, b.w, b.h);
		this.#outline(this.palette.border, b.x, b.y, b.w, b.h);
	}

	drawTabTitleBar(c) {
		const b = c.renderBounds;
		this.#fill(this.palette.tabTitle, b.x, b.y, b.w, b.h);
		this.#outline(this.palette.border, b.x, b.y, b.w, b.h + 1);
	}

	drawGenericPanel(c) {
		const b = c.renderBounds;
		this.#fill(this.palette.bg, b.x, b.y, b.w, b.h);
		this.#outline(this.palette.outlineLighter, b.x, b.y, b.w, b.h);
	}

	drawWindow(c, topHeight, inFocus) {
		const b = c.renderBounds, r = this.renderer, P = this.palette, border = 5;
		r.setDrawColor(inFocus ? P.windowActive : P.windowInactive);
		r.drawFilledRect(b.x + 1, b.y + 1, b.w - 2, topHeight - 1);
		r.drawFilledRect(b.x + 1, b.y + topHeight - 1, border, b.h - 2 - topHeight);
		r.drawFilledRect(b.x + b.w - border, b.y + topHeight - 1, border, b.h - 2 - topHeight);
		r.drawFilledRect(b.x + 1, b.y + b.h - border, b.w - 2, border);
		this.#fill(P.windowInner, b.x + border + 1, b.y + topHeight, b.w - border * 2 - 2, b.h - topHeight - border - 1);
		this.#shaved(P.glossEdge, b.x + 1, b.y + 1, b.w - 2, b.h - 2);
		this.#outline(P.outlineNormal, b.x + border, b.y + topHeight - 1, b.w - 10, b.h - topHeight - (border - 1));
		this.#shaved(P.border, b.x, b.y, b.w, b.h);
	}

	drawScrollBar(c, _horizontal, depressed) {
		const b = c.renderBounds;
		this.#fill(depressed ? this.palette.controlDarker : this.palette.controlBright, b.x, b.y, b.w, b.h);
	}

	drawScrollBarBar(c, depressed, hovered, _horizontal) { this.#button(c.width, c.height, depressed, hovered); }

	drawProgressBar(c, horizontal, progress) {
		const b = c.renderBounds, P = this.palette;
		this.#fill(P.controlDark, 1, 1, b.w - 2, b.h - 2);
		if (horizontal) {
			this.#fill(P.progress, 1, 1, Math.max(0, b.w * progress - 2), b.h - 2);
			this.#fill(P.gloss, 1, 1, b.w - 2, b.h * 0.45);
		} else {
			this.#fill(P.progress, 1, 1 + b.h * (1 - progress), b.w - 2, Math.max(0, b.h * progress - 2));
			this.#fill(P.gloss, 1, 1, b.w * 0.45, b.h - 2);
		}
		this.#shaved(P.gloss, 1, 1, b.w - 2, b.h - 2);
		this.#shaved(P.glossFaint, 2, 2, b.w - 4, b.h - 4);
		this.#shaved(P.border, b.x, b.y, b.w, b.h);
	}

	drawListBox(c) {
		const b = c.renderBounds;
		this.#fill(this.palette.controlBright, b.x, b.y, b.w, b.h);
		this.#outline(this.palette.border, b.x, b.y, b.w, b.h);
	}

	drawListBoxLine(c, selected, _even) {
		const b = c.renderBounds;
		if (selected) this.#fill(this.palette.highlightBorder, b.x, b.y, b.w, b.h);
		else if (c.isHovered) this.#fill(this.palette.highlightBG, b.x, b.y, b.w, b.h);
	}

	drawSlider(c, horizontal, numNotches, barSize) {
		const b = c.renderBounds, P = this.palette;
		let { x, y, w, h } = b;
		if (horizontal) { y += Math.trunc(h * 0.4); h -= Math.trunc(h * 0.8); } else { x += Math.trunc(w * 0.4); w -= Math.trunc(w * 0.8); }
		this.#fill(P.bgDark, x, y, w, h);
		this.#outline(P.controlDarker, x, y, w, h);
		if (!numNotches) return;
		this.renderer.setDrawColor(P.outlineLight);
		const span = (horizontal ? b.w : b.h) - barSize;
		for (let i = 0; i <= numNotches; i++) {
			const at = barSize * 0.5 + (span * i) / numNotches;
			if (horizontal) this.renderer.drawFilledRect(b.x + at, y + h + 1, 1, 3);
			else this.renderer.drawFilledRect(x + w + 1, b.y + at, 3, 1);
		}
	}

	drawSlideButton(c, depressed, _horizontal) { this.#button(c.width, c.height, depressed, c.isHovered); }
	drawComboBox(c, _down, _menuOpen) { this.drawTextBox(c); }

	drawToolTip(c) {
		const b = c.renderBounds;
		this.#fill(this.palette.toolTipBackground, b.x - 3, b.y - 3, b.w + 6, b.h + 6);
		this.#outline(this.palette.toolTipBorder, b.x - 3, b.y - 3, b.w + 6, b.h + 6);
	}

	drawScrollButton(c, direction, depressed, _hovered, _disabled) {
		this.#button(c.width, c.height, depressed, false);
		this.renderer.setDrawColor(this.palette.symbol);
		const box = this.#symbolBox(c);
		if (direction === Pos.Top) this.drawArrowUp(...box);
		else if (direction === Pos.Bottom) this.drawArrowDown(...box);
		else if (direction === Pos.Left) this.drawArrowLeft(...box);
		else this.drawArrowRight(...box);
	}

	drawComboDownArrow(c, _hovered, _down, _open, _disabled) {
		this.renderer.setDrawColor(this.palette.symbol);
		this.drawArrowDown(...this.#symbolBox(c));
	}

	drawNumericUpDownButton(c, _depressed, up) {
		this.renderer.setDrawColor(this.palette.symbol);
		const box = this.#symbolBox(c);
		if (up) this.drawArrowUp(...box); else this.drawArrowDown(...box);
	}

	drawTreeButton(c, open) {
		const b = c.renderBounds, P = this.palette;
		// Keep an odd box size (11×11 by default) so the 1px +/- bars centre symmetrically.
		const s = Math.max(5, Math.min(b.w - 4, b.h - 4, 11)) | 1;
		const x = b.x + Math.trunc((b.w - s) / 2), y = b.y + Math.trunc((b.h - s) / 2);
		this.#fill(P.controlBright, x, y, s, s);
		this.#outline(P.border, x, y, s, s);
		// The button shows intention, not the current state.
		if (!open) this.renderer.drawFilledRect(x + (s >> 1), y + 2, 1, s - 4);
		this.renderer.drawFilledRect(x + 2, y + (s >> 1), s - 4, 1);
	}

	drawTreeControl(c) { this.drawListBox(c); }

	drawTreeNode(c, open, selected, labelHeight, labelWidth, halfWay, lastBranch, isRoot) {
		if (selected) {
			this.#fill(this.palette.selection, 17, 0, labelWidth + 2, labelHeight - 1);
			this.#outline(this.palette.selectionEdge, 17, 0, labelWidth + 2, labelHeight - 1);
		}
		super.drawTreeNode(c, open, selected, labelHeight, labelWidth, halfWay, lastBranch, isRoot);
	}

	drawStatusBar(c) {
		const b = c.renderBounds;
		this.#fill(this.palette.control, b.x, b.y, b.w, b.h);
		this.#fill(this.palette.outlineLighter, b.x, b.y, b.w, 1);
	}

	drawMenuDivider(c) {
		const b = c.renderBounds;
		this.#fill(this.palette.controlDarker, b.x, b.y, b.w, b.h);
	}

	drawCategoryHolder(c) { this.drawListBox(c); }

	drawCategoryInner(c, collapsed) {
		const b = c.renderBounds, P = this.palette;
		this.#fill(collapsed ? P.controlDark : P.control, b.x, b.y, b.w, collapsed ? b.h : 20);
		this.#outline(P.outlineLight, b.x, b.y, b.w, b.h);
	}
}
