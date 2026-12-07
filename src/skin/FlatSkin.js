import { Color, Colors, Pos } from '../core/types.js';
import { Skin } from './Skin.js';

/**
 * Built-in themes for FlatSkin. A theme is plain data (see Skin.applyTheme);
 * these can be serialised with JSON.stringify, edited and loaded back.
 */
export const FlatThemes = {
	light: {
		name: 'Light',
		font: { face: 'Ubuntu, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif', size: 12 },
		metrics: { radius: 4, frameRadius: 2, windowRadius: 7, tabStyle: 'underline' },
		palette: {
			background: '#e7e9ee', panel: '#f5f6f8', panelAlt: '#eceef2',
			surface: '#ffffff', surfaceHover: '#f2f5fa', surfaceDown: '#e1e6ee',
			input: '#ffffff', border: '#c4cad4', borderStrong: '#9aa2ae',
			text: '#1d2127', textDim: '#69717d', textDisabled: '#a7adb6',
			accent: '#2f6fed', accentText: '#ffffff',
			titleBar: '#e3e6ec', titleBarInactive: '#eef0f3',
			tabInactive: '#dfe3ea', tabInactiveHover: '#eaedf3',
			track: '#d3d8e0', thumb: '#b9c0ca', thumbHover: '#9ea6b2',
			tooltip: '#2a2e35', tooltipText: '#f2f4f7',
			shadow: '#0000002e', modal: '#10141a73',
			danger: '#e5484d', success: '#30a46c', warning: '#e8a317',
		},
	},
	dark: {
		name: 'Dark',
		font: { face: 'Ubuntu, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif', size: 12 },
		metrics: { radius: 4, frameRadius: 2, windowRadius: 7, tabStyle: 'underline' },
		palette: {
			background: '#18191c', panel: '#232529', panelAlt: '#1e2023',
			surface: '#2f3237', surfaceHover: '#393c42', surfaceDown: '#282a2e',
			input: '#1b1c1f', border: '#3d4047', borderStrong: '#575b64',
			text: '#e4e6ea', textDim: '#9a9fa8', textDisabled: '#5f636b',
			accent: '#4d8dff', accentText: '#ffffff',
			titleBar: '#2b2d32', titleBarInactive: '#25272b',
			tabInactive: '#1b1d21', tabInactiveHover: '#282b31',
			track: '#3a3d44', thumb: '#4a4e56', thumbHover: '#5d626c',
			tooltip: '#e4e6ea', tooltipText: '#1d1f23',
			shadow: '#00000073', modal: '#00000080',
			danger: '#ec5d5e', success: '#3cb179', warning: '#f0b429',
		},
	},
	studioLight: {
		name: 'Studio Light',
		font: { face: 'Ubuntu, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif', size: 12 },
		metrics: { radius: 5, frameRadius: 3, windowRadius: 8, tabStyle: 'connected' },
		palette: {
			background: '#f4f4f6', panel: '#f6f6f8', panelAlt: '#ebebee',
			surface: '#ffffff', surfaceHover: '#f0f1f4', surfaceDown: '#e2e3e8',
			input: '#ffffff', border: '#c5c7ce', borderStrong: '#9598a3',
			text: '#161b33', textDim: '#5c606b', textDisabled: '#9ca0ab',
			accent: '#e87e0c', accentText: '#ffffff',
			titleBar: '#ebebee', titleBarInactive: '#f1f1f4',
			tabInactive: '#dfe1e6', tabInactiveHover: '#e9ebef',
			track: '#d0d7e8', thumb: '#a5b1cf', thumbHover: '#8493b8',
			tooltip: '#161b33f5', tooltipText: '#f1f4fb',
			shadow: '#00000033', modal: '#10142466',
			danger: '#d93829', success: '#1c9658', warning: '#d4860a',
		},
	},
};

/**
 * A modern, texture-free skin drawn with the renderer's anti-aliased shapes:
 * rounded corners, soft shadows and crisp symbols at any scale. Colours come
 * from a palette, so it can be re-themed at runtime — `FlatThemes.light` and
 * `FlatThemes.dark` are included, and any theme JSON can be applied.
 */
export class FlatSkin extends Skin {
	/**
	 * @param {import('../render/Renderer.js').Renderer} renderer
	 * @param {object|string} [theme] a theme object, or the name of a built-in one
	 */
	constructor(renderer, theme = 'light') {
		super(renderer);
		this.applyTheme(FlatThemes.light);
		if (theme !== 'light') this.applyTheme(typeof theme === 'string' ? FlatThemes[theme] : theme);
	}

	/** Derives every control colour from the palette. */
	derivePalette() {
		const P = this.palette, k = this.colors;
		const soft = (c, a) => c.withAlpha(Math.round(a * 255));
		k.window.titleActive = P.text;
		k.window.titleInactive = P.textDim;
		Object.assign(k.label, { default: P.text, bright: P.textDim, dark: P.text, highlight: P.accent });
		Object.assign(k.tree, { lines: soft(P.textDim, 0.35), normal: P.text, hover: P.accent, selected: P.accentText });
		Object.assign(k.button, { normal: P.text, hover: P.text, down: P.text, disabled: P.textDisabled });
		Object.assign(k.tab.active, { normal: P.text, hover: P.text, down: P.text, disabled: P.textDisabled });
		Object.assign(k.tab.inactive, { normal: P.textDim, hover: P.text, down: P.text, disabled: P.textDisabled });
		Object.assign(k.properties, {
			lineNormal: P.border, lineSelected: P.accent, lineHover: P.borderStrong,
			columnNormal: P.panel, columnSelected: soft(P.accent, 0.18), columnHover: P.surfaceHover,
			labelNormal: P.text, labelSelected: P.text, labelHover: P.text,
			border: P.panelAlt, title: P.text,
		});
		k.category.header = P.text;
		k.category.headerClosed = P.textDim;
		const line = { text: P.text, textHover: P.text, textSelected: P.accentText, button: Colors.Transparent, buttonHover: soft(P.accent, 0.14), buttonSelected: P.accent };
		Object.assign(k.category.line, line);
		Object.assign(k.category.lineAlt, line, { button: soft(P.text, 0.03) });
		k.modalBackground = P.modal;
		k.tooltipText = P.tooltipText;

		k.accent = P.accent;
		k.accentText = P.accentText;
		k.surface = P.surface;
		k.surfaceHover = P.surfaceHover;
		k.surfaceDown = P.surfaceDown;
		k.border = P.border;
		k.track = P.track;
		k.textDim = P.textDim;
		k.shadow = P.shadow;
		k.selectionText = P.accentText;
		Object.assign(k.graph, { background: P.input, grid: soft(P.text, 0.08), axis: soft(P.text, 0.3), text: P.textDim });
		k.graph.series = [P.accent, P.warning, P.success, P.danger, Color.from('#a371f7'), Color.from('#2bb6c9')];
		Object.assign(k.toast, { background: P.tooltip, text: P.tooltipText, info: P.accent, success: P.success, warning: P.warning, error: P.danger });
		Object.assign(k.console, { info: P.text, warn: P.warning, error: P.danger, debug: P.textDim });
		/** Suggested canvas background. */
		this.background = P.background;

		// Precomputed derived colours used in hot draw paths (zero per-frame Color allocations).
		this._accentDown = P.accent.lerp(Colors.Black, 0.15);
		this._focusRing = this.#soft(P.accent, 0.3);
		this._kbdHighlight = this.#soft(P.accent, 0.8);
		this._menuHover = this.#soft(P.accent, 0.16);
		// Opaque mix with the input surface so unfocused selections keep crisp white-text contrast
		// under linear-light (-srgb) blending across both light and dark themes.
		this._rowSelDim = P.accent.lerp(P.input, 0.35);
		this._rowHover = this.#soft(P.accent, 0.12);
		this._rowAlt = this.#soft(P.text, 0.025);
	}

	get #radius() { return this.metrics.radius ?? 4; }
	/**
	 * Corner radius of frames whose contents reach their edges (lists, panels): small
	 * enough that square contents one pixel inside never poke past the rounded corner.
	 */
	get #frameRadius() { return this.metrics.frameRadius ?? 2; }

	#soft(c, a) { return c.withAlpha(Math.round(c.a * a)); }

	/** Rounded control body; `inset` shrinks it on every side. */
	#body(c, fill, border, inset = 0, radius = this.#radius) {
		this.renderer.drawRoundedRect(inset, inset, c.width - inset * 2, c.height - inset * 2, radius, fill, border, border ? 1 : 0);
	}

	// --- containers ----------------------------------------------------------------------------

	drawGenericPanel(c) { this.#body(c, this.palette.panel, this.palette.border, 0, this.#frameRadius); }

	drawWindow(c, topHeight, inFocus) {
		const r = this.renderer, P = this.palette, w = c.width, h = c.height, R = this.metrics.windowRadius ?? 7;
		r.drawRoundedRect(0, 0, w, h, R, P.panel, inFocus ? P.borderStrong : P.border, 1);
		r.pushClip();
		r.clipTo(0, 0, w, topHeight);
		r.drawRoundedRect(0, 0, w, h, R, inFocus ? P.titleBar : P.titleBarInactive, inFocus ? P.borderStrong : P.border, 1);
		r.popClip();
		r.setDrawColor(P.border);
		r.drawFilledRect(1, topHeight - 1, w - 2, 1);
	}

	drawShadow(c) {
		const R = c.isMenuComponent ? this.#radius : this.metrics.windowRadius ?? 7;
		this.renderer.drawShadow(0, 3, c.width, c.height, R, c.isMenuComponent ? 8 : 14, this.palette.shadow);
	}

	drawModalControl(control) {
		if (!control.shouldDrawBackground) return;
		this.renderer.setDrawColor(this.palette.modal);
		this.renderer.drawFilledRect(0, 0, control.width, control.height);
	}

	#titleButton(c, depressed, hovered, disabled, hot) {
		const r = this.renderer, s = Math.min(c.width, c.height) - 8;
		const x = (c.width - s) / 2, y = (c.height - s) / 2;
		if (!disabled && (hovered || depressed)) r.drawRoundedRect(x, y, s, s, 4, depressed ? hot.lerp(Colors.Black, 0.15) : hot);
		return [c.width / 2, c.height / 2, Math.max(6, s * 0.42)];
	}

	drawWindowCloseButton(c, depressed, hovered, disabled) {
		const P = this.palette;
		const [x, y, s] = this.#titleButton(c, depressed, hovered, disabled, P.danger);
		this.drawCross(x, y, s * 0.8, hovered && !disabled ? Colors.White : disabled ? P.textDisabled : P.textDim, 1.5);
	}

	drawWindowMaximizeButton(c, depressed, hovered, disabled, maximized) {
		const P = this.palette, r = this.renderer;
		const [x, y, s] = this.#titleButton(c, depressed, hovered, disabled, P.surfaceHover);
		const col = disabled ? P.textDisabled : P.textDim;
		if (maximized) {
			r.drawRoundedRect(x - s / 2 + 2, y - s / 2, s - 2, s - 2, 1.5, null, col, 1.2);
			r.drawRoundedRect(x - s / 2, y - s / 2 + 2, s - 2, s - 2, 1.5, P.titleBar, col, 1.2);
		} else {
			r.drawRoundedRect(x - s / 2, y - s / 2, s, s, 1.5, null, col, 1.2);
		}
	}

	drawWindowMinimizeButton(c, depressed, hovered, disabled) {
		const P = this.palette;
		const [x, y, s] = this.#titleButton(c, depressed, hovered, disabled, P.surfaceHover);
		this.renderer.drawLine(x - s / 2, y + s / 4, x + s / 2, y + s / 4, 1.5, disabled ? P.textDisabled : P.textDim);
	}

	drawGroupBox(c, textStart, textHeight, textWidth) {
		const r = this.renderer, w = c.width, h = c.height, top = Math.trunc(textHeight / 2);
		const gap0 = textStart - 4, gap1 = textStart + textWidth + 2;
		// The frame is drawn in three clipped pieces that leave a gap for the caption.
		const piece = (x, y, pw, ph) => {
			r.pushClip();
			r.clipTo(x, y, pw, ph);
			r.drawRoundedRect(0, top, w, h - top, this.#radius, null, this.palette.border, 1);
			r.popClip();
		};
		piece(0, 0, gap0, h);
		piece(gap1, 0, w - gap1, h);
		piece(gap0, top + 2, gap1 - gap0, h);
	}

	drawStatusBar(c) {
		const r = this.renderer, P = this.palette;
		r.setDrawColor(P.panelAlt);
		r.drawFilledRect(0, 0, c.width, c.height);
		r.setDrawColor(P.border);
		r.drawFilledRect(0, 0, c.width, 1);
	}

	// --- tabs ------------------------------------------------------------------------------------

	drawTabControl(c) {
		const r = this.metrics.tabStyle === 'connected' ? Math.max(2, this.#frameRadius + 1) : 2;
		this.#body(c, this.palette.panel, this.palette.border, 0, r);
	}

	drawTabTitleBar(c) {
		const r = this.renderer, P = this.palette;
		r.setDrawColor(P.titleBar);
		r.drawFilledRect(0, 0, c.width, c.height);
		r.setDrawColor(P.border);
		r.drawFilledRect(0, c.height - 1, c.width, 1);
	}

	drawTabButton(c, active, dir) {
		const r = this.renderer, P = this.palette, w = c.width, h = c.height;
		if (this.metrics.tabStyle === 'connected') {
			this.#drawConnectedTabButton(c, active, dir, r, P, w, h);
			return;
		}
		if (active) {
			r.setDrawColor(P.panel);
			r.drawFilledRect(0, 0, w, h);
		} else if (c.isHovered) {
			r.drawRoundedRect(1, 1, w - 2, h - 2, 3, P.surfaceHover);
		}
		if (!active) return;
		// The accent line sits on the edge facing the page.
		r.setDrawColor(P.accent);
		if (dir === Pos.Bottom) r.drawFilledRect(0, 0, w, 2);
		else if (dir === Pos.Left) r.drawFilledRect(w - 2, 0, 2, h);
		else if (dir === Pos.Right) r.drawFilledRect(0, 0, 2, h);
		else r.drawFilledRect(0, h - 2, w, 2);
	}

	/**
	 * Connected tab style: the active tab merges seamlessly into the TabControl body
	 * with matching fill and no dividing seam, while inactive tabs sit slightly recessed.
	 */
	#drawConnectedTabButton(c, active, dir, r, P, w, h) {
		const rad = Math.max(2, Math.min(5, this.#radius - 1));
		const inactiveFill = c.isHovered ? (P.tabInactiveHover ?? P.surfaceHover) : (P.tabInactive ?? P.panelAlt);
		if (dir === Pos.Bottom) {
			if (active) {
				r.drawRoundedRect(0, -4, w, h + 4, rad, P.panel, P.border, 1);
				r.setDrawColor(P.panel);
				r.drawFilledRect(1, 0, Math.max(0, w - 2), 4);
				r.drawFilledRect(0, -5, w, 4);
				r.setDrawColor(P.border);
				r.drawFilledRect(0, 0, 1, 4);
				r.drawFilledRect(Math.max(0, w - 1), 0, 1, 4);
			} else {
				r.drawRoundedRect(0, -1, w, Math.max(4, h - 1), rad, inactiveFill, P.border, 1);
				r.setDrawColor(inactiveFill);
				r.drawFilledRect(1, 0, Math.max(0, w - 2), 3);
				r.setDrawColor(P.border);
				r.drawFilledRect(0, 0, 1, 3);
				r.drawFilledRect(Math.max(0, w - 1), 0, 1, 3);
			}
		} else if (dir === Pos.Left) {
			if (active) {
				r.drawRoundedRect(0, 0, w + 4, h, rad, P.panel, P.border, 1);
				r.setDrawColor(P.panel);
				r.drawFilledRect(w - 3, 1, 4, Math.max(0, h - 2));
				r.drawFilledRect(w + 1, 0, 4, h);
				r.setDrawColor(P.border);
				r.drawFilledRect(Math.max(0, w - 3), 0, 4, 1);
				r.drawFilledRect(Math.max(0, w - 3), Math.max(0, h - 1), 4, 1);
			} else {
				r.drawRoundedRect(2, 0, Math.max(4, w - 1), h, rad, inactiveFill, P.border, 1);
				r.setDrawColor(inactiveFill);
				r.drawFilledRect(Math.max(2, w - 3), 1, 3, Math.max(0, h - 2));
				r.setDrawColor(P.border);
				r.drawFilledRect(Math.max(2, w - 3), 0, 3, 1);
				r.drawFilledRect(Math.max(2, w - 3), Math.max(0, h - 1), 3, 1);
			}
		} else if (dir === Pos.Right) {
			if (active) {
				r.drawRoundedRect(-4, 0, w + 4, h, rad, P.panel, P.border, 1);
				r.setDrawColor(P.panel);
				r.drawFilledRect(0, 1, 4, Math.max(0, h - 2));
				r.drawFilledRect(-5, 0, 4, h);
				r.setDrawColor(P.border);
				r.drawFilledRect(0, 0, 4, 1);
				r.drawFilledRect(0, Math.max(0, h - 1), 4, 1);
			} else {
				r.drawRoundedRect(-1, 0, Math.max(4, w - 1), h, rad, inactiveFill, P.border, 1);
				r.setDrawColor(inactiveFill);
				r.drawFilledRect(0, 1, 3, Math.max(0, h - 2));
				r.setDrawColor(P.border);
				r.drawFilledRect(0, 0, 3, 1);
				r.drawFilledRect(0, Math.max(0, h - 1), 3, 1);
			}
		} else {
			if (active) {
				r.drawRoundedRect(0, 0, w, h + 4, rad, P.panel, P.border, 1);
				r.setDrawColor(P.panel);
				r.drawFilledRect(1, h - 3, Math.max(0, w - 2), 4);
				r.drawFilledRect(0, h + 1, w, 4);
				r.setDrawColor(P.border);
				r.drawFilledRect(0, Math.max(0, h - 3), 1, 4);
				r.drawFilledRect(Math.max(0, w - 1), Math.max(0, h - 3), 1, 4);
			} else {
				r.drawRoundedRect(0, 2, w, Math.max(4, h - 1), rad, inactiveFill, P.border, 1);
				r.setDrawColor(inactiveFill);
				r.drawFilledRect(1, Math.max(2, h - 3), Math.max(0, w - 2), 3);
				r.setDrawColor(P.border);
				r.drawFilledRect(0, Math.max(2, h - 3), 1, 3);
				r.drawFilledRect(Math.max(0, w - 1), Math.max(2, h - 3), 1, 3);
			}
		}
	}

	// --- buttons -------------------------------------------------------------------------------

	drawButton(c, depressed, hovered, disabled) {
		const P = this.palette;
		const fill = disabled ? P.panelAlt : depressed ? P.surfaceDown : hovered ? P.surfaceHover : P.surface;
		this.#body(c, fill, hovered && !disabled ? P.borderStrong : P.border);
	}

	drawRadioButton(c, selected, depressed) {
		const r = this.renderer, P = this.palette, s = Math.min(c.width, c.height);
		const cx = c.width / 2, cy = c.height / 2, rad = s / 2 - 0.5;
		const dim = c.disabled ? 0.5 : 1;
		r.pushOpacity(dim);
		if (selected) {
			r.drawCircle(cx, cy, rad, depressed ? this._accentDown : P.accent);
			r.drawCircle(cx, cy, rad * 0.4, P.accentText);
		} else {
			r.drawCircle(cx, cy, rad, depressed ? P.surfaceDown : P.input, c.isHovered ? P.accent : P.borderStrong, 1);
		}
		r.popOpacity();
	}

	drawCheckBox(c, selected, depressed) {
		const r = this.renderer, P = this.palette, s = Math.min(c.width, c.height);
		const x = (c.width - s) / 2, y = (c.height - s) / 2;
		r.pushOpacity(c.disabled ? 0.5 : 1);
		if (selected) {
			r.drawRoundedRect(x, y, s, s, 3, depressed ? this._accentDown : P.accent);
			this.drawCheckMark(x, y, s, P.accentText, Math.max(1.5, s * 0.13));
		} else {
			r.drawRoundedRect(x, y, s, s, 3, depressed ? P.surfaceDown : P.input, c.isHovered ? P.accent : P.borderStrong, 1);
		}
		r.popOpacity();
	}

	// --- text input ------------------------------------------------------------------------------

	drawTextBox(c) {
		const P = this.palette, r = this.renderer;
		if (c.disabled) return this.#body(c, P.panelAlt, P.border);
		this.#body(c, P.input, c.hasFocus ? P.accent : c.isHovered ? P.borderStrong : P.border);
		if (c.hasFocus) r.drawRoundedRect(-1, -1, c.width + 2, c.height + 2, this.#radius + 1, null, this._focusRing, 2);
	}

	drawKeyboardHighlight(_c, x, y, w, h, offset) {
		const o = offset - 1;
		this.renderer.drawRoundedRect(x + o, y + o, w - o * 2, h - o * 2, this.#radius, null, this._kbdHighlight, 1.5);
	}

	drawHighlight(control) {
		const r = this.renderer;
		r.setDrawColor(this.palette.accent);
		r.drawFilledRect(0, 0, control.width, control.height);
	}

	drawComboBox(c, down, menuOpen) {
		const P = this.palette;
		const fill = c.disabled ? P.panelAlt : down ? P.surfaceDown : c.isHovered ? P.surfaceHover : P.surface;
		this.#body(c, fill, menuOpen ? P.accent : c.isHovered ? P.borderStrong : P.border);
	}

	drawComboDownArrow(c, _hovered, down, open, disabled) {
		const P = this.palette;
		this.drawChevron(c.width / 2, c.height / 2 + (down ? 1 : 0), 7, open ? 'up' : 'down', disabled ? P.textDisabled : P.textDim);
	}

	drawNumericUpDownButton(c, depressed, up) {
		const r = this.renderer, P = this.palette;
		if (depressed || c.isHovered) r.drawRoundedRect(1, 0, c.width - 2, c.height, 2, depressed ? P.surfaceDown : P.surfaceHover);
		this.drawChevron(c.width / 2, c.height / 2, Math.min(6, c.width - 4), up ? 'up' : 'down', c.disabled ? P.textDisabled : P.textDim, 1.25);
	}

	// --- menus ---------------------------------------------------------------------------------

	drawMenuStrip(c) {
		const r = this.renderer, P = this.palette;
		r.setDrawColor(P.panel);
		r.drawFilledRect(0, 0, c.width, c.height);
		r.setDrawColor(P.border);
		r.drawFilledRect(0, c.height - 1, c.width, 1);
	}

	drawMenu(c, _paddingDisabled) {
		this.#body(c, this.palette.surface, this.palette.border);
	}

	drawMenuItem(c, submenuOpen, checked) {
		const r = this.renderer, P = this.palette;
		const highlighted = submenuOpen || (c.isHighlighted ?? c.isHovered);
		if (highlighted && !c.disabled) r.drawRoundedRect(2, 1, c.width - 4, c.height - 2, 3, c.onStrip ? P.surfaceHover : this._menuHover);
		if (checked) this.drawCheckMark(6, c.height / 2 - 6, 12, P.accent, 1.75);
	}

	drawMenuRightArrow(c) { this.drawChevron(c.width / 2, c.height / 2, 7, 'right', this.palette.textDim, 1.25); }

	drawMenuDivider(c) {
		const r = this.renderer;
		r.setDrawColor(this.palette.border);
		r.drawFilledRect(0, Math.trunc(c.height / 2), c.width, 1);
	}

	drawToolTip(c) {
		const r = this.renderer, b = c.renderBounds, P = this.palette;
		r.drawShadow(b.x - 4, b.y - 2, b.w + 8, b.h + 6, 4, 6, P.shadow);
		r.drawRoundedRect(b.x - 4, b.y - 3, b.w + 8, b.h + 6, 4, P.tooltip);
	}

	// --- scrolling -------------------------------------------------------------------------------

	drawScrollBar(c, _horizontal, _depressed) {
		const P = this.palette;
		this.#body(c, P.panelAlt, P.border, 0, this.#frameRadius);
	}

	drawScrollBarBar(c, depressed, hovered, horizontal) {
		const P = this.palette, r = this.renderer;
		const pad = 3, w = c.width, h = c.height;
		const thick = horizontal ? h - pad * 2 : w - pad * 2;
		const color = depressed ? P.accent : hovered ? P.thumbHover : P.thumb;
		const border = depressed ? P.accent : P.borderStrong;
		if (horizontal) r.drawRoundedRect(1, pad, w - 2, thick, thick / 2, color, border, 1);
		else r.drawRoundedRect(pad, 1, thick, h - 2, thick / 2, color, border, 1);
	}

	drawScrollButton(c, direction, depressed, hovered, disabled) {
		const r = this.renderer, P = this.palette;
		const fill = disabled ? P.panelAlt : depressed ? P.surfaceDown : hovered ? P.surfaceHover : P.surface;
		this.#body(c, fill, hovered && !disabled ? P.borderStrong : P.border, 1, this.#frameRadius);
		const dir = direction === Pos.Top ? 'up' : direction === Pos.Bottom ? 'down' : direction === Pos.Left ? 'left' : 'right';
		this.drawChevron(c.width / 2, c.height / 2, Math.min(7, Math.min(c.width, c.height) - 6), dir, disabled ? P.textDisabled : P.textDim, 1.25);
	}

	// --- value controls --------------------------------------------------------------------------

	drawProgressBar(c, horizontal, progress) {
		const r = this.renderer, P = this.palette, w = c.width, h = c.height;
		const t = Math.min(w, h), rad = Math.min(t / 2, this.#radius);
		r.drawRoundedRect(0, 0, w, h, rad, P.track);
		if (progress <= 0) return;
		r.pushClip();
		if (horizontal) r.clipTo(0, 0, w * progress, h);
		else r.clipTo(0, h * (1 - progress), w, h * progress);
		r.drawRoundedRect(0, 0, w, h, rad, P.accent);
		r.popClip();
	}

	drawSlider(c, horizontal, numNotches, barSize) {
		const r = this.renderer, P = this.palette, w = c.width, h = c.height;
		const f = c.fraction ?? 0, t = 4, half = barSize / 2;
		r.pushOpacity(c.disabled ? 0.5 : 1);
		if (horizontal) {
			const y = h / 2 - t / 2, span = w - barSize;
			if (numNotches) {
				r.setDrawColor(P.borderStrong);
				for (let i = 0; i <= numNotches; i++) r.drawFilledRect(Math.round(half + (span * i) / numNotches), y + t + 3, 1, 3);
			}
			r.drawRoundedRect(half - t / 2, y, span + t, t, t / 2, P.track);
			r.drawRoundedRect(half - t / 2, y, span * f + t, t, t / 2, P.accent);
		} else {
			const x = w / 2 - t / 2, span = h - barSize;
			if (numNotches) {
				r.setDrawColor(P.borderStrong);
				for (let i = 0; i <= numNotches; i++) r.drawFilledRect(x + t + 3, Math.round(half + (span * i) / numNotches), 3, 1);
			}
			r.drawRoundedRect(x, half - t / 2, t, span + t, t / 2, P.track);
			r.drawRoundedRect(x, half - t / 2 + span * (1 - f), t, span * f + t, t / 2, P.accent);
		}
		r.popOpacity();
	}

	drawSlideButton(c, depressed, _horizontal) {
		const r = this.renderer, P = this.palette;
		const s = Math.min(14, c.width, c.height), cx = c.width / 2, cy = c.height / 2;
		r.drawShadow(cx - s / 2, cy - s / 2 + 1, s, s, s / 2, 2, P.shadow);
		r.drawCircle(cx, cy, s / 2, depressed ? P.surfaceDown : c.isHovered ? P.surfaceHover : P.surface, P.accent, depressed ? 2 : 1.5);
	}

	// --- lists and trees -------------------------------------------------------------------------

	drawListBox(c) { this.#body(c, this.palette.input, this.palette.borderStrong, 0, this.#frameRadius); }

	drawListBoxLine(c, selected, even) {
		const r = this.renderer, P = this.palette;
		if (selected) {
			r.setDrawColor(c.parentHasFocus === false ? this._rowSelDim : P.accent);
			r.drawFilledRect(0, 0, c.width, c.height);
		} else if (c.isHovered) {
			r.setDrawColor(this._rowHover);
			r.drawFilledRect(0, 0, c.width, c.height);
		} else if (!even) {
			r.setDrawColor(this._rowAlt);
			r.drawFilledRect(0, 0, c.width, c.height);
		}
	}

	drawTreeControl(c) { this.drawListBox(c); }

	drawTreeButton(c, open) {
		const r = this.renderer, P = this.palette;
		const size = Math.min(c.width, c.height, 12);
		r.drawRoundedRect((c.width - size) / 2, (c.height - size) / 2, size, size,
			this.#frameRadius, c.isHovered ? P.surfaceHover : P.surface, P.borderStrong, 1);
		this.drawChevron(c.width / 2, c.height / 2, 7, open ? 'down' : 'right', P.textDim, 1.25);
	}

	drawTreeNode(c, open, selected, labelHeight, labelWidth, halfWay, lastBranch, isRoot) {
		if (selected) this.renderer.drawRoundedRect(17, 0, labelWidth + 2, labelHeight - 1, 3, this.palette.accent);
		super.drawTreeNode(c, open, selected, labelHeight, labelWidth, halfWay, lastBranch, isRoot);
	}

	drawCategoryHolder(c) { this.drawListBox(c); }

	drawCategoryInner(c, collapsed) {
		const r = this.renderer, P = this.palette;
		this.#body(c, collapsed ? P.panelAlt : null, P.borderStrong, 0, this.#frameRadius);
		if (collapsed) return;
		r.pushClip();
		r.clipTo(0, 0, c.width, 20);
		r.drawRoundedRect(0, 0, c.width, Math.max(c.height, 24), this.#frameRadius, P.panelAlt, P.borderStrong, 1);
		r.popClip();
		r.setDrawColor(P.borderStrong);
		r.drawFilledRect(0, 19, c.width, 1);
	}

	drawColorDisplay(control, color) {
		const r = this.renderer, w = control.width, h = control.height;
		r.pushClip();
		r.clipTo(0, 0, w, h);
		if (color.a !== 255) this.drawChecker(0, 0, w, h, Math.max(3, Math.trunc(Math.min(w, h) / 4)));
		r.popClip();
		r.drawRoundedRect(0, 0, w, h, 2, color, this.palette.border, 1);
	}

	drawPropertyRow(control, width, beingEdited, hovered) {
		const r = this.renderer, b = control.renderBounds, p = this.colors.properties;
		r.setDrawColor(beingEdited ? p.columnSelected : hovered ? p.columnHover : p.columnNormal);
		r.drawFilledRect(0, b.y, width, b.h);
		r.setDrawColor(p.lineNormal);
		r.drawFilledRect(width, b.y, 1, b.h);
		r.drawFilledRect(b.x, b.y + b.h - 1, b.w, 1);
	}
}
