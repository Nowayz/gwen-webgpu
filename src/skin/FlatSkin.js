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
		metrics: { radius: 4, frameRadius: 2, windowRadius: 7, tabStyle: 'underline', classic: false },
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
		metrics: { radius: 4, frameRadius: 2, windowRadius: 7, tabStyle: 'underline', classic: false },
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
		metrics: { radius: 5, frameRadius: 3, windowRadius: 8, tabStyle: 'connected', classic: false },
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
	classic: {
		name: 'Classic Default',
		font: { face: 'Ubuntu, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif', size: 12 },
		metrics: { radius: 3, frameRadius: 2, windowRadius: 5, tabStyle: 'connected', classic: true },
		palette: {
			background: '#96aaaa', panel: '#e6e6e6', panelAlt: '#dcdcdc',
			surface: '#eaeaea', surfaceHover: '#f1f1f1', surfaceDown: '#6dbef7',
			input: '#ffffff', border: '#525252', borderStrong: '#3e3e3e',
			text: '#494949', textDim: '#727272', textDisabled: '#848484',
			accent: '#308ce6', accentText: '#ffffff',
			titleBar: '#6ec6ef', titleBarInactive: '#63b2d7',
			tabInactive: '#c5c5c5', tabInactiveHover: '#d2d2d2',
			track: '#bdbdbd', thumb: '#dcdcdc', thumbHover: '#ebebeb',
			tooltip: '#fff7a0', tooltipText: '#7c7c7c',
			shadow: '#00000024', modal: '#ffffff33',
			danger: '#c8281e', success: '#46b45a', warning: '#aa6e00',
		},
		colors: {
			window: { titleActive: '#ffffff', titleInactive: '#838383' },
			button: { normal: '#525252', hover: '#2e72b2', down: '#ffffff', disabled: '#7b7b7b' },
			tab: {
				active: { normal: '#1166b6', hover: '#3394f0', down: '#57adff', disabled: '#7b7b7b' },
				inactive: { normal: '#727272', hover: '#494949', down: '#57adff', disabled: '#7b7b7b' },
			},
			tree: { lines: '#cad1d7', normal: '#5e666e', hover: '#3394f0', selected: '#ffffff' },
			properties: {
				lineNormal: '#9c9c9c', lineSelected: '#9c9c9c', lineHover: '#9c9c9c', title: '#434343',
				columnNormal: '#ffffff00', columnSelected: '#76c7ff', columnHover: '#76c7ff3b',
				border: '#d2d3d4', labelNormal: '#737373', labelSelected: '#ffffff', labelHover: '#525252',
			},
			category: {
				header: '#18344a', headerClosed: '#385468',
				line: { text: '#6c6c6c', textHover: '#7c7c7c', textSelected: '#ffffff', button: '#00000008', buttonHover: '#76c7ff1a', buttonSelected: '#f8dc3edb' },
				lineAlt: { text: '#7c7c7c', textHover: '#6c6c6c', textSelected: '#ffffff', button: '#6c6c6c03', buttonHover: '#76c7ff1a', buttonSelected: '#f8dc3edb' },
			},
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
		this._toggleFill = P.accent.lerp(P.surface, 0.68);
		this._toggleHover = P.accent.lerp(P.surface, 0.58);
		this._toggleDown = P.accent.lerp(P.surface, 0.50);
		this._focusRing = this.#soft(P.accent, 0.3);
		this._kbdHighlight = this.#soft(P.accent, 0.8);
		this._menuHover = this.#soft(P.accent, 0.16);
		// Opaque mix with the input surface so unfocused selections keep crisp white-text contrast
		// under linear-light (-srgb) blending across both light and dark themes.
		this._rowSelDim = P.accent.lerp(P.input, 0.35);
		this._rowHover = this.#soft(P.accent, 0.12);
		this._rowAlt = this.#soft(P.text, 0.025);

		// Classic Default (DefaultSkin.png) bevel, gradient, inset and state derivatives.
		const classicGreen = Math.abs(P.success.r - 70) + Math.abs(P.success.g - 180) + Math.abs(P.success.b - 90) < 28;
		const classicBlue = Math.abs(P.accent.r - 48) + Math.abs(P.accent.g - 140) + Math.abs(P.accent.b - 230) < 28;
		this._cPanelBorder = P.panel.lerp(P.border, 0.06);
		this._cPanelTop = P.panel.lerp(P.border, 0.03);
		this._cGroupBorder = P.borderStrong.withAlpha(128);
		this._cBtnTop = P.surface.lerp(Colors.White, 0.14);
		this._cBtnBot = P.panelAlt.lerp(P.border, 0.03);
		this._cBtnHi = P.surface.lerp(Colors.White, 0.50);
		this._cBtnHovTop = P.surfaceHover;
		this._cBtnHovBot = P.surface;
		this._cBtnHovHi = P.surfaceHover.lerp(Colors.White, 0.38);
		this._cBtnHovBorder = P.border.lerp(P.accent, 0.08);
		this._cBtnDownTop = classicBlue ? new Color(112, 193, 248) : P.surfaceDown;
		this._cBtnDownBot = classicBlue ? new Color(77, 173, 241) : P.surfaceDown.lerp(P.accent, 0.36);
		this._cBtnDownHi = classicBlue ? new Color(58, 171, 251) : P.surfaceDown.lerp(P.accent, 0.45);
		this._cBtnDisTop = P.panelAlt.lerp(P.border, 0.11);
		this._cBtnDisBot = P.track;
		this._cBtnDisHi = P.panel;
		this._cBtnDisBorder = P.border.lerp(P.panel, 0.49);
		this._cComboFill = P.panelAlt.lerp(P.border, 0.03);
		this._cComboZone = P.panelAlt.lerp(P.border, 0.19);
		this._cComboHi = P.surface;
		this._cComboHov = P.panel.lerp(Colors.White, 0.06);
		this._cComboHovHi = P.surfaceHover.lerp(Colors.White, 0.15);
		this._cComboDown = classicBlue ? new Color(177, 219, 255) : P.surfaceDown.lerp(Colors.White, 0.44);
		this._cComboDownHi = classicBlue ? new Color(213, 236, 255) : P.surfaceDown.lerp(Colors.White, 0.68);
		this._cComboDis = P.track.lerp(P.border, 0.15);
		this._cComboDisHi = P.track.lerp(P.border, 0.06);
		this._cComboDisBorder = P.border.lerp(P.panel, 0.33);
		this._cUpDownHov = classicBlue ? new Color(112, 168, 218) : P.accent.lerp(P.text, 0.35);
		this._cUpDownDown = classicBlue ? new Color(41, 157, 255) : P.accent;
		this._cTextFill = P.surface.lerp(P.input, 0.28);
		this._cTextInset = P.panelAlt.lerp(P.border, 0.02);
		this._cTextFocusInset = P.input.lerp(P.panel, 0.45);
		this._cTextDisFill = P.track.lerp(Colors.White, 0.03);
		this._cTextDisInset = P.track.lerp(P.border, 0.13);
		this._cTextDisBorder = P.border.lerp(P.panel, 0.18);
		this._cProgBackTop = P.surfaceHover.lerp(Colors.White, 0.18);
		this._cProgBackBot = P.panel;
		this._cProgBackHi = P.input.lerp(P.panel, 0.28);
		this._cProgBorder = P.border.lerp(P.panel, 0.22);
		this._cProgFrontTop = classicGreen ? new Color(94, 245, 119) : P.success.lerp(Colors.White, 0.36);
		this._cProgFrontMid = classicGreen ? new Color(68, 243, 98) : P.success.lerp(Colors.White, 0.22);
		this._cProgFrontBot = classicGreen ? new Color(24, 232, 59) : P.success;
		this._cProgFrontBorder = this._cProgBorder.withAlpha(153);
		this._cValFrontTop = this._cProgFrontTop.withAlpha(165);
		this._cValFrontBot = this._cProgFrontBot.withAlpha(165);
		this._cCheckMark = classicGreen ? new Color(118, 189, 118) : P.success;
		this._cCheckBorder = P.border.lerp(P.panel, 0.07);
		this._cRadioBorder = P.borderStrong.lerp(Colors.Black, 0.12);
		this._cDisBoxFill = P.track.lerp(P.border, 0.34);
		this._cDisBoxHi = P.track.lerp(P.border, 0.12);
		this._cDisBoxBorder = P.border.lerp(P.panel, 0.31);
		this._cDisMark = P.border.lerp(P.panel, 0.10);
		this._cNotch = new Color(0, 0, 0, 100);
		this._cSlideNorm = new Color(210, 210, 210);
		this._cSlideNormHi = new Color(227, 227, 227);
		this._cSlideNormBorder = new Color(108, 108, 108);
		this._cSlideHov = classicBlue ? new Color(160, 212, 221) : P.surfaceHover.lerp(P.accent, 0.25);
		this._cSlideHovHi = classicBlue ? new Color(173, 228, 234) : P.surfaceHover.lerp(Colors.White, 0.3);
		this._cSlideHovBorder = classicBlue ? new Color(82, 116, 143) : P.border.lerp(P.accent, 0.35);
		this._cSlideDown = classicBlue ? new Color(76, 216, 239) : P.surfaceDown;
		this._cSlideDownHi = classicBlue ? new Color(82, 231, 245) : P.surfaceDown.lerp(Colors.White, 0.3);
		this._cSlideDownBorder = classicBlue ? new Color(39, 128, 201) : P.accent;
		this._cSlideDis = new Color(199, 199, 199);
		this._cSlideDisHi = new Color(205, 205, 205);
		this._cSlideDisBorder = new Color(169, 169, 169);
		this._cScrollTrack = P.track.withAlpha(235);
		this._cScrollThumbHi = P.thumb.lerp(Colors.White, 0.45);
		this._cScrollHovHi = P.thumbHover.lerp(Colors.White, 0.45);
		this._cScrollDown = classicBlue ? new Color(99, 202, 255) : P.surfaceDown;
		this._cScrollDownHi = classicBlue ? new Color(171, 226, 255) : P.surfaceDown.lerp(Colors.White, 0.45);
		this._cScrollBtn = P.panelAlt.lerp(P.border, 0.09);
		this._cScrollBtnHi = P.panel.lerp(P.border, 0.04);
		this._cScrollBtnHov = P.panel;
		this._cScrollBtnBorder = P.border;
		this._cScrollArrow = P.borderStrong;
		this._cTabBorder = P.border.lerp(P.borderStrong, 0.25);
		this._cTabActBorder = this._cTabBorder;
		this._cTabActTop = P.panel.lerp(Colors.White, 0.22);
		this._cTabHi = P.panel.lerp(Colors.White, 0.52);
		this._cStripTop = P.surfaceHover;
		this._cStripBot = P.surface.lerp(P.panel, 0.25);
		this._cStripBorder = P.border.lerp(P.panel, 0.39);
		this._cStatusFill = P.panel;
		this._cStatusBorder = P.border.lerp(P.panel, 0.45);
		this._cMenuBg = P.input.lerp(P.panel, 0.08);
		this._cMenuGutter = P.panelAlt.lerp(Colors.White, 0.08);
		this._cMenuGutterLine = P.panel.lerp(P.border, 0.05);
		this._cMenuBorder = P.border.lerp(P.panel, 0.10);
		this._cMenuHovFill = classicBlue ? new Color(132, 183, 241, 135) : this.#soft(P.accent, 0.22);
		this._cMenuHovBorder = classicBlue ? new Color(43, 135, 247, 225) : this.#soft(P.accent, 0.75);
		this._cMenuCheck = new Color(89, 89, 89);
		this._cListSel = classicBlue ? new Color(91, 140, 248) : P.accent;
		this._cListSelDim = this._cListSel.lerp(P.input, 0.32);
		this._cListHov = this._cListSel.withAlpha(102);
		this._cListAlt = P.text.withAlpha(16);
		this._cListBot = P.input.lerp(P.panel, 0.28);
		this._cListInset = P.input.lerp(P.panel, 0.42);
		this._cListBorder = P.border.lerp(P.panel, 0.05);
		this._cTreeBorder = P.border.lerp(P.panel, 0.20);
		this._cTreeSelFill = classicBlue ? new Color(0, 210, 255, 204) : this.#soft(P.accent, 0.72);
		this._cTreeSelBorder = classicBlue ? new Color(0, 168, 255, 230) : P.accent;
		this._cTreeBtnBorder = new Color(99, 99, 99);
		const classicTitle = Math.abs(P.titleBar.r - 110) + Math.abs(P.titleBar.g - 198) + Math.abs(P.titleBar.b - 239) < 28;
		this._cWinBody = P.surface.lerp(P.input, 0.42);
		this._cWinBodyBot = P.panelAlt.lerp(P.border, 0.02);
		this._cWinBodyInact = P.panelAlt.lerp(P.border, 0.03);
		this._cWinBodyInactBot = P.track.lerp(Colors.White, 0.14);
		this._cWinBorder = P.borderStrong.lerp(P.border, 0.42);
		this._cWinTitleL = classicTitle ? new Color(162, 218, 245) : P.titleBar.lerp(Colors.White, 0.36);
		this._cWinTitleM = classicTitle ? new Color(110, 198, 239) : P.titleBar;
		this._cWinTitleR = classicTitle ? new Color(61, 178, 233) : P.titleBar.lerp(P.accent, 0.32);
		this._cWinTitleInactL = classicTitle ? new Color(145, 196, 220) : P.titleBarInactive.lerp(Colors.White, 0.30);
		this._cWinTitleInactM = classicTitle ? new Color(99, 178, 215) : P.titleBarInactive;
		this._cWinTitleInactR = classicTitle ? new Color(55, 160, 209) : P.titleBarInactive.lerp(P.accent, 0.25);
		this._cWinTitleHi = P.titleBar.lerp(Colors.White, 0.62);
		this._cWinTitleInactHi = P.titleBarInactive.lerp(Colors.White, 0.50);
		this._cWinDiv = new Color(152, 152, 152);
		this._cWinBodyHi = P.input.lerp(P.panel, 0.18);
		this._cWinBtnNorm = new Color(255, 255, 255, 179);
		this._cWinBtnHov = new Color(255, 255, 255, 204);
		this._cWinBtnDown = new Color(255, 255, 255, 230);
		this._cWinBtnSym = new Color(127, 127, 127, 205);
		this._cWinBtnShadow = new Color(0, 0, 0, 95);
		this._cCatOpenHdr = classicTitle ? new Color(141, 210, 242) : P.titleBar.lerp(Colors.White, 0.22);
		this._cCatOpenHi = this._cCatOpenHdr.lerp(Colors.White, 0.30);
		this._cCatOpenBorder = new Color(142, 142, 142);
		this._cCatClosedHdr = classicTitle ? new Color(139, 203, 232) : P.titleBar.lerp(P.panelAlt, 0.12);
		this._cCatClosedHi = this._cCatClosedHdr.lerp(Colors.White, 0.28);
		this._cCatClosedBorder = new Color(117, 117, 117);
		this._cTooltipBorder = P.tooltip.lerp(Colors.Black, 0.50);
	}

	get #radius() { return this.metrics.radius ?? 4; }
	/**
	 * Corner radius of frames whose contents reach their edges (lists, panels): small
	 * enough that square contents one pixel inside never poke past the rounded corner.
	 */
	get #frameRadius() { return this.metrics.frameRadius ?? 2; }

	#soft(c, a) { return c.withAlpha(Math.round(c.a * a)); }

	/** Emits a solid rectangle at exact integer device-pixel bounds [dx0, dy0, dx1, dy1]. */
	#dFill(dx0, dy0, dx1, dy1) {
		if (dx1 <= dx0 || dy1 <= dy0) return;
		const r = this.renderer, inv = 1 / ((r.scale * r.pixelRatio) || 1);
		r.drawFilledRect(dx0 * inv - r.offsetX, dy0 * inv - r.offsetY, (dx1 - dx0) * inv, (dy1 - dy0) * inv);
	}

	/** Emits a gradient rectangle at exact integer device-pixel bounds [dx0, dy0, dx1, dy1]. */
	#dGrad(dx0, dy0, dx1, dy1, c00, c10, c01, c11) {
		if (dx1 <= dx0 || dy1 <= dy0) return;
		const r = this.renderer, inv = 1 / ((r.scale * r.pixelRatio) || 1);
		r.drawGradientRect(dx0 * inv - r.offsetX, dy0 * inv - r.offsetY, (dx1 - dx0) * inv, (dy1 - dy0) * inv, c00, c10, c01, c11);
	}

	/** Intersects the clip region with exact integer device-pixel bounds [dx0, dy0, dx1, dy1]. */
	#dClip(dx0, dy0, dx1, dy1) {
		const r = this.renderer;
		if (dx1 <= dx0 || dy1 <= dy0) { r.clipTo(0, 0, 0, 0); return; }
		const inv = 1 / ((r.scale * r.pixelRatio) || 1);
		r.clipTo(dx0 * inv - r.offsetX, dy0 * inv - r.offsetY, (dx1 - dx0) * inv, (dy1 - dy0) * inv);
	}

	/** Emits a rounded rectangle at exact integer device-pixel bounds [dx0, dy0, dx1, dy1]. */
	#dRound(dx0, dy0, dx1, dy1, radius, fill, border = null, borderWidth = 0, fillBottom = null) {
		if (dx1 <= dx0 || dy1 <= dy0) return;
		const r = this.renderer, inv = 1 / ((r.scale * r.pixelRatio) || 1);
		r.drawRoundedRect(dx0 * inv - r.offsetX, dy0 * inv - r.offsetY, (dx1 - dx0) * inv, (dy1 - dy0) * inv, radius, fill, border, borderWidth, fillBottom);
	}

	/** Emits a circle at exact device-pixel centre (dcx, dcy) and radius dr. */
	#dCircle(dcx, dcy, dr, fill, border = null, borderWidth = 0) {
		if (dr <= 0) return;
		const r = this.renderer, inv = 1 / ((r.scale * r.pixelRatio) || 1);
		r.drawCircle(dcx * inv - r.offsetX, dcy * inv - r.offsetY, dr * inv, fill, border, borderWidth);
	}

	/** True when `c` shares its trailing 1-logical-px border with an adjacent visible tab. */
	#hasAdjacentTab(c, horizontal) {
		const kids = c._actualParent?.children;
		if (!kids) return false;
		const edge = horizontal ? c._x + c._w - 1 : c._y + c._h - 1;
		for (let i = 0; i < kids.length; i++) {
			const k = kids[i];
			if (k !== c && !k._hidden && (horizontal ? k._x : k._y) === edge) return true;
		}
		return false;
	}

	/** Rounded control body; `inset` shrinks it on every side, honouring SplitButton `_joinSide`. */
	#body(c, fill, border, inset = 0, radius = this.#radius) {
		const r = this.renderer, f = (r.scale * r.pixelRatio) || 1, BW = Math.max(1, Math.round(f));
		const DI = Math.round(inset * f);
		const join = c._joinSide;
		const X0 = Math.round(r.offsetX * f) + DI, Y0 = Math.round(r.offsetY * f) + DI;
		const X1 = (join === 'right' && inset === 0 ? Math.round((c.width - 1 + r.offsetX) * f) + BW : Math.round((c.width + r.offsetX) * f)) - DI;
		const Y1 = Math.round((c.height + r.offsetY) * f) - DI;
		if (X1 <= X0 || Y1 <= Y0) return;
		if (!join) {
			this.#dRound(X0, Y0, X1, Y1, radius, fill, border, border ? 1 : 0);
			return;
		}
		const PAD = Math.ceil(radius * f) + 4 * BW;
		r.pushClip();
		this.#dClip(X0, Y0, X1, Y1);
		if (join === 'right') this.#dRound(X0, Y0, X1 + PAD, Y1, radius, fill, border, border ? 1 : 0);
		else this.#dRound(X0 - PAD, Y0, X1, Y1, radius, fill, border, border ? 1 : 0);
		r.popClip();
		if (border) {
			r.setDrawColor(border);
			if (join === 'right') this.#dFill(X1 - BW, Y0, X1, Y1);
			else this.#dFill(X0, Y0, X0 + BW, Y1);
		}
	}

	/** Classic GWEN beveled rounded rect: vertical gradient fill, 1px outer border, 1px inner highlight ring. */
	#bevel(x, y, w, h, radius, top, bottom, border, innerHighlight, joinSide = null) {
		if (w <= 0 || h <= 0) return;
		const r = this.renderer, f = (r.scale * r.pixelRatio) || 1, inv = 1 / f, BW = Math.max(1, Math.round(f));
		const X0 = Math.round((x + r.offsetX) * f), Y0 = Math.round((y + r.offsetY) * f);
		const X1 = joinSide === 'right' ? Math.round((x + w - 1 + r.offsetX) * f) + BW : Math.round((x + w + r.offsetX) * f);
		const Y1 = Math.round((y + h + r.offsetY) * f);
		const DW = X1 - X0, DH = Y1 - Y0;
		if (DW <= 0 || DH <= 0) return;
		const innerRad = Math.max(0.5 * inv, radius - BW * inv);
		if (!joinSide) {
			this.#dRound(X0, Y0, X1, Y1, radius, top, border, border ? 1 : 0, bottom ?? top);
			if (innerHighlight && DW > 2 * BW && DH > 2 * BW) {
				this.#dRound(X0 + BW, Y0 + BW, X1 - BW, Y1 - BW, innerRad, null, innerHighlight, 1);
			}
			return;
		}
		const PAD = Math.ceil(radius * f) + 4 * BW;
		const RX0 = joinSide === 'left' ? X0 - PAD : X0;
		const RX1 = joinSide === 'right' ? X1 + PAD : X1;
		r.pushClip();
		this.#dClip(X0, Y0, X1, Y1);
		this.#dRound(RX0, Y0, RX1, Y1, radius, top, border, border ? 1 : 0, bottom ?? top);
		if (innerHighlight && RX1 - RX0 > 2 * BW && DH > 2 * BW) {
			this.#dRound(RX0 + BW, Y0 + BW, RX1 - BW, Y1 - BW, innerRad, null, innerHighlight, 1);
		}
		r.popClip();
		if (innerHighlight && DW > 2 * BW && DH > 2 * BW) {
			r.setDrawColor(innerHighlight);
			if (joinSide === 'right') this.#dFill(X1 - 2 * BW, Y0 + BW, X1 - BW, Y1 - BW);
			else this.#dFill(X0 + BW, Y0 + BW, X0 + 2 * BW, Y1 - BW);
		}
		if (border) {
			r.setDrawColor(border);
			if (joinSide === 'right') this.#dFill(X1 - BW, Y0, X1, Y1);
			else this.#dFill(X0, Y0, X0 + BW, Y1);
		}
	}

	/** Snaps a symbol centre to the device half-pixel symmetry grid. */
	#snapCenter(x, y) {
		const r = this.renderer, k = r.scale * r.pixelRatio * 2;
		return [Math.round((x + r.offsetX) * k) / k - r.offsetX, Math.round((y + r.offsetY) * k) / k - r.offsetY];
	}

	/** Solid filled triangle arrow centred on (x, y). dir: 'up' | 'down' | 'left' | 'right'. */
	#triangle(x, y, span, depth, dir, color) {
		const [cx, cy] = this.#snapCenter(x, y), hs = span * 0.5, hd = depth * 0.5;
		let pts;
		if (dir === 'up') pts = [cx - hs, cy + hd, cx + hs, cy + hd, cx, cy - hd];
		else if (dir === 'left') pts = [cx + hd, cy - hs, cx + hd, cy + hs, cx - hd, cy];
		else if (dir === 'right') pts = [cx - hd, cy - hs, cx - hd, cy + hs, cx + hd, cy];
		else pts = [cx - hs, cy - hd, cx + hs, cy - hd, cx, cy + hd];
		this.renderer.drawPolygon(pts, color);
	}

	/** Classic Default 11×13 pointed home-plate pentagon slider thumb centred on (cx, cy). */
	#classicSliderThumb(cx, cy, horizontal, fill, innerHi, border) {
		const [sx, sy] = this.#snapCenter(cx, cy);
		const r = this.renderer;
		if (horizontal) {
			// 11px wide × 13px tall, flat top (8px sides), 5px pointed tip at bottom
			const x0 = sx - 5, x1 = sx + 5, y0 = sy - 6.5, ym = sy + 1.5, y1 = sy + 6.5;
			r.drawPolygon([x0, y0, x1, y0, x1, ym, sx, y1, x0, ym], fill, border, 1);
			r.drawPolygon([x0 + 1, y0 + 1, x1 - 1, y0 + 1, x1 - 1, ym - 0.4, sx, y1 - 1.3, x0 + 1, ym - 0.4], null, innerHi, 1);
		} else {
			// 13px wide × 11px tall, flat left (8px top/bottom), 5px pointed tip at right
			const x0 = sx - 6.5, xm = sx + 1.5, x1 = sx + 6.5, y0 = sy - 5, y1 = sy + 5;
			r.drawPolygon([x0, y0, xm, y0, x1, sy, xm, y1, x0, y1], fill, border, 1);
			r.drawPolygon([x0 + 1, y0 + 1, xm - 0.4, y0 + 1, x1 - 1.3, sy, xm - 0.4, y1 - 1, x0 + 1, y1 - 1], null, innerHi, 1);
		}
	}

	// --- containers ----------------------------------------------------------------------------

	drawGenericPanel(c) {
		if (this.metrics.classic) {
			const r = this.renderer, f = (r.scale * r.pixelRatio) || 1, BW = Math.max(1, Math.round(f));
			const X0 = Math.round(r.offsetX * f), Y0 = Math.round(r.offsetY * f);
			const X1 = Math.round((c.width + r.offsetX) * f), Y1 = Math.round((c.height + r.offsetY) * f);
			this.#dRound(X0, Y0, X1, Y1, this.#frameRadius, this.palette.surface, this._cPanelBorder, 1);
			const sh = Math.round(4 * f);
			if (X1 - X0 > 2 * BW && Y1 - Y0 > BW + sh) {
				this.#dGrad(X0 + BW, Y0 + BW, X1 - BW, Y0 + BW + sh, this._cPanelTop, this._cPanelTop, this.palette.surface, this.palette.surface);
			}
			return;
		}
		this.#body(c, this.palette.panel, this.palette.border, 0, this.#frameRadius);
	}

	drawWindow(c, topHeight, inFocus) {
		const r = this.renderer, P = this.palette, w = c.width, h = c.height, R = this.metrics.windowRadius ?? 7;
		const f = (r.scale * r.pixelRatio) || 1, inv = 1 / f, BW = Math.max(1, Math.round(f));
		const X0 = Math.round(r.offsetX * f), Y0 = Math.round(r.offsetY * f);
		const X1 = Math.round((w + r.offsetX) * f), Y1 = Math.round((h + r.offsetY) * f);
		const DW = X1 - X0, DH = Y1 - Y0;
		if (DW <= 0 || DH <= 0) return;
		const innerR = Math.max(0.5 * inv, R - BW * inv);
		if (this.metrics.classic) {
			const BAR1 = Math.min(Y1, Math.round((Math.min(topHeight, 24) + r.offsetY) * f));
			const border = inFocus ? this._cWinBorder : P.borderStrong;
			const bodyTop = inFocus ? this._cWinBody : this._cWinBodyInact;
			const bodyBot = inFocus ? this._cWinBodyBot : this._cWinBodyInactBot;
			const titleL = inFocus ? this._cWinTitleL : this._cWinTitleInactL;
			const titleM = inFocus ? this._cWinTitleM : this._cWinTitleInactM;
			const titleR = inFocus ? this._cWinTitleR : this._cWinTitleInactR;
			const titleHi = inFocus ? this._cWinTitleHi : this._cWinTitleInactHi;
			this.#dRound(X0, Y0, X1, Y1, R, bodyTop, border, 1, bodyBot);
			if (inFocus && DW > 2 * BW && DH > 4 * BW) {
				this.#dRound(X0 + BW, Y0 + BW, X1 - BW, Y1 - BW, innerR, null, this._cWinBodyHi, 1);
			}
			// Titlebar: fill rounded left & right corner caps with analytical rounded rects so square
			// gradient quads never poke outside the rounded corners, then gradient the straight span.
			const midX = X0 + (DW >> 1);
			r.pushClip();
			this.#dClip(X0, Y0, midX + 1, BAR1);
			this.#dRound(X0, Y0, X1, Y1, R, titleL);
			r.popClip();
			r.pushClip();
			this.#dClip(midX, Y0, X1, BAR1);
			this.#dRound(X0, Y0, X1, Y1, R, titleR);
			r.popClip();
			const capW = Math.max(BW, Math.ceil(R * f));
			const GX0 = X0 + capW, GX1 = X1 - capW;
			if (GX1 - GX0 > 2 && BAR1 - Y0 > BW) {
				const GM = GX0 + ((GX1 - GX0) >> 1);
				this.#dGrad(GX0, Y0 + BW, GM, BAR1, titleL, titleM, titleL, titleM);
				this.#dGrad(GM, Y0 + BW, GX1, BAR1, titleM, titleR, titleM, titleR);
			}
			r.pushClip();
			this.#dClip(X0, Y0, X1, BAR1);
			if (DW > 2 * BW && DH > 2 * BW) this.#dRound(X0 + BW, Y0 + BW, X1 - BW, Y1 - BW, innerR, null, titleHi, 1);
			this.#dRound(X0, Y0, X1, Y1, R, null, border, 1);
			r.popClip();
			if (DW > 2 * BW && BAR1 > Y0 + BW) {
				r.setDrawColor(this._cWinDiv);
				this.#dFill(X0 + BW, BAR1 - BW, X1 - BW, BAR1);
			}
			if (inFocus && DW > 2 * BW && BAR1 + BW < Y1) {
				r.setDrawColor(this._cWinBodyHi);
				this.#dFill(X0 + BW, BAR1, X1 - BW, BAR1 + BW);
			}
			return;
		}
		const BAR1 = Math.min(Y1, Math.round((topHeight + r.offsetY) * f));
		const bCol = inFocus ? P.borderStrong : P.border;
		this.#dRound(X0, Y0, X1, Y1, R, P.panel, bCol, 1);
		r.pushClip();
		this.#dClip(X0, Y0, X1, BAR1);
		this.#dRound(X0, Y0, X1, Y1, R, inFocus ? P.titleBar : P.titleBarInactive, bCol, 1);
		r.popClip();
		if (DW > 2 * BW && BAR1 > Y0 + BW) {
			r.setDrawColor(P.border);
			this.#dFill(X0 + BW, BAR1 - BW, X1 - BW, BAR1);
		}
	}

	drawShadow(c) {
		const R = c.isMenuComponent ? this.#radius : this.metrics.windowRadius ?? 7;
		if (this.metrics.classic) {
			this.renderer.drawShadow(1, 1, c.width, c.height, R, 5, this.palette.shadow);
			return;
		}
		this.renderer.drawShadow(0, 3, c.width, c.height, R, c.isMenuComponent ? 8 : 14, this.palette.shadow);
	}

	drawModalControl(control) {
		if (!control.shouldDrawBackground) return;
		this.renderer.setDrawColor(this.palette.modal);
		this.renderer.drawFilledRect(0, 0, control.width, control.height);
	}

	#titleButton(c, depressed, hovered, disabled, hot) {
		const r = this.renderer, s = Math.min(c.width, c.height) - 8;
		const x = Math.trunc((c.width - s) / 2), y = Math.trunc((c.height - s) / 2);
		if (!disabled && (hovered || depressed)) r.drawRoundedRect(x, y, s, s, 4, depressed ? hot.lerp(Colors.Black, 0.15) : hot);
		return [x + s / 2, y + s / 2, Math.max(6, Math.round(s * 0.42))];
	}

	#classicTitlePill(c, depressed, hovered, disabled, alignLeft = false) {
		const r = this.renderer;
		const bw = Math.min(29, Math.max(14, c.width - 2)), bh = 16;
		const bx = alignLeft ? 0 : Math.max(0, c.width - bw - 1), by = 4;
		r.pushOpacity(disabled ? 0.45 : 1);
		if (!hovered && !depressed) {
			r.setDrawColor(this._cWinBtnShadow);
			r.drawFilledRect(bx + 1, by + bh, bw - 2, 1);
		}
		const bg = depressed ? this._cWinBtnDown : hovered ? this._cWinBtnHov : this._cWinBtnNorm;
		r.drawRoundedRect(bx, by, bw, bh, 2.5, bg);
		r.popOpacity();
		return [bx + bw * 0.5, by + bh * 0.5];
	}

	drawWindowCloseButton(c, depressed, hovered, disabled) {
		if (this.metrics.classic) {
			const [cx, cy] = this.#classicTitlePill(c, depressed, hovered, disabled, true);
			this.renderer.pushOpacity(disabled ? 0.45 : 1);
			this.drawCross(cx - 0.5, cy, 6.2, this._cWinBtnSym, 2.1);
			this.renderer.popOpacity();
			return;
		}
		const P = this.palette;
		const [x, y, s] = this.#titleButton(c, depressed, hovered, disabled, P.danger);
		this.drawCross(x, y, s * 0.8, hovered && !disabled ? Colors.White : disabled ? P.textDisabled : P.textDim, 1.5);
	}

	drawWindowMaximizeButton(c, depressed, hovered, disabled, maximized) {
		if (this.metrics.classic) {
			const r = this.renderer;
			const [cx, cy] = this.#classicTitlePill(c, depressed, hovered, disabled);
			r.pushOpacity(disabled ? 0.45 : 1);
			const x = Math.round(cx - 5), y = Math.round(cy - 4);
			if (maximized) {
				r.drawRoundedRect(x + 2, y, 8, 6, 1, null, this._cWinBtnSym, 1.5);
				r.drawRoundedRect(x, y + 2, 8, 6, 1, this._cWinBtnHov, this._cWinBtnSym, 1.5);
			} else {
				r.drawRoundedRect(x, y, 10, 8, 1, null, this._cWinBtnSym, 2);
			}
			r.popOpacity();
			return;
		}
		const P = this.palette, r = this.renderer;
		const [cx, cy, s] = this.#titleButton(c, depressed, hovered, disabled, P.surfaceHover);
		const col = disabled ? P.textDisabled : P.textDim;
		const x = Math.trunc(cx - s / 2), y = Math.trunc(cy - s / 2);
		if (maximized) {
			r.drawRoundedRect(x + 2, y, s - 2, s - 2, 1.5, null, col, 1);
			r.drawRoundedRect(x, y + 2, s - 2, s - 2, 1.5, P.titleBar, col, 1);
		} else {
			r.drawRoundedRect(x, y, s, s, 1.5, null, col, 1);
		}
	}

	drawWindowMinimizeButton(c, depressed, hovered, disabled) {
		if (this.metrics.classic) {
			const r = this.renderer;
			const [cx, cy] = this.#classicTitlePill(c, depressed, hovered, disabled);
			r.pushOpacity(disabled ? 0.45 : 1);
			r.setDrawColor(this._cWinBtnSym);
			r.drawFilledRect(Math.round(cx - 5), Math.round(cy + 1), 11, 3);
			r.popOpacity();
			return;
		}
		const P = this.palette, r = this.renderer;
		const [cx, cy, s] = this.#titleButton(c, depressed, hovered, disabled, P.surfaceHover);
		r.setDrawColor(disabled ? P.textDisabled : P.textDim);
		r.drawFilledRect(Math.trunc(cx - s / 2), Math.round(cy + s / 4), s, 1);
	}

	drawGroupBox(c, textStart, textHeight, textWidth) {
		const r = this.renderer, w = c.width, h = c.height, top = Math.trunc(textHeight / 2);
		if (w <= 0 || h <= top) return;
		const classic = !!this.metrics.classic;
		const border = classic ? this._cGroupBorder : this.palette.border;
		const bw = classic ? 2 : 1;
		const rawRad = classic ? 3.5 : this.#radius;
		if (textWidth <= 0) {
			r.drawRoundedRect(0, top, w, h - top, rawRad, null, border, bw);
			return;
		}
		// Keep corner radius from colliding with the caption when a custom theme sets a large radius.
		const rad = Math.min(rawRad, Math.max(0, textStart - (classic ? 4 : 5)));
		const minEdge = Math.ceil(rad) + 1;
		const gap0 = Math.max(minEdge, textStart - (classic ? 3 : 4));
		const gap1 = Math.min(w - minEdge, textStart + textWidth + (classic ? 3 : 2));
		if (gap1 <= gap0) {
			r.drawRoundedRect(0, top, w, h - top, rad, null, border, bw);
			return;
		}
		const f = (r.scale * r.pixelRatio) || 1, BW = Math.max(1, Math.round(bw * f));
		const X0 = Math.round(r.offsetX * f), Y0 = Math.round(r.offsetY * f);
		const YTOP = Math.round((top + r.offsetY) * f);
		const X1 = Math.round((w + r.offsetX) * f), Y1 = Math.round((h + r.offsetY) * f);
		const GX0 = Math.max(X0, Math.min(X1, Math.round((gap0 + r.offsetX) * f)));
		const GX1 = Math.max(GX0, Math.min(X1, Math.round((gap1 + r.offsetX) * f)));
		// The frame is drawn in three device-pixel-aligned clipped pieces that leave a clean notch for the caption.
		const piece = (dx0, dy0, dx1, dy1) => {
			if (dx1 <= dx0 || dy1 <= dy0) return;
			r.pushClip();
			this.#dClip(dx0, dy0, dx1, dy1);
			this.#dRound(X0, YTOP, X1, Y1, rad, null, border, bw);
			r.popClip();
		};
		piece(X0, Y0, GX0, Y1);
		piece(GX1, Y0, X1, Y1);
		piece(GX0, YTOP + BW + 2, GX1, Y1);
	}

	drawStatusBar(c) {
		const r = this.renderer, P = this.palette, f = (r.scale * r.pixelRatio) || 1, BW = Math.max(1, Math.round(f));
		const X0 = Math.round(r.offsetX * f), Y0 = Math.round(r.offsetY * f);
		const X1 = Math.round((c.width + r.offsetX) * f), Y1 = Math.round((c.height + r.offsetY) * f);
		r.setDrawColor(this.metrics.classic ? this._cStatusFill : P.panelAlt);
		this.#dFill(X0, Y0, X1, Y1);
		r.setDrawColor(this.metrics.classic ? this._cStatusBorder : P.border);
		this.#dFill(X0, Y0, X1, Math.min(Y1, Y0 + BW));
	}

	// --- tabs ------------------------------------------------------------------------------------

	drawTabControl(c) {
		if (this.metrics.classic) {
			this.#bevel(0, 0, c.width, c.height, 2.5, this.palette.panel, this.palette.panel, this._cTabBorder, this._cTabHi);
			return;
		}
		const r = this.metrics.tabStyle === 'connected' ? Math.max(2, this.#frameRadius + 1) : 2;
		this.#body(c, this.palette.panel, this.palette.border, 0, r);
	}

	drawTabTitleBar(c) {
		const r = this.renderer, P = this.palette;
		if (this.metrics.classic) {
			this.#bevel(0, 0, c.width, c.height, 2.5, P.titleBar, P.titleBar, this._cTabBorder, this._cWinTitleHi);
			return;
		}
		const f = (r.scale * r.pixelRatio) || 1, BW = Math.max(1, Math.round(f));
		const X0 = Math.round(r.offsetX * f), Y0 = Math.round(r.offsetY * f);
		const X1 = Math.round((c.width + r.offsetX) * f), Y1 = Math.round((c.height + r.offsetY) * f);
		r.setDrawColor(P.titleBar);
		this.#dFill(X0, Y0, X1, Y1);
		r.setDrawColor(P.border);
		this.#dFill(X0, Math.max(Y0, Y1 - BW), X1, Y1);
	}

	drawTabButton(c, active, dir) {
		const r = this.renderer, P = this.palette, w = c.width, h = c.height;
		if (this.metrics.tabStyle === 'connected' || this.metrics.classic) {
			this.#drawConnectedTabButton(c, active, dir, r, P, w, h);
			return;
		}
		const f = (r.scale * r.pixelRatio) || 1, BW = Math.max(1, Math.round(f));
		const horiz = dir !== Pos.Left && dir !== Pos.Right;
		const hasAdj = this.#hasAdjacentTab(c, horiz);
		const X0 = Math.round(r.offsetX * f), Y0 = Math.round(r.offsetY * f);
		const X1 = horiz && hasAdj ? Math.round((w - 1 + r.offsetX) * f) + BW : Math.round((w + r.offsetX) * f);
		const Y1 = !horiz && hasAdj ? Math.round((h - 1 + r.offsetY) * f) + BW : Math.round((h + r.offsetY) * f);
		if (active) {
			r.setDrawColor(P.panel);
			this.#dFill(X0, Y0, X1, Y1);
		} else if (c.isHovered) {
			this.#dRound(X0 + BW, Y0 + BW, X1 - BW, Y1 - BW, 3, P.surfaceHover);
		}
		if (!active) return;
		// The accent line sits on the edge facing the page with uniform thickness across sibling strips.
		const barT = Math.max(2, Math.round(2 * f));
		r.setDrawColor(P.accent);
		if (dir === Pos.Bottom) this.#dFill(X0, Y0, X1, Math.min(Y1, Y0 + barT));
		else if (dir === Pos.Left) this.#dFill(Math.max(X0, X1 - barT), Y0, X1, Y1);
		else if (dir === Pos.Right) this.#dFill(X0, Y0, Math.min(X1, X0 + barT), Y1);
		else this.#dFill(X0, Math.max(Y0, Y1 - barT), X1, Y1);
	}

	/**
	 * Connected tab style: the active tab merges seamlessly into the TabControl body
	 * with device-pixel-exact L-corners on both the outer border and inner highlight,
	 * while inactive tabs are scissor-clipped flush against the TabControl border line.
	 */
	#drawConnectedTabButton(c, active, dir, r, P, w, h) {
		if (w <= 0 || h <= 0) return;
		const f = (r.scale * r.pixelRatio) || 1, inv = 1 / f, BW = Math.max(1, Math.round(f));
		const horiz = dir !== Pos.Left && dir !== Pos.Right;
		const hasAdj = this.#hasAdjacentTab(c, horiz);
		const X0 = Math.round(r.offsetX * f), Y0 = Math.round(r.offsetY * f);
		const X1 = horiz && hasAdj ? Math.round((w - 1 + r.offsetX) * f) + BW : Math.round((w + r.offsetX) * f);
		const Y1 = !horiz && hasAdj ? Math.round((h - 1 + r.offsetY) * f) + BW : Math.round((h + r.offsetY) * f);
		const DW = X1 - X0, DH = Y1 - Y0;
		if (DW <= 0 || DH <= 0) return;

		const classic = !!this.metrics.classic;
		const rad = classic ? 2.5 : Math.max(2, Math.min(5, this.#radius - 1));
		const innerRad = Math.max(0.5 * inv, rad - BW * inv);
		const border = classic ? this._cTabBorder : P.border;
		const actTop = classic ? this._cTabActTop : P.panel;
		const hi = classic ? this._cTabHi : null;
		const inactiveFill = c.isHovered ? (P.tabInactiveHover ?? P.surfaceHover) : (P.tabInactive ?? P.panelAlt);
		const EXT = Math.ceil(rad * f) + 6 * BW;

		if (dir === Pos.Bottom) {
			if (active) {
				r.pushClip();
				this.#dClip(X0, Y0, X1, Y1);
				this.#dRound(X0, Y0 - EXT, X1, Y1, rad, P.panel);
				if (classic) {
					const sh = Math.min(DH, Math.round(14 * f));
					r.pushClip();
					this.#dClip(X0, Y1 - sh, X1, Y1);
					this.#dRound(X0, Y1 - sh - EXT, X1, Y1, rad, P.panel, null, 0, actTop);
					r.popClip();
				}
				if (hi && DW > 2 * BW) this.#dRound(X0 + BW, Y0 - EXT, X1 - BW, Y1 - BW, innerRad, null, hi, 1);
				this.#dRound(X0, Y0 - EXT, X1, Y1, rad, null, border, 1);
				r.popClip();
				// Bridge seamlessly across TabControlInner's bottom border [Y0 - BW, Y0) and inner highlight [Y0 - 2*BW, Y0 - BW).
				if (hi && DW > 4 * BW) {
					r.setDrawColor(P.panel);
					this.#dFill(X0 + 2 * BW, Y0 - 2 * BW, X1 - 2 * BW, Y0);
					r.setDrawColor(hi);
					this.#dFill(X0 + BW, Y0 - 2 * BW, X0 + 2 * BW, Y0);
					this.#dFill(X1 - 2 * BW, Y0 - 2 * BW, X1 - BW, Y0);
				} else if (DW > 2 * BW) {
					r.setDrawColor(P.panel);
					this.#dFill(X0 + BW, Y0 - BW, X1 - BW, Y0);
				}
				r.setDrawColor(border);
				this.#dFill(X0, Y0 - BW, X0 + BW, Y0);
				this.#dFill(X1 - BW, Y0 - BW, X1, Y0);
			} else {
				const IY1 = classic ? Y1 : Math.max(Y0 + 2 * BW, Y1 - 2 * BW);
				r.pushClip();
				this.#dClip(X0, Y0, X1, IY1);
				this.#dRound(X0, Y0 - EXT, X1, IY1, rad, inactiveFill, border, 1);
				r.popClip();
			}
		} else if (dir === Pos.Left) {
			if (active) {
				r.pushClip();
				this.#dClip(X0, Y0, X1, Y1);
				this.#dRound(X0, Y0, X1 + EXT, Y1, rad, actTop, null, 0, P.panel);
				if (hi && DH > 2 * BW) this.#dRound(X0 + BW, Y0 + BW, X1 + EXT, Y1 - BW, innerRad, null, hi, 1);
				this.#dRound(X0, Y0, X1 + EXT, Y1, rad, null, border, 1);
				r.popClip();
				// Bridge seamlessly across TabControlInner's left border [X1, X1 + BW) and inner highlight [X1 + BW, X1 + 2*BW).
				if (hi && DH > 4 * BW) {
					r.setDrawColor(P.panel);
					this.#dFill(X1, Y0 + 2 * BW, X1 + 2 * BW, Y1 - 2 * BW);
					r.setDrawColor(hi);
					this.#dFill(X1, Y0 + BW, X1 + 2 * BW, Y0 + 2 * BW);
					this.#dFill(X1, Y1 - 2 * BW, X1 + 2 * BW, Y1 - BW);
				} else if (DH > 2 * BW) {
					r.setDrawColor(P.panel);
					this.#dFill(X1, Y0 + BW, X1 + BW, Y1 - BW);
				}
				r.setDrawColor(border);
				this.#dFill(X1, Y0, X1 + BW, Y0 + BW);
				this.#dFill(X1, Y1 - BW, X1 + BW, Y1);
			} else {
				const IX0 = classic ? X0 : Math.min(X1 - 2 * BW, X0 + 2 * BW);
				r.pushClip();
				this.#dClip(IX0, Y0, X1, Y1);
				this.#dRound(IX0, Y0, X1 + EXT, Y1, rad, inactiveFill, border, 1);
				r.popClip();
			}
		} else if (dir === Pos.Right) {
			if (active) {
				r.pushClip();
				this.#dClip(X0, Y0, X1, Y1);
				this.#dRound(X0 - EXT, Y0, X1, Y1, rad, actTop, null, 0, P.panel);
				if (hi && DH > 2 * BW) this.#dRound(X0 - EXT, Y0 + BW, X1 - BW, Y1 - BW, innerRad, null, hi, 1);
				this.#dRound(X0 - EXT, Y0, X1, Y1, rad, null, border, 1);
				r.popClip();
				// Bridge seamlessly across TabControlInner's right border [X0 - BW, X0) and inner highlight [X0 - 2*BW, X0 - BW).
				if (hi && DH > 4 * BW) {
					r.setDrawColor(P.panel);
					this.#dFill(X0 - 2 * BW, Y0 + 2 * BW, X0, Y1 - 2 * BW);
					r.setDrawColor(hi);
					this.#dFill(X0 - 2 * BW, Y0 + BW, X0, Y0 + 2 * BW);
					this.#dFill(X0 - 2 * BW, Y1 - 2 * BW, X0, Y1 - BW);
				} else if (DH > 2 * BW) {
					r.setDrawColor(P.panel);
					this.#dFill(X0 - BW, Y0 + BW, X0, Y1 - BW);
				}
				r.setDrawColor(border);
				this.#dFill(X0 - BW, Y0, X0, Y0 + BW);
				this.#dFill(X0 - BW, Y1 - BW, X0, Y1);
			} else {
				const IX1 = classic ? X1 : Math.max(X0 + 2 * BW, X1 - 2 * BW);
				r.pushClip();
				this.#dClip(X0, Y0, IX1, Y1);
				this.#dRound(X0 - EXT, Y0, IX1, Y1, rad, inactiveFill, border, 1);
				r.popClip();
			}
		} else {
			if (active) {
				r.pushClip();
				this.#dClip(X0, Y0, X1, Y1);
				this.#dRound(X0, Y0, X1, Y1 + EXT, rad, P.panel);
				if (classic) {
					const sh = Math.min(DH, Math.round(14 * f));
					r.pushClip();
					this.#dClip(X0, Y0, X1, Y0 + sh);
					this.#dRound(X0, Y0, X1, Y0 + sh + EXT, rad, actTop, null, 0, P.panel);
					r.popClip();
				}
				if (hi && DW > 2 * BW) this.#dRound(X0 + BW, Y0 + BW, X1 - BW, Y1 + EXT, innerRad, null, hi, 1);
				this.#dRound(X0, Y0, X1, Y1 + EXT, rad, null, border, 1);
				r.popClip();
				// Bridge seamlessly across TabControlInner's top border [Y1, Y1 + BW) and inner highlight [Y1 + BW, Y1 + 2*BW).
				if (hi && DW > 4 * BW) {
					r.setDrawColor(P.panel);
					this.#dFill(X0 + 2 * BW, Y1, X1 - 2 * BW, Y1 + 2 * BW);
					r.setDrawColor(hi);
					this.#dFill(X0 + BW, Y1, X0 + 2 * BW, Y1 + 2 * BW);
					this.#dFill(X1 - 2 * BW, Y1, X1 - BW, Y1 + 2 * BW);
				} else if (DW > 2 * BW) {
					r.setDrawColor(P.panel);
					this.#dFill(X0 + BW, Y1, X1 - BW, Y1 + BW);
				}
				r.setDrawColor(border);
				this.#dFill(X0, Y1, X0 + BW, Y1 + BW);
				this.#dFill(X1 - BW, Y1, X1, Y1 + BW);
			} else {
				const IY0 = classic ? Y0 : Math.min(Y1 - 2 * BW, Y0 + 2 * BW);
				r.pushClip();
				this.#dClip(X0, IY0, X1, Y1);
				this.#dRound(X0, IY0, X1, Y1 + EXT, rad, inactiveFill, border, 1);
				r.popClip();
			}
		}
	}

	// --- buttons -------------------------------------------------------------------------------

	drawButton(c, depressed, hovered, disabled) {
		const P = this.palette;
		if (this.metrics.classic) {
			const rad = this.#radius, w = c.width, h = c.height, join = c._joinSide ?? null;
			if (disabled) {
				this.#bevel(0, 0, w, h, rad, this._cBtnDisTop, this._cBtnDisBot, this._cBtnDisBorder, this._cBtnDisHi, join);
				return;
			}
			if (depressed || (c.isToggle && c.toggleState)) {
				this.#bevel(0, 0, w, h, rad, this._cBtnDownTop, this._cBtnDownBot, P.border, this._cBtnDownHi, join);
				return;
			}
			if (hovered) {
				this.#bevel(0, 0, w, h, rad, this._cBtnHovTop, this._cBtnHovBot, this._cBtnHovBorder, this._cBtnHovHi, join);
				return;
			}
			this.#bevel(0, 0, w, h, rad, this._cBtnTop, this._cBtnBot, P.border, this._cBtnHi, join);
			return;
		}
		if (!disabled && c.isToggle && c.toggleState) {
			const fill = c.isArmed ? this._toggleDown : hovered ? this._toggleHover : this._toggleFill;
			return this.#body(c, fill, P.accent);
		}
		const fill = disabled ? P.panelAlt : depressed ? P.surfaceDown : hovered ? P.surfaceHover : P.surface;
		this.#body(c, fill, (hovered || depressed) && !disabled ? P.borderStrong : P.border);
	}

	drawRadioButton(c, selected, depressed) {
		const r = this.renderer, P = this.palette;
		const f = (r.scale * r.pixelRatio) || 1;
		const X0 = Math.round(r.offsetX * f), Y0 = Math.round(r.offsetY * f);
		const X1 = Math.round((c.width + r.offsetX) * f), Y1 = Math.round((c.height + r.offsetY) * f);
		const DW = X1 - X0, DH = Y1 - Y0;
		if (DW <= 0 || DH <= 0) return;
		if (this.metrics.classic) {
			// Use a uniform integer device diameter <= min(DW, DH) with matched centre parity
			// so every sibling radio button renders bit-identically and never clips its apexes.
			const s = Math.min(15, c.width, c.height);
			const D = Math.max(2, Math.min(DW, DH, Math.floor(s * f + 1e-6)));
			const dcx = X0 + ((DW - D) >> 1) + D * 0.5, dcy = Y0 + ((DH - D) >> 1) + D * 0.5, dr = D * 0.5;
			if (c.disabled) {
				this.#dCircle(dcx, dcy, dr, this._cDisBoxFill, this._cDisBoxBorder, 1);
				if (selected) this.#dCircle(dcx, dcy, dr * 0.54, this._cDisMark);
				return;
			}
			this.#dCircle(dcx, dcy, dr, depressed ? P.panel : P.input, c.isHovered ? P.accent : this._cRadioBorder, 1);
			if (selected) this.#dCircle(dcx, dcy, dr * 0.54, this._cCheckMark);
			return;
		}
		const s = Math.min(c.width, c.height);
		const D = Math.max(2, Math.min(DW, DH, Math.floor(Math.max(1, s - 1) * f + 1e-6)));
		const dcx = X0 + ((DW - D) >> 1) + D * 0.5, dcy = Y0 + ((DH - D) >> 1) + D * 0.5, dr = D * 0.5;
		r.pushOpacity(c.disabled ? 0.5 : 1);
		if (selected) {
			this.#dCircle(dcx, dcy, dr, depressed ? this._accentDown : P.accent);
			this.#dCircle(dcx, dcy, dr * 0.4, P.accentText);
		} else {
			this.#dCircle(dcx, dcy, dr, depressed ? P.surfaceDown : P.input, c.isHovered ? P.accent : P.borderStrong, 1);
		}
		r.popOpacity();
	}

	#classicCheckMark(x, y, s, color) {
		this.renderer.drawPolyline([x + s * 0.24, y + s * 0.45, x + s * 0.40, y + s * 0.62, x + s * 0.76, y + s * 0.27], Math.max(2, s * 0.155), color);
	}

	drawCheckBox(c, selected, depressed) {
		const r = this.renderer, P = this.palette;
		const f = (r.scale * r.pixelRatio) || 1, inv = 1 / f, BW = Math.max(1, Math.round(f));
		const X0 = Math.round(r.offsetX * f), Y0 = Math.round(r.offsetY * f);
		const X1 = Math.round((c.width + r.offsetX) * f), Y1 = Math.round((c.height + r.offsetY) * f);
		const DW = X1 - X0, DH = Y1 - Y0;
		if (DW <= 0 || DH <= 0) return;
		if (this.metrics.classic) {
			const s = Math.min(15, c.width, c.height);
			const D = Math.max(4, Math.min(DW, DH, Math.floor(s * f + 1e-6)));
			const BX0 = X0 + ((DW - D) >> 1), BY0 = Y0 + ((DH - D) >> 1), BX1 = BX0 + D, BY1 = BY0 + D;
			const lx = BX0 * inv - r.offsetX, ly = BY0 * inv - r.offsetY, ls = D * inv;
			const innerRad = Math.max(0.5 * inv, 2 - BW * inv);
			if (c.disabled) {
				this.#dRound(BX0, BY0, BX1, BY1, 2, this._cDisBoxFill, this._cDisBoxBorder, 1);
				if (D > 2 * BW) this.#dRound(BX0 + BW, BY0 + BW, BX1 - BW, BY1 - BW, innerRad, null, this._cDisBoxHi, 1);
				if (selected) this.#classicCheckMark(lx, ly, ls, this._cDisMark);
				return;
			}
			const border = c.isHovered ? P.accent : this._cCheckBorder;
			const fill = depressed ? P.panel : P.input;
			this.#dRound(BX0, BY0, BX1, BY1, 2, fill, border, 1);
			if (D > 2 * BW) this.#dRound(BX0 + BW, BY0 + BW, BX1 - BW, BY1 - BW, innerRad, null, this._cListInset, 1);
			if (selected) this.#classicCheckMark(lx, ly, ls, this._cCheckMark);
			return;
		}
		const s = Math.min(c.width, c.height);
		const D = Math.max(4, Math.min(DW, DH, Math.floor(s * f + 1e-6)));
		const BX0 = X0 + ((DW - D) >> 1), BY0 = Y0 + ((DH - D) >> 1), BX1 = BX0 + D, BY1 = BY0 + D;
		const lx = BX0 * inv - r.offsetX, ly = BY0 * inv - r.offsetY, ls = D * inv;
		r.pushOpacity(c.disabled ? 0.5 : 1);
		if (selected) {
			this.#dRound(BX0, BY0, BX1, BY1, 3, depressed ? this._accentDown : P.accent);
			this.drawCheckMark(lx, ly, ls, P.accentText, Math.max(1.5, ls * 0.13));
		} else {
			this.#dRound(BX0, BY0, BX1, BY1, 3, depressed ? P.surfaceDown : P.input, c.isHovered ? P.accent : P.borderStrong, 1);
		}
		r.popOpacity();
	}

	// --- text input ------------------------------------------------------------------------------

	#classicInsetBox(w, h, fill, insetTop, border, fillBottom = fill) {
		const r = this.renderer, f = (r.scale * r.pixelRatio) || 1, BW = Math.max(1, Math.round(f)), rad = 2.5;
		const X0 = Math.round(r.offsetX * f), Y0 = Math.round(r.offsetY * f);
		const X1 = Math.round((w + r.offsetX) * f), Y1 = Math.round((h + r.offsetY) * f);
		this.#dRound(X0, Y0, X1, Y1, rad, fill, null, 0, fillBottom);
		const sh = Math.round(4 * f);
		if (X1 - X0 > 2 * BW && Y1 - Y0 > BW + sh) {
			this.#dGrad(X0 + BW, Y0 + BW, X1 - BW, Y0 + BW + sh, insetTop, insetTop, fill, fill);
		}
		this.#dRound(X0, Y0, X1, Y1, rad, null, border, 1);
	}

	drawTextBox(c) {
		const P = this.palette, r = this.renderer;
		if (this.metrics.classic) {
			if (c.disabled) {
				this.#classicInsetBox(c.width, c.height, this._cTextDisFill, this._cTextDisInset, this._cTextDisBorder);
			} else if (c.hasFocus) {
				this.#classicInsetBox(c.width, c.height, P.input, this._cTextFocusInset, P.accent);
			} else {
				this.#classicInsetBox(c.width, c.height, this._cTextFill, this._cTextInset, P.borderStrong);
			}
			return;
		}
		const rad = c.frame ? this.#frameRadius : this.#radius;
		if (c.disabled) return this.#body(c, P.panelAlt, P.border, 0, rad);
		this.#body(c, P.input, c.hasFocus ? P.accent : c.isHovered ? P.borderStrong : P.border, 0, rad);
		if (c.hasFocus) r.drawRoundedRect(-1, -1, c.width + 2, c.height + 2, rad + 1, null, this._focusRing, 2);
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
		if (this.metrics.classic) {
			const r = this.renderer, w = c.width, h = c.height, rad = this.#radius;
			if (c.disabled) {
				this.#bevel(0, 0, w, h, rad, this._cComboDis, this._cComboDis, this._cComboDisBorder, this._cComboDisHi);
				return;
			}
			if (down || menuOpen) {
				this.#bevel(0, 0, w, h, rad, this._cComboDown, this._cComboDown, P.border, this._cComboDownHi);
				return;
			}
			if (c.isHovered) {
				this.#bevel(0, 0, w, h, rad, this._cComboHov, this._cComboHov, P.border, this._cComboHovHi);
				return;
			}
			const f = (r.scale * r.pixelRatio) || 1, inv = 1 / f, BW = Math.max(1, Math.round(f));
			const X0 = Math.round(r.offsetX * f), Y0 = Math.round(r.offsetY * f);
			const X1 = Math.round((w + r.offsetX) * f), Y1 = Math.round((h + r.offsetY) * f);
			const DW = X1 - X0, DH = Y1 - Y0;
			this.#dRound(X0, Y0, X1, Y1, rad, this._cComboFill);
			if (w > 34 && DH > 4 * BW) {
				const rightFixed = Math.round(Math.min(31, w - 10) * f);
				const midSpan = Math.max(0, DW - Math.round(9 * f) - rightFixed);
				const rampW = Math.max(Math.round(6 * f), Math.round(midSpan * 0.45));
				const zoneX0 = X1 - BW - rightFixed;
				const rampX0 = Math.max(X0 + 2 * BW, zoneX0 - rampW);
				this.#dGrad(rampX0, Y0 + 2 * BW, zoneX0, Y1 - 2 * BW, this._cComboFill, this._cComboZone, this._cComboFill, this._cComboZone);
				r.setDrawColor(this._cComboZone);
				this.#dFill(zoneX0, Y0 + 2 * BW, X1 - 2 * BW, Y1 - 2 * BW);
			}
			if (DW > 2 * BW && DH > 2 * BW) {
				this.#dRound(X0 + BW, Y0 + BW, X1 - BW, Y1 - BW, Math.max(0.5 * inv, rad - BW * inv), null, this._cComboHi, 1);
			}
			this.#dRound(X0, Y0, X1, Y1, rad, null, P.border, 1);
			return;
		}
		const fill = c.disabled ? P.panelAlt : down ? P.surfaceDown : c.isHovered ? P.surfaceHover : P.surface;
		this.#body(c, fill, menuOpen ? P.accent : c.isHovered ? P.borderStrong : P.border);
	}

	drawComboDownArrow(c, _hovered, down, open, disabled, colorOverride = null) {
		const P = this.palette;
		if (this.metrics.classic) {
			const [cx, cy] = this.#snapCenter(c.width * 0.5, c.height * 0.5 + (down ? 0.5 : 0));
			const col = colorOverride ?? (disabled ? this._cComboDisBorder : P.border);
			this.renderer.drawPolygon([cx - 3.5, cy - 1.5, cx + 3.5, cy - 1.5, cx + 3.5, cy - 0.1, cx, cy + 2.8, cx - 3.5, cy - 0.1], col);
			return;
		}
		this.drawChevron(c.width / 2, c.height / 2 + (down ? 1 : 0), 7, open ? 'up' : 'down', colorOverride ?? (disabled ? P.textDisabled : P.textDim));
	}

	drawNumericUpDownButton(c, depressed, up) {
		const r = this.renderer, P = this.palette;
		if (this.metrics.classic) {
			const col = c.disabled ? P.textDisabled : depressed ? this._cUpDownDown : c.isHovered ? this._cUpDownHov : P.border;
			this.#triangle(c.width * 0.5, c.height * 0.5, 5, 3, up ? 'up' : 'down', col);
			return;
		}
		if (depressed || c.isHovered) r.drawRoundedRect(1, 0, c.width - 2, c.height, 2, depressed ? P.surfaceDown : P.surfaceHover);
		this.drawChevron(c.width / 2, c.height / 2, Math.min(6, c.width - 4), up ? 'up' : 'down', c.disabled ? P.textDisabled : P.textDim, 1.25);
	}

	// --- menus ---------------------------------------------------------------------------------

	drawMenuStrip(c) {
		const r = this.renderer, P = this.palette, f = (r.scale * r.pixelRatio) || 1, BW = Math.max(1, Math.round(f));
		const X0 = Math.round(r.offsetX * f), Y0 = Math.round(r.offsetY * f);
		const X1 = Math.round((c.width + r.offsetX) * f), Y1 = Math.round((c.height + r.offsetY) * f);
		if (this.metrics.classic) {
			this.#dGrad(X0, Y0, X1, Y1, this._cStripTop, this._cStripTop, this._cStripBot, this._cStripBot);
			r.setDrawColor(this._cStripBorder);
			this.#dFill(X0, Math.max(Y0, Y1 - BW), X1, Y1);
			return;
		}
		r.setDrawColor(P.panel);
		this.#dFill(X0, Y0, X1, Y1);
		r.setDrawColor(P.border);
		this.#dFill(X0, Math.max(Y0, Y1 - BW), X1, Y1);
	}

	drawMenu(c, paddingDisabled) {
		if (this.metrics.classic) {
			const r = this.renderer, w = c.width, h = c.height;
			const f = (r.scale * r.pixelRatio) || 1, BW = Math.max(1, Math.round(f));
			const X0 = Math.round(r.offsetX * f), Y0 = Math.round(r.offsetY * f);
			const X1 = Math.round((w + r.offsetX) * f), Y1 = Math.round((h + r.offsetY) * f);
			this.#dRound(X0, Y0, X1, Y1, 2.5, this._cMenuBg);
			if (!paddingDisabled && w > 26 && Y1 - Y0 > 2 * BW) {
				const GX = Math.round((22 + r.offsetX) * f);
				r.pushClip();
				this.#dClip(X0, Y0, GX, Y1);
				this.#dRound(X0, Y0, X1, Y1, 2.5, this._cMenuGutter);
				r.popClip();
				r.setDrawColor(this._cMenuGutterLine);
				this.#dFill(GX, Y0 + BW, GX + BW, Y1 - BW);
			}
			this.#dRound(X0, Y0, X1, Y1, 2.5, null, this._cMenuBorder, 1);
			return;
		}
		this.#body(c, this.palette.surface, this.palette.border);
	}

	drawMenuItem(c, submenuOpen, checked) {
		const r = this.renderer, P = this.palette;
		const highlighted = submenuOpen || (c.isHighlighted ?? c.isHovered);
		if (this.metrics.classic) {
			if (highlighted && !c.disabled) {
				r.drawRoundedRect(2, 1, c.width - 4, c.height - 2, 2.5, this._cMenuHovFill, this._cMenuHovBorder, 1);
			}
			if (checked) this.drawCheckMark(6, Math.trunc((c.height - 12) / 2), 12, this._cMenuCheck, 1.9);
			return;
		}
		if (highlighted && !c.disabled) r.drawRoundedRect(2, 1, c.width - 4, c.height - 2, 3, c.onStrip ? P.surfaceHover : this._menuHover);
		if (checked) this.drawCheckMark(6, Math.trunc((c.height - 12) / 2), 12, P.accent, 1.75);
	}

	drawMenuRightArrow(c) {
		if (this.metrics.classic) {
			this.#triangle(c.width * 0.5, c.height * 0.5, 6.5, 3.8, 'right', this.palette.border);
			return;
		}
		this.drawChevron(c.width / 2, c.height / 2, 7, 'right', this.palette.textDim, 1.25);
	}

	drawMenuDivider(c) {
		const r = this.renderer, f = (r.scale * r.pixelRatio) || 1, BW = Math.max(1, Math.round(f));
		const ym = Math.round((Math.trunc(c.height / 2) + r.offsetY) * f);
		r.setDrawColor(this.metrics.classic ? this._cNotch : this.palette.border);
		this.#dFill(Math.round(r.offsetX * f), ym, Math.round((c.width + r.offsetX) * f), ym + BW);
	}

	drawToolTip(c) {
		const r = this.renderer, b = c.renderBounds, P = this.palette;
		if (this.metrics.classic) {
			r.drawShadow(b.x - 4, b.y - 2, b.w + 8, b.h + 6, 2.5, 5, P.shadow);
			r.drawRoundedRect(b.x - 4, b.y - 3, b.w + 8, b.h + 6, 2.5, P.tooltip, this._cTooltipBorder, 1);
			return;
		}
		r.drawShadow(b.x - 4, b.y - 2, b.w + 8, b.h + 6, 4, 6, P.shadow);
		r.drawRoundedRect(b.x - 4, b.y - 3, b.w + 8, b.h + 6, 4, P.tooltip);
	}

	// --- scrolling -------------------------------------------------------------------------------

	drawScrollBar(c, _horizontal, _depressed) {
		if (this.metrics.classic) {
			this.renderer.drawRoundedRect(0, 0, c.width, c.height, 2, this._cScrollTrack);
			return;
		}
		const P = this.palette;
		this.#body(c, P.panelAlt, P.border, 0, this.#frameRadius);
	}

	drawScrollBarBar(c, depressed, hovered, horizontal) {
		const P = this.palette, r = this.renderer;
		if (this.metrics.classic) {
			const w = c.width, h = c.height;
			if (c.disabled) {
				this.#bevel(0, 0, w, h, 2, this._cBtnDisTop, this._cBtnDisTop, this._cComboDisBorder, this._cBtnDisHi);
			} else if (depressed) {
				this.#bevel(0, 0, w, h, 2, this._cScrollDown, this._cScrollDown, P.border, this._cScrollDownHi);
			} else if (hovered) {
				this.#bevel(0, 0, w, h, 2, P.thumbHover, P.thumbHover, P.border, this._cScrollHovHi);
			} else {
				this.#bevel(0, 0, w, h, 2, P.thumb, P.thumb, P.border, this._cScrollThumbHi);
			}
			return;
		}
		const pad = 3, w = c.width, h = c.height;
		const thick = horizontal ? h - pad * 2 : w - pad * 2;
		const color = depressed ? P.accent : hovered ? P.thumbHover : P.thumb;
		const border = depressed ? P.accent : P.borderStrong;
		if (horizontal) r.drawRoundedRect(1, pad, w - 2, thick, thick / 2, color, border, 1);
		else r.drawRoundedRect(pad, 1, thick, h - 2, thick / 2, color, border, 1);
	}

	drawScrollButton(c, direction, depressed, hovered, disabled) {
		const P = this.palette;
		const dir = direction === Pos.Top ? 'up' : direction === Pos.Bottom ? 'down' : direction === Pos.Left ? 'left' : 'right';
		if (this.metrics.classic) {
			const w = c.width, h = c.height;
			if (disabled) {
				this.#bevel(0, 0, w, h, 2, this._cBtnDisTop, this._cBtnDisTop, this._cComboDisBorder, this._cBtnDisHi);
			} else if (depressed) {
				this.#bevel(0, 0, w, h, 2, this._cScrollDown, this._cScrollDown, this._cScrollBtnBorder, this._cScrollDownHi);
			} else if (hovered) {
				this.#bevel(0, 0, w, h, 2, this._cScrollBtnHov, this._cScrollBtnHov, this._cScrollBtnBorder, this._cBtnHi);
			} else {
				this.#bevel(0, 0, w, h, 2, this._cScrollBtn, this._cScrollBtn, this._cScrollBtnBorder, this._cScrollBtnHi);
			}
			const arrowCol = disabled ? this._cComboDisBorder : depressed ? Colors.White : this._cScrollArrow;
			const dx = dir === 'left' ? -1 : dir === 'right' ? 1 : 0;
			const dy = dir === 'up' ? -1 : dir === 'down' ? 1 : 0;
			this.#triangle(w * 0.5 + dx, h * 0.5 + dy, 5.6, 3.2, dir, arrowCol);
			return;
		}
		const fill = disabled ? P.panelAlt : depressed ? P.surfaceDown : hovered ? P.surfaceHover : P.surface;
		this.#body(c, fill, hovered && !disabled ? P.borderStrong : P.border, 1, this.#frameRadius);
		this.drawChevron(c.width / 2, c.height / 2, Math.min(7, Math.min(c.width, c.height) - 6), dir, disabled ? P.textDisabled : P.textDim, 1.25);
	}

	// --- value controls --------------------------------------------------------------------------

	/** Classic Default 9-slice glossy green bar (inset inside outer well border + soft right cap). */
	#classicGlossyGreen(x, y, w, h, rad, capRight = false) {
		if (w <= 2 || h <= 2) return;
		const r = this.renderer, f = (r.scale * r.pixelRatio) || 1, inv = 1 / f, BW = Math.max(1, Math.round(f));
		const X0 = Math.round((x + r.offsetX) * f), Y0 = Math.round((y + r.offsetY) * f);
		const X1 = Math.round((x + w + r.offsetX) * f), Y1 = Math.round((y + h + r.offsetY) * f);
		const IX0 = X0 + BW, IY0 = Y0 + BW, IX1 = X1 - BW, IY1 = Y1 - BW;
		if (IX1 <= IX0 || IY1 <= IY0) return;
		const ir = Math.max(0.5 * inv, rad - BW * inv);
		this.#dRound(IX0, IY0, IX1, IY1, ir, this._cProgFrontBot);
		const topH = Math.min(Math.round(8 * f), Math.max(2 * BW, Math.round((IY1 - IY0) * 0.46)));
		r.pushClip();
		this.#dClip(IX0, IY0, IX1, IY0 + topH);
		this.#dRound(IX0, IY0, IX1, IY0 + Math.max(Math.ceil(ir * f * 2), topH + 2 * BW), ir, this._cProgFrontTop, null, 0, this._cProgFrontMid);
		r.popClip();
		if (capRight) {
			r.setDrawColor(this._cProgFrontBorder);
			this.#dFill(X1 - BW, IY0, X1, IY1);
		}
	}

	drawProgressBar(c, horizontal, progress) {
		const r = this.renderer, P = this.palette, w = c.width, h = c.height;
		if (this.metrics.classic) {
			const rad = 2.5;
			this.#bevel(0, 0, w, h, rad, this._cProgBackTop, this._cProgBackBot, this._cProgBorder, this._cProgBackHi);
			if (progress <= 0) return;
			if (horizontal) {
				const fw = Math.trunc(w * progress);
				if (fw <= 0) return;
				const partial = fw < w;
				if (fw >= 5) {
					this.#classicGlossyGreen(0, 0, fw, h, rad, partial);
				} else {
					r.pushClip();
					r.clipTo(0, 0, fw, h);
					this.#classicGlossyGreen(0, 0, w, h, rad, false);
					r.popClip();
				}
			} else {
				const inv = Math.trunc(h * (1 - progress)), fh = h - inv;
				if (fh <= 0) return;
				if (fh >= 5) {
					this.#classicGlossyGreen(0, inv, w, fh, rad, false);
				} else {
					r.pushClip();
					r.clipTo(0, inv, w, fh);
					this.#classicGlossyGreen(0, 0, w, h, rad, false);
					r.popClip();
				}
			}
			return;
		}
		const t = Math.min(w, h), rad = Math.min(t / 2, this.#radius);
		r.drawRoundedRect(0, 0, w, h, rad, P.track);
		if (progress <= 0) return;
		r.pushClip();
		if (horizontal) r.clipTo(0, 0, w * progress, h);
		else r.clipTo(0, h * (1 - progress), w, h * progress);
		r.drawRoundedRect(0, 0, w, h, rad, P.accent);
		r.popClip();
	}

	drawToggleSwitch(c, t, hovered, disabled) {
		if (!this.metrics.classic) return super.drawToggleSwitch(c, t, hovered, disabled);
		const r = this.renderer;
		const h = Math.min(c.height, 17), w = Math.min(c.width, Math.round(h * 1.9)), y = Math.round((c.height - h) / 2);
		const rad = 2.5;
		r.pushOpacity(disabled ? 0.45 : 1);
		this.#bevel(0, y, w, h, rad, this._cProgBackTop, this._cProgBackBot, this._cProgBorder, this._cProgBackHi);
		if (t > 0) {
			r.pushOpacity(t);
			this.#classicGlossyGreen(0, y, w, h, rad);
			r.popOpacity();
		}
		const hx = Math.round(1 + (w - 15 - 2) * t) + 7.5;
		const hy = y + Math.round((h - 15) / 2) + 7.5;
		if (hovered && !disabled) {
			this.#classicSliderThumb(hx, hy, true, this._cSlideHov, this._cSlideHovHi, this._cSlideHovBorder);
		} else {
			this.#classicSliderThumb(hx, hy, true, this._cSlideNorm, this._cSlideNormHi, this._cSlideNormBorder);
		}
		r.popOpacity();
	}

	drawSlider(c, horizontal, numNotches, barSize) {
		const r = this.renderer, P = this.palette, w = c.width, h = c.height;
		const sc = (r.scale * r.pixelRatio) || 1, BW = Math.max(1, Math.round(sc));
		if (this.metrics.classic) {
			const half = Math.trunc(barSize * 0.5);
			r.setDrawColor(this._cNotch);
			if (horizontal) {
				const x = half, span = w - barSize, y = Math.trunc(h * 0.5) - 1;
				const dy = Math.round((y + r.offsetY) * sc);
				const ny0 = Math.round((y + half - 2 + r.offsetY) * sc), ny1 = ny0 + Math.round(5 * sc);
				for (let i = 0; numNotches && i <= numNotches; i++) {
					const nx = Math.round((Math.round(x + (span / numNotches) * i) + r.offsetX) * sc);
					this.#dFill(nx, ny0, nx + BW, ny1);
				}
				this.#dFill(Math.round((x + r.offsetX) * sc), dy, Math.round((x + span + r.offsetX) * sc), dy + BW);
			} else {
				const y = half, span = h - barSize, x = Math.trunc(w * 0.5) - 1;
				const dx = Math.round((x + r.offsetX) * sc);
				const nx0 = Math.round((x + Math.trunc(barSize * 0.4) - 1 + r.offsetX) * sc), nx1 = nx0 + Math.round(5 * sc);
				for (let i = 0; numNotches && i <= numNotches; i++) {
					const ny = Math.round((Math.round(y + (span / numNotches) * i) + r.offsetY) * sc);
					this.#dFill(nx0, ny, nx1, ny + BW);
				}
				this.#dFill(dx, Math.round((y + r.offsetY) * sc), dx + BW, Math.round((y + span + r.offsetY) * sc));
			}
			return;
		}
		const f = c.fraction ?? 0, t = 4, half = barSize / 2;
		r.pushOpacity(c.disabled ? 0.5 : 1);
		if (horizontal) {
			const y = Math.trunc((h - t) / 2), span = w - barSize;
			if (numNotches) {
				r.setDrawColor(P.borderStrong);
				const ny0 = Math.round((y + t + 3 + r.offsetY) * sc), ny1 = ny0 + Math.round(3 * sc);
				for (let i = 0; i <= numNotches; i++) {
					const nx = Math.round((Math.round(half + (span * i) / numNotches) + r.offsetX) * sc);
					this.#dFill(nx, ny0, nx + BW, ny1);
				}
			}
			r.drawRoundedRect(half - t / 2, y, span + t, t, t / 2, P.track);
			r.drawRoundedRect(half - t / 2, y, span * f + t, t, t / 2, P.accent);
		} else {
			const x = Math.trunc((w - t) / 2), span = h - barSize;
			if (numNotches) {
				r.setDrawColor(P.borderStrong);
				const nx0 = Math.round((x + t + 3 + r.offsetX) * sc), nx1 = nx0 + Math.round(3 * sc);
				for (let i = 0; i <= numNotches; i++) {
					const ny = Math.round((Math.round(half + (span * i) / numNotches) + r.offsetY) * sc);
					this.#dFill(nx0, ny, nx1, ny + BW);
				}
			}
			r.drawRoundedRect(x, half - t / 2, t, span + t, t / 2, P.track);
			r.drawRoundedRect(x, half - t / 2 + span * (1 - f), t, span * f + t, t / 2, P.accent);
		}
		r.popOpacity();
	}

	drawSlideButton(c, depressed, horizontal) {
		const r = this.renderer, P = this.palette;
		if (this.metrics.classic) {
			const cx = c.width * 0.5, cy = c.height * 0.5;
			if (c.disabled) this.#classicSliderThumb(cx, cy, horizontal, this._cSlideDis, this._cSlideDisHi, this._cSlideDisBorder);
			else if (depressed) this.#classicSliderThumb(cx, cy, horizontal, this._cSlideDown, this._cSlideDownHi, this._cSlideDownBorder);
			else if (c.isHovered) this.#classicSliderThumb(cx, cy, horizontal, this._cSlideHov, this._cSlideHovHi, this._cSlideHovBorder);
			else this.#classicSliderThumb(cx, cy, horizontal, this._cSlideNorm, this._cSlideNormHi, this._cSlideNormBorder);
			return;
		}
		const f = (r.scale * r.pixelRatio) || 1, inv = 1 / f;
		const X0 = Math.round(r.offsetX * f), Y0 = Math.round(r.offsetY * f);
		const X1 = Math.round((c.width + r.offsetX) * f), Y1 = Math.round((c.height + r.offsetY) * f);
		const DW = X1 - X0, DH = Y1 - Y0;
		const s = Math.min(14, c.width, c.height);
		const D = Math.max(2, Math.min(DW, DH, Math.floor(s * f + 1e-6)));
		const dcx = X0 + ((DW - D) >> 1) + D * 0.5, dcy = Y0 + ((DH - D) >> 1) + D * 0.5, dr = D * 0.5;
		const ls = D * inv, lcx = dcx * inv - r.offsetX, lcy = dcy * inv - r.offsetY;
		r.drawShadow(lcx - ls * 0.5, lcy - ls * 0.5 + 1, ls, ls, ls * 0.5, 2, P.shadow);
		this.#dCircle(dcx, dcy, dr, depressed ? P.surfaceDown : c.isHovered ? P.surfaceHover : P.surface, P.accent, depressed ? 2 : 1.5);
	}

	drawColumnHeader(c, hovered, depressed, sort) {
		if (!this.metrics.classic) return super.drawColumnHeader(c, hovered, depressed, sort);
		const r = this.renderer, P = this.palette, w = c.width, h = c.height;
		const f = (r.scale * r.pixelRatio) || 1, BW = Math.max(1, Math.round(f));
		const X0 = Math.round(r.offsetX * f), Y0 = Math.round(r.offsetY * f);
		const X1 = Math.round((w + r.offsetX) * f), Y1 = Math.round((h + r.offsetY) * f);
		const top = depressed ? this._cBtnDownTop : hovered ? this._cBtnHovTop : this._cBtnTop;
		const bot = depressed ? this._cBtnDownBot : hovered ? this._cBtnHovBot : this._cBtnBot;
		const hi = depressed ? this._cBtnDownHi : hovered ? this._cBtnHovHi : this._cBtnHi;
		this.#dGrad(X0, Y0, X1, Math.max(Y0, Y1 - BW), top, top, bot, bot);
		r.setDrawColor(hi);
		this.#dFill(X0, Y0, X1, Math.min(Y1, Y0 + BW));
		r.setDrawColor(this._cStripBorder);
		this.#dFill(X0, Math.max(Y0, Y1 - BW), X1, Y1);
		if (Y1 - Y0 > 4 * BW) {
			r.setDrawColor(P.border.withAlpha(95));
			this.#dFill(Math.max(X0, X1 - BW), Y0 + 2 * BW, X1, Y1 - 2 * BW);
		}
		if (sort) this.#triangle(w - 12, h * 0.5, 6, 3.5, sort > 0 ? 'up' : 'down', depressed ? Colors.White : P.border);
	}

	drawValueBar(c, fraction, hovered, focused, disabled) {
		if (!this.metrics.classic) return super.drawValueBar(c, fraction, hovered, focused, disabled);
		const r = this.renderer, P = this.palette, w = c.width, h = c.height;
		if (disabled) this.#classicInsetBox(w, h, this._cTextDisFill, this._cTextDisInset, this._cTextDisBorder);
		else if (focused) this.#classicInsetBox(w, h, P.input, this._cTextFocusInset, P.accent);
		else this.#classicInsetBox(w, h, this._cTextFill, this._cTextInset, P.borderStrong);
		const f = (r.scale * r.pixelRatio) || 1, inv = 1 / f, BW = Math.max(1, Math.round(f));
		const X0 = Math.round(r.offsetX * f), Y0 = Math.round(r.offsetY * f);
		const X1 = Math.round((w + r.offsetX) * f), Y1 = Math.round((h + r.offsetY) * f);
		const innerW = Math.max(0, X1 - X0 - 2 * BW);
		const fill = Math.round(Math.max(0, Math.min(1, fraction)) * innerW);
		if (fill <= 0 || Y1 - Y0 <= 2 * BW) return;
		r.pushClip();
		this.#dClip(X0 + BW, Y0 + BW, X0 + BW + fill, Y1 - BW);
		r.pushOpacity(disabled ? 0.45 : 1);
		this.#dRound(X0 + BW, Y0 + BW, X1 - BW, Y1 - BW, Math.max(0.5 * inv, 2.5 - BW * inv), this._cValFrontTop, null, 0, this._cValFrontBot);
		r.popOpacity();
		r.popClip();
	}

	// --- lists and trees -------------------------------------------------------------------------

	drawListBox(c) {
		if (this.metrics.classic) {
			this.#classicInsetBox(c.width, c.height, this.palette.input, this._cListInset, this._cListBorder, this._cListBot);
			return;
		}
		this.#body(c, this.palette.input, this.palette.borderStrong, 0, this.#frameRadius);
	}

	drawListBoxLine(c, selected, even) {
		const r = this.renderer, P = this.palette;
		if (this.metrics.classic) {
			if (selected) {
				r.setDrawColor(this._cListSel);
				r.drawFilledRect(0, 0, c.width, c.height);
			} else if (c.isHovered) {
				r.setDrawColor(this._cListHov);
				r.drawFilledRect(0, 0, c.width, c.height);
			} else if (even) {
				r.setDrawColor(this._cListAlt);
				r.drawFilledRect(0, 0, c.width, c.height);
			}
			return;
		}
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

	drawTreeControl(c) {
		if (this.metrics.classic) {
			this.#classicInsetBox(c.width, c.height, this.palette.input, this._cListInset, this._cTreeBorder);
			return;
		}
		this.drawListBox(c);
	}

	drawTreeButton(c, open) {
		const r = this.renderer, P = this.palette;
		if (this.metrics.classic) {
			const f = (r.scale * r.pixelRatio) || 1, BW = Math.max(1, Math.round(f));
			const size = Math.min(c.width, c.height, 9);
			const x = Math.trunc((c.width - size) / 2), y = Math.trunc((c.height - size) / 2);
			const X0 = Math.round((x + r.offsetX) * f), Y0 = Math.round((y + r.offsetY) * f);
			// Make box device parity match BW so the +/- bars sit dead centre with symmetric margins.
			let DS = Math.max(5 * BW, Math.round(size * f));
			if ((DS - BW) & 1) DS++;
			const X1 = X0 + DS, Y1 = Y0 + DS;
			this.#dRound(X0, Y0, X1, Y1, 1, P.input, this._cTreeBtnBorder, 1);
			r.setDrawColor(this._cTreeBtnBorder);
			const MX = X0 + ((DS - BW) >> 1), MY = Y0 + ((DS - BW) >> 1), pad = 2 * BW;
			this.#dFill(X0 + pad, MY, X1 - pad, MY + BW);
			if (!open) this.#dFill(MX, Y0 + pad, MX + BW, Y1 - pad);
			return;
		}
		const size = Math.min(c.width, c.height, 12);
		const x = Math.trunc((c.width - size) / 2), y = Math.trunc((c.height - size) / 2);
		r.drawRoundedRect(x, y, size, size,
			this.#frameRadius, c.isHovered ? P.surfaceHover : P.surface, P.borderStrong, 1);
		this.drawChevron(x + size / 2, y + size / 2, 7, open ? 'down' : 'right', P.textDim, 1.25);
	}

	drawTreeNode(c, open, selected, labelHeight, labelWidth, halfWay, lastBranch, isRoot) {
		if (selected) {
			if (this.metrics.classic) {
				this.renderer.drawRoundedRect(17, 0, labelWidth + 2, labelHeight - 1, 2.5, this._cTreeSelFill, this._cTreeSelBorder, 1);
			} else {
				this.renderer.drawRoundedRect(17, 0, labelWidth + 2, labelHeight - 1, 3, this.palette.accent);
			}
		}
		super.drawTreeNode(c, open, selected, labelHeight, labelWidth, halfWay, lastBranch, isRoot);
	}

	drawCategoryHolder(c) {
		if (this.metrics.classic) return;
		this.drawListBox(c);
	}

	drawCategoryInner(c, collapsed) {
		const r = this.renderer, P = this.palette;
		const f = (r.scale * r.pixelRatio) || 1, BW = Math.max(1, Math.round(f));
		const X0 = Math.round(r.offsetX * f), Y0 = Math.round(r.offsetY * f);
		const X1 = Math.round((c.width + r.offsetX) * f), Y1 = Math.round((c.height + r.offsetY) * f);
		const HY1 = Math.min(Y1, Math.round((20 + r.offsetY) * f));
		if (this.metrics.classic) {
			if (collapsed) {
				this.#bevel(0, 0, c.width, c.height, 2.5, this._cCatClosedHdr, this._cCatClosedHdr, this._cCatClosedBorder, this._cCatClosedHi);
				return;
			}
			this.#dRound(X0, Y0, X1, Y1, 2.5, P.input, this._cCatOpenBorder, 1);
			r.pushClip();
			this.#dClip(X0, Y0, X1, HY1);
			this.#bevel(0, 0, c.width, Math.max(c.height, 26), 2.5, this._cCatOpenHdr, this._cCatOpenHdr, this._cCatOpenBorder, this._cCatOpenHi);
			r.popClip();
			if (X1 - X0 > 2 * BW && HY1 > Y0 + BW) {
				r.setDrawColor(this._cCatOpenHdr.lerp(this._cCatOpenBorder, 0.35));
				this.#dFill(X0 + BW, HY1 - BW, X1 - BW, HY1);
			}
			return;
		}
		const hdrFill = P.panelAlt;
		this.#body(c, collapsed ? hdrFill : null, P.borderStrong, 0, this.#frameRadius);
		if (collapsed) return;
		r.pushClip();
		this.#dClip(X0, Y0, X1, HY1);
		this.#dRound(X0, Y0, X1, Math.max(Y1, Math.round((24 + r.offsetY) * f)), this.#frameRadius, hdrFill, P.borderStrong, 1);
		r.popClip();
		if (HY1 > Y0 + BW) {
			r.setDrawColor(P.borderStrong);
			this.#dFill(X0, HY1 - BW, X1, HY1);
		}
	}

	drawColorDisplay(control, color) {
		const r = this.renderer, w = control.width, h = control.height;
		const f = (r.scale * r.pixelRatio) || 1, BW = Math.max(1, Math.round(f));
		const X0 = Math.round(r.offsetX * f), Y0 = Math.round(r.offsetY * f);
		const X1 = Math.round((w + r.offsetX) * f), Y1 = Math.round((h + r.offsetY) * f);
		if (color.a !== 255 && X1 - X0 > 2 * BW && Y1 - Y0 > 2 * BW) {
			r.pushClip();
			this.#dClip(X0 + BW, Y0 + BW, X1 - BW, Y1 - BW);
			this.drawChecker(0, 0, w, h, Math.max(3, Math.trunc(Math.min(w, h) / 4)));
			r.popClip();
		}
		this.#dRound(X0, Y0, X1, Y1, 2, color, this.palette.border, 1);
	}

	drawPropertyRow(control, width, beingEdited, hovered) {
		const r = this.renderer, b = control.renderBounds, p = this.colors.properties;
		const f = (r.scale * r.pixelRatio) || 1, BW = Math.max(1, Math.round(f));
		const X0 = Math.round((b.x + r.offsetX) * f), Y0 = Math.round((b.y + r.offsetY) * f);
		const X1 = Math.round((b.x + b.w + r.offsetX) * f), Y1 = Math.round((b.y + b.h + r.offsetY) * f);
		const WX = Math.round((width + r.offsetX) * f);
		r.setDrawColor(beingEdited ? p.columnSelected : hovered ? p.columnHover : p.columnNormal);
		this.#dFill(Math.round(r.offsetX * f), Y0, WX, Y1);
		r.setDrawColor(p.lineNormal);
		this.#dFill(WX, Y0, WX + BW, Y1);
		this.#dFill(X0, Math.max(Y0, Y1 - BW), X1, Y1);
	}
}
