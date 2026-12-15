import { Color, Colors, FlatThemes, clamp } from '../src/index.js';

const DEFAULT_FONT = 'Ubuntu, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

/**
 * Semantic palette tokens grouped for the Theme Editor UI.
 * Every key maps directly to `FlatSkin.palette`.
 */
export const PALETTE_GROUPS = [
	{
		name: 'Surfaces & Canvas',
		tokens: [
			{ key: 'background', label: 'Background', desc: 'Root canvas backdrop' },
			{ key: 'panel', label: 'Panel', desc: 'Primary container surface' },
			{ key: 'panelAlt', label: 'Panel Alt', desc: 'Secondary recessed container' },
			{ key: 'surface', label: 'Surface', desc: 'Interactive button & card face' },
			{ key: 'surfaceHover', label: 'Surface Hover', desc: 'Hovered interactive surface' },
			{ key: 'surfaceDown', label: 'Surface Down', desc: 'Pressed interactive surface' },
			{ key: 'input', label: 'Input', desc: 'Text fields, lists, code & graph bg' },
		],
	},
	{
		name: 'Borders & Chrome',
		tokens: [
			{ key: 'border', label: 'Border', desc: 'Default 1px hairlines & dividers' },
			{ key: 'borderStrong', label: 'Border Strong', desc: 'Focused & window borders' },
			{ key: 'titleBar', label: 'Title Bar', desc: 'Active window header' },
			{ key: 'titleBarInactive', label: 'Title Inactive', desc: 'Unfocused window header' },
			{ key: 'tabInactive', label: 'Tab Inactive', desc: 'Unselected tab fill' },
			{ key: 'tabInactiveHover', label: 'Tab Hover', desc: 'Hovered unselected tab' },
		],
	},
	{
		name: 'Typography',
		tokens: [
			{ key: 'text', label: 'Text', desc: 'Primary body & control labels' },
			{ key: 'textDim', label: 'Text Dim', desc: 'Secondary captions & icons' },
			{ key: 'textDisabled', label: 'Text Disabled', desc: 'Disabled controls & placeholders' },
		],
	},
	{
		name: 'Accent & Selection',
		tokens: [
			{ key: 'accent', label: 'Accent', desc: 'Primary focus, selection & active indicator' },
			{ key: 'accentText', label: 'Accent Text', desc: 'Foreground ink on accent fills' },
		],
	},
	{
		name: 'Scrollbars & Popups',
		tokens: [
			{ key: 'track', label: 'Track', desc: 'Slider & scrollbar track' },
			{ key: 'thumb', label: 'Thumb', desc: 'Scrollbar handle' },
			{ key: 'thumbHover', label: 'Thumb Hover', desc: 'Hovered scrollbar handle' },
			{ key: 'tooltip', label: 'Tooltip', desc: 'Tooltip & toast background' },
			{ key: 'tooltipText', label: 'Tooltip Text', desc: 'Tooltip & toast foreground' },
			{ key: 'shadow', label: 'Shadow', desc: 'Window & menu drop shadow' },
			{ key: 'modal', label: 'Modal Veil', desc: 'Backdrop dimmer behind modals' },
		],
	},
	{
		name: 'Semantic Status',
		tokens: [
			{ key: 'danger', label: 'Danger', desc: 'Errors, destructive actions & close hover' },
			{ key: 'success', label: 'Success', desc: 'Positive confirmation & completion' },
			{ key: 'warning', label: 'Warning', desc: 'Warnings & caution indicators' },
		],
	},
];

export const ALL_PALETTE_TOKENS = PALETTE_GROUPS.flatMap(g => g.tokens.map(t => ({ ...t, group: g.name })));

/** Curated library of 12 built-in themes (3 core FlatThemes + 9 studio/editor classics). */
export const THEME_PRESETS = {
	dark: structuredClone(FlatThemes.dark),
	light: structuredClone(FlatThemes.light),
	studioLight: structuredClone(FlatThemes.studioLight),
	classic: structuredClone(FlatThemes.classic),
	nord: {
		name: 'Nord Frost',
		font: { face: DEFAULT_FONT, size: 12 },
		metrics: { radius: 4, frameRadius: 3, windowRadius: 7, tabStyle: 'underline' },
		palette: {
			background: '#242933', panel: '#2e3440', panelAlt: '#292e39',
			surface: '#3b4252', surfaceHover: '#434c5e', surfaceDown: '#343a47',
			input: '#232831', border: '#4c566a', borderStrong: '#616e88',
			text: '#eceff4', textDim: '#b8c2d4', textDisabled: '#6c778c',
			accent: '#88c0d0', accentText: '#1b2028',
			titleBar: '#353c4a', titleBarInactive: '#2e3440',
			tabInactive: '#272c36', tabInactiveHover: '#353c4a',
			track: '#434c5e', thumb: '#5c677d', thumbHover: '#707d96',
			tooltip: '#eceff4', tooltipText: '#2e3440',
			shadow: '#0000007a', modal: '#191d248c',
			danger: '#bf616a', success: '#a3be8c', warning: '#ebcb8b',
		},
	},
	solarizedDark: {
		name: 'Solarized Dark',
		font: { face: DEFAULT_FONT, size: 12 },
		metrics: { radius: 3, frameRadius: 2, windowRadius: 6, tabStyle: 'underline' },
		palette: {
			background: '#00212b', panel: '#002b36', panelAlt: '#00252f',
			surface: '#073642', surfaceHover: '#0d4452', surfaceDown: '#052c36',
			input: '#001e27', border: '#1c4b57', borderStrong: '#2f6573',
			text: '#c9d4d4', textDim: '#839496', textDisabled: '#586e75',
			accent: '#268bd2', accentText: '#ffffff',
			titleBar: '#073642', titleBarInactive: '#042a34',
			tabInactive: '#00212b', tabInactiveHover: '#073642',
			track: '#0c3f4d', thumb: '#2a5a68', thumbHover: '#3d7282',
			tooltip: '#eee8d5', tooltipText: '#002b36',
			shadow: '#000d1288', modal: '#00141a88',
			danger: '#dc322f', success: '#859900', warning: '#b58900',
		},
	},
	solarizedLight: {
		name: 'Solarized Light',
		font: { face: DEFAULT_FONT, size: 12 },
		metrics: { radius: 4, frameRadius: 2, windowRadius: 7, tabStyle: 'connected' },
		palette: {
			background: '#e9e2ce', panel: '#fdf6e3', panelAlt: '#efe8d5',
			surface: '#f4edd9', surfaceHover: '#e2f0ed', surfaceDown: '#cbe3df',
			input: '#fffdf7', border: '#c4bea8', borderStrong: '#789093',
			text: '#0d3540', textDim: '#435c63', textDisabled: '#768a8d',
			accent: '#0e7a73', accentText: '#fffdf7',
			titleBar: '#cfe3df', titleBarInactive: '#e4ece8',
			tabInactive: '#dfd8c3', tabInactiveHover: '#ede6d3',
			track: '#d9dfd8', thumb: '#8aa3a1', thumbHover: '#62817f',
			tooltip: '#073642', tooltipText: '#fdf6e3',
			shadow: '#072c3638', modal: '#002b3666',
			danger: '#c82e2b', success: '#527300', warning: '#966100',
		},
		colors: {
			window: { titleActive: '#073642', titleInactive: '#435c63' },
			label: { default: '#0d3540', bright: '#435c63', dark: '#073642', highlight: '#be4612' },
			button: { normal: '#0d3540', hover: '#0e635e', down: '#073642', disabled: '#768a8d' },
			tab: {
				active: { normal: '#1668a8', hover: '#1d7bc4', down: '#104f82', disabled: '#768a8d' },
				inactive: { normal: '#435c63', hover: '#073642', down: '#0d3540', disabled: '#768a8d' },
			},
			tree: { lines: '#92aca8', normal: '#0d3540', hover: '#1668a8', selected: '#fffdf7' },
			properties: {
				lineNormal: '#d2ccb7', lineSelected: '#186fb0', lineHover: '#789093',
				columnNormal: '#fdf6e3', columnSelected: '#186fb024', columnHover: '#e2f0ed',
				labelNormal: '#335059', labelSelected: '#073642', labelHover: '#0e7a73',
				border: '#dfe7e3', title: '#575bad',
			},
			category: {
				header: '#a84214', headerClosed: '#435c63',
				line: { text: '#0d3540', textHover: '#1668a8', textSelected: '#fffdf7', button: '#00000000', buttonHover: '#186fb022', buttonSelected: '#186fb0' },
				lineAlt: { text: '#0d3540', textHover: '#1668a8', textSelected: '#fffdf7', button: '#07364208', buttonHover: '#186fb022', buttonSelected: '#186fb0' },
			},
			graph: {
				background: '#fffdf7', grid: '#07364216', axis: '#0736424d', text: '#435c63',
				series: ['#0e7a73', '#c64915', '#1a73b8', '#6266ba', '#527300', '#c22c72'],
			},
			toast: { background: '#073642f5', text: '#fdf6e3', info: '#2aa198', success: '#859900', warning: '#e0ab1f', error: '#f25652' },
			console: { info: '#0d3540', warn: '#966100', error: '#c82e2b', debug: '#5a5ea8' },
		},
	},
	catppuccinMocha: {
		name: 'Catppuccin Mocha',
		font: { face: DEFAULT_FONT, size: 12 },
		metrics: { radius: 6, frameRadius: 4, windowRadius: 9, tabStyle: 'underline' },
		palette: {
			background: '#11111b', panel: '#1e1e2e', panelAlt: '#181825',
			surface: '#313244', surfaceHover: '#45475a', surfaceDown: '#28293a',
			input: '#151520', border: '#45475a', borderStrong: '#6c7086',
			text: '#cdd6f4', textDim: '#a6adc8', textDisabled: '#6c7086',
			accent: '#cba6f7', accentText: '#11111b',
			titleBar: '#262637', titleBarInactive: '#1e1e2e',
			tabInactive: '#181825', tabInactiveHover: '#2a2b3d',
			track: '#313244', thumb: '#585b70', thumbHover: '#7f849c',
			tooltip: '#cdd6f4', tooltipText: '#11111b',
			shadow: '#00000080', modal: '#0b0b128c',
			danger: '#f38ba8', success: '#a6e3a1', warning: '#f9e2af',
		},
	},
	gruvboxDark: {
		name: 'Gruvbox Dark',
		font: { face: DEFAULT_FONT, size: 12 },
		metrics: { radius: 3, frameRadius: 2, windowRadius: 5, tabStyle: 'connected' },
		palette: {
			background: '#1d2021', panel: '#282828', panelAlt: '#232323',
			surface: '#3c3836', surfaceHover: '#504945', surfaceDown: '#32302f',
			input: '#1b1d1e', border: '#504945', borderStrong: '#7c6f64',
			text: '#ebdbb2', textDim: '#bdae93', textDisabled: '#7c6f64',
			accent: '#fe8019', accentText: '#1d2021',
			titleBar: '#32302f', titleBarInactive: '#282828',
			tabInactive: '#222222', tabInactiveHover: '#363331',
			track: '#3c3836', thumb: '#665c54', thumbHover: '#7c6f64',
			tooltip: '#ebdbb2', tooltipText: '#1d2021',
			shadow: '#00000088', modal: '#1416178c',
			danger: '#fb4934', success: '#b8bb26', warning: '#fabd2f',
		},
	},
	tokyoNight: {
		name: 'Tokyo Night',
		font: { face: DEFAULT_FONT, size: 12 },
		metrics: { radius: 5, frameRadius: 3, windowRadius: 8, tabStyle: 'underline' },
		palette: {
			background: '#16161e', panel: '#1a1b26', panelAlt: '#171822',
			surface: '#24283b', surfaceHover: '#2f354d', surfaceDown: '#1e2233',
			input: '#13141c', border: '#343a55', borderStrong: '#565f89',
			text: '#c0caf5', textDim: '#9aa5ce', textDisabled: '#565f89',
			accent: '#7aa2f7', accentText: '#15161e',
			titleBar: '#1f2335', titleBarInactive: '#1a1b26',
			tabInactive: '#16161e', tabInactiveHover: '#24283b',
			track: '#292e42', thumb: '#414868', thumbHover: '#565f89',
			tooltip: '#c0caf5', tooltipText: '#16161e',
			shadow: '#08090e88', modal: '#0c0d1488',
			danger: '#f7768e', success: '#9ece6a', warning: '#e0af68',
		},
	},
	dracula: {
		name: 'Dracula',
		font: { face: DEFAULT_FONT, size: 12 },
		metrics: { radius: 5, frameRadius: 3, windowRadius: 8, tabStyle: 'underline' },
		palette: {
			background: '#1e1f29', panel: '#282a36', panelAlt: '#232530',
			surface: '#383a4c', surfaceHover: '#44475a', surfaceDown: '#303242',
			input: '#1c1d26', border: '#44475a', borderStrong: '#6272a4',
			text: '#f8f8f2', textDim: '#bdcae8', textDisabled: '#6272a4',
			accent: '#bd93f9', accentText: '#1e1f29',
			titleBar: '#313344', titleBarInactive: '#282a36',
			tabInactive: '#21222c', tabInactiveHover: '#343746',
			track: '#383a4c', thumb: '#52566e', thumbHover: '#6272a4',
			tooltip: '#f8f8f2', tooltipText: '#282a36',
			shadow: '#00000088', modal: '#14151c8c',
			danger: '#ff5555', success: '#50fa7b', warning: '#ffb86c',
		},
	},
	monokaiPro: {
		name: 'Monokai Pro',
		font: { face: DEFAULT_FONT, size: 12 },
		metrics: { radius: 4, frameRadius: 2, windowRadius: 6, tabStyle: 'connected' },
		palette: {
			background: '#1e1d20', panel: '#2d2a2e', panelAlt: '#262427',
			surface: '#3b383d', surfaceHover: '#49464b', surfaceDown: '#333035',
			input: '#221f22', border: '#4a474d', borderStrong: '#727072',
			text: '#fcfcfa', textDim: '#b8b5b9', textDisabled: '#727072',
			accent: '#ffd866', accentText: '#1e1d20',
			titleBar: '#353237', titleBarInactive: '#2d2a2e',
			tabInactive: '#242125', tabInactiveHover: '#38353a',
			track: '#3b383d', thumb: '#5b595c', thumbHover: '#727072',
			tooltip: '#fcfcfa', tooltipText: '#221f22',
			shadow: '#00000085', modal: '#1412148c',
			danger: '#ff6188', success: '#a9dc76', warning: '#fc9867',
		},
	},
	highContrast: {
		name: 'High Contrast AAA',
		font: { face: DEFAULT_FONT, size: 12 },
		metrics: { radius: 2, frameRadius: 1, windowRadius: 4, tabStyle: 'connected' },
		palette: {
			background: '#000000', panel: '#0c0c10', panelAlt: '#060608',
			surface: '#16161e', surfaceHover: '#242430', surfaceDown: '#0e0e14',
			input: '#000000', border: '#8c94a8', borderStrong: '#ffffff',
			text: '#ffffff', textDim: '#d0d6e4', textDisabled: '#8d95a6',
			accent: '#33b5ff', accentText: '#000000',
			titleBar: '#14141c', titleBarInactive: '#0a0a0f',
			tabInactive: '#08080c', tabInactiveHover: '#1c1c26',
			track: '#2a2a36', thumb: '#8c94a8', thumbHover: '#ffffff',
			tooltip: '#ffffff', tooltipText: '#000000',
			shadow: '#000000b0', modal: '#000000b0',
			danger: '#ff6b6b', success: '#52f295', warning: '#ffd43b',
		},
	},
};

export const PRESET_KEYS = Object.keys(THEME_PRESETS);

// --- WCAG 2.1 contrast & color science ---------------------------------------------------------

/** Relative luminance in [0, 1] per WCAG 2.1. */
export function relativeLuminance(c) {
	const col = Color.from(c);
	const lin = v => { const u = v / 255; return u <= 0.04045 ? u / 12.92 : ((u + 0.055) / 1.055) ** 2.4; };
	return 0.2126 * lin(col.r) + 0.7152 * lin(col.g) + 0.0722 * lin(col.b);
}

/** Alpha-composites `fg` over opaque `bg`. */
export function compositeOver(fg, bg) {
	const f = Color.from(fg), b = Color.from(bg);
	if (f.a >= 255) return f;
	const a = f.a / 255;
	return new Color(
		Math.round(f.r * a + b.r * (1 - a)),
		Math.round(f.g * a + b.g * (1 - a)),
		Math.round(f.b * a + b.b * (1 - a)),
		255,
	);
}

/** WCAG 2.1 contrast ratio in [1, 21]. */
export function contrastRatio(fg, bg) {
	const cFg = compositeOver(fg, bg);
	const l1 = relativeLuminance(cFg), l2 = relativeLuminance(bg);
	return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

export function wcagGrade(ratio) {
	if (ratio >= 7.0) return 'AAA';
	if (ratio >= 4.5) return 'AA';
	if (ratio >= 3.0) return 'AA Large';
	return 'FAIL';
}

/** Foreground/background pairs audited by the live WCAG Contrast Matrix. */
export const CONTRAST_PAIRS = [
	{ name: 'Body text on Panel', fg: 'text', bg: 'panel', min: 4.5 },
	{ name: 'Body text on Surface', fg: 'text', bg: 'surface', min: 4.5 },
	{ name: 'Body text on Input', fg: 'text', bg: 'input', min: 4.5 },
	{ name: 'Body text on Hover', fg: 'text', bg: 'surfaceHover', min: 4.5 },
	{ name: 'Body text on Title Bar', fg: 'text', bg: 'titleBar', min: 4.5 },
	{ name: 'Body text on Background', fg: 'text', bg: 'background', min: 4.5 },
	{ name: 'Dim text on Panel', fg: 'textDim', bg: 'panel', min: 4.5 },
	{ name: 'Dim text on Surface', fg: 'textDim', bg: 'surface', min: 4.5 },
	{ name: 'Dim text on Tab Inactive', fg: 'textDim', bg: 'tabInactive', min: 4.5 },
	{ name: 'Dim text on Title Inactive', fg: 'textDim', bg: 'titleBarInactive', min: 4.5 },
	{ name: 'Disabled text on Surface', fg: 'textDisabled', bg: 'surface', min: 2.2 },
	{ name: 'Accent Text on Accent', fg: 'accentText', bg: 'accent', min: 4.5 },
	{ name: 'Accent on Panel', fg: 'accent', bg: 'panel', min: 3.0 },
	{ name: 'Accent on Input', fg: 'accent', bg: 'input', min: 3.0 },
	{ name: 'Tooltip Text on Tooltip', fg: 'tooltipText', bg: 'tooltip', min: 4.5 },
	{ name: 'Danger on Panel', fg: 'danger', bg: 'panel', min: 3.5 },
	{ name: 'Danger on Input', fg: 'danger', bg: 'input', min: 3.5 },
	{ name: 'Success on Panel', fg: 'success', bg: 'panel', min: 3.5 },
	{ name: 'Warning on Panel', fg: 'warning', bg: 'panel', min: 3.5 },
	{ name: 'Strong Border on Panel', fg: 'borderStrong', bg: 'panel', min: 1.8 },
];

/** Runs the full WCAG contrast audit over a theme palette. */
export function auditContrast(palette) {
	const rows = [];
	let aaa = 0, aa = 0, large = 0, fail = 0;
	for (const p of CONTRAST_PAIRS) {
		const fgCol = Color.from(palette[p.fg] ?? '#ffffff');
		const bgCol = Color.from(palette[p.bg] ?? '#000000');
		const ratio = contrastRatio(fgCol, bgCol);
		const grade = wcagGrade(ratio);
		const ok = ratio >= p.min;
		if (grade === 'AAA') aaa++;
		else if (grade === 'AA') aa++;
		else if (grade === 'AA Large') large++;
		else fail++;
		rows.push({
			pair: p.name,
			fgKey: p.fg,
			bgKey: p.bg,
			fgHex: fgCol.toHex(fgCol.a < 255),
			bgHex: bgCol.toHex(bgCol.a < 255),
			ratio,
			min: p.min,
			grade,
			status: ok ? 'PASS' : `LOW (<${p.min.toFixed(1)})`,
			ok,
		});
	}
	return { rows, aaa, aa, large, fail, passed: rows.filter(r => r.ok).length, total: rows.length };
}

/**
 * Adjusts foreground colors in `palette` so every contrast pair meets its minimum ratio
 * while preserving hue as closely as possible. Returns a new palette object + count of fixes.
 */
export function autoFixContrast(palette) {
	const out = {};
	for (const [k, v] of Object.entries(palette)) out[k] = Color.from(v);
	let fixed = 0;

	const nudge = (fgKey, bgKey, minRatio) => {
		const fg = out[fgKey], bg = out[bgKey];
		if (!fg || !bg) return;
		if (contrastRatio(fg, bg) >= minRatio) return;
		const bgLum = relativeLuminance(bg);
		const goLight = bgLum < 0.35;
		const hsv = fg.toHSV();
		// Try moving value/saturation toward target polarity first
		for (let step = 1; step <= 60; step++) {
			const t = step / 60;
			const v = goLight ? clamp(hsv.v + (1 - hsv.v) * t, 0, 1) : clamp(hsv.v * (1 - t), 0, 1);
			const s = goLight ? clamp(hsv.s * (1 - t * 0.55), 0, 1) : clamp(hsv.s + (1 - hsv.s) * t * 0.2, 0, 1);
			const cand = Color.fromHSV(hsv.h, s, v, 255);
			if (contrastRatio(cand, bg) >= minRatio) {
				out[fgKey] = cand;
				fixed++;
				return;
			}
		}
		// Fallback to pure white or near-black if hue cannot hit target
		const w = new Color(255, 255, 255), k = new Color(16, 18, 22);
		out[fgKey] = contrastRatio(w, bg) >= contrastRatio(k, bg) ? w : k;
		fixed++;
	};

	for (const p of CONTRAST_PAIRS) nudge(p.fg, p.bg, p.min);
	const hexOut = {};
	for (const [k, c] of Object.entries(out)) hexOut[k] = c.toHex(c.a < 255);
	return { palette: hexOut, fixed };
}

/** Generates 8 color harmony swatches from a base color. */
export function harmonyColors(color) {
	const c = Color.from(color), { h, s, v } = c.toHSV();
	const mk = (name, nh, ns, nv) => ({ name, color: Color.fromHSV(((nh % 360) + 360) % 360, clamp(ns, 0, 1), clamp(nv, 0, 1), c.a) });
	return [
		mk('Darker', h, clamp(s * 1.08, 0, 1), v * 0.65),
		mk('Lighter', h, s * 0.72, Math.min(1, v + (1 - v) * 0.45)),
		mk('Muted', h, s * 0.45, v),
		mk('Vivid', h, Math.min(1, s + (1 - s) * 0.55), Math.min(1, v + 0.1)),
		mk('Complement', h + 180, s, v),
		mk('Analog −30°', h - 30, s, v),
		mk('Analog +30°', h + 30, s, v),
		mk('Triadic', h + 120, s, v),
	];
}

/** Samples a monotonic piecewise-linear/smooth curve from CurveEditor points at t in [0, 1]. */
function sampleCurve(points, t) {
	if (!points || points.length < 2) return t;
	const sorted = [...points].sort((a, b) => a.x - b.x);
	if (t <= sorted[0].x) return sorted[0].y;
	if (t >= sorted[sorted.length - 1].x) return sorted[sorted.length - 1].y;
	for (let i = 0; i < sorted.length - 1; i++) {
		const a = sorted[i], b = sorted[i + 1];
		if (t >= a.x && t <= b.x) {
			const u = (t - a.x) / Math.max(1e-6, b.x - a.x);
			const s = u * u * (3 - 2 * u);
			return clamp(a.y + (b.y - a.y) * s, 0, 1);
		}
	}
	return t;
}

/**
 * Procedurally synthesizes a complete GWEN FlatSkin theme from high-level design parameters.
 */
export function generateTheme({
	name = 'Generated Theme',
	polarity = 'dark',
	baseHue = 220,
	accentHue = 215,
	baseSat = 0.14,
	accentSat = 0.78,
	contrast = 0.85,
	elevation = 0.55,
	borderStrength = 0.5,
	harmony = 'complementary',
	curvePoints = [{ x: 0, y: 0 }, { x: 0.5, y: 0.5 }, { x: 1, y: 1 }],
	lockAccent = false,
	lockedAccentHex = null,
	metrics = { radius: 4, frameRadius: 2, windowRadius: 7, tabStyle: 'underline' },
	font = { face: DEFAULT_FONT, size: 12 },
} = {}) {
	const dark = polarity === 'dark';
	const wrapH = h => ((h % 360) + 360) % 360;
	const derivedAccentHue = harmony === 'analogous' ? wrapH(baseHue + 30)
		: harmony === 'triadic' ? wrapH(baseHue + 120)
		: harmony === 'split' ? wrapH(baseHue + 150)
		: harmony === 'monochrome' ? wrapH(baseHue)
		: harmony === 'complementary' ? wrapH(baseHue + 180)
		: wrapH(accentHue);
	const aHue = harmony === 'custom' ? wrapH(accentHue) : derivedAccentHue;

	// Surface tonal ramp driven by the CurveEditor points + elevation spread
	const spread = 0.08 + elevation * 0.14;
	const rampVal = t => {
		const u = sampleCurve(curvePoints, t);
		return dark
			? clamp(0.085 + u * spread, 0.04, 0.36)
			: clamp(0.86 + u * (0.14 * (0.5 + elevation * 0.5)), 0.78, 1.0);
	};

	const surf = (t, satMul = 1) => Color.fromHSV(baseHue, clamp(baseSat * satMul, 0, 0.45), rampVal(t));
	const background = surf(0.08, 1.1);
	const input = dark ? surf(0.0, 1.15) : Color.fromHSV(baseHue, clamp(baseSat * 0.25, 0, 0.15), 1.0);
	const panelAlt = surf(0.22, 1.0);
	const panel = surf(0.38, 1.0);
	const titleBar = surf(0.54, 1.05);
	const titleBarInactive = surf(0.34, 0.9);
	const tabInactive = surf(0.18, 0.95);
	const tabInactiveHover = surf(0.45, 1.0);
	const surface = dark ? surf(0.68, 0.95) : Color.fromHSV(baseHue, clamp(baseSat * 0.35, 0, 0.2), 0.99);
	const surfaceHover = dark ? surf(0.88, 0.9) : Color.fromHSV(baseHue, clamp(baseSat * 0.65, 0, 0.3), 0.95);
	const surfaceDown = dark ? surf(0.50, 1.0) : Color.fromHSV(baseHue, clamp(baseSat * 0.85, 0, 0.35), 0.88);

	const borderV = dark
		? clamp(rampVal(0.65) + 0.06 + borderStrength * 0.14, 0.16, 0.55)
		: clamp(0.84 - borderStrength * 0.22, 0.45, 0.9);
	const borderStrongV = dark
		? clamp(borderV + 0.14, 0.28, 0.78)
		: clamp(borderV - 0.16, 0.25, 0.72);
	const border = Color.fromHSV(baseHue, clamp(baseSat * 1.1, 0, 0.4), borderV);
	const borderStrong = Color.fromHSV(baseHue, clamp(baseSat * 1.15, 0, 0.45), borderStrongV);

	const textV = dark ? clamp(0.76 + contrast * 0.22, 0.72, 0.98) : clamp(0.28 - contrast * 0.2, 0.06, 0.3);
	const text = Color.fromHSV(baseHue, clamp(baseSat * 0.4, 0, 0.2), textV);
	const textDim = Color.fromHSV(baseHue, clamp(baseSat * 0.55, 0, 0.28), dark ? textV * 0.72 : clamp(textV + 0.28, 0.32, 0.52));
	const textDisabled = Color.fromHSV(baseHue, clamp(baseSat * 0.4, 0, 0.25), dark ? textV * 0.46 : clamp(textV + 0.52, 0.55, 0.74));

	const accent = lockAccent && lockedAccentHex
		? Color.from(lockedAccentHex)
		: Color.fromHSV(aHue, clamp(accentSat, 0.15, 1), dark ? 0.94 : 0.82);
	const accentText = relativeLuminance(accent) > 0.38 ? new Color(18, 20, 26) : new Color(255, 255, 255);

	const track = Color.fromHSV(baseHue, clamp(baseSat * 0.9, 0, 0.35), dark ? rampVal(0.55) + 0.05 : 0.85);
	const thumb = Color.fromHSV(baseHue, clamp(baseSat * 0.85, 0, 0.35), dark ? rampVal(0.75) + 0.12 : 0.74);
	const thumbHover = Color.fromHSV(baseHue, clamp(baseSat * 0.85, 0, 0.35), dark ? rampVal(0.9) + 0.18 : 0.62);

	const tooltip = dark ? text : Color.fromHSV(baseHue, clamp(baseSat * 1.1, 0, 0.4), 0.19);
	const tooltipText = dark ? background : new Color(244, 246, 250);
	const shadow = new Color(0, 0, 0, dark ? 120 : 48);
	const modal = dark ? new Color(0, 0, 0, 132) : new Color(16, 20, 28, 110);

	// Semantic status colors harmonized with temperature/polarity
	const danger = Color.fromHSV(wrapH(356 + (baseHue - 220) * 0.04), dark ? 0.66 : 0.72, dark ? 0.95 : 0.85);
	const success = Color.fromHSV(wrapH(148 + (baseHue - 220) * 0.04), dark ? 0.62 : 0.68, dark ? 0.78 : 0.64);
	const warning = Color.fromHSV(wrapH(38 + (baseHue - 220) * 0.04), dark ? 0.78 : 0.86, dark ? 0.95 : 0.84);

	const raw = {
		background, panel, panelAlt, surface, surfaceHover, surfaceDown, input,
		border, borderStrong, text, textDim, textDisabled, accent, accentText,
		titleBar, titleBarInactive, tabInactive, tabInactiveHover,
		track, thumb, thumbHover, tooltip, tooltipText, shadow, modal,
		danger, success, warning,
	};
	const palette = {};
	for (const [k, c] of Object.entries(raw)) palette[k] = c.toHex(c.a < 255);
	return { name, font: { ...font }, metrics: { ...metrics }, palette };
}

/** Flips a theme between dark and light polarity while preserving hues and accent identity. */
export function invertThemePolarity(theme) {
	const pal = theme.palette ?? {};
	const panelCol = Color.from(pal.panel ?? '#232529');
	const isDark = relativeLuminance(panelCol) < 0.35;
	const baseHsv = panelCol.toHSV();
	const accentCol = Color.from(pal.accent ?? '#4d8dff');
	const accentHsv = accentCol.toHSV();
	return generateTheme({
		name: `${(theme.name || 'Theme').replace(/\s*\((Light|Dark)\)$/i, '')} (${isDark ? 'Light' : 'Dark'})`,
		polarity: isDark ? 'light' : 'dark',
		baseHue: baseHsv.h,
		accentHue: accentHsv.h,
		baseSat: clamp(baseHsv.s, 0.04, 0.25),
		accentSat: clamp(accentHsv.s, 0.4, 0.95),
		harmony: 'custom',
		lockAccent: false,
		metrics: theme.metrics,
		font: theme.font,
	});
}

/** Computes flat list of token differences between `baseTheme` and `currentTheme`. */
export function diffThemes(baseTheme, currentTheme) {
	const diffs = [];
	const bp = baseTheme?.palette ?? {}, cp = currentTheme?.palette ?? {};
	for (const { key, label } of ALL_PALETTE_TOKENS) {
		const bv = Color.from(bp[key] ?? '#000000').toHex(true);
		const cv = Color.from(cp[key] ?? '#000000').toHex(true);
		if (bv !== cv) diffs.push({ section: 'palette', key, label, base: bv, current: cv });
	}
	const bm = baseTheme?.metrics ?? {}, cm = currentTheme?.metrics ?? {};
	for (const key of ['radius', 'frameRadius', 'windowRadius', 'tabStyle']) {
		if (String(bm[key]) !== String(cm[key])) {
			diffs.push({ section: 'metrics', key, label: `metrics.${key}`, base: String(bm[key] ?? ''), current: String(cm[key] ?? '') });
		}
	}
	if ((baseTheme?.font?.face ?? '') !== (currentTheme?.font?.face ?? '')) {
		diffs.push({ section: 'font', key: 'face', label: 'font.face', base: baseTheme?.font?.face ?? '', current: currentTheme?.font?.face ?? '' });
	}
	if ((baseTheme?.font?.size ?? 12) !== (currentTheme?.font?.size ?? 12)) {
		diffs.push({ section: 'font', key: 'size', label: 'font.size', base: String(baseTheme?.font?.size ?? 12), current: String(currentTheme?.font?.size ?? 12) });
	}
	return diffs;
}

/** Formats a theme object as clean JSON, an ES module export, or CSS custom properties. */
export function serializeTheme(theme, format = 'json') {
	const clean = {
		name: theme.name || 'Custom Theme',
		font: theme.font,
		metrics: theme.metrics,
		palette: theme.palette,
		...(theme.colors && Object.keys(theme.colors).length ? { colors: theme.colors } : {}),
	};
	if (format === 'esm') {
		const ident = (clean.name || 'customTheme')
			.replace(/[^a-zA-Z0-9]+(.)/g, (_, ch) => ch.toUpperCase())
			.replace(/^[^a-zA-Z_$]/, '_')
			.replace(/^(.)/, ch => ch.toLowerCase()) || 'customTheme';
		return `// Generated by GWEN WebGPU Theme Studio\nexport const ${ident} = ${JSON.stringify(clean, null, '\t')};\n`;
	}
	if (format === 'css') {
		const lines = [`/* Generated by GWEN WebGPU Theme Studio: ${clean.name} */`, ':root {'];
		if (clean.font?.face) lines.push(`\t--gwen-font-family: ${clean.font.face};`);
		if (clean.font?.size) lines.push(`\t--gwen-font-size: ${clean.font.size}px;`);
		for (const [k, v] of Object.entries(clean.metrics ?? {})) {
			const unit = typeof v === 'number' ? 'px' : '';
			lines.push(`\t--gwen-${k.replace(/[A-Z]/g, m => '-' + m.toLowerCase())}: ${v}${unit};`);
		}
		for (const [k, v] of Object.entries(clean.palette ?? {})) {
			lines.push(`\t--gwen-${k.replace(/[A-Z]/g, m => '-' + m.toLowerCase())}: ${v};`);
		}
		lines.push('}\n');
		return lines.join('\n');
	}
	return JSON.stringify(clean, null, '\t') + '\n';
}

/** Flattens a nested `skin.colors` object into `[dotPath, Color]` entries for the Controls override inspector. */
export function flattenControlColors(colors, prefix = '') {
	const out = [];
	for (const [k, v] of Object.entries(colors ?? {})) {
		const path = prefix ? `${prefix}.${k}` : k;
		if (v instanceof Color) {
			out.push({ path, group: prefix || 'general', key: k, color: v });
		} else if (Array.isArray(v)) {
			v.forEach((item, idx) => {
				if (item instanceof Color) out.push({ path: `${path}.${idx}`, group: path, key: `[${idx}]`, color: item });
			});
		} else if (v && typeof v === 'object') {
			out.push(...flattenControlColors(v, path));
		}
	}
	return out;
}

/** Sets a dot-path (`"button.normal"` or `"graph.series.0"`) inside a nested `colors` object. */
export function setNestedColor(obj, dotPath, value) {
	const parts = dotPath.split('.');
	let cur = obj;
	for (let i = 0; i < parts.length - 1; i++) {
		const p = parts[i];
		const nextIsIdx = /^\d+$/.test(parts[i + 1]);
		if (cur[p] === undefined || typeof cur[p] !== 'object') cur[p] = nextIsIdx ? [] : {};
		cur = cur[p];
	}
	cur[parts[parts.length - 1]] = value;
}

/** Gets a dot-path value from a nested object. */
export function getNestedValue(obj, dotPath) {
	let cur = obj;
	for (const p of dotPath.split('.')) {
		if (cur == null) return undefined;
		cur = cur[p];
	}
	return cur;
}

// --- Non-destructive global color grading, state derivation & vision simulation ----------------

const srgbToLin = u => (u <= 0.04045 ? u / 12.92 : ((u + 0.055) / 1.055) ** 2.4);
const linToSrgb = u => {
	const c = clamp(u, 0, 1);
	return c <= 0.0031308 ? c * 12.92 : 1.055 * (c ** (1 / 2.4)) - 0.055;
};

/**
 * Applies global color grading (`hueShift` deg, `saturation`, `brightness`, `contrast`, `warmth`)
 * to every token in `palette`, preserving alpha.
 */
export function gradePalette(palette, { hueShift = 0, saturation = 0, brightness = 0, contrast = 0, warmth = 0 } = {}) {
	const out = {};
	const cFactor = 1 + contrast;
	for (const [k, raw] of Object.entries(palette ?? {})) {
		const c = Color.from(raw);
		if (k === 'shadow' || k === 'modal') {
			out[k] = c.toHex(c.a < 255);
			continue;
		}
		const hsv = c.toHSV();
		const nh = ((hsv.h + hueShift) % 360 + 360) % 360;
		const ns = clamp(hsv.s * (1 + saturation), 0, 1);
		const nv = clamp(hsv.v + brightness, 0, 1);
		const shifted = Color.fromHSV(nh, ns, nv, c.a);
		// Contrast around mid-gray + warmth (red/blue shift)
		const rr = clamp((shifted.r / 255 - 0.5) * cFactor + 0.5 + warmth * 0.12, 0, 1);
		const gg = clamp((shifted.g / 255 - 0.5) * cFactor + 0.5 + warmth * 0.03, 0, 1);
		const bb = clamp((shifted.b / 255 - 0.5) * cFactor + 0.5 - warmth * 0.12, 0, 1);
		const res = new Color(Math.round(rr * 255), Math.round(gg * 255), Math.round(bb * 255), c.a);
		out[k] = res.toHex(res.a < 255);
	}
	return out;
}

/**
 * Auto-derives interactive state & secondary tokens (`surfaceHover`, `surfaceDown`,
 * `tabInactiveHover`, `thumbHover`, `textDim`, `textDisabled`, `accentText`) from primary tokens.
 */
export function autoDeriveStates(palette) {
	const out = { ...palette };
	const panel = Color.from(palette.panel ?? '#232529');
	const dark = relativeLuminance(panel) < 0.35;
	const surface = Color.from(palette.surface ?? '#2f3237');
	const tabIn = Color.from(palette.tabInactive ?? '#1b1d21');
	const thumb = Color.from(palette.thumb ?? '#4a4e56');
	const text = Color.from(palette.text ?? '#e4e6ea');
	const accent = Color.from(palette.accent ?? '#4d8dff');

	const hoverTarget = dark ? Colors.White : Colors.Black;
	const downTarget = dark ? Colors.Black : Colors.Black;
	out.surfaceHover = surface.lerp(hoverTarget, dark ? 0.08 : 0.05).toHex();
	out.surfaceDown = surface.lerp(downTarget, dark ? 0.16 : 0.12).toHex();
	out.tabInactiveHover = tabIn.lerp(hoverTarget, dark ? 0.09 : 0.06).toHex();
	out.thumbHover = thumb.lerp(hoverTarget, dark ? 0.15 : 0.14).toHex();
	out.textDim = text.lerp(panel, 0.32).toHex();
	out.textDisabled = text.lerp(panel, 0.62).toHex();
	out.accentText = (relativeLuminance(accent) > 0.38 ? new Color(18, 20, 26) : new Color(255, 255, 255)).toHex();
	return out;
}

/** Linear-RGB color-vision deficiency simulation matrices (Viénot 1999 / Machado 2009). */
const CVD_MATRICES = {
	protanopia: [
		0.152286, 1.052583, -0.204868,
		0.114503, 0.786281,  0.099216,
		-0.003882, -0.048116, 1.051998,
	],
	deuteranopia: [
		0.367322, 0.860646, -0.227968,
		0.280085, 0.672501,  0.047413,
		-0.011820, 0.042940,  0.968881,
	],
	tritanopia: [
		1.255528, -0.076749, -0.178779,
		-0.078411, 0.930809,  0.147602,
		0.004733,  0.691367,  0.303900,
	],
	achromatopsia: [
		0.2126, 0.7152, 0.0722,
		0.2126, 0.7152, 0.0722,
		0.2126, 0.7152, 0.0722,
	],
};

/** Simulates a color-vision deficiency across a palette without mutating the source. */
export function simulateColorBlindness(palette, mode = 'none') {
	const m = CVD_MATRICES[mode];
	if (!m) return { ...palette };
	const out = {};
	for (const [k, raw] of Object.entries(palette ?? {})) {
		const c = Color.from(raw);
		const rl = srgbToLin(c.r / 255), gl = srgbToLin(c.g / 255), bl = srgbToLin(c.b / 255);
		const nr = linToSrgb(m[0] * rl + m[1] * gl + m[2] * bl);
		const ng = linToSrgb(m[3] * rl + m[4] * gl + m[5] * bl);
		const nb = linToSrgb(m[6] * rl + m[7] * gl + m[8] * bl);
		const res = new Color(Math.round(nr * 255), Math.round(ng * 255), Math.round(nb * 255), c.a);
		out[k] = res.toHex(res.a < 255);
	}
	return out;
}
