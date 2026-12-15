import * as G from '../src/index.js';
import {
	PALETTE_GROUPS, ALL_PALETTE_TOKENS, THEME_PRESETS, PRESET_KEYS,
	relativeLuminance, auditContrast, autoFixContrast, harmonyColors,
	generateTheme, invertThemePolarity, diffThemes, serializeTheme,
	flattenControlColors, setNestedColor, gradePalette, autoDeriveStates,
	simulateColorBlindness,
} from './theme-presets.js';
import { drawVectorIcon, IconButton, ThemePresetCard, setIconColorFilter } from './theme-icons.js';

const { Pos, Color, Colors, Platform, Dialogs, State } = G;
const STORAGE_KEY = 'gwen.themeStudio.saved.v1';
const CUSTOM_PRESETS_KEY = 'gwen.themeStudio.customPresets.v1';
const selectTab = (tabs, i) => { const b = tabs.getTab(i); if (b) tabs.onTabPressed(b); };

/** Adds a menu item with a working action callback, optional accelerator, and crisp OpenSlug vector icon. */
const addMenuAction = (menu, text, fn, { icon = '', accel = '' } = {}) => {
	if (icon && menu.iconMarginDisabled) menu.iconMarginDisabled = false;
	const item = menu.addItem(text, '', accel);
	if (fn) item.setAction(fn);
	if (icon) {
		const origRender = item.render.bind(item);
		item.render = (skin) => {
			origRender(skin);
			const col = item.disabled ? skin.colors.button.disabled : skinColor(skin, 'text');
			drawVectorIcon(skin.renderer, icon, 4, Math.trunc((item.height - 13) / 2), 13, col, {
				skin,
				disabled: item.disabled,
				hovered: item.isHovered || item.isHighlighted,
			});
		};
	}
	return item;
};

/** Safe color lookup that works on FlatSkin, TexturedSkin, and SimpleSkin alike. */
const skinColor = (skin, paletteKey, fallbackColor) => {
	const p = skin?.palette?.[paletteKey];
	if (p) return Color.from(p);
	const k = skin?.colors;
	if (paletteKey === 'accent') return k?.accent ?? new Color(48, 140, 230);
	if (paletteKey === 'text') return k?.label?.default ?? Colors.Black;
	if (paletteKey === 'textDim') return k?.textDim ?? new Color(110, 110, 110);
	if (paletteKey === 'border' || paletteKey === 'borderStrong') return k?.border ?? new Color(140, 140, 140);
	if (paletteKey === 'surface' || paletteKey === 'panel') return k?.surface ?? new Color(240, 240, 240);
	if (paletteKey === 'surfaceHover') return k?.surfaceHover ?? new Color(250, 250, 250);
	if (paletteKey === 'danger') return k?.console?.error ?? new Color(220, 60, 60);
	if (paletteKey === 'warning') return k?.console?.warn ?? new Color(220, 150, 20);
	if (paletteKey === 'success') return k?.toast?.success ?? new Color(48, 164, 108);
	return fallbackColor ?? Colors.White;
};

const SAMPLE_WGSL = `// Live preview: OpenSlug fragment coverage & perceptual weighting
struct Uniforms {
	mvp: mat4x4<f32>,
	viewport: vec2<f32>,
};

@group(0) @binding(0) var<uniform> params: Uniforms;

fn perceptual_weight(cov: f32, y_fg: f32, y_bg: f32) -> f32 {
	let f = sqrt(max(y_fg, 0.0));
	let b = sqrt(max(y_bg, 0.0));
	return cov + cov * (1.0 - cov) * max(b - f, 0.0) / (b + f + 1e-5);
}

@fragment
fn fs_main(@location(0) color: vec4<f32>) -> @location(0) vec4<f32> {
	let cov = perceptual_weight(color.a, 0.04, 0.88);
	return vec4<f32>(color.rgb, cov);
}
`;

/** Clickable palette token row with checkerboard-backed color swatch, label, and hex value. */
class TokenSwatchRow extends G.Base {
	constructor(parent, token) {
		super(parent);
		this.token = token;
		this.color = Colors.White;
		this.selected = false;
		this.onSelect = new G.Event();
		this.mouseInputEnabled = true;
		this.setSize(220, 24);
		this.dock = Pos.Top;
		this.margin = [0, 0, 0, 1];
		this.tooltipText = `${token.label} (${token.key}) — ${token.desc}`;
	}

	onMouseClickLeft(_x, _y, down) {
		if (down) this.onSelect.call(this, { token: this.token });
	}

	render(skin) {
		const r = skin.renderer, w = this._w, h = this._h;
		const rad = Math.min(skin.metrics?.radius ?? 4, 4);
		const accent = skinColor(skin, 'accent');
		const border = skinColor(skin, 'borderStrong');
		const hover = skinColor(skin, 'surfaceHover');
		if (this.selected) {
			r.drawRoundedRect(0, 0, w, h, rad, accent.withAlpha(46), accent, 1);
		} else if (this.isHovered) {
			r.drawRoundedRect(0, 0, w, h, rad, hover, null, 0);
		}
		const sx = 5, sy = Math.trunc((h - 14) / 2), sw = 20, sh = 14;
		if (this.color.a < 255) {
			r.setDrawColor(new Color(200, 200, 200));
			r.drawFilledRect(sx, sy, sw, sh);
			r.setDrawColor(new Color(145, 145, 145));
			for (let yy = 0; yy < sh; yy += 5) {
				for (let xx = ((yy / 5) & 1) * 5; xx < sw; xx += 10) {
					r.drawFilledRect(sx + xx, sy + yy, Math.min(5, sw - xx), Math.min(5, sh - yy));
				}
			}
		}
		r.drawRoundedRect(sx, sy, sw, sh, 2, this.color, border, 1);

		const font = skin.defaultFont;
		const textH = r.measureText(font, 'Mg').y;
		const ty = Math.round((h - textH) / 2);
		const hex = this.color.toHex(this.color.a < 255);
		const hexW = r.measureText(font, hex).x;
		const nameX = sx + sw + 7;
		const maxNameW = Math.max(20, w - nameX - hexW - 10);

		r.setDrawColor(skinColor(skin, 'text'));
		r.pushClip();
		r.clipTo(nameX, 0, maxNameW, h);
		r.renderText(font, nameX, ty, this.token.label);
		r.popClip();

		r.setDrawColor(skinColor(skin, 'textDim'));
		r.renderText(font, Math.round(w - hexW - 6), ty, hex);
	}
}

/** Compact clickable color chip (used for harmonies, tonal scale strip, and graph series). */
class ColorChip extends G.Base {
	constructor(parent, w = 22, h = 18) {
		super(parent);
		this.color = Colors.White;
		this.chipName = '';
		this.chipKey = '';
		this.onPick = new G.Event();
		this.mouseInputEnabled = true;
		this.setSize(w, h);
	}
	onMouseClickLeft(_x, _y, down) {
		if (down) this.onPick.call(this, { color: this.color, name: this.chipName, key: this.chipKey });
	}
	render(skin) {
		const r = skin.renderer;
		const border = this.isHovered ? skinColor(skin, 'text') : skinColor(skin, 'borderStrong');
		r.drawRoundedRect(0, 0, this._w, this._h, 3, this.color, border, 1);
	}
}

/** Live WCAG `Aa` foreground-on-background specimen banner. */
class WcagSpecimenBanner extends G.Base {
	constructor(parent) {
		super(parent);
		this.pair = null;
		this.setSize(400, 48);
	}
	render(skin) {
		const r = skin.renderer, w = this._w, h = this._h;
		const bdr = skinColor(skin, 'border');
		if (!this.pair) {
			r.drawRoundedRect(0, 0, w, h, 4, skinColor(skin, 'surface'), bdr, 1);
			return;
		}
		const fg = Color.from(this.pair.fgHex), bg = Color.from(this.pair.bgHex);
		r.drawRoundedRect(0, 0, w, h, 4, bg, bdr, 1);
		const bigFont = new G.Font(skin.defaultFont.facename, 20, true);
		const regFont = skin.defaultFont;
		r.setDrawColor(fg);
		r.renderText(bigFont, 12, Math.round((h - r.measureText(bigFont, 'Aa').y) / 2), 'Aa');
		r.renderText(regFont, 48, 8, `${this.pair.pair}  (${this.pair.fgKey} on ${this.pair.bgKey})`);
		r.renderText(regFont, 48, 25, `The quick brown fox jumps over 0123456789 — ${this.pair.ratio.toFixed(2)}:1 (${this.pair.grade})`);
		// Pass / Fail vector icon badge on right
		const ok = this.pair.ok;
		const badgeCol = ok ? skinColor(skin, 'success') : skinColor(skin, 'danger');
		r.drawRoundedRect(w - 78, Math.trunc((h - 22) / 2), 68, 22, 4, badgeCol.withAlpha(42), badgeCol, 1);
		drawVectorIcon(r, ok ? 'check' : 'warn', w - 73, Math.trunc((h - 14) / 2), 14, badgeCol, { skin });
		r.setDrawColor(badgeCol);
		r.renderText(regFont, w - 54, Math.round((h - r.measureText(regFont, 'PASS').y) / 2), ok ? 'PASS' : 'FAIL');
	}
}

/**
 * Builds the full GWEN WebGPU Theme Studio inside `canvas`.
 * @param {G.Canvas} canvas
 * @param {G.WebGPURenderer | G.Renderer} renderer
 * @param {G.DomHost | null} [host]
 * @param {{ preset?: string, skin?: string, skinUrl?: string }} [options]
 */
export function createThemeEditor(canvas, renderer, host = null, options = {}) {
	const initialKey = THEME_PRESETS[options.preset] ? options.preset : 'dark';
	const defaultSkinUrl = options.skinUrl ?? '../assets/DefaultSkin.png';
	let activeSkinMode = 'flat'; // 'flat' | 'textured' | 'gray' | 'simple' | 'customSheet'
	const flatSkin = canvas.skin instanceof G.FlatSkin ? canvas.skin : new G.FlatSkin(renderer, 'dark');
	/** @type {Record<string, G.Skin>} */
	const skinCache = { flat: flatSkin };
	let activePresetKey = initialKey;
	let basePreset = structuredClone(THEME_PRESETS[initialKey]);
	/** Authoritative un-simulated, un-graded theme palette when on FlatSkin. */
	let workingPalette = structuredClone(THEME_PRESETS[initialKey].palette);
	/** Custom control color overrides on top of `derivePalette()`. */
	let controlOverrides = THEME_PRESETS[initialKey].colors ? structuredClone(THEME_PRESETS[initialKey].colors) : {};
	let selectedTokenKey = 'accent';
	let codeFormat = 'json';
	let visionMode = 'none';
	let comparingBase = false;
	let eyedropperActive = false;
	let wcagFilter = 'all';
	let inspectorWin = null;
	let floatingWin = null;
	let suppressEditorSync = false;

	const gradeState = { hueShift: 0, saturation: 0, brightness: 0, contrast: 0, warmth: 0 };
	const isGradingActive = () => gradeState.hueShift !== 0 || gradeState.saturation !== 0 || gradeState.brightness !== 0 || gradeState.contrast !== 0 || gradeState.warmth !== 0;

	const loadCustomPresets = () => {
		try {
			const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(CUSTOM_PRESETS_KEY) : null;
			return raw ? JSON.parse(raw) : {};
		} catch { return {}; }
	};
	let customPresets = loadCustomPresets();
	const saveCustomPresets = () => {
		try { if (typeof localStorage !== 'undefined') localStorage.setItem(CUSTOM_PRESETS_KEY, JSON.stringify(customPresets)); } catch {}
	};

	// --- Undo / Redo snapshot history ----------------------------------------------------------
	/** @type {Array<{ time: string, action: string, theme: object, overrides: object, presetKey: string }>} */
	const history = [];
	let historyIndex = -1;

	const currentThemeObject = () => {
		const skin = flatSkin;
		const pal = {};
		for (const { key } of ALL_PALETTE_TOKENS) {
			const c = workingPalette[key] ?? skin.palette?.[key];
			if (c) pal[key] = Color.from(c).toHex(Color.from(c).a < 255);
		}
		return {
			name: canvas.skin.themeName || flatSkin.themeName || basePreset.name || 'Custom Theme',
			font: { face: canvas.skin.defaultFont.facename, size: canvas.skin.defaultFont.size },
			metrics: {
				radius: flatSkin.metrics?.radius ?? 4,
				frameRadius: flatSkin.metrics?.frameRadius ?? 2,
				windowRadius: flatSkin.metrics?.windowRadius ?? 7,
				tabStyle: flatSkin.metrics?.tabStyle ?? 'underline',
				...(flatSkin.metrics?.classic ? { classic: true } : {}),
			},
			palette: pal,
			...(Object.keys(controlOverrides).length ? { colors: structuredClone(controlOverrides) } : {}),
		};
	};

	const timeStamp = () => {
		const d = new Date();
		return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
	};

	const pushHistory = (action) => {
		const snap = {
			time: timeStamp(),
			action,
			theme: structuredClone(currentThemeObject()),
			overrides: structuredClone(controlOverrides),
			presetKey: activePresetKey,
		};
		if (historyIndex < history.length - 1) history.splice(historyIndex + 1);
		history.push(snap);
		if (history.length > 80) history.shift();
		historyIndex = history.length - 1;
		refreshHistoryView();
	};

	const logActivity = (msg, level = 'info') => {
		if (!activityConsole) return;
		activityConsole[level]?.(msg);
	};

	/** Applies workingPalette -> grading -> compareBase -> visionMode onto the live skin. */
	const renderLivePalette = () => {
		if (activeSkinMode !== 'flat') {
			if (Object.keys(controlOverrides).length) canvas.skin.applyTheme({ colors: controlOverrides });
			canvas.skin.revision++;
			return;
		}
		let pal = comparingBase ? structuredClone(basePreset.palette) : structuredClone(workingPalette);
		if (!comparingBase && isGradingActive()) pal = gradePalette(pal, gradeState);
		if (visionMode !== 'none') pal = simulateColorBlindness(pal, visionMode);
		flatSkin.applyTheme({ palette: pal });
		const activeOverrides = comparingBase ? basePreset.colors : controlOverrides;
		if (activeOverrides && Object.keys(activeOverrides).length) flatSkin.applyTheme({ colors: activeOverrides });
		canvas.backgroundColor = flatSkin.background ?? flatSkin.palette.background;
		canvas.redrawAll();
	};

	// --- Skin Engine Switcher (FlatSkin / DefaultSkin.png / Grayscale / SimpleSkin) ------------
	const switchSkinMode = async (mode, customUrl = null) => {
		try {
			let nextSkin = skinCache[mode];
			if (mode === 'textured' && !nextSkin) {
				nextSkin = await G.TexturedSkin.load(renderer, defaultSkinUrl);
				nextSkin.themeName = 'Default Textured (DefaultSkin.png)';
				skinCache.textured = nextSkin;
			} else if (mode === 'gray' && !nextSkin) {
				nextSkin = await G.TexturedSkin.load(renderer, defaultSkinUrl, { grayscale: true });
				nextSkin.themeName = 'Textured Grayscale';
				skinCache.gray = nextSkin;
			} else if (mode === 'simple' && !nextSkin) {
				nextSkin = new G.SimpleSkin(renderer);
				nextSkin.themeName = 'Simple Classic';
				skinCache.simple = nextSkin;
			} else if (mode === 'customSheet' && customUrl) {
				nextSkin = await G.TexturedSkin.load(renderer, customUrl);
				nextSkin.themeName = 'Custom Sprite Sheet';
				skinCache.customSheet = nextSkin;
			}
			if (!nextSkin) return;
			// Keep font consistent across skin switches
			nextSkin.setDefaultFont(canvas.skin.defaultFont.facename, canvas.skin.defaultFont.size);
			activeSkinMode = mode;
			canvas.skin = nextSkin;
			canvas.backgroundColor = mode === 'flat'
				? (flatSkin.background ?? flatSkin.palette.background)
				: mode === 'gray' ? new Color(150, 170, 170).toGray()
				: mode === 'textured' ? new Color(150, 170, 170)
				: new Color(210, 210, 210);
			if (skinCombo) skinCombo.selectItemByName(mode === 'customSheet' ? 'textured' : mode, false);
			syncAllViews(true);
			logActivity(`Switched skin engine → ${nextSkin.themeName || mode}`);
		} catch (err) {
			logActivity(`Failed to load skin "${mode}": ${err.message}`, 'error');
			G.Toast.show(canvas, `Could not load skin: ${err.message}`, { kind: 'error', duration: 4 });
		}
	};

	const loadCustomSkinSheet = () => {
		Dialogs.fileOpen('Load GWEN Skin Sprite Sheet (.png)', '', '.png,.webp', ({ string: name, data }) => {
			if (!data) return;
			const url = URL.createObjectURL(data);
			switchSkinMode('customSheet', url).then(() => {
				G.Toast.show(canvas, `Loaded skin sheet "${name}"`, { kind: 'success', duration: 3.5 });
			});
		});
	};

	// --- Root Chrome: MenuStrip, ToolBarStrip, StatusBar ---------------------------------------
	const menuStrip = new G.MenuStrip(canvas);
	menuStrip.dock = Pos.Top;

	const toolBar = new G.ToolBarStrip(canvas);
	toolBar.dock = Pos.Top;
	toolBar.padding = [6, 4, 6, 4];
	const toolFlow = new G.LayoutFlow(toolBar);
	toolFlow.dock = Pos.Top;
	toolFlow.gap = 5;
	toolFlow.rowGap = 4;
	toolFlow.rowAlign = Pos.CenterV;
	const origToolLayout = toolBar.layout.bind(toolBar);
	toolBar.layout = (skin) => {
		origToolLayout(skin);
		const wantH = Math.max(30, toolFlow.height + 8);
		if (toolBar.height !== wantH) {
			toolBar.height = wantH;
			canvas.invalidate();
		}
	};

	const statusBar = new G.StatusBar(canvas);
	statusBar.dock = Pos.Bottom;
	const statusRight = new G.Label(statusBar);
	statusRight.dock = Pos.Right;
	statusRight.alignment = Pos.Right | Pos.CenterV;
	statusRight.margin = [0, 0, 8, 0];
	statusRight.width = 360;
	statusRight.ellipsis = true;

	// --- Main 3-Pane Split Workspace -----------------------------------------------------------
	const outerSplit = new G.SplitterHorizontal(canvas);
	outerSplit.dock = Pos.Fill;
	outerSplit.margin = [4, 4, 4, 4];

	const leftTabs = new G.TabControl(outerSplit);
	leftTabs.dock = Pos.Fill;
	const rightSplit = new G.SplitterHorizontal(outerSplit);
	rightSplit.dock = Pos.Fill;
	outerSplit.setPanels(leftTabs, rightSplit);
	outerSplit.setScaling(false, 318);

	const centerTabs = new G.TabControl(rightSplit);
	centerTabs.dock = Pos.Fill;
	const rightTabs = new G.TabControl(rightSplit);
	rightTabs.dock = Pos.Fill;
	rightSplit.setPanels(centerTabs, rightTabs);
	rightSplit.setScaling(true, 330);

	// ===========================================================================================
	// LEFT PANE: 1. PRESETS & SKINS GALLERY TAB
	// ===========================================================================================
	const presetsPage = leftTabs.addPage('Presets').page;
	presetsPage.padding = [6, 6, 6, 6];

	const presetTopBar = new G.LayoutFlow(presetsPage);
	presetTopBar.dock = Pos.Top;
	presetTopBar.height = 76;
	presetTopBar.margin = [0, 0, 0, 4];
	presetTopBar.gap = 5;
	presetTopBar.rowGap = 4;

	const presetSearch = new G.SearchBox(presetTopBar);
	presetSearch.setSize(166, 22);
	presetSearch.placeholder = 'Filter presets...';

	const savePresetBtn = new IconButton(presetTopBar, 'bookmark', 'Save');
	savePresetBtn.setSize(68, 22);
	savePresetBtn.tooltipText = 'Save current theme as a custom preset';

	const loadSheetBtn = new IconButton(presetTopBar, 'import', 'PNG Sheet');
	loadSheetBtn.setSize(94, 22);
	loadSheetBtn.tooltipText = 'Load a custom Photoshop GWEN sprite sheet (.png)';
	loadSheetBtn.onPress.add(loadCustomSkinSheet);

	const skinQuickRow = new G.LayoutFlow(presetTopBar);
	skinQuickRow.flowFullRow = true;
	skinQuickRow.gap = 4;
	const mkSkinBtn = (label, mode) => {
		const b = new G.Button(skinQuickRow);
		b.setSize(label === 'DefaultSkin' ? 84 : 58, 22);
		b.text = label;
		b.onPress.add(() => switchSkinMode(mode));
		return b;
	};
	mkSkinBtn('Flat', 'flat');
	mkSkinBtn('DefaultSkin', 'textured');
	mkSkinBtn('Gray', 'gray');
	mkSkinBtn('Simple', 'simple');

	const presetScroll = new G.ScrollControl(presetsPage);
	presetScroll.dock = Pos.Fill;
	presetScroll.setScroll(false, true);
	presetScroll.fitWidth = true;
	presetScroll.innerPanel.margin = 0;

	const presetFlow = new G.LayoutFlow(presetScroll);
	presetFlow.setPos(4, 4);
	presetFlow.padding = [0, 0, 6, 10];
	presetFlow.gap = 8;
	presetFlow.rowGap = 8;

	/** @type {ThemePresetCard[]} */
	let presetCards = [];
	const rebuildPresetGallery = (filter = '') => {
		for (const c of [...presetFlow.children]) c.dispose();
		presetCards = [];
		const q = filter.trim().toLowerCase();
		const addCard = (key, theme, isCustom) => {
			if (q && !(theme.name || key).toLowerCase().includes(q)) return;
			const card = new ThemePresetCard(presetFlow, key, theme, isCustom);
			card.active = activeSkinMode === 'flat' && activePresetKey === key;
			card.onPick.add(() => {
				if (activeSkinMode !== 'flat') switchSkinMode('flat');
				if (isCustom) {
					activePresetKey = key;
					basePreset = structuredClone(theme);
					controlOverrides = theme.colors ? structuredClone(theme.colors) : {};
					applyThemeObject(structuredClone(theme), `Custom Preset: ${theme.name}`, true);
				} else {
					loadPreset(key, true);
				}
			});
			presetCards.push(card);
		};
		for (const key of PRESET_KEYS) addCard(key, THEME_PRESETS[key], false);
		for (const [key, theme] of Object.entries(customPresets)) addCard(key, theme, true);
		presetFlow.invalidate();
		presetScroll.invalidate();
	};
	presetSearch.onSearch.add(() => rebuildPresetGallery(presetSearch.text));

	savePresetBtn.onPress.add(async () => {
		const name = await Dialogs.prompt(canvas, 'Name for this custom preset:', currentThemeObject().name, { title: 'Save Custom Preset' });
		if (!name || !name.trim()) return;
		const cleanName = name.trim();
		const key = 'custom_' + cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '_');
		const saved = { ...currentThemeObject(), name: cleanName };
		customPresets[key] = saved;
		saveCustomPresets();
		rebuildPresetGallery(presetSearch.text);
		logActivity(`Saved custom preset "${cleanName}"`);
		G.Toast.show(canvas, `Saved preset "${cleanName}"`, { kind: 'success', duration: 3 });
	});

	// ===========================================================================================
	// LEFT PANE: 2. PALETTE TAB
	// ===========================================================================================
	const palettePage = leftTabs.addPage('Palette').page;
	palettePage.padding = [6, 6, 6, 6];

	// 6-Stop Tonal Scale Strip (input -> background -> panelAlt -> panel -> surface -> accent)
	const tonalStrip = new G.LayoutFlow(palettePage);
	tonalStrip.dock = Pos.Top;
	tonalStrip.height = 22;
	tonalStrip.margin = [0, 0, 0, 5];
	tonalStrip.gap = 4;
	tonalStrip.rowAlign = Pos.CenterV;
	const TONAL_KEYS = ['input', 'background', 'panelAlt', 'panel', 'surface', 'surfaceHover', 'accent'];
	const tonalChips = TONAL_KEYS.map(key => {
		const chip = new ColorChip(tonalStrip, 36, 18);
		chip.chipKey = key;
		chip.chipName = key;
		chip.tooltipText = `Click to edit ${key}`;
		chip.onPick.add(() => selectPaletteToken(key));
		return chip;
	});

	const palTopRow = new G.Base(palettePage);
	palTopRow.dock = Pos.Top;
	palTopRow.height = 24;
	palTopRow.margin = [0, 0, 0, 5];

	const palSearch = new G.SearchBox(palTopRow);
	palSearch.dock = Pos.Fill;
	palSearch.placeholder = 'Filter palette tokens...';

	const deriveStatesBtn = new IconButton(palTopRow, 'sparkles', 'Derive');
	deriveStatesBtn.dock = Pos.Right;
	deriveStatesBtn.width = 68;
	deriveStatesBtn.margin = [5, 0, 0, 0];
	deriveStatesBtn.tooltipText = 'Auto-derive hover, down, dim, disabled, and accentText from base tokens';
	deriveStatesBtn.onPress.add(() => {
		workingPalette = autoDeriveStates(workingPalette);
		renderLivePalette();
		selectPaletteToken(selectedTokenKey);
		syncAllViews(false);
		pushHistory('Auto-derive state tokens');
		logActivity('Auto-derived hover, pressed, dim, disabled, and accentText tokens');
		G.Toast.show(canvas, 'Derived interactive state tokens.', { kind: 'success', duration: 2.5 });
	});

	// Docked Color Studio at bottom of Palette tab
	const colorStudio = new G.GroupBox(palettePage);
	colorStudio.dock = Pos.Bottom;
	colorStudio.height = 266;
	colorStudio.margin = [0, 6, 0, 0];
	colorStudio.text = 'Color Studio: Accent';
	colorStudio.innerMargin = 6;

	const studioTopRow = new G.Base(colorStudio);
	studioTopRow.dock = Pos.Top;
	studioTopRow.height = 22;
	studioTopRow.margin = [0, 0, 0, 4];

	const tokenDescLabel = new G.Label(studioTopRow);
	tokenDescLabel.dock = Pos.Fill;
	tokenDescLabel.alignment = Pos.Left | Pos.CenterV;
	tokenDescLabel.ellipsis = true;
	tokenDescLabel.makeColorDim();

	const resetTokenBtn = new IconButton(studioTopRow, 'reset', 'Reset');
	resetTokenBtn.dock = Pos.Right;
	resetTokenBtn.setSize(64, 20);
	resetTokenBtn.tooltipText = 'Reset selected token to active preset value';

	const harmonyRow = new G.LayoutFlow(colorStudio);
	harmonyRow.dock = Pos.Bottom;
	harmonyRow.height = 22;
	harmonyRow.margin = [0, 4, 0, 0];
	harmonyRow.gap = 4;
	harmonyRow.rowAlign = Pos.CenterV;
	const harmonyChips = [];
	for (let i = 0; i < 8; i++) {
		const chip = new ColorChip(harmonyRow, 22, 18);
		chip.onPick.add((_c, { color, name }) => {
			setPaletteToken(selectedTokenKey, color, `Harmony ${name} -> ${selectedTokenKey}`, true);
		});
		harmonyChips.push(chip);
	}

	const colorEditor = new G.ColorEditor(colorStudio);
	colorEditor.dock = Pos.Fill;

	const palScroll = new G.ScrollControl(palettePage);
	palScroll.dock = Pos.Fill;
	palScroll.setScroll(false, true);
	palScroll.fitWidth = true;
	palScroll.innerPanel.margin = 0;

	const palListHost = new G.Base(palScroll);
	palListHost.dock = Pos.Top;
	palListHost.padding = [2, 2, 6, 2];

	/** @type {Map<string, TokenSwatchRow>} */
	const tokenRows = new Map();
	/** @type {Array<{ header: G.Label, rows: TokenSwatchRow[] }>} */
	const tokenGroupEls = [];

	for (const group of PALETTE_GROUPS) {
		const hdr = new G.Label(palListHost);
		hdr.dock = Pos.Top;
		hdr.height = 20;
		hdr.margin = [2, 6, 0, 2];
		hdr.alignment = Pos.Left | Pos.CenterV;
		hdr.text = group.name;
		hdr.setFont(canvas.skin.defaultFont.facename, canvas.skin.defaultFont.size, true);
		const rows = [];
		for (const tok of group.tokens) {
			const row = new TokenSwatchRow(palListHost, tok);
			row.onSelect.add((_r, { token }) => selectPaletteToken(token.key));
			tokenRows.set(tok.key, row);
			rows.push(row);
		}
		tokenGroupEls.push({ header: hdr, rows });
	}
	const resizePalList = () => {
		let h = 10;
		for (const g of tokenGroupEls) {
			if (!g.header.hidden) h += g.header.height + 8;
			for (const r of g.rows) if (!r.hidden) h += r.height + 1;
		}
		palListHost.height = Math.max(120, h);
	};
	resizePalList();

	palSearch.onSearch.add(() => {
		const q = palSearch.text.trim().toLowerCase();
		for (const g of tokenGroupEls) {
			let any = false;
			for (const row of g.rows) {
				const hit = !q || row.token.key.toLowerCase().includes(q)
					|| row.token.label.toLowerCase().includes(q)
					|| row.token.desc.toLowerCase().includes(q);
				row.hidden = !hit;
				if (hit) any = true;
			}
			g.header.hidden = !any;
		}
		resizePalList();
		palScroll.invalidate();
	});

	const selectPaletteToken = (key) => {
		if (!tokenRows.has(key)) return;
		selectedTokenKey = key;
		for (const [k, row] of tokenRows) {
			row.selected = k === key;
			row.redraw();
		}
		const tok = ALL_PALETTE_TOKENS.find(t => t.key === key);
		const c = Color.from(workingPalette[key] ?? flatSkin.palette?.[key] ?? Colors.White);
		colorStudio.text = `Color Studio: ${tok.label}`;
		tokenDescLabel.text = `${tok.key} — ${tok.desc}`;
		suppressEditorSync = true;
		colorEditor.setColor(c, true);
		suppressEditorSync = false;
		const harms = harmonyColors(c);
		for (let i = 0; i < harmonyChips.length; i++) {
			harmonyChips[i].color = harms[i].color;
			harmonyChips[i].chipName = harms[i].name;
			harmonyChips[i].tooltipText = `${harms[i].name}: ${harms[i].color.toHex()}`;
			harmonyChips[i].redraw();
		}
	};

	const setPaletteToken = (key, color, historyLabel = null, record = false) => {
		if (activeSkinMode !== 'flat') switchSkinMode('flat');
		const c = Color.from(color);
		workingPalette[key] = c.toHex(c.a < 255);
		renderLivePalette();
		syncAllViews(false);
		if (record) pushHistory(historyLabel ?? `Edit ${key} = ${c.toHex(c.a < 255)}`);
	};

	colorEditor.onChange.add((_ed, { color }) => {
		if (suppressEditorSync) return;
		setPaletteToken(selectedTokenKey, color, null, false);
	});
	colorEditor.onFinishChange.add((_ed, { color }) => {
		if (suppressEditorSync) return;
		const hex = color.toHex(color.a < 255);
		pushHistory(`Color ${selectedTokenKey} → ${hex}`);
		logActivity(`Updated palette.${selectedTokenKey} = ${hex}`);
	});
	resetTokenBtn.onPress.add(() => {
		const orig = basePreset.palette?.[selectedTokenKey];
		if (!orig) return;
		setPaletteToken(selectedTokenKey, orig, `Reset ${selectedTokenKey}`, true);
		selectPaletteToken(selectedTokenKey);
		logActivity(`Reset palette.${selectedTokenKey} to preset (${orig})`);
	});

	// ===========================================================================================
	// LEFT PANE: 3. PROCEDURAL GENERATOR & GLOBAL GRADING TAB
	// ===========================================================================================
	const genPage = leftTabs.addPage('Generator').page;
	const genScroll = new G.ScrollControl(genPage);
	genScroll.dock = Pos.Fill;
	genScroll.setScroll(false, true);
	genScroll.fitWidth = true;
	genScroll.innerPanel.margin = 0;

	const genFlow = new G.LayoutFlow(genScroll);
	genFlow.setPos(8, 8);
	genFlow.padding = [0, 0, 8, 12];
	genFlow.gap = 8;
	genFlow.rowGap = 8;
	genFlow.rowAlign = Pos.Top;

	const genState = {
		polarity: 'dark',
		baseHue: 220,
		accentHue: 215,
		baseSat: 0.14,
		accentSat: 0.78,
		contrast: 0.85,
		elevation: 0.55,
		borderStrength: 0.5,
		harmony: 'custom',
		lockAccent: false,
		liveApply: true,
		curvePoints: [{ x: 0, y: 0 }, { x: 0.35, y: 0.32 }, { x: 0.7, y: 0.72 }, { x: 1, y: 1 }],
	};

	// Polarity + Live toggle
	const genTopBox = new G.GroupBox(genFlow);
	genTopBox.flowFullRow = true;
	genTopBox.height = 88;
	genTopBox.text = 'Polarity & Mode';
	genTopBox.innerMargin = 8;
	const polFlow = new G.LayoutFlow(genTopBox);
	polFlow.dock = Pos.Fill;
	polFlow.gap = 10;
	polFlow.rowAlign = Pos.CenterV;

	const polarityRadio = new G.RadioButtonController(polFlow);
	polarityRadio.setSize(110, 44);
	const optDark = polarityRadio.addOption('Dark', 'dark');
	polarityRadio.addOption('Light', 'light');
	optDark.select();

	const genCheckCol = new G.Base(polFlow);
	genCheckCol.setSize(116, 44);
	const liveGenCheck = new G.CheckBoxWithLabel(genCheckCol);
	liveGenCheck.dock = Pos.Top;
	liveGenCheck.text = 'Live Apply';
	liveGenCheck.checked = true;
	const lockAccentCheck = new G.CheckBoxWithLabel(genCheckCol);
	lockAccentCheck.dock = Pos.Top;
	lockAccentCheck.margin = [0, 4, 0, 0];
	lockAccentCheck.text = 'Lock Accent';

	// Rotary Knobs for Hue & Saturation
	const knobBox = new G.GroupBox(genFlow);
	knobBox.flowFullRow = true;
	knobBox.height = 122;
	knobBox.text = 'Hue & Saturation Knobs';
	knobBox.innerMargin = 6;
	const knobFlow = new G.LayoutFlow(knobBox);
	knobFlow.dock = Pos.Fill;
	knobFlow.gap = 6;
	knobFlow.rowAlign = Pos.CenterV;

	const makeKnobCell = (title, min, max, initial, unit, onVal) => {
		const cell = new G.Base(knobFlow);
		cell.setSize(58, 70);
		const k = new G.Knob(cell);
		k.setBounds(12, 2, 34, 34);
		k.min = min; k.max = max; k.value = initial;
		const lbl = new G.Label(cell);
		lbl.setBounds(0, 38, 58, 15);
		lbl.alignment = Pos.Center;
		lbl.text = title;
		const valLbl = new G.Label(cell);
		valLbl.setBounds(0, 53, 58, 15);
		valLbl.alignment = Pos.Center;
		valLbl.makeColorDim();
		const fmt = v => unit === '°' ? `${Math.round(v)}°` : `${Math.round(v * 100)}%`;
		valLbl.text = fmt(initial);
		k.onChange.add(() => {
			valLbl.text = fmt(k.value);
			onVal(k.value);
		});
		return { knob: k, valLbl, fmt };
	};

	const kBaseHue = makeKnobCell('Base Hue', 0, 360, genState.baseHue, '°', v => { genState.baseHue = v; if (genState.liveApply) runGenerator(false); });
	const kAccHue = makeKnobCell('Acc Hue', 0, 360, genState.accentHue, '°', v => { genState.accentHue = v; if (genState.liveApply) runGenerator(false); });
	const kBaseSat = makeKnobCell('Base Sat', 0, 0.45, genState.baseSat, '%', v => { genState.baseSat = v; if (genState.liveApply) runGenerator(false); });
	const kAccSat = makeKnobCell('Acc Sat', 0.15, 1.0, genState.accentSat, '%', v => { genState.accentSat = v; if (genState.liveApply) runGenerator(false); });

	// Harmony & Sliders
	const sliderBox = new G.GroupBox(genFlow);
	sliderBox.flowFullRow = true;
	sliderBox.height = 166;
	sliderBox.text = 'Harmony & Tone Balance';
	sliderBox.innerMargin = 8;

	const harmRow = new G.Base(sliderBox);
	harmRow.dock = Pos.Top;
	harmRow.height = 24;
	harmRow.margin = [0, 0, 0, 6];
	const harmLbl = new G.Label(harmRow);
	harmLbl.dock = Pos.Left;
	harmLbl.width = 76;
	harmLbl.alignment = Pos.Left | Pos.CenterV;
	harmLbl.text = 'Harmony';
	const harmCombo = new G.ComboBox(harmRow);
	harmCombo.dock = Pos.Fill;
	[
		['Custom Accent', 'custom'],
		['Complementary (+180°)', 'complementary'],
		['Analogous (+30°)', 'analogous'],
		['Triadic (+120°)', 'triadic'],
		['Split-Comp (+150°)', 'split'],
		['Monochrome', 'monochrome'],
	].forEach(([label, val]) => harmCombo.addItem(label, val));
	harmCombo.selectItemByName('custom', false);

	const makeRowSlider = (parent, label, min, max, init, fmt, onVal) => {
		const row = new G.Base(parent);
		row.dock = Pos.Top;
		row.height = 24;
		row.margin = [0, 0, 0, 4];
		const l = new G.Label(row);
		l.dock = Pos.Left;
		l.width = 76;
		l.alignment = Pos.Left | Pos.CenterV;
		l.text = label;
		const vLbl = new G.Label(row);
		vLbl.dock = Pos.Right;
		vLbl.width = 40;
		vLbl.alignment = Pos.Right | Pos.CenterV;
		vLbl.makeColorDim();
		vLbl.text = fmt(init);
		const s = new G.HorizontalSlider(row);
		s.dock = Pos.Fill;
		s.setRange(min, max);
		s.value = init;
		s.onValueChanged.add(() => {
			vLbl.text = fmt(s.value);
			onVal(s.value);
		});
		return { slider: s, label: vLbl, fmt };
	};
	const pctFmt = v => `${Math.round(v * 100)}%`;
	const degFmt = v => `${Math.round(v)}°`;
	makeRowSlider(sliderBox, 'Contrast', 0.2, 1.0, genState.contrast, pctFmt, v => { genState.contrast = v; if (genState.liveApply) runGenerator(false); });
	const sElevation = makeRowSlider(sliderBox, 'Elevation', 0.0, 1.0, genState.elevation, pctFmt, v => { genState.elevation = v; if (genState.liveApply) runGenerator(false); });
	makeRowSlider(sliderBox, 'Borders', 0.0, 1.0, genState.borderStrength, pctFmt, v => { genState.borderStrength = v; if (genState.liveApply) runGenerator(false); });

	// Surface Luminance CurveEditor + Gradient Ramp
	const curveBox = new G.GroupBox(genFlow);
	curveBox.flowFullRow = true;
	curveBox.height = 192;
	curveBox.text = 'Surface Elevation Curve & Ramp';
	curveBox.innerMargin = 8;

	const genRamp = new G.GradientEditor(curveBox);
	genRamp.dock = Pos.Bottom;
	genRamp.height = 38;
	genRamp.margin = [0, 6, 0, 0];

	const genCurve = new G.CurveEditor(curveBox);
	genCurve.dock = Pos.Fill;
	genCurve.points = genState.curvePoints;

	const genBtns = new G.LayoutFlow(genFlow);
	genBtns.flowFullRow = true;
	genBtns.gap = 6;
	const applyGenBtn = new IconButton(genBtns, 'check', 'Apply & Save');
	applyGenBtn.setSize(114, 24);
	const randGenBtn = new IconButton(genBtns, 'dice', 'Randomize');
	randGenBtn.setSize(102, 24);

	// Global Color Grading (non-destructive post-processing on ANY preset!)
	const gradeBox = new G.GroupBox(genFlow);
	gradeBox.flowFullRow = true;
	gradeBox.height = 204;
	gradeBox.text = 'Global Color Grading (All Tokens)';
	gradeBox.innerMargin = 8;

	let syncingGrade = false;
	const onGrade = (key, v) => {
		if (syncingGrade) return;
		gradeState[key] = v;
		renderLivePalette();
		syncAllViews(false);
	};
	const gHue = makeRowSlider(gradeBox, 'Hue Shift', -180, 180, 0, degFmt, v => onGrade('hueShift', v));
	const gSat = makeRowSlider(gradeBox, 'Saturation', -0.8, 0.8, 0, pctFmt, v => onGrade('saturation', v));
	const gBri = makeRowSlider(gradeBox, 'Brightness', -0.35, 0.35, 0, pctFmt, v => onGrade('brightness', v));
	const gCon = makeRowSlider(gradeBox, 'Contrast', -0.4, 0.4, 0, pctFmt, v => onGrade('contrast', v));
	const gWrm = makeRowSlider(gradeBox, 'Warmth', -1.0, 1.0, 0, pctFmt, v => onGrade('warmth', v));

	const gradeBtnRow = new G.LayoutFlow(gradeBox);
	gradeBtnRow.dock = Pos.Top;
	gradeBtnRow.height = 24;
	gradeBtnRow.margin = [0, 4, 0, 0];
	gradeBtnRow.gap = 6;
	const bakeGradeBtn = new IconButton(gradeBtnRow, 'check', 'Bake Grade');
	bakeGradeBtn.setSize(104, 22);
	const resetGradeBtn = new IconButton(gradeBtnRow, 'reset', 'Reset');
	resetGradeBtn.setSize(74, 22);

	const resetGradingSliders = () => {
		syncingGrade = true;
		gradeState.hueShift = gradeState.saturation = gradeState.brightness = gradeState.contrast = gradeState.warmth = 0;
		for (const [ctl, v] of [[gHue, 0], [gSat, 0], [gBri, 0], [gCon, 0], [gWrm, 0]]) {
			ctl.slider.value = v; ctl.label.text = ctl.fmt(v);
		}
		syncingGrade = false;
	};
	bakeGradeBtn.onPress.add(() => {
		if (!isGradingActive()) return;
		workingPalette = gradePalette(workingPalette, gradeState);
		resetGradingSliders();
		renderLivePalette();
		syncAllViews(false);
		pushHistory('Bake global color grading');
		G.Toast.show(canvas, 'Baked color grading into palette.', { kind: 'success', duration: 3 });
	});
	resetGradeBtn.onPress.add(() => {
		resetGradingSliders();
		renderLivePalette();
		syncAllViews(false);
	});

	const updateGenRamp = () => {
		const P = flatSkin.palette;
		if (!P?.background) return;
		genRamp.stops = [
			{ t: 0.0, color: Color.from(P.input).toHex() },
			{ t: 0.25, color: Color.from(P.background).toHex() },
			{ t: 0.5, color: Color.from(P.panel).toHex() },
			{ t: 0.78, color: Color.from(P.surface).toHex() },
			{ t: 1.0, color: Color.from(P.accent).toHex() },
		];
	};

	const runGenerator = (record = true) => {
		if (activeSkinMode !== 'flat') switchSkinMode('flat');
		const theme = generateTheme({
			...genState,
			name: `Generated ${genState.polarity === 'dark' ? 'Dark' : 'Light'} (${Math.round(genState.baseHue)}°)`,
			lockedAccentHex: workingPalette.accent ?? null,
			metrics: currentThemeObject().metrics,
			font: currentThemeObject().font,
		});
		controlOverrides = {};
		resetGradingSliders();
		applyThemeObject(theme, record ? `Generate (${genState.harmony}, ${Math.round(genState.baseHue)}°)` : null, record);
	};

	polarityRadio.onSelectionChange.add(() => {
		genState.polarity = polarityRadio.selectedName || 'dark';
		if (genState.liveApply) runGenerator(true);
	});
	liveGenCheck.checkbox.onCheckChanged.add(() => { genState.liveApply = liveGenCheck.checked; });
	lockAccentCheck.checkbox.onCheckChanged.add(() => { genState.lockAccent = lockAccentCheck.checked; });
	harmCombo.onSelection.add(() => {
		genState.harmony = harmCombo.selectedItem?.name || 'custom';
		if (genState.liveApply) runGenerator(true);
	});
	genCurve.onChange.add(() => {
		genState.curvePoints = genCurve.points.map(p => ({ x: p.x, y: p.y }));
		if (genState.liveApply) runGenerator(false);
	});
	applyGenBtn.onPress.add(() => {
		runGenerator(true);
		G.Toast.show(canvas, `Applied generated ${genState.polarity} theme.`, { kind: 'success', duration: 3 });
	});
	const randomizePalette = () => {
		genState.baseHue = Math.floor(Math.random() * 360);
		genState.accentHue = Math.floor(Math.random() * 360);
		genState.baseSat = +(0.05 + Math.random() * 0.25).toFixed(2);
		genState.accentSat = +(0.55 + Math.random() * 0.4).toFixed(2);
		genState.elevation = +(0.35 + Math.random() * 0.55).toFixed(2);
		kBaseHue.knob.value = genState.baseHue; kBaseHue.valLbl.text = kBaseHue.fmt(genState.baseHue);
		kAccHue.knob.value = genState.accentHue; kAccHue.valLbl.text = kAccHue.fmt(genState.accentHue);
		kBaseSat.knob.value = genState.baseSat; kBaseSat.valLbl.text = kBaseSat.fmt(genState.baseSat);
		kAccSat.knob.value = genState.accentSat; kAccSat.valLbl.text = kAccSat.fmt(genState.accentSat);
		sElevation.slider.value = genState.elevation; sElevation.label.text = sElevation.fmt(genState.elevation);
		runGenerator(true);
		logActivity(`Randomized theme (base ${genState.baseHue}°, accent ${genState.accentHue}°)`);
	};
	randGenBtn.onPress.add(randomizePalette);

	// ===========================================================================================
	// LEFT PANE: 4. PER-CONTROL COLOR OVERRIDES TAB
	// ===========================================================================================
	const controlsTabPage = leftTabs.addPage('Controls').page;
	controlsTabPage.padding = [6, 6, 6, 6];

	// Quick Graph Series (6 colors) swatch bar
	const seriesBar = new G.Base(controlsTabPage);
	seriesBar.dock = Pos.Top;
	seriesBar.height = 24;
	seriesBar.margin = [0, 0, 0, 5];
	const seriesLbl = new G.Label(seriesBar);
	seriesLbl.dock = Pos.Left; seriesLbl.width = 82; seriesLbl.alignment = Pos.Left | Pos.CenterV;
	seriesLbl.text = 'Graph Series:';
	const seriesFlow = new G.LayoutFlow(seriesBar);
	seriesFlow.dock = Pos.Fill; seriesFlow.gap = 5; seriesFlow.rowAlign = Pos.CenterV;
	const seriesChips = Array.from({ length: 6 }, (_, idx) => {
		const chip = new ColorChip(seriesFlow, 26, 18);
		chip.chipName = `Series ${idx + 1}`;
		chip.tooltipText = `Click to customize graph.series[${idx}]`;
		chip.onPick.add(() => {
			const cur = canvas.skin.colors.graph?.series?.[idx] ?? Colors.White;
			G.openColorPopup(chip, cur, {
				onChange: c => {
					setNestedColor(controlOverrides, `graph.series.${idx}`, c.toHex(c.a < 255));
					canvas.skin.colors.graph.series[idx] = c;
					canvas.skin.revision++;
					chip.color = c; chip.redraw();
					refreshCodeView();
				},
				onFinish: c => {
					pushHistory(`Graph series[${idx}] → ${c.toHex()}`);
					rebuildControlOverridesTree(ctrlSearch.text);
				},
			});
		});
		return chip;
	});

	const ctrlTop = new G.Base(controlsTabPage);
	ctrlTop.dock = Pos.Top;
	ctrlTop.height = 24;
	ctrlTop.margin = [0, 0, 0, 6];

	const ctrlSearch = new G.SearchBox(ctrlTop);
	ctrlSearch.dock = Pos.Fill;
	ctrlSearch.placeholder = 'Filter control colors...';

	const rederiveBtn = new IconButton(ctrlTop, 'reset', 'Reset');
	rederiveBtn.dock = Pos.Right;
	rederiveBtn.width = 68;
	rederiveBtn.margin = [6, 0, 0, 0];
	rederiveBtn.tooltipText = 'Clear all manual control overrides and recompute from palette';

	const propTree = new G.PropertyTree(controlsTabPage);
	propTree.dock = Pos.Fill;

	const rebuildControlOverridesTree = (filter = '') => {
		for (const child of [...propTree.childNodes]) child.dispose();
		const q = filter.trim().toLowerCase();
		const flat = flattenControlColors(canvas.skin.colors);
		/** @type {Map<string, typeof flat>} */
		const byGroup = new Map();
		for (const item of flat) {
			if (q && !item.path.toLowerCase().includes(q)) continue;
			if (!byGroup.has(item.group)) byGroup.set(item.group, []);
			byGroup.get(item.group).push(item);
		}
		for (const [grp, items] of byGroup) {
			const props = propTree.add(grp);
			props.splitWidth = 104;
			for (const item of items) {
				const sel = new G.PropertyColorSelector(props);
				props.add(item.key, sel, `${item.color.r} ${item.color.g} ${item.color.b}`);
				sel.onChange.add(() => {
					const parts = sel.propertyValue.trim().split(/\s+/).map(Number);
					if (parts.length < 3 || parts.some(Number.isNaN)) return;
					const col = new Color(parts[0], parts[1], parts[2], parts[3] ?? 255);
					setNestedColor(controlOverrides, item.path, col.toHex(col.a < 255));
					canvas.skin.applyTheme({ colors: controlOverrides });
					syncAllViews(false);
					pushHistory(`Override colors.${item.path}`);
					logActivity(`Override colors.${item.path} = ${col.toHex(col.a < 255)}`);
				});
			}
		}
		propTree.expandAll();
		propTree.invalidate();
	};
	ctrlSearch.onSearch.add(() => rebuildControlOverridesTree(ctrlSearch.text));
	rederiveBtn.onPress.add(() => {
		controlOverrides = {};
		canvas.skin.derivePalette();
		canvas.skin.revision++;
		rebuildControlOverridesTree(ctrlSearch.text);
		syncAllViews(false);
		pushHistory('Re-derive control colors from palette');
		G.Toast.show(canvas, 'Cleared control overrides and re-derived from palette.', { kind: 'info', duration: 3 });
	});

	// ===========================================================================================
	// LEFT PANE: 5. TYPOGRAPHY, METRICS, VISION & OPENSLUG TAB
	// ===========================================================================================
	const metricsPage = leftTabs.addPage('Type & Metrics').page;
	const metScroll = new G.ScrollControl(metricsPage);
	metScroll.dock = Pos.Fill;
	metScroll.setScroll(false, true);
	metScroll.fitWidth = true;
	metScroll.innerPanel.margin = 0;

	const metFlow = new G.LayoutFlow(metScroll);
	metFlow.setPos(8, 8);
	metFlow.padding = [0, 0, 8, 12];
	metFlow.gap = 8;
	metFlow.rowGap = 8;

	const makeFieldRow = (parent, labelText, control) => {
		const row = new G.Base(parent);
		row.dock = Pos.Top;
		row.height = 24;
		row.margin = [0, 0, 0, 6];
		const l = new G.Label(row);
		l.dock = Pos.Left;
		l.width = 86;
		l.alignment = Pos.Left | Pos.CenterV;
		l.text = labelText;
		control.parent = row;
		control.dock = Pos.Fill;
		return row;
	};

	// Identity & Typography group
	const typeBox = new G.GroupBox(metFlow);
	typeBox.flowFullRow = true;
	typeBox.height = 204;
	typeBox.text = 'Identity & Typography';
	typeBox.innerMargin = 8;

	const themeNameBox = new G.TextBox(typeBox);
	makeFieldRow(typeBox, 'Theme Name', themeNameBox);
	themeNameBox.onReturnPressed.add(() => {
		canvas.skin.themeName = flatSkin.themeName = themeNameBox.text.trim() || 'Custom Theme';
		syncAllViews(false);
		pushHistory(`Rename → ${canvas.skin.themeName}`);
	});

	const fontCombo = new G.ComboBox(typeBox);
	[
		['Ubuntu Medium (Default Sans)', 'Ubuntu, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif'],
		['IBM Plex Serif', 'Georgia, "IBM Plex Serif", serif'],
		['JetBrains Mono NL', 'ui-monospace, "JetBrains Mono", monospace'],
	].forEach(([label, val]) => fontCombo.addItem(label, val));
	makeFieldRow(typeBox, 'Font Family', fontCombo);

	const customFaceBox = new G.TextBox(typeBox);
	makeFieldRow(typeBox, 'Custom Face', customFaceBox);

	const fontSizeSpin = new G.SpinBox(typeBox);
	fontSizeSpin.min = 9; fontSizeSpin.max = 20; fontSizeSpin.step = 1;
	fontSizeSpin.decimals = 0; fontSizeSpin.unit = ' px'; fontSizeSpin.showButtons = true;
	makeFieldRow(typeBox, 'Font Size', fontSizeSpin);

	const loadFontBtn = new IconButton(typeBox, 'import', 'Load Vector Font (.ttf/.otf/.osf)…');
	loadFontBtn.dock = Pos.Top;
	loadFontBtn.height = 24;
	loadFontBtn.margin = [0, 2, 0, 0];

	fontCombo.onSelection.add(() => {
		const face = fontCombo.selectedItem?.name;
		if (!face) return;
		customFaceBox.setText(face, false);
		canvas.skin.setDefaultFont(face, canvas.skin.defaultFont.size);
		flatSkin.setDefaultFont(face, canvas.skin.defaultFont.size);
		syncAllViews(false);
		pushHistory(`Font → ${fontCombo.selectedItem.text}`);
	});
	customFaceBox.onReturnPressed.add(() => {
		const face = customFaceBox.text.trim();
		if (!face) return;
		canvas.skin.setDefaultFont(face, canvas.skin.defaultFont.size);
		flatSkin.setDefaultFont(face, canvas.skin.defaultFont.size);
		syncAllViews(false);
		pushHistory(`Font face → ${face}`);
	});
	fontSizeSpin.onChange.add(() => {
		const sz = Math.round(fontSizeSpin.value);
		if (sz === canvas.skin.defaultFont.size) return;
		canvas.skin.setDefaultFont(canvas.skin.defaultFont.facename, sz);
		flatSkin.setDefaultFont(canvas.skin.defaultFont.facename, sz);
		syncAllViews(false);
	});
	fontSizeSpin.onFinishChange.add(() => {
		pushHistory(`Font size → ${Math.round(fontSizeSpin.value)} px`);
	});
	loadFontBtn.onPress.add(() => {
		Dialogs.fileOpen('Load OpenSlug Font', '', '.ttf,.otf,.ttc,.osf,.slug', async ({ string: filename, data }) => {
			if (!data || !renderer.loadFont) return;
			try {
				const buf = await data.arrayBuffer();
				const fam = filename.replace(/\.[^.]+$/, '');
				await renderer.loadFont(fam, buf);
				canvas.skin.setDefaultFont(fam, canvas.skin.defaultFont.size);
				flatSkin.setDefaultFont(fam, canvas.skin.defaultFont.size);
				customFaceBox.setText(fam, false);
				syncAllViews(false);
				pushHistory(`Loaded font ${fam}`);
				logActivity(`Loaded custom OpenSlug font "${fam}" from ${filename}`);
				G.Toast.show(canvas, `Loaded font "${fam}"`, { kind: 'success', duration: 4 });
			} catch (err) {
				logActivity(`Failed to load font ${filename}: ${err.message}`, 'error');
				G.Toast.show(canvas, `Font load failed: ${err.message}`, { kind: 'error', duration: 5 });
			}
		});
	});

	// Geometry Metrics group
	const geomBox = new G.GroupBox(metFlow);
	geomBox.flowFullRow = true;
	geomBox.height = 166;
	geomBox.text = 'Geometry & Corner Radii';
	geomBox.innerMargin = 8;

	let syncingMetrics = false;
	const makeMetricPair = (label, key, max) => {
		const row = new G.Base(geomBox);
		row.dock = Pos.Top;
		row.height = 24;
		row.margin = [0, 0, 0, 6];
		const l = new G.Label(row);
		l.dock = Pos.Left; l.width = 86; l.alignment = Pos.Left | Pos.CenterV; l.text = label;
		const sp = new G.SpinBox(row);
		sp.dock = Pos.Right; sp.width = 62; sp.margin = [6, 0, 0, 0];
		sp.min = 0; sp.max = max; sp.step = 1; sp.decimals = 0; sp.unit = ' px'; sp.showButtons = true;
		const sl = new G.HorizontalSlider(row);
		sl.dock = Pos.Fill; sl.setRange(0, max);
		const setVal = (v, record) => {
			if (syncingMetrics) return;
			const n = Math.round(v);
			syncingMetrics = true;
			if (sp.value !== n) sp.setValue(n, false);
			if (Math.round(sl.value) !== n) sl.value = n;
			syncingMetrics = false;
			flatSkin.metrics[key] = n;
			flatSkin.revision++;
			syncAllViews(false);
			if (record) pushHistory(`Metric ${key} → ${n}px`);
		};
		sl.onValueChanged.add(() => setVal(sl.value, false));
		sp.onChange.add(() => setVal(sp.value, false));
		sp.onFinishChange.add(() => pushHistory(`Metric ${key} → ${Math.round(sp.value)}px`));
		return { spin: sp, slider: sl };
	};
	const mRadius = makeMetricPair('Control Radius', 'radius', 14);
	const mFrame = makeMetricPair('Frame Radius', 'frameRadius', 12);
	const mWindow = makeMetricPair('Window Radius', 'windowRadius', 18);

	const tabStyleCombo = new G.ComboBox(geomBox);
	tabStyleCombo.addItem('Underline', 'underline');
	tabStyleCombo.addItem('Connected', 'connected');
	makeFieldRow(geomBox, 'Tab Style', tabStyleCombo);
	tabStyleCombo.onSelection.add(() => {
		const style = tabStyleCombo.selectedItem?.name || 'underline';
		flatSkin.metrics.tabStyle = style;
		flatSkin.revision++;
		syncAllViews(false);
		pushHistory(`Tab style → ${style}`);
	});

	// Vision Deficiency Simulator & OpenSlug GPU Rendering
	const slugBox = new G.GroupBox(metFlow);
	slugBox.flowFullRow = true;
	slugBox.height = 162;
	slugBox.text = 'Accessibility Vision & OpenSlug';
	slugBox.innerMargin = 8;

	const visionCombo = new G.ComboBox(slugBox);
	[
		['Normal Vision', 'none'],
		['Protanopia (Red-Blind)', 'protanopia'],
		['Deuteranopia (Green-Blind)', 'deuteranopia'],
		['Tritanopia (Blue-Blind)', 'tritanopia'],
		['Achromatopsia (Mono)', 'achromatopsia'],
	].forEach(([label, val]) => visionCombo.addItem(label, val));
	makeFieldRow(slugBox, 'Vision Sim', visionCombo);

	const weightCombo = new G.ComboBox(slugBox);
	weightCombo.addItem('Off (crisp physical)', 'off');
	weightCombo.addItem('Auto (backdrop perceptual)', 'auto');
	weightCombo.addItem('Uniform sqrt(cov)', 'uniform');
	makeFieldRow(slugBox, 'Optical Weight', weightCombo);

	const superToggle = new G.ToggleSwitch(slugBox);
	superToggle.text = '4×4 Supersampling';
	makeFieldRow(slugBox, 'Supersample', superToggle);

	const csCombo = new G.ComboBox(slugBox);
	csCombo.addItem('Auto (-srgb linear)', 'auto');
	csCombo.addItem('Linear', 'linear');
	csCombo.addItem('sRGB (legacy)', 'srgb');
	makeFieldRow(slugBox, 'Color Space', csCombo);

	const applyVisionMode = (mode) => {
		visionMode = mode || 'none';
		if (visionMode === 'none') {
			setIconColorFilter(null);
		} else {
			const cache = new Map();
			setIconColorFilter((col) => {
				const key = `${col.r},${col.g},${col.b},${col.a}`;
				let hit = cache.get(key);
				if (!hit) {
					const hex = simulateColorBlindness({ c: col.toHex(col.a < 255) }, visionMode).c;
					hit = Color.from(hex).withAlpha(col.a);
					cache.set(key, hit);
				}
				return hit;
			});
		}
		visionCombo.selectItemByName(visionMode, false);
		if (tbVisionCombo) tbVisionCombo.selectItemByName(visionMode, false);
		renderLivePalette();
		updateStatusBar();
		logActivity(`Vision simulation → ${visionMode}`);
	};
	visionCombo.onSelection.add(() => applyVisionMode(visionCombo.selectedItem?.name));

	const syncSlugControls = () => {
		const wKey = renderer.slugWeight === true ? 'uniform' : renderer.slugWeight === 'auto' ? 'auto' : 'off';
		weightCombo.selectItemByName(wKey, false);
		superToggle.setChecked(!!renderer.slugSupersample, false);
		csCombo.selectItemByName(renderer.colorSpace ?? 'auto', false);
		if (tbWeightCombo) tbWeightCombo.selectItemByName(wKey, false);
		if (tbSuperToggle) tbSuperToggle.setChecked(!!renderer.slugSupersample, false);
	};
	const applyWeightMode = (wKey) => {
		renderer.slugWeight = wKey === 'uniform' ? true : wKey === 'auto' ? 'auto' : false;
		canvas.redraw();
		syncSlugControls();
		logActivity(`OpenSlug slugWeight = ${JSON.stringify(renderer.slugWeight)}`);
	};
	weightCombo.onSelection.add(() => applyWeightMode(weightCombo.selectedItem?.name || 'off'));
	superToggle.onChange.add(() => {
		renderer.slugSupersample = superToggle.checked;
		canvas.redraw();
		syncSlugControls();
		logActivity(`OpenSlug slugSupersample = ${renderer.slugSupersample}`);
	});
	csCombo.onSelection.add(() => {
		renderer.colorSpace = csCombo.selectedItem?.name || 'auto';
		canvas.redraw();
		logActivity(`Renderer colorSpace = ${renderer.colorSpace}`);
	});

	// ===========================================================================================
	// CENTER PANE: 6 LIVE PREVIEW SHOWCASE TABS
	// ===========================================================================================

	// --- Tab 1: Controls Showcase ---
	const prevControlsPage = centerTabs.addPage('Controls').page;
	const prevCtrlScroll = new G.ScrollControl(prevControlsPage);
	prevCtrlScroll.dock = Pos.Fill;
	prevCtrlScroll.setScroll(false, true);
	prevCtrlScroll.fitWidth = true;
	prevCtrlScroll.innerPanel.margin = 0;

	const prevCtrlFlow = new G.LayoutFlow(prevCtrlScroll);
	prevCtrlFlow.setPos(10, 10);
	prevCtrlFlow.padding = [0, 0, 10, 14];
	prevCtrlFlow.gap = 10;
	prevCtrlFlow.rowGap = 10;
	prevCtrlFlow.rowAlign = Pos.Top;

	// Group 1: Buttons, Toggles & Choices
	const fitGroupFlow = (grp, flow, minH) => {
		flow.dock = Pos.Top;
		const orig = grp.postLayout.bind(grp);
		grp.postLayout = (skin) => {
			orig(skin);
			const want = Math.max(minH, flow.height + Math.trunc(grp.textHeight / 2) + grp.innerMargin * 2 + 2);
			if (grp.height !== want) { grp.height = want; grp.invalidateParent(); }
		};
	};

	const grpButtons = new G.GroupBox(prevCtrlFlow);
	grpButtons.flowBasis = 320;
	grpButtons.flowStretch = true;
	grpButtons.height = 222;
	grpButtons.text = 'Buttons, Toggles & Choices';
	grpButtons.innerMargin = 10;
	const btnFlow = new G.LayoutFlow(grpButtons);
	fitGroupFlow(grpButtons, btnFlow, 196);
	btnFlow.gap = 8;
	btnFlow.rowGap = 8;
	btnFlow.rowAlign = Pos.CenterV;

	const bNormal = new G.Button(btnFlow); bNormal.setSize(86, 24); bNormal.text = 'Button';
	const bToggleOn = new G.Button(btnFlow); bToggleOn.setSize(90, 24); bToggleOn.text = 'Toggle ON'; bToggleOn.isToggle = true; bToggleOn.toggleState = true;
	const bToggleOff = new G.Button(btnFlow); bToggleOff.setSize(90, 24); bToggleOff.text = 'Toggle OFF'; bToggleOff.isToggle = true;
	const bDis = new G.Button(btnFlow); bDis.setSize(82, 24); bDis.text = 'Disabled'; bDis.disabled = true;
	const bSplit = new G.SplitButton(btnFlow); bSplit.setSize(102, 24); bSplit.text = 'Actions';
	addMenuAction(bSplit.menu, 'Duplicate Theme', () => pushHistory('Duplicate snapshot'), { icon: 'copy' });
	addMenuAction(bSplit.menu, 'Auto-Fix AA', () => runAutoFixAA(), { icon: 'contrast' });
	addMenuAction(bSplit.menu, 'Randomize', () => randomizePalette(), { icon: 'dice' });

	const swOn = new G.ToggleSwitch(btnFlow); swOn.setSize(98, 22); swOn.text = 'Enabled'; swOn.setChecked(true);
	const swOff = new G.ToggleSwitch(btnFlow); swOff.setSize(82, 22); swOff.text = 'Muted';
	const cb1 = new G.CheckBoxWithLabel(btnFlow); cb1.setSize(96, 20); cb1.text = 'Checked'; cb1.checked = true;
	const cb2 = new G.CheckBoxWithLabel(btnFlow); cb2.setSize(96, 20); cb2.text = 'Disabled'; cb2.checked = true; cb2.disabled = true;

	const rb = new G.RadioButtonController(btnFlow);
	rb.setSize(190, 70);
	rb.addOption('Standard Density').select();
	rb.addOption('Compact Density');
	rb.addOption('Touch Friendly');

	// Group 2: Inputs, Sliders & Progress
	const grpInputs = new G.GroupBox(prevCtrlFlow);
	grpInputs.flowBasis = 320;
	grpInputs.flowStretch = true;
	grpInputs.height = 222;
	grpInputs.text = 'Inputs, Sliders & Pickers';
	grpInputs.innerMargin = 10;
	const inpFlow = new G.LayoutFlow(grpInputs);
	fitGroupFlow(grpInputs, inpFlow, 196);
	inpFlow.gap = 8;
	inpFlow.rowGap = 8;
	inpFlow.rowAlign = Pos.CenterV;

	const pText = new G.TextBox(inpFlow); pText.setSize(140, 22); pText.text = 'Editable text';
	const pPass = new G.PasswordTextBox(inpFlow); pPass.setSize(116, 22); pPass.text = 'hunter2';
	const pSearch = new G.SearchBox(inpFlow); pSearch.setSize(140, 22); pSearch.placeholder = 'Search...';
	const pSpin = new G.SpinBox(inpFlow); pSpin.setSize(102, 22); pSpin.step = 0.05; pSpin.value = 3.42; pSpin.unit = ' m'; pSpin.showButtons = true;
	const pNum = new G.NumericUpDown(inpFlow); pNum.setSize(84, 22); pNum.min = 0; pNum.max = 100; pNum.value = 42;
	const pCombo = new G.ComboBox(inpFlow); pCombo.setSize(124, 22);
	['Linear sRGB', 'ACES Filmic', 'AgX Punchy', 'Neutral'].forEach(n => pCombo.addItem(n, n));
	const pDrop = new G.DropDown(inpFlow); pDrop.setSize(130, 22);
	pDrop.items = ['Vulkan', 'WebGPU', 'Direct3D 12', 'Metal', 'OpenGL']; pDrop.selectedIndex = 1;
	const pDate = new G.DatePicker(inpFlow); pDate.setSize(124, 22); pDate.value = new Date(2026, 11, 6);

	const pSlider = new G.HorizontalSlider(inpFlow);
	pSlider.setSize(140, 22); pSlider.setRange(0, 100); pSlider.value = 64; pSlider.notchCount = 8;
	const pProg = new G.ProgressBar(inpFlow);
	pProg.setSize(140, 20); pProg.value = 0.64;
	pSlider.onValueChanged.add(() => { pProg.value = pSlider.value / 100; });

	// Group 3: Vector Icon Showcase + Rich Text, Toasts & Dialogs
	const grpFeed = new G.GroupBox(prevCtrlFlow);
	grpFeed.flowBasis = 320;
	grpFeed.flowStretch = true;
	grpFeed.height = 204;
	grpFeed.text = 'Icons, Rich Text, Toasts & Dialogs';
	grpFeed.innerMargin = 10;

	const iconStrip = new G.LayoutFlow(grpFeed);
	iconStrip.dock = Pos.Top;
	iconStrip.height = 26;
	iconStrip.margin = [0, 0, 0, 6];
	iconStrip.gap = 5;
	for (const ic of ['palette', 'eyedropper', 'sliders', 'sparkles', 'save', 'copy', 'download', 'sun', 'moon', 'eye', 'window', 'check', 'warn', 'cross']) {
		const ib = new IconButton(iconStrip, ic);
		ib.setSize(26, 24);
		ib.tooltipText = `Vector icon: ${ic}`;
		ib.isToggle = ic === 'palette' || ic === 'sparkles';
		if (ic === 'palette') ib.toggleState = true;
	}

	const feedBtns = new G.LayoutFlow(grpFeed);
	feedBtns.dock = Pos.Top;
	feedBtns.height = 54;
	feedBtns.gap = 6;
	feedBtns.rowGap = 6;

	const mkToastBtn = (txt, kind, icon, msg) => {
		const b = new IconButton(feedBtns, icon, txt);
		b.setSize(82, 22);
		b.onPress.add(() => G.Toast.show(canvas, msg, { kind, title: txt, duration: 4, corner: 'bottom-right' }));
	};
	mkToastBtn('Info', 'info', 'sparkles', 'Theme token synced across all controls.');
	mkToastBtn('Success', 'success', 'check', 'WCAG AA contrast checks passed.');
	mkToastBtn('Warning', 'warning', 'warn', 'Secondary text is close to 4.5:1 threshold.');
	mkToastBtn('Error', 'error', 'cross', 'Invalid hex token in JSON input.');

	const dlgBtn = new IconButton(feedBtns, 'command', 'Dialog'); dlgBtn.setSize(84, 22);
	dlgBtn.onPress.add(() => Dialogs.alert(canvas, 'Modal dialogs inherit panel, borderStrong, titleBar, modal veil, and button tokens live.', { title: 'Theme Preview Dialog' }));
	const winBtn = new IconButton(feedBtns, 'window', 'Window'); winBtn.setSize(86, 22);
	winBtn.onPress.add(() => openFloatingPreviewWindow());

	const rich = new G.RichLabel(grpFeed);
	rich.dock = Pos.Fill;
	rich.margin = [0, 4, 0, 0];
	const rebuildRichText = () => {
		const skin = canvas.skin;
		rich.clear();
		rich.addText('GWEN Theme Studio ', skinColor(skin, 'text'), new G.Font(skin.defaultFont.facename, skin.defaultFont.size, true));
		rich.addText('renders every control & icon via ', skinColor(skin, 'textDim'));
		rich.addText('OpenSlug WebGPU', skinColor(skin, 'accent'), new G.Font(skin.defaultFont.facename, skin.defaultFont.size, true));
		rich.addText('. Inks: ', skinColor(skin, 'text'));
		rich.addText('success', skinColor(skin, 'success'));
		rich.addText(', ', skinColor(skin, 'textDim'));
		rich.addText('warning', skinColor(skin, 'warning'));
		rich.addText(', ', skinColor(skin, 'textDim'));
		rich.addText('danger', skinColor(skin, 'danger'));
		rich.addText('.', skinColor(skin, 'text'));
	};

	const pCal = new G.Calendar(prevCtrlFlow);
	pCal.value = new Date(2026, 11, 6);

	// --- Tab 2: Data & Views ---
	const prevDataPage = centerTabs.addPage('Data & Views').page;
	const dataSplitV = new G.SplitterVertical(prevDataPage);
	dataSplitV.dock = Pos.Fill;
	dataSplitV.padding = [6, 6, 6, 6];

	const dataTopSplit = new G.SplitterHorizontal(dataSplitV);
	dataTopSplit.dock = Pos.Fill;
	const dataBotSplit = new G.SplitterHorizontal(dataSplitV);
	dataBotSplit.dock = Pos.Fill;
	dataSplitV.setPanels(dataTopSplit, dataBotSplit);
	dataSplitV.setScaling(false, 340);

	const prevGrid = new G.DataGrid(dataTopSplit);
	prevGrid.dock = Pos.Fill;
	prevGrid.multiSelect = true;
	prevGrid.columns = [
		{ title: 'Token', key: 'label', width: 120 },
		{ title: 'Group', key: 'group', width: 110 },
		{ title: 'Hex', key: 'hex', width: 84 },
		{ title: 'Lum', key: 'lum', width: 58, align: 'right', format: v => v.toFixed(2) },
	];
	const prevTree = new G.TreeView(dataTopSplit);
	prevTree.dock = Pos.Fill;
	const tRoot = prevTree.root.add('Theme Hierarchy'); tRoot.expanded = true;
	for (const grp of PALETTE_GROUPS) {
		const gn = tRoot.add(grp.name);
		gn.expanded = grp.name === 'Surfaces & Canvas' || grp.name === 'Typography';
		for (const tok of grp.tokens) gn.add(`${tok.label} (${tok.key})`);
	}
	prevTree.select(tRoot.children[0].children[1]);
	dataTopSplit.setPanels(prevGrid, prevTree);
	dataTopSplit.setScaling(true, 220);

	const prevTreeGrid = new G.TreeGrid(dataBotSplit);
	prevTreeGrid.dock = Pos.Fill;
	prevTreeGrid.columns = [
		{ title: 'Control Family', key: 'name', width: 160 },
		{ title: 'Category', key: 'cat', width: 90 },
		{ title: 'Draws', key: 'draws', width: 64, align: 'right' },
	];
	prevTreeGrid.setModel({
		name: 'GWEN Controls',
		children: [
			{ name: 'Inputs', cat: 'Core', draws: 14, children: [
				{ name: 'Button / SplitButton', cat: 'Action', draws: 3 },
				{ name: 'TextBox / SpinBox', cat: 'Text', draws: 6 },
				{ name: 'Slider / Knob', cat: 'Numeric', draws: 5 },
			] },
			{ name: 'Views', cat: 'Data', draws: 22, children: [
				{ name: 'DataGrid (1M rows)', cat: 'Virtual', draws: 8 },
				{ name: 'TreeView / TreeGrid', cat: 'Virtual', draws: 7 },
				{ name: 'CodeEditor / Console', cat: 'Text', draws: 7 },
			] },
			{ name: 'Visualization', cat: 'Graphs', draws: 18, children: [
				{ name: 'Plot / Histogram', cat: 'Vector', draws: 6 },
				{ name: 'Curve / Gradient', cat: 'Editor', draws: 6 },
				{ name: 'Timeline / BufferView', cat: 'Inspect', draws: 6 },
			] },
		],
	}, { children: n => n.children });
	prevTreeGrid.expandAll();

	const prevColList = new G.CollapsibleList(dataBotSplit);
	prevColList.dock = Pos.Fill;
	const catA = prevColList.add('Surfaces');
	catA.add('Background'); catA.add('Panel').press(); catA.add('Surface'); catA.add('Input');
	const catB = prevColList.add('Status');
	catB.add('Accent'); catB.add('Success'); catB.add('Warning'); catB.add('Danger');
	dataBotSplit.setPanels(prevTreeGrid, prevColList);
	dataBotSplit.setScaling(true, 200);

	// --- Tab 3: Graphs & Media ---
	const prevGraphsPage = centerTabs.addPage('Graphs & Media').page;
	const graphsScroll = new G.ScrollControl(prevGraphsPage);
	graphsScroll.dock = Pos.Fill;
	graphsScroll.setScroll(false, true);
	graphsScroll.fitWidth = true;
	graphsScroll.innerPanel.margin = 0;

	const graphsFlow = new G.LayoutFlow(graphsScroll);
	graphsFlow.setPos(10, 10);
	graphsFlow.padding = [0, 0, 10, 14];
	graphsFlow.gap = 10;
	graphsFlow.rowGap = 10;
	graphsFlow.rowAlign = Pos.Top;

	const plotBox = new G.GroupBox(graphsFlow);
	plotBox.flowBasis = 300; plotBox.flowStretch = true; plotBox.height = 176;
	plotBox.text = 'Multi-Series Plot (colors.graph.series)';
	plotBox.innerMargin = 8;
	const prevPlot = new G.Plot(plotBox);
	prevPlot.dock = Pos.Fill;
	for (let i = 0; i < 64; i++) {
		prevPlot.pushAll({
			Accent: 50 + Math.sin(i * 0.22) * 28 + Math.cos(i * 0.08) * 10,
			Warning: 44 + Math.cos(i * 0.17) * 22,
			Success: 36 + Math.sin(i * 0.11 + 1.2) * 18,
		});
	}

	const histBox = new G.GroupBox(graphsFlow);
	histBox.flowBasis = 250; histBox.flowStretch = true; histBox.height = 176;
	histBox.text = 'Palette Luminance Distribution';
	histBox.innerMargin = 8;
	const prevHist = new G.Histogram(histBox);
	prevHist.dock = Pos.Fill;

	const tlBox = new G.GroupBox(graphsFlow);
	tlBox.flowFullRow = true; tlBox.height = 154;
	tlBox.text = 'Frame Profiler Timeline';
	tlBox.innerMargin = 8;
	const prevTimeline = new G.Timeline(tlBox);
	prevTimeline.dock = Pos.Fill;
	prevTimeline.addTrack('Render Pass', {
		start: new Float64Array([0, 2.2, 5.1, 8.8]),
		end: new Float64Array([2.0, 4.9, 8.4, 12.6]),
		depth: new Uint8Array([0, 0, 0, 0]),
		name: i => ['Layout', 'Quads & Shapes', 'OpenSlug Glyphs', 'Present'][i],
	});
	prevTimeline.addTrack('GPU Queue', {
		start: new Float64Array([1.5, 4.0, 7.8]),
		end: new Float64Array([3.8, 7.4, 13.0]),
		depth: new Uint8Array([0, 0, 0]),
		name: i => ['Upload Buffers', 'Main Pass', 'Composite'][i],
	});

	const bufBox = new G.GroupBox(graphsFlow);
	bufBox.flowBasis = 320; bufBox.flowStretch = true; bufBox.height = 174;
	bufBox.text = 'Palette RGBA Byte Inspector (BufferView)';
	bufBox.innerMargin = 8;
	const prevBuf = new G.BufferView(bufBox);
	prevBuf.dock = Pos.Fill;
	prevBuf.fields = [
		{ name: 'R', type: 'u8' },
		{ name: 'G', type: 'u8' },
		{ name: 'B', type: 'u8' },
		{ name: 'A', type: 'u8' },
	];

	// Procedural GPU TextureView when running on a WebGPU device
	if (renderer.device?.createTexture) {
		const texBox = new G.GroupBox(graphsFlow);
		texBox.flowBasis = 220; texBox.flowStretch = true; texBox.height = 174;
		texBox.text = 'GPU TextureView (rgba8unorm)';
		texBox.innerMargin = 8;
		const sz = 64;
		const gpuTex = renderer.device.createTexture({ size: [sz, sz], format: 'rgba8unorm', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
		const data = new Uint8Array(sz * sz * 4);
		for (let y = 0; y < sz; y++) {
			for (let x = 0; x < sz; x++) {
				const i = (y * sz + x) * 4;
				const checker = ((x >> 3) + (y >> 3)) & 1;
				data[i] = Math.round((x / (sz - 1)) * 255);
				data[i + 1] = Math.round((y / (sz - 1)) * 255);
				data[i + 2] = checker ? 220 : 90;
				data[i + 3] = 255;
			}
		}
		renderer.device.queue.writeTexture({ texture: gpuTex }, data, { bytesPerRow: sz * 4 }, [sz, sz]);
		const prevTex = new G.TextureView(texBox);
		prevTex.dock = Pos.Fill;
		prevTex.texture = gpuTex;
	}

	// --- Tab 4: Code & Console ---
	const prevCodePage = centerTabs.addPage('Code & Console').page;
	const codeSplit = new G.SplitterVertical(prevCodePage);
	codeSplit.dock = Pos.Fill;
	codeSplit.padding = [6, 6, 6, 6];

	const prevCodeEditor = new G.CodeEditor(codeSplit);
	prevCodeEditor.dock = Pos.Fill;
	prevCodeEditor.language = 'wgsl';
	prevCodeEditor.text = SAMPLE_WGSL;

	const prevConsole = new G.Console(codeSplit);
	prevConsole.dock = Pos.Fill;
	prevConsole.info('WebGPU adapter initialized (OpenSlug vector text active)');
	prevConsole.info('Loaded bundled .osf fonts: Ubuntu Medium/Bold, IBM Plex Serif, JetBrains Mono NL');
	prevConsole.warn('Contrast hint: check disabled text luminance on custom surfaces');
	prevConsole.error('Sample error line showing palette.danger contrast');
	prevConsole.debug('Replay cache hit rate: 96.4% (2 draw calls)');
	codeSplit.setPanels(prevCodeEditor, prevConsole);
	codeSplit.setScaling(true, 260);

	// --- Tab 5: WCAG Contrast Matrix ---
	const wcagPage = centerTabs.addPage('WCAG Contrast').page;
	wcagPage.padding = [6, 6, 6, 6];

	const wcagBar = new G.LayoutFlow(wcagPage);
	wcagBar.dock = Pos.Top;
	wcagBar.height = 28;
	wcagBar.margin = [0, 0, 0, 6];
	wcagBar.gap = 6;
	wcagBar.rowAlign = Pos.CenterV;

	const wcagSummary = new G.Label(wcagBar);
	wcagSummary.setSize(230, 22);
	wcagSummary.alignment = Pos.Left | Pos.CenterV;
	wcagSummary.ellipsis = true;

	const filterBtns = {};
	for (const [key, label] of [['all', 'All'], ['fail', 'Failing'], ['aaa', 'AAA']]) {
		const b = new G.Button(wcagBar);
		b.setSize(54, 22);
		b.text = label;
		b.isToggle = true;
		b.toggleState = key === 'all';
		b.onPress.add(() => {
			wcagFilter = key;
			for (const [k, ob] of Object.entries(filterBtns)) ob.toggleState = k === key;
			refreshWcagGrid(true);
		});
		filterBtns[key] = b;
	}

	const autoFixBtn = new IconButton(wcagBar, 'contrast', 'Auto-Fix AA');
	autoFixBtn.setSize(108, 22);
	autoFixBtn.tooltipText = 'Automatically nudge failing foreground tokens to meet WCAG AA contrast';

	const wcagSpecimen = new WcagSpecimenBanner(wcagPage);
	wcagSpecimen.dock = Pos.Top;
	wcagSpecimen.margin = [0, 0, 0, 6];

	const wcagGrid = new G.DataGrid(wcagPage);
	wcagGrid.dock = Pos.Fill;
	wcagGrid.columns = [
		{ title: 'UI Pair', key: 'pair', width: 175 },
		{ title: 'FG', key: 'fgHex', width: 72 },
		{ title: 'BG', key: 'bgHex', width: 72 },
		{ title: 'Ratio', key: 'ratio', width: 62, align: 'right', format: v => `${v.toFixed(2)}:1` },
		{ title: 'Grade', key: 'grade', width: 66 },
		{ title: 'Status', key: 'status', width: 84 },
	];
	wcagGrid.onRowSelected.add((_g, info) => {
		if (syncingWcag) return;
		const row = info?.row ?? wcagGrid.selectedRow;
		if (row) {
			selectedWcagPair = row.pair;
			wcagSpecimen.pair = row;
			wcagSpecimen.redraw();
		}
		if (row?.fgKey) {
			selectTab(leftTabs, 1);
			selectPaletteToken(row.fgKey);
		}
	});

	const runAutoFixAA = () => {
		if (activeSkinMode !== 'flat') switchSkinMode('flat');
		const { palette: fixedPal, fixed } = autoFixContrast(workingPalette);
		if (!fixed) {
			G.Toast.show(canvas, 'All audited pairs already meet minimum contrast!', { kind: 'success', duration: 3 });
			return;
		}
		workingPalette = fixedPal;
		renderLivePalette();
		selectPaletteToken(selectedTokenKey);
		syncAllViews(false);
		pushHistory(`Auto-Fix WCAG AA (${fixed} tokens)`);
		logActivity(`Auto-fixed ${fixed} low-contrast palette tokens to WCAG AA`);
		G.Toast.show(canvas, `Adjusted ${fixed} token${fixed === 1 ? '' : 's'} to pass WCAG AA.`, { kind: 'success', duration: 4 });
	};
	autoFixBtn.onPress.add(runAutoFixAA);

	// --- Tab 6: Tabs, Splitters & TweakPanel ---
	const prevSplitPage = centerTabs.addPage('Tabs & Split').page;
	const splitDemoSplit = new G.SplitterHorizontal(prevSplitPage);
	splitDemoSplit.dock = Pos.Fill;
	splitDemoSplit.padding = [6, 6, 6, 6];

	const splitLeft = new G.Base(splitDemoSplit);
	splitLeft.dock = Pos.Fill;
	const dirTabs = new G.TabControl(splitLeft);
	dirTabs.dock = Pos.Top;
	dirTabs.height = 148;
	dirTabs.margin = [0, 0, 0, 8];
	const d1 = dirTabs.addPage('Top Strip').page;
	const d2 = dirTabs.addPage('Bottom').page;
	const d3 = dirTabs.addPage('Left').page;
	const d4 = dirTabs.addPage('Right').page;
	const addDirControls = (p, title) => {
		const f = new G.LayoutFlow(p);
		f.dock = Pos.Fill;
		f.padding = [8, 8, 8, 8];
		f.gap = 6;
		f.rowGap = 6;
		const l = new G.Label(f);
		l.flowFullRow = true;
		l.height = 20;
		l.alignment = Pos.Left | Pos.CenterV;
		l.text = `${title} — switch tab strip dock:`;
		for (const [name, pos] of [['Top', Pos.Top], ['Bottom', Pos.Bottom], ['Left', Pos.Left], ['Right', Pos.Right]]) {
			const b = new G.Button(f); b.setSize(62, 22); b.text = name;
			b.onPress.add(() => { dirTabs.setTabStripPosition(pos); });
		}
	};
	addDirControls(d1, 'Top Tab'); addDirControls(d2, 'Bottom Tab'); addDirControls(d3, 'Left Tab'); addDirControls(d4, 'Right Tab');

	const cross = new G.CrossSplitter(splitLeft);
	cross.dock = Pos.Fill;
	for (let i = 0; i < 4; i++) {
		const pane = new G.GroupBox(cross);
		pane.text = `Quadrant ${i + 1}`;
		pane.innerMargin = 8;
		const lbl = new G.Label(pane);
		lbl.dock = Pos.Fill;
		lbl.alignment = Pos.Center;
		lbl.text = `Drag splitters (${['TL', 'TR', 'BL', 'BR'][i]})`;
		lbl.makeColorDim();
		cross.setPanel(i, pane);
	}

	const previewParams = {
		exposure: 1.25, bloom: 0.42, shadows: true, quality: 'Ultra', tint: '#4d8dff',
		position: { x: 0.5, y: 1.8, z: -2.4 },
		rebuild() { G.Toast.show(canvas, 'Preview action triggered!', { kind: 'info', duration: 2.5 }); },
	};
	const previewTweak = new G.TweakPanel(splitDemoSplit, { title: 'Sample TweakPanel' });
	previewTweak.dock = Pos.Fill;
	previewTweak.add(previewParams, 'exposure', 0, 4);
	previewTweak.add(previewParams, 'bloom', 0, 1);
	previewTweak.add(previewParams, 'shadows');
	previewTweak.add(previewParams, 'quality', ['Low', 'Medium', 'High', 'Ultra']);
	previewTweak.add(previewParams, 'tint');
	previewTweak.addFolder('Transform').add(previewParams, 'position');
	previewTweak.add(previewParams, 'rebuild').name('Trigger Action');

	splitDemoSplit.setPanels(splitLeft, previewTweak);
	splitDemoSplit.setScaling(true, 260);

	// ===========================================================================================
	// RIGHT PANE: 1. LIVE CODE / EXPORT, 2. HISTORY, 3. DIFF & LOG
	// ===========================================================================================
	const codeOutPage = rightTabs.addPage('Code').page;
	codeOutPage.padding = [6, 6, 6, 6];

	const codeBar = new G.LayoutFlow(codeOutPage);
	codeBar.dock = Pos.Top;
	codeBar.height = 28;
	codeBar.margin = [0, 0, 0, 6];
	codeBar.gap = 5;
	codeBar.rowAlign = Pos.CenterV;

	const fmtCombo = new G.ComboBox(codeBar);
	fmtCombo.setSize(92, 22);
	fmtCombo.addItem('JSON', 'json');
	fmtCombo.addItem('ES Module', 'esm');
	fmtCombo.addItem('CSS Vars', 'css');

	const applyJsonBtn = new IconButton(codeBar, 'check', 'Apply');
	applyJsonBtn.setSize(68, 22);

	const copyCodeBtn = new IconButton(codeBar, 'copy', 'Copy');
	copyCodeBtn.setSize(64, 22);

	const exportCodeEditor = new G.CodeEditor(codeOutPage);
	exportCodeEditor.dock = Pos.Fill;
	exportCodeEditor.language = 'js';

	fmtCombo.onSelection.add(() => {
		codeFormat = fmtCombo.selectedItem?.name || 'json';
		applyJsonBtn.disabled = codeFormat !== 'json';
		refreshCodeView();
	});
	applyJsonBtn.onPress.add(() => {
		try {
			const parsed = JSON.parse(exportCodeEditor.text);
			if (!parsed || typeof parsed !== 'object') throw new Error('Expected a JSON object');
			controlOverrides = parsed.colors ? structuredClone(parsed.colors) : {};
			applyThemeObject(parsed, 'Apply edited JSON', true);
			logActivity('Applied theme from edited JSON');
			G.Toast.show(canvas, 'Applied edited JSON theme.', { kind: 'success', duration: 3 });
		} catch (err) {
			logActivity(`JSON parse error: ${err.message}`, 'error');
			G.Toast.show(canvas, `Invalid JSON: ${err.message}`, { kind: 'error', duration: 5 });
		}
	});
	copyCodeBtn.onPress.add(() => {
		Platform.setClipboardText(exportCodeEditor.text);
		G.Toast.show(canvas, `Copied ${codeFormat.toUpperCase()} to clipboard.`, { kind: 'success', duration: 2.5 });
	});

	// Right Tab 2: History
	const histPage = rightTabs.addPage('History').page;
	histPage.padding = [6, 6, 6, 6];
	const histBtns = new G.LayoutFlow(histPage);
	histBtns.dock = Pos.Top; histBtns.height = 26; histBtns.margin = [0, 0, 0, 6]; histBtns.gap = 6;
	const undoBtn = new IconButton(histBtns, 'undo', 'Undo'); undoBtn.setSize(72, 22);
	const redoBtn = new IconButton(histBtns, 'redo', 'Redo'); redoBtn.setSize(72, 22);

	const historyGrid = new G.DataGrid(histPage);
	historyGrid.dock = Pos.Fill;
	historyGrid.columns = [
		{ title: '#', key: 'idx', width: 32, align: 'right' },
		{ title: 'Time', key: 'time', width: 64 },
		{ title: 'Action', key: 'action' },
	];
	historyGrid.onRowSelected.add((_g, info) => {
		const row = info?.row ?? historyGrid.selectedRow;
		if (row && typeof row.idx === 'number' && row.idx !== historyIndex) jumpHistory(row.idx);
	});

	// Right Tab 3: Diff & Activity Log
	const diffPage = rightTabs.addPage('Diff & Log').page;
	const diffSplit = new G.SplitterVertical(diffPage);
	diffSplit.dock = Pos.Fill;
	diffSplit.padding = [6, 6, 6, 6];

	const diffTop = new G.Base(diffSplit);
	diffTop.dock = Pos.Fill;
	const diffBar = new G.LayoutFlow(diffTop);
	diffBar.dock = Pos.Top; diffBar.height = 26; diffBar.margin = [0, 0, 0, 4]; diffBar.gap = 6; diffBar.rowAlign = Pos.CenterV;
	const diffCountLbl = new G.Label(diffBar); diffCountLbl.setSize(120, 20); diffCountLbl.alignment = Pos.Left | Pos.CenterV;
	const resetDiffBtn = new IconButton(diffBar, 'reset', 'Reset Preset'); resetDiffBtn.setSize(108, 22);

	const diffGrid = new G.DataGrid(diffTop);
	diffGrid.dock = Pos.Fill;
	diffGrid.columns = [
		{ title: 'Token', key: 'label', width: 105 },
		{ title: 'Base', key: 'base', width: 70 },
		{ title: 'Now', key: 'current', width: 70 },
	];
	let syncingDiff = false;
	diffGrid.onRowSelected.add((_g, info) => {
		if (syncingDiff) return;
		const row = info?.row ?? diffGrid.selectedRow;
		if (row?.section === 'palette') {
			selectTab(leftTabs, 1);
			selectPaletteToken(row.key);
		}
	});

	const activityConsole = new G.Console(diffSplit);
	activityConsole.dock = Pos.Fill;
	diffSplit.setPanels(diffTop, activityConsole);
	diffSplit.setScaling(true, 280);

	// ===========================================================================================
	// ICON-DRIVEN TOOLBAR
	// ===========================================================================================
	const skinCombo = new G.ComboBox(toolFlow);
	skinCombo.setSize(128, 22);
	skinCombo.tooltipText = 'Switch GWEN Skin Engine';
	skinCombo.addItem('Flat Vector', 'flat');
	skinCombo.addItem('DefaultSkin.png', 'textured');
	skinCombo.addItem('Textured Gray', 'gray');
	skinCombo.addItem('Simple Classic', 'simple');
	skinCombo.onSelection.add(() => {
		const m = skinCombo.selectedItem?.name;
		if (m && m !== activeSkinMode) switchSkinMode(m);
	});

	const presetCombo = new G.ComboBox(toolFlow);
	presetCombo.setSize(132, 22);
	presetCombo.tooltipText = 'Choose built-in FlatSkin theme preset';
	for (const key of PRESET_KEYS) presetCombo.addItem(THEME_PRESETS[key].name, key);

	const tbUndo = new IconButton(toolFlow, 'undo'); tbUndo.tooltipText = 'Undo (Ctrl+Z)';
	const tbRedo = new IconButton(toolFlow, 'redo'); tbRedo.tooltipText = 'Redo (Ctrl+Y)';
	const tbImport = new IconButton(toolFlow, 'import'); tbImport.tooltipText = 'Import Theme JSON…';
	const tbSave = new IconButton(toolFlow, 'save'); tbSave.tooltipText = 'Save to Browser Storage';

	const tbExport = new G.SplitButton(toolFlow);
	tbExport.setSize(94, 22);
	tbExport.text = 'Export';
	tbExport.button.alignment = Pos.Left | Pos.CenterV;
	tbExport.button.textPadding = [21, 0, 4, 0];
	{
		const exportMain = tbExport.button;
		const origRender = exportMain.render.bind(exportMain);
		exportMain.render = (skin) => {
			origRender(skin);
			drawVectorIcon(skin.renderer, 'export', 5, Math.trunc((exportMain.height - 14) / 2), 14, skin.colors.button.normal, {
				skin,
				disabled: exportMain.disabled,
				hovered: exportMain.isHovered,
				armed: exportMain.isArmed,
			});
		};
	}
	addMenuAction(tbExport.menu, 'Download JSON (.json)', () => downloadTheme('json'), { icon: 'download' });
	addMenuAction(tbExport.menu, 'Download ES Module (.js)', () => downloadTheme('esm'), { icon: 'download' });
	addMenuAction(tbExport.menu, 'Download CSS Variables (.css)', () => downloadTheme('css'), { icon: 'download' });
	tbExport.menu.addDivider();
	addMenuAction(tbExport.menu, 'Copy JSON to Clipboard', () => {
		Platform.setClipboardText(serializeTheme(currentThemeObject(), 'json'));
		G.Toast.show(canvas, 'Theme JSON copied to clipboard.', { kind: 'success', duration: 2.5 });
	}, { icon: 'copy' });
	tbExport.onPress.add(() => downloadTheme('json'));

	const tbInvert = new IconButton(toolFlow, 'sun', 'Flip'); tbInvert.setSize(58, 22); tbInvert.tooltipText = 'Flip Light / Dark polarity';
	const tbRand = new IconButton(toolFlow, 'dice', 'Rand'); tbRand.setSize(64, 22); tbRand.tooltipText = 'Randomize procedural theme';
	const tbAutoAA = new IconButton(toolFlow, 'contrast', 'Fix AA'); tbAutoAA.setSize(70, 22); tbAutoAA.tooltipText = 'Auto-fix failing WCAG AA pairs';

	const tbPick = new IconButton(toolFlow, 'eyedropper', 'Pick');
	tbPick.setSize(60, 22);
	tbPick.isToggle = true;
	tbPick.tooltipText = 'Eyedropper: click any control on screen to jump to its semantic palette token';

	const tbCompare = new IconButton(toolFlow, 'compare', 'Base');
	tbCompare.setSize(64, 22);
	tbCompare.isToggle = true;
	tbCompare.tooltipText = 'Toggle comparison against the unmodified base preset';
	tbCompare.onPress.add(() => {
		comparingBase = tbCompare.toggleState;
		renderLivePalette();
		updateStatusBar();
	});

	const tbVisionCombo = new G.ComboBox(toolFlow);
	tbVisionCombo.setSize(96, 22);
	tbVisionCombo.tooltipText = 'Color-blindness vision deficiency simulator';
	tbVisionCombo.addItem('Vision: OK', 'none');
	tbVisionCombo.addItem('Protanopia', 'protanopia');
	tbVisionCombo.addItem('Deuteranopia', 'deuteranopia');
	tbVisionCombo.addItem('Tritanopia', 'tritanopia');
	tbVisionCombo.addItem('Mono', 'achromatopsia');
	tbVisionCombo.onSelection.add(() => applyVisionMode(tbVisionCombo.selectedItem?.name));

	const scaleSpin = new G.SpinBox(toolFlow);
	scaleSpin.setSize(64, 22); scaleSpin.min = 0.75; scaleSpin.max = 2.0; scaleSpin.step = 0.05;
	scaleSpin.decimals = 2; scaleSpin.value = canvas.scale; scaleSpin.unit = '×'; scaleSpin.showButtons = true;
	scaleSpin.tooltipText = 'UI Scale';
	scaleSpin.onChange.add(() => {
		canvas.scale = Math.round(scaleSpin.value * 100) / 100;
		host?.resize();
		updateStatusBar();
	});

	const tbWeightCombo = new G.ComboBox(toolFlow);
	tbWeightCombo.setSize(94, 22);
	tbWeightCombo.addItem('Weight: Off', 'off');
	tbWeightCombo.addItem('Weight: Auto', 'auto');
	tbWeightCombo.addItem('Weight: Sqrt', 'uniform');
	tbWeightCombo.onSelection.add(() => applyWeightMode(tbWeightCombo.selectedItem?.name || 'off'));

	const tbSuperToggle = new G.ToggleSwitch(toolFlow);
	tbSuperToggle.setSize(76, 22);
	tbSuperToggle.text = 'Super';
	tbSuperToggle.onChange.add(() => {
		renderer.slugSupersample = tbSuperToggle.checked;
		canvas.redraw();
		syncSlugControls();
	});

	const tbPaletteBtn = new IconButton(toolFlow, 'command', '^K');
	tbPaletteBtn.setSize(52, 22);
	tbPaletteBtn.tooltipText = 'Open Command Palette (Ctrl+K)';

	const tbInspectorBtn = new IconButton(toolFlow, 'inspector');
	tbInspectorBtn.isToggle = true;
	tbInspectorBtn.tooltipText = 'Toggle Live Control Inspector';

	// --- Eyedropper Pick Mode (click any control -> jump to its semantic palette token) --------
	const tokenForControl = (ctrl) => {
		if (!ctrl) return 'panel';
		if (ctrl instanceof G.TextBox || ctrl instanceof G.CodeEditor || ctrl instanceof G.Console || ctrl instanceof G.DataGrid || ctrl instanceof G.TreeView) return 'input';
		if (ctrl instanceof G.Slider || ctrl instanceof G.ProgressBar || ctrl instanceof G.ToggleSwitch || ctrl instanceof G.Knob) return 'accent';
		if (ctrl instanceof G.TabButton) return ctrl.isActive ? 'accent' : 'tabInactive';
		if (ctrl instanceof G.Button) return ctrl.disabled ? 'textDisabled' : 'surface';
		if (ctrl instanceof G.Label) return 'text';
		if (ctrl instanceof G.WindowControl) return 'titleBar';
		if (ctrl instanceof G.BaseScrollBar) return 'track';
		if (ctrl instanceof G.GroupBox) return 'border';
		return 'panel';
	};
	tbPick.onPress.add(() => {
		eyedropperActive = tbPick.toggleState;
		if (eyedropperActive) {
			G.Toast.show(canvas, 'Eyedropper active: click any control to edit its token.', { kind: 'info', duration: 3 });
		}
	});
	const origMouseBtn = canvas.inputMouseButton.bind(canvas);
	canvas.inputMouseButton = (button, down, pointer) => {
		if (eyedropperActive && button === 0 && down) {
			const hit = State.hoveredControl;
			if (hit && hit !== tbPick) {
				const key = tokenForControl(hit);
				eyedropperActive = false;
				tbPick.toggleState = false;
				selectTab(leftTabs, 1);
				selectPaletteToken(key);
				G.Toast.show(canvas, `Picked ${hit.constructor.name} → palette.${key}`, { kind: 'success', duration: 3 });
				return true;
			}
		}
		return origMouseBtn(button, down, pointer);
	};

	// ===========================================================================================
	// CORE STATE SYNC, IMPORT/EXPORT, UNDO/REDO & FLOATING WINDOWS
	// ===========================================================================================
	const refreshCodeView = () => {
		exportCodeEditor.language = codeFormat === 'css' ? 'css' : 'js';
		exportCodeEditor.text = serializeTheme(currentThemeObject(), codeFormat);
	};

	const refreshHistoryView = () => {
		historyGrid.rows = history.map((h, i) => ({
			idx: i,
			time: h.time,
			action: (i === historyIndex ? '▶ ' : '') + h.action,
		}));
		if (historyIndex >= 0 && historyGrid.rows[historyIndex]) historyGrid.select(historyGrid.rows[historyIndex]);
		const canUndo = historyIndex > 0, canRedo = historyIndex < history.length - 1;
		undoBtn.disabled = tbUndo.disabled = !canUndo;
		redoBtn.disabled = tbRedo.disabled = !canRedo;
	};

	let lastWcag = null;
	let selectedWcagPair = null;
	let syncingWcag = false;
	const refreshWcagGrid = (fromFilter = false) => {
		if (!lastWcag) return;
		const rows = wcagFilter === 'fail' ? lastWcag.rows.filter(r => !r.ok)
			: wcagFilter === 'aaa' ? lastWcag.rows.filter(r => r.grade === 'AAA')
			: lastWcag.rows;
		syncingWcag = true;
		wcagGrid.rows = rows;
		const matchInGrid = selectedWcagPair ? rows.find(r => r.pair === selectedWcagPair) : null;
		const matchInAll = selectedWcagPair ? lastWcag.rows.find(r => r.pair === selectedWcagPair) : null;
		if (matchInGrid) {
			wcagGrid.select(matchInGrid);
		} else if ((fromFilter || !selectedWcagPair) && rows[0]) {
			selectedWcagPair = rows[0].pair;
			wcagGrid.select(rows[0]);
		}
		syncingWcag = false;
		wcagSpecimen.pair = matchInGrid ?? (fromFilter ? rows[0] : matchInAll) ?? rows[0] ?? lastWcag.rows[0] ?? null;
		wcagSpecimen.redraw();
	};

	const updateStatusBar = () => {
		const name = canvas.skin.themeName || 'Custom Theme';
		const flags = [
			activeSkinMode !== 'flat' ? `Skin: ${activeSkinMode}` : null,
			comparingBase ? 'COMPARING BASE' : null,
			visionMode !== 'none' ? `VISION: ${visionMode.toUpperCase()}` : null,
			isGradingActive() ? 'GRADED' : null,
		].filter(Boolean).join(' · ');
		const wcagTxt = lastWcag ? `WCAG ${lastWcag.passed}/${lastWcag.total} (${lastWcag.aaa} AAA)` : '';
		statusBar.text = `${name}${flags ? ` [${flags}]` : ''}  ·  ${wcagTxt}  ·  History ${historyIndex + 1}/${history.length}  ·  ${canvas.scale.toFixed(2)}×`;
		const st = renderer.stats;
		if (st && st.drawCalls > 0) {
			const rep = st.quads ? Math.round((st.replayed / Math.max(1, st.quads)) * 100) : 0;
			statusRight.text = `${st.slugVertices ?? 0} verts · ${st.drawCalls} draws · ${rep}% replayed`;
		} else {
			statusRight.text = 'Ctrl+K Commands · Ctrl+Z Undo';
		}
	};

	const syncAllViews = (rebuildTree = true) => {
		const P = flatSkin.palette;
		const isDark = relativeLuminance(Color.from(P?.panel ?? '#232529')) < 0.35;
		tbInvert.iconName = isDark ? 'sun' : 'moon';
		tbInvert.redraw();

		// 1. Tonal scale strip & palette list rows
		for (const chip of tonalChips) {
			chip.color = Color.from(P?.[chip.chipKey] ?? Colors.White);
			chip.redraw();
		}
		for (const [key, row] of tokenRows) {
			row.color = Color.from(P?.[key] ?? Colors.White);
			row.redraw();
		}
		// 2. Active Color Studio harmony chips
		const selCol = Color.from(workingPalette[selectedTokenKey] ?? P?.[selectedTokenKey] ?? Colors.White);
		const harms = harmonyColors(selCol);
		for (let i = 0; i < harmonyChips.length; i++) {
			harmonyChips[i].color = harms[i].color;
			harmonyChips[i].chipName = harms[i].name;
			harmonyChips[i].tooltipText = `${harms[i].name}: ${harms[i].color.toHex()}`;
			harmonyChips[i].redraw();
		}
		// 3. Graph series chips
		const ser = canvas.skin.colors.graph?.series ?? [];
		for (let i = 0; i < seriesChips.length; i++) {
			seriesChips[i].color = ser[i] ?? Colors.White;
			seriesChips[i].redraw();
		}
		// 4. Metrics & Typography fields
		if (!themeNameBox.hasFocus) themeNameBox.setText(canvas.skin.themeName || 'Custom Theme', false);
		if (!customFaceBox.hasFocus) customFaceBox.setText(canvas.skin.defaultFont.facename, false);
		fontSizeSpin.setValue(canvas.skin.defaultFont.size, false);
		const rVal = flatSkin.metrics?.radius ?? 4;
		const fVal = flatSkin.metrics?.frameRadius ?? 2;
		const wVal = flatSkin.metrics?.windowRadius ?? 7;
		syncingMetrics = true;
		mRadius.spin.setValue(rVal, false); mRadius.slider.value = rVal;
		mFrame.spin.setValue(fVal, false); mFrame.slider.value = fVal;
		mWindow.spin.setValue(wVal, false); mWindow.slider.value = wVal;
		syncingMetrics = false;
		tabStyleCombo.selectItemByName(flatSkin.metrics?.tabStyle ?? 'underline', false);
		// 5. Preset card active state
		for (const card of presetCards) {
			card.active = activeSkinMode === 'flat' && card.presetKey === activePresetKey;
			card.redraw();
		}
		// 6. Generator ramp & live previews
		updateGenRamp();
		rebuildRichText();
		// 7. DataGrid live token table (keep user's selected preview rows across color edits)
		const prevSelLabels = new Set(prevGrid.selectedRows.map(r => r.label));
		const nextPrevRows = ALL_PALETTE_TOKENS.map(t => {
			const c = Color.from(P?.[t.key] ?? '#000000');
			return { label: t.label, group: t.group, hex: c.toHex(c.a < 255), lum: relativeLuminance(c) };
		});
		prevGrid.rows = nextPrevRows;
		if (prevSelLabels.size) {
			for (const r of nextPrevRows) if (prevSelLabels.has(r.label)) prevGrid.select(r, true);
		}
		// 8. Histogram & BufferView
		const lums = ALL_PALETTE_TOKENS.map(t => relativeLuminance(P?.[t.key] ?? '#000000'));
		prevHist.setData(lums, { bins: 16, min: 0, max: 1 });
		const bytes = new Uint8Array(ALL_PALETTE_TOKENS.length * 4);
		ALL_PALETTE_TOKENS.forEach((t, i) => {
			const c = Color.from(P?.[t.key] ?? '#000000');
			bytes[i * 4] = c.r; bytes[i * 4 + 1] = c.g; bytes[i * 4 + 2] = c.b; bytes[i * 4 + 3] = c.a;
		});
		prevBuf.data = bytes;
		// 9. WCAG Contrast Audit
		lastWcag = auditContrast(currentThemeObject().palette);
		wcagSummary.text = `${lastWcag.passed}/${lastWcag.total} pass · ${lastWcag.aaa} AAA · ${lastWcag.aa} AA · ${lastWcag.fail} Fail`;
		refreshWcagGrid();
		// 10. Diff view (preserve selected row without hijacking the active color picker)
		const prevDiff = diffGrid.selectedRow;
		const prevDiffId = prevDiff ? `${prevDiff.section}:${prevDiff.key}` : null;
		const diffs = diffThemes(basePreset, currentThemeObject());
		syncingDiff = true;
		diffGrid.rows = diffs;
		if (prevDiffId) {
			const dm = diffs.find(d => `${d.section}:${d.key}` === prevDiffId);
			if (dm) diffGrid.select(dm);
		}
		syncingDiff = false;
		diffCountLbl.text = diffs.length ? `${diffs.length} modified` : 'Matches preset';
		// 11. Code view & Status bar
		refreshCodeView();
		if (rebuildTree) rebuildControlOverridesTree(ctrlSearch.text);
		updateStatusBar();
	};

	const applyThemeObject = (themeObj, historyLabel = null, record = true) => {
		if (themeObj.palette) workingPalette = structuredClone(themeObj.palette);
		flatSkin.metrics.classic = !!themeObj.metrics?.classic;
		flatSkin.applyTheme(themeObj);
		if (themeObj.font) canvas.skin.setDefaultFont(themeObj.font.face ?? canvas.skin.defaultFont.facename, themeObj.font.size ?? canvas.skin.defaultFont.size);
		if (themeObj.name) canvas.skin.themeName = flatSkin.themeName = themeObj.name;
		renderLivePalette();
		selectPaletteToken(selectedTokenKey);
		syncAllViews(true);
		if (record && historyLabel) pushHistory(historyLabel);
	};

	const loadPreset = (key, record = true) => {
		const preset = THEME_PRESETS[key];
		if (!preset) return;
		if (activeSkinMode !== 'flat') switchSkinMode('flat');
		activePresetKey = key;
		basePreset = structuredClone(preset);
		controlOverrides = preset.colors ? structuredClone(preset.colors) : {};
		resetGradingSliders();
		presetCombo.selectItemByName(key, false);
		applyThemeObject(structuredClone(preset), `Preset: ${preset.name}`, record);
		logActivity(`Loaded preset "${preset.name}"`);
	};

	const jumpHistory = (index) => {
		if (index < 0 || index >= history.length) return;
		historyIndex = index;
		const snap = history[index];
		activePresetKey = snap.presetKey;
		basePreset = structuredClone(THEME_PRESETS[activePresetKey] ?? THEME_PRESETS.dark);
		controlOverrides = structuredClone(snap.overrides);
		resetGradingSliders();
		presetCombo.selectItemByName(activePresetKey, false);
		applyThemeObject(structuredClone(snap.theme), null, false);
		refreshHistoryView();
		updateStatusBar();
	};
	const undo = () => { if (historyIndex > 0) jumpHistory(historyIndex - 1); };
	const redo = () => { if (historyIndex < history.length - 1) jumpHistory(historyIndex + 1); };

	undoBtn.onPress.add(undo); tbUndo.onPress.add(undo);
	redoBtn.onPress.add(redo); tbRedo.onPress.add(redo);
	presetCombo.onSelection.add(() => {
		const key = presetCombo.selectedItem?.name;
		if (key && key !== activePresetKey) loadPreset(key, true);
	});
	resetDiffBtn.onPress.add(() => loadPreset(activePresetKey, true));
	tbInvert.onPress.add(() => {
		if (activeSkinMode !== 'flat') switchSkinMode('flat');
		const flipped = invertThemePolarity(currentThemeObject());
		controlOverrides = {};
		resetGradingSliders();
		applyThemeObject(flipped, `Invert → ${flipped.name}`, true);
		logActivity(`Inverted polarity → ${flipped.name}`);
	});
	tbRand.onPress.add(randomizePalette);
	tbAutoAA.onPress.add(runAutoFixAA);

	const downloadTheme = (fmt = 'json') => {
		const ext = fmt === 'esm' ? 'js' : fmt === 'css' ? 'css' : 'json';
		const slug = (canvas.skin.themeName || 'gwen-theme').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'gwen-theme';
		const content = serializeTheme(currentThemeObject(), fmt);
		if (typeof Blob !== 'undefined' && typeof document !== 'undefined') {
			const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
			const url = URL.createObjectURL(blob);
			const a = document.createElement('a');
			a.href = url; a.download = `${slug}.${ext}`; a.click();
			setTimeout(() => URL.revokeObjectURL(url), 1000);
		}
		logActivity(`Exported ${slug}.${ext}`);
		G.Toast.show(canvas, `Downloaded ${slug}.${ext}`, { kind: 'success', duration: 3 });
	};

	const importThemeFile = () => {
		Dialogs.fileOpen('Import GWEN Theme JSON', '', '.json', async ({ string: name, data }) => {
			if (!data) return;
			try {
				const parsed = JSON.parse(await data.text());
				controlOverrides = parsed.colors ? structuredClone(parsed.colors) : {};
				resetGradingSliders();
				applyThemeObject(parsed, `Import ${name}`, true);
				logActivity(`Imported theme from ${name}`);
				G.Toast.show(canvas, `Imported "${parsed.name || name}"`, { kind: 'success', duration: 3.5 });
			} catch (err) {
				logActivity(`Import failed: ${err.message}`, 'error');
				G.Toast.show(canvas, `Import failed: ${err.message}`, { kind: 'error', duration: 5 });
			}
		});
	};
	tbImport.onPress.add(importThemeFile);

	const saveToLocalStorage = () => {
		try {
			localStorage.setItem(STORAGE_KEY, serializeTheme(currentThemeObject(), 'json'));
			logActivity('Saved theme to browser localStorage');
			G.Toast.show(canvas, 'Theme saved to browser storage.', { kind: 'success', duration: 3 });
		} catch (err) {
			G.Toast.show(canvas, `Save failed: ${err.message}`, { kind: 'error', duration: 4 });
		}
	};
	tbSave.onPress.add(saveToLocalStorage);

	const loadFromLocalStorage = () => {
		try {
			const raw = localStorage.getItem(STORAGE_KEY);
			if (!raw) { G.Toast.show(canvas, 'No saved theme found in browser storage.', { kind: 'warning', duration: 3 }); return; }
			const parsed = JSON.parse(raw);
			controlOverrides = parsed.colors ? structuredClone(parsed.colors) : {};
			resetGradingSliders();
			applyThemeObject(parsed, `Load saved: ${parsed.name || 'Saved'}`, true);
			logActivity('Loaded theme from browser localStorage');
		} catch (err) {
			G.Toast.show(canvas, `Load failed: ${err.message}`, { kind: 'error', duration: 4 });
		}
	};

	const toggleInspector = () => {
		if (inspectorWin && !inspectorWin.hidden && inspectorWin.parent) {
			inspectorWin.close();
			inspectorWin = null;
			tbInspectorBtn.toggleState = false;
			return;
		}
		inspectorWin = new G.Inspector(canvas);
		inspectorWin.setPos(Math.max(40, canvas.width - inspectorWin.width - 24), 76);
		inspectorWin.onWindowClosed.add(() => { inspectorWin = null; tbInspectorBtn.toggleState = false; });
		tbInspectorBtn.toggleState = true;
	};
	tbInspectorBtn.onPress.add(toggleInspector);

	const openFloatingPreviewWindow = () => {
		if (floatingWin && floatingWin.parent && !floatingWin.hidden) {
			floatingWin.bringToFront();
			return;
		}
		floatingWin = new G.WindowControl(canvas);
		floatingWin.title = 'Floating Window Preview';
		floatingWin.setBounds(Math.round(canvas.width * 0.34), Math.round(canvas.height * 0.24), 340, 220);
		floatingWin.padding = [10, 10, 10, 10];
		const info = new G.Label(floatingWin);
		info.dock = Pos.Top; info.wrap = true; info.height = 42;
		info.text = 'Drag, resize, minimize or maximize this window to test titleBar, borderStrong, windowRadius, and shadow tokens.';
		const sl = new G.HorizontalSlider(floatingWin);
		sl.dock = Pos.Top; sl.height = 24; sl.margin = [0, 8, 0, 8]; sl.setRange(0, 18); sl.value = flatSkin.metrics.windowRadius ?? 7;
		sl.onValueChanged.add(() => {
			const v = Math.round(sl.value);
			flatSkin.metrics.windowRadius = v;
			flatSkin.revision++;
			syncingMetrics = true;
			mWindow.spin.setValue(v, false); mWindow.slider.value = v;
			syncingMetrics = false;
		});
		const closeBtn = new IconButton(floatingWin, 'cross', 'Close Window');
		closeBtn.dock = Pos.Bottom; closeBtn.height = 24;
		closeBtn.onPress.add(() => floatingWin?.close());
		floatingWin.onWindowClosed.add(() => { floatingWin = null; });
	};

	// ===========================================================================================
	// MENU STRIP & COMMAND PALETTE
	// ===========================================================================================
	const fileMenu = menuStrip.addItem('File').menu;
	addMenuAction(fileMenu, 'Import Theme JSON…', importThemeFile, { icon: 'import' });
	addMenuAction(fileMenu, 'Load Custom Skin Sprite Sheet (.png)…', loadCustomSkinSheet, { icon: 'palette' });
	fileMenu.addDivider();
	addMenuAction(fileMenu, 'Export JSON (.json)', () => downloadTheme('json'), { icon: 'download' });
	addMenuAction(fileMenu, 'Export ES Module (.js)', () => downloadTheme('esm'), { icon: 'download' });
	addMenuAction(fileMenu, 'Export CSS Variables (.css)', () => downloadTheme('css'), { icon: 'download' });
	fileMenu.addDivider();
	addMenuAction(fileMenu, 'Save to Browser Storage', saveToLocalStorage, { icon: 'save' });
	addMenuAction(fileMenu, 'Load from Browser Storage', loadFromLocalStorage, { icon: 'bookmark' });
	fileMenu.addDivider();
	addMenuAction(fileMenu, 'Reset to Active Preset', () => loadPreset(activePresetKey, true), { icon: 'reset' });

	const editMenu = menuStrip.addItem('Edit').menu;
	addMenuAction(editMenu, 'Undo', undo, { icon: 'undo', accel: 'Ctrl+Z' });
	addMenuAction(editMenu, 'Redo', redo, { icon: 'redo', accel: 'Ctrl+Y' });
	editMenu.addDivider();
	addMenuAction(editMenu, 'Copy Theme JSON', () => {
		Platform.setClipboardText(serializeTheme(currentThemeObject(), 'json'));
		G.Toast.show(canvas, 'Copied theme JSON.', { kind: 'success', duration: 2.5 });
	}, { icon: 'copy' });
	addMenuAction(editMenu, 'Auto-Derive State Tokens', () => deriveStatesBtn.onPress.call(deriveStatesBtn), { icon: 'sparkles' });
	addMenuAction(editMenu, 'Flip Light / Dark Polarity', () => tbInvert.onPress.call(tbInvert), { icon: 'sun' });
	addMenuAction(editMenu, 'Auto-Fix WCAG AA Contrast', runAutoFixAA, { icon: 'contrast' });

	const presetsMenu = menuStrip.addItem('Presets').menu;
	for (const key of PRESET_KEYS) addMenuAction(presetsMenu, THEME_PRESETS[key].name, () => loadPreset(key, true), { icon: 'palette' });
	presetsMenu.addDivider();
	addMenuAction(presetsMenu, 'Default Textured Skin (DefaultSkin.png)', () => switchSkinMode('textured'), { icon: 'window' });
	addMenuAction(presetsMenu, 'Textured Grayscale Skin', () => switchSkinMode('gray'), { icon: 'window' });
	addMenuAction(presetsMenu, 'Simple Classic Skin', () => switchSkinMode('simple'), { icon: 'window' });

	const genMenu = menuStrip.addItem('Generate').menu;
	addMenuAction(genMenu, 'Open Procedural Generator & Grading', () => selectTab(leftTabs, 2), { icon: 'sliders' });
	addMenuAction(genMenu, 'Randomize Palette', randomizePalette, { icon: 'dice' });
	addMenuAction(genMenu, 'Re-derive Control Overrides', () => rederiveBtn.onPress.call(rederiveBtn), { icon: 'reset' });

	const viewMenu = menuStrip.addItem('View').menu;
	addMenuAction(viewMenu, 'Command Palette…', () => palette.open(), { icon: 'command', accel: 'Ctrl+K' });
	addMenuAction(viewMenu, 'Eyedropper Pick Token', () => { tbPick.toggleState = true; tbPick.onPress.call(tbPick); }, { icon: 'eyedropper' });
	addMenuAction(viewMenu, 'Toggle Live Inspector', toggleInspector, { icon: 'inspector' });
	addMenuAction(viewMenu, 'Open Floating Window Preview', openFloatingPreviewWindow, { icon: 'window' });
	viewMenu.addDivider();
	for (const [lbl, m] of [['Normal Vision', 'none'], ['Protanopia', 'protanopia'], ['Deuteranopia', 'deuteranopia'], ['Tritanopia', 'tritanopia'], ['Achromatopsia', 'achromatopsia']]) {
		addMenuAction(viewMenu, `Vision: ${lbl}`, () => applyVisionMode(m), { icon: 'eye' });
	}
	viewMenu.addDivider();
	for (const sc of [0.85, 1.0, 1.25, 1.5]) {
		addMenuAction(viewMenu, `UI Scale ${sc}×`, () => {
			canvas.scale = sc;
			scaleSpin.setValue(sc, false);
			host?.resize();
			updateStatusBar();
		}, { icon: 'compare' });
	}

	const helpMenu = menuStrip.addItem('Help').menu;
	addMenuAction(helpMenu, 'Keyboard Shortcuts', () => {
		Dialogs.alert(canvas, 'Ctrl+K: Command Palette\nCtrl+Z: Undo\nCtrl+Y / Ctrl+Shift+Z: Redo\n\nUse the Eyedropper (Pick) to click any control and jump to its token, or switch between Flat Vector, DefaultSkin.png, Grayscale, and Simple skins.', { title: 'Shortcuts' });
	}, { icon: 'command' });
	addMenuAction(helpMenu, 'About GWEN Theme Studio', () => {
		Dialogs.alert(canvas, 'GWEN WebGPU Theme Studio\nVisual presets, DefaultSkin.png & custom PNG sheet support, procedural synthesis, global color grading, color-blindness simulation, WCAG 2.1 auditing, and OpenSlug typography.', { title: 'About' });
	}, { icon: 'sparkles' });

	// Command Palette (Ctrl+K)
	const palette = new G.CommandPalette(canvas);
	palette.add('Skin: Flat Vector (FlatSkin)', () => switchSkinMode('flat'));
	palette.add('Skin: Default Textured (DefaultSkin.png)', () => switchSkinMode('textured'));
	palette.add('Skin: Textured Grayscale', () => switchSkinMode('gray'));
	palette.add('Skin: Simple Classic (SimpleSkin)', () => switchSkinMode('simple'));
	palette.add('Skin: Load Custom PNG Sprite Sheet…', loadCustomSkinSheet);
	for (const key of PRESET_KEYS) palette.add(`Preset: ${THEME_PRESETS[key].name}`, () => loadPreset(key, true));
	palette.add('Theme: Flip Light / Dark Polarity', () => tbInvert.onPress.call(tbInvert));
	palette.add('Theme: Randomize Procedural Palette', randomizePalette);
	palette.add('Theme: Auto-Derive Interactive States', () => deriveStatesBtn.onPress.call(deriveStatesBtn));
	palette.add('Contrast: Auto-Fix Failing Pairs (WCAG AA)', runAutoFixAA);
	palette.add('Vision: Normal', () => applyVisionMode('none'));
	palette.add('Vision: Protanopia (Red-Blind)', () => applyVisionMode('protanopia'));
	palette.add('Vision: Deuteranopia (Green-Blind)', () => applyVisionMode('deuteranopia'));
	palette.add('Vision: Tritanopia (Blue-Blind)', () => applyVisionMode('tritanopia'));
	palette.add('Vision: Achromatopsia (Monochrome)', () => applyVisionMode('achromatopsia'));
	palette.add('Edit: Undo', undo, 'Ctrl+Z');
	palette.add('Edit: Redo', redo, 'Ctrl+Y');
	palette.add('Tool: Eyedropper Pick Token from UI', () => { tbPick.toggleState = true; tbPick.onPress.call(tbPick); });
	palette.add('File: Import Theme JSON…', importThemeFile);
	palette.add('File: Export JSON', () => downloadTheme('json'));
	palette.add('File: Export ES Module', () => downloadTheme('esm'));
	palette.add('File: Export CSS Variables', () => downloadTheme('css'));
	palette.add('File: Save to Browser Storage', saveToLocalStorage);
	palette.add('File: Load from Browser Storage', loadFromLocalStorage);
	palette.add('View: Toggle Live Inspector', toggleInspector);
	palette.add('View: Open Floating Window Preview', openFloatingPreviewWindow);
	palette.add('Tab: Preview Controls', () => selectTab(centerTabs, 0));
	palette.add('Tab: Preview Data & Views', () => selectTab(centerTabs, 1));
	palette.add('Tab: Preview Graphs & Media', () => selectTab(centerTabs, 2));
	palette.add('Tab: Preview Code & Console', () => selectTab(centerTabs, 3));
	palette.add('Tab: Preview WCAG Contrast', () => selectTab(centerTabs, 4));
	palette.add('Tab: Preview Tabs & Split', () => selectTab(centerTabs, 5));
	palette.add('OpenSlug: Toggle Supersampling', () => { renderer.slugSupersample = !renderer.slugSupersample; canvas.redraw(); syncSlugControls(); });
	palette.add('OpenSlug: Weight Off', () => applyWeightMode('off'));
	palette.add('OpenSlug: Weight Backdrop (Auto)', () => applyWeightMode('auto'));
	palette.add('OpenSlug: Weight Uniform sqrt(cov)', () => applyWeightMode('uniform'));

	tbPaletteBtn.onPress.add(() => palette.open());
	canvas.addAccelerator('CTRL+K', () => palette.open());
	canvas.addAccelerator('CTRL+Z', undo);
	canvas.addAccelerator('CTRL+Y', redo);
	canvas.addAccelerator('CTRL+SHIFT+Z', redo);

	let lastStatTick = 0;
	const origThink = canvas.think.bind(canvas);
	canvas.think = () => {
		origThink();
		const now = Platform.now();
		if (now - lastStatTick > 0.6) {
			lastStatTick = now;
			updateStatusBar();
		}
	};

	// --- Initial boot --------------------------------------------------------------------------
	rebuildPresetGallery();
	syncSlugControls();
	loadPreset(initialKey, true);
	selectPaletteToken('accent');
	selectTab(leftTabs, 1); // Start on Palette with Presets gallery right beside it
	if (options.skin && options.skin !== 'flat') switchSkinMode(options.skin);
	logActivity('GWEN Theme Studio ready — press Ctrl+K for Command Palette');

	return {
		loadPreset,
		switchSkinMode,
		applyThemeObject,
		applyVisionMode,
		currentThemeObject,
		selectPaletteToken,
		runAutoFixAA,
		randomizePalette,
		undo,
		redo,
		openCommandPalette: () => palette.open(),
		toggleInspector,
		openFloatingPreviewWindow,
		tabs: { leftTabs, centerTabs, rightTabs },
		selectTab,
		grids: { prevGrid, wcagGrid, historyGrid, diffGrid },
		palette,
		presets: THEME_PRESETS,
	};
}
