import * as G from '../src/index.js';

const { Color, Colors, Pos } = G;

/** Optional global color filter (used by Theme Studio for color-blindness simulation). */
let iconColorFilter = null;

/**
 * Sets an optional color transform applied to multi-color vector icons (e.g. vision deficiency simulation).
 * @param {((c: G.Color) => G.Color) | null} fn
 */
export function setIconColorFilter(fn) {
	iconColorFilter = typeof fn === 'function' ? fn : null;
}

const c = hex => Color.from(hex);

const LIGHT_ICON_PALETTE = Object.freeze({
	blue: c('#2563eb'),
	blueHi: c('#38bdf8'),
	blueDark: c('#1d4ed8'),
	blueSoft: c('#bfdbfe'),
	cyan: c('#0891b2'),
	cyanHi: c('#22d3ee'),
	teal: c('#0d9488'),
	tealDark: c('#0f766e'),
	green: c('#16a34a'),
	greenHi: c('#4ade80'),
	greenDark: c('#15803d'),
	amber: c('#f59e0b'),
	amberHi: c('#fde047'),
	amberDark: c('#b45309'),
	amberSoft: c('#fde68a'),
	orange: c('#ea580c'),
	orangeDark: c('#c2410c'),
	red: c('#dc2626'),
	redHi: c('#f87171'),
	redDark: c('#991b1b'),
	purple: c('#7c3aed'),
	purpleHi: c('#a78bfa'),
	purpleDark: c('#5b21b6'),
	magenta: c('#db2777'),
	slate: c('#475569'),
	slateHi: c('#94a3b8'),
	slateDark: c('#1e293b'),
	slateSoft: c('#dbe4f0'),
	paper: c('#ffffff'),
	paperShade: c('#e2e8f0'),
	cream: c('#fef3c7'),
	wood: c('#b45309'),
	white: c('#ffffff'),
	ink: c('#0f172a'),
});

const DARK_ICON_PALETTE = Object.freeze({
	blue: c('#60a5fa'),
	blueHi: c('#93c5fd'),
	blueDark: c('#2563eb'),
	blueSoft: c('#1e3a5f'),
	cyan: c('#22d3ee'),
	cyanHi: c('#67e8f9'),
	teal: c('#2dd4bf'),
	tealDark: c('#0d9488'),
	green: c('#34d399'),
	greenHi: c('#6ee7b7'),
	greenDark: c('#059669'),
	amber: c('#fbbf24'),
	amberHi: c('#fef08a'),
	amberDark: c('#d97706'),
	amberSoft: c('#5c340a'),
	orange: c('#fb923c'),
	orangeDark: c('#ea580c'),
	red: c('#f87171'),
	redHi: c('#fca5a5'),
	redDark: c('#dc2626'),
	purple: c('#a78bfa'),
	purpleHi: c('#c4b5fd'),
	purpleDark: c('#7c3aed'),
	magenta: c('#f472b6'),
	slate: c('#94a3b8'),
	slateHi: c('#cbd5e1'),
	slateDark: c('#1e293b'),
	slateSoft: c('#334155'),
	paper: c('#f8fafc'),
	paperShade: c('#cbd5e1'),
	cream: c('#fde68a'),
	wood: c('#d97706'),
	white: c('#ffffff'),
	ink: c('#0f172a'),
});

const luma = col => (0.2126 * col.r + 0.7152 * col.g + 0.0722 * col.b) / 255;

const mixColor = (a, b, t) => new Color(
	Math.round(a.r + (b.r - a.r) * t),
	Math.round(a.g + (b.g - a.g) * t),
	Math.round(a.b + (b.b - a.b) * t),
	Math.round(a.a + (b.a - a.a) * t),
);

const toGray = col => {
	const g = Math.round(0.2126 * col.r + 0.7152 * col.g + 0.0722 * col.b);
	return new Color(g, g, g, col.a);
};

function isGraySkin(skin) {
	if (!skin) return false;
	if (skin.constructor?.name === 'GraySkin') return true;
	const a = skin.palette?.accent ?? skin.colors?.accent;
	const e = skin.palette?.danger ?? skin.colors?.console?.error;
	return !!(a && e && a.r === a.g && a.g === a.b && e.r === e.g && e.g === e.b);
}

function isDarkSurface(skin, fallbackColor) {
	const bg = skin?.palette?.surface ?? skin?.palette?.panel ?? skin?.colors?.surface;
	if (bg) return luma(Color.from(bg)) < 0.45;
	if (fallbackColor) return luma(fallbackColor) > 0.58;
	return false;
}

/**
 * Resolves a themed multi-color icon palette for the active skin and button state.
 * @param {any} skin
 * @param {G.Color | null} fallbackColor
 * @param {{ disabled?: boolean, hovered?: boolean, armed?: boolean }} [opts]
 */
function resolveIconColors(skin, fallbackColor, opts = {}) {
	const dark = isDarkSurface(skin, fallbackColor);
	const base = dark ? DARK_ICON_PALETTE : LIGHT_ICON_PALETTE;
	const disabled = !!opts.disabled;
	const hovered = !!opts.hovered && !disabled;
	const armed = !!opts.armed && !disabled;
	const gray = isGraySkin(skin);
	const disabledTint = skin?.colors?.button?.disabled ?? fallbackColor ?? new Color(130, 130, 130);

	/** @param {keyof typeof LIGHT_ICON_PALETTE} key @param {number} [alphaMul] */
	return (key, alphaMul = 1) => {
		let col = base[key] ?? fallbackColor ?? base.blue;
		if (disabled) {
			const g = toGray(col);
			col = mixColor(g, disabledTint, 0.55);
			col = col.withAlpha(Math.round(col.a * 0.65 * alphaMul));
			return col;
		}
		if (hovered) {
			col = mixColor(col, dark ? Colors.White : base.ink, dark ? 0.14 : 0.06);
		} else if (armed) {
			col = mixColor(col, dark ? base.ink : base.ink, 0.12);
		}
		if (gray) col = toGray(col);
		else if (iconColorFilter) col = iconColorFilter(col);
		if (alphaMul < 1) col = col.withAlpha(Math.round(col.a * alphaMul));
		return col;
	};
}

/**
 * Draws a crisp, pixel-snapped multi-color vector icon using GWEN's OpenSlug shape primitives.
 * All coordinates are normalized in [0..1] inside `[x, y, size, size]`.
 * @param {G.Renderer} r
 * @param {string} name
 * @param {number} x
 * @param {number} y
 * @param {number} size
 * @param {G.Color | null} [color]
 * @param {{ skin?: any, disabled?: boolean, hovered?: boolean, armed?: boolean }} [opts]
 */
export function drawVectorIcon(r, name, x, y, size, color = null, opts = {}) {
	const s = Math.max(10, Math.round(size));
	const ix = Math.round(x), iy = Math.round(y);
	const px = u => ix + u * s;
	const py = v => iy + v * s;
	const w = Math.max(1.2, s * 0.105);
	const sw = Math.max(1.0, s * 0.08);
	const K = resolveIconColors(opts?.skin ?? null, color, opts);

	const ln = (x0, y0, x1, y1, col, lw = w) => r.drawLine(px(x0), py(y0), px(x1), py(y1), lw, col);
	const pl = (pts, col, lw = w) => {
		const out = [];
		for (let i = 0; i < pts.length; i += 2) out.push(px(pts[i]), py(pts[i + 1]));
		r.drawPolyline(out, lw, col);
	};
	const poly = (pts, fill, border = null, bw = sw, fillBottom = null) => {
		const out = [];
		for (let i = 0; i < pts.length; i += 2) out.push(px(pts[i]), py(pts[i + 1]));
		r.drawPolygon(out, fill, border, bw, fillBottom);
	};

	switch (name) {
		case 'undo': {
			// Sky-blue return curve with cobalt arrowhead & soft cyan tail glint
			r.drawArc(px(0.55), py(0.60), s * 0.27, -Math.PI * 0.88, Math.PI * 0.30, w * 1.15, K('blue'));
			poly([0.14, 0.42, 0.37, 0.22, 0.39, 0.54], K('blueHi'), K('blueDark'), Math.max(0.85, sw * 0.8));
			r.drawCircle(px(0.77), py(0.75), Math.max(1.0, s * 0.06), K('cyan'));
			break;
		}
		case 'redo': {
			// Emerald-teal forward curve with mint arrowhead & cyan origin glint
			r.drawArc(px(0.45), py(0.60), s * 0.27, Math.PI * 0.70, Math.PI * 1.88, w * 1.15, K('teal'));
			poly([0.86, 0.42, 0.63, 0.22, 0.61, 0.54], K('greenHi'), K('tealDark'), Math.max(0.85, sw * 0.8));
			r.drawCircle(px(0.23), py(0.75), Math.max(1.0, s * 0.06), K('blueHi'));
			break;
		}
		case 'export':
		case 'download': {
			// Slate-blue tray + vivid emerald download arrow cleanly above it
			r.drawRoundedRect(px(0.14), py(0.68), s * 0.72, s * 0.20, 1.8, K('blueSoft'), K('slate'), sw);
			ln(0.50, 0.13, 0.50, 0.46, K('green'), w * 1.25);
			poly([0.27, 0.39, 0.73, 0.39, 0.50, 0.64], K('green'), K('greenDark'), Math.max(0.8, sw * 0.75));
			break;
		}
		case 'import':
		case 'upload': {
			// Slate-blue tray + vivid sky/cobalt upload arrow cleanly above it
			r.drawRoundedRect(px(0.14), py(0.68), s * 0.72, s * 0.20, 1.8, K('blueSoft'), K('slate'), sw);
			ln(0.50, 0.62, 0.50, 0.31, K('blue'), w * 1.25);
			poly([0.27, 0.38, 0.73, 0.38, 0.50, 0.12], K('blueHi'), K('blueDark'), Math.max(0.8, sw * 0.75));
			break;
		}
		case 'save': {
			// Classic multi-color floppy disk: cobalt body, metallic top shutter, cream paper label with red/amber ruled lines
			r.drawRoundedRect(px(0.14), py(0.12), s * 0.72, s * 0.76, 2, K('blue'), K('blueDark'), sw, K('blueDark'));
			r.drawRoundedRect(px(0.28), py(0.14), s * 0.40, s * 0.24, 1, K('paperShade'), K('slate'), Math.max(0.75, sw * 0.7));
			r.setDrawColor(K('slateDark'));
			r.drawFilledRect(Math.round(px(0.52)), Math.round(py(0.18)), Math.max(1, Math.round(s * 0.09)), Math.max(2, Math.round(s * 0.15)));
			r.drawRoundedRect(px(0.24), py(0.50), s * 0.52, s * 0.36, 1.2, K('paper'), K('slate', 0.45), Math.max(0.7, sw * 0.65));
			ln(0.32, 0.62, 0.68, 0.62, K('red'), Math.max(1.0, s * 0.075));
			ln(0.32, 0.74, 0.60, 0.74, K('amber'), Math.max(1.0, s * 0.075));
			break;
		}
		case 'copy': {
			// Back sky-blue sheet + front white sheet with colorful text lines
			r.drawRoundedRect(px(0.14), py(0.12), s * 0.52, s * 0.60, 1.8, K('blueSoft'), K('blue'), sw);
			r.drawRoundedRect(px(0.34), py(0.28), s * 0.52, s * 0.60, 1.8, K('paper'), K('purple'), sw);
			ln(0.44, 0.46, 0.75, 0.46, K('teal'), Math.max(1.0, s * 0.075));
			ln(0.44, 0.60, 0.75, 0.60, K('blue'), Math.max(1.0, s * 0.075));
			ln(0.44, 0.74, 0.65, 0.74, K('amber'), Math.max(1.0, s * 0.075));
			break;
		}
		case 'sun': {
			// Golden sun rays + warm amber-yellow glowing core
			for (let i = 0; i < 8; i++) {
				const a = (i * Math.PI) / 4;
				const rayCol = (i & 1) ? K('amber') : K('orange');
				ln(0.5 + Math.cos(a) * 0.29, 0.5 + Math.sin(a) * 0.29, 0.5 + Math.cos(a) * 0.44, 0.5 + Math.sin(a) * 0.44, rayCol, Math.max(1.15, w * 0.92));
			}
			r.drawCircle(px(0.5), py(0.5), s * 0.21, K('amberHi'), K('orange'), sw);
			r.drawCircle(px(0.45), py(0.45), s * 0.07, K('white', 0.85));
			break;
		}
		case 'moon': {
			// Deep indigo night-sky medallion, tapered golden crescent moon polygon, and twin sparkling stars
			r.drawCircle(px(0.50), py(0.50), s * 0.42, K('slateDark'), K('purple'), sw);
			// True tapered crescent: outer circle arc (center 0.48,0.51, r=0.29) + inner cutout arc (center 0.60,0.44, r=0.23)
			const crescent = [];
			for (let i = 0; i <= 10; i++) {
				const a = 0.68 + ((Math.PI * 1.44 - 0.68) * i) / 10;
				crescent.push(0.49 + Math.cos(a) * 0.29, 0.52 + Math.sin(a) * 0.29);
			}
			for (let i = 0; i <= 8; i++) {
				const a = Math.PI * 1.28 - ((Math.PI * 1.28 - 0.58) * i) / 8;
				crescent.push(0.61 + Math.cos(a) * 0.22, 0.44 + Math.sin(a) * 0.22);
			}
			poly(crescent, K('amberHi'), K('amber'), Math.max(0.6, sw * 0.55), K('amber'));
			r.drawCircle(px(0.68), py(0.32), Math.max(1.15, s * 0.068), K('cyanHi'));
			r.drawCircle(px(0.75), py(0.51), Math.max(0.95, s * 0.048), K('white'));
			break;
		}
		case 'dice':
		case 'randomize': {
			// Ivory die with violet border and jewel-colored pips (crimson center, blue/teal/purple corners)
			r.drawRoundedRect(px(0.14), py(0.14), s * 0.72, s * 0.72, 2.5, K('paper'), K('purple'), sw, K('paperShade'));
			const pipR = Math.max(1.15, s * 0.072);
			r.drawCircle(px(0.33), py(0.33), pipR, K('blue'));
			r.drawCircle(px(0.67), py(0.33), pipR, K('teal'));
			r.drawCircle(px(0.50), py(0.50), pipR * 1.15, K('red'));
			r.drawCircle(px(0.33), py(0.67), pipR, K('amberDark'));
			r.drawCircle(px(0.67), py(0.67), pipR, K('purple'));
			break;
		}
		case 'shield':
		case 'contrast': {
			// High-contrast split badge (deep indigo left, bright amber-cream right) inside emerald-teal ring
			r.drawCircle(px(0.50), py(0.50), s * 0.38, K('cream'), K('teal'), w * 1.05);
			// Dark left semicircle (approximated smoothly via polygon)
			const semi = [];
			for (let i = 0; i <= 10; i++) {
				const a = Math.PI * 0.5 + (Math.PI * i) / 10;
				semi.push(0.50 + Math.cos(a) * 0.30, 0.50 + Math.sin(a) * 0.30);
			}
			poly(semi, K('slateDark'), null, 0);
			r.drawCircle(px(0.50), py(0.50), s * 0.38, null, K('teal'), w * 1.05);
			ln(0.50, 0.16, 0.50, 0.84, K('teal'), Math.max(0.95, sw * 0.85));
			break;
		}
		case 'eyedropper': {
			// Magenta bulb, gold collar, cyan-glass barrel, and coral-red paint droplet at tip
			poly([0.23, 0.70, 0.55, 0.38, 0.62, 0.45, 0.30, 0.77], K('cyanHi'), K('blue'), Math.max(0.85, sw * 0.8));
			ln(0.51, 0.27, 0.73, 0.49, K('amber'), w * 1.25);
			r.drawCircle(px(0.73), py(0.27), s * 0.135, K('magenta'), K('purpleDark'), Math.max(0.85, sw * 0.75));
			r.drawCircle(px(0.20), py(0.81), Math.max(1.4, s * 0.09), K('red'), K('orangeDark'), Math.max(0.7, sw * 0.6));
			break;
		}
		case 'compare': {
			// Split-screen comparison: cool blue left panel, warm amber right panel, indigo divider
			r.drawRoundedRect(px(0.12), py(0.18), s * 0.76, s * 0.64, 2, K('blueSoft'), K('slate'), sw);
			r.drawRoundedRect(px(0.50), py(0.20), s * 0.36, s * 0.60, 1.5, K('amberSoft'), null, 0);
			r.drawRoundedRect(px(0.12), py(0.18), s * 0.76, s * 0.64, 2, null, K('slate'), sw);
			ln(0.50, 0.12, 0.50, 0.88, K('purple'), w * 1.15);
			r.drawCircle(px(0.31), py(0.50), Math.max(1.2, s * 0.08), K('blue'));
			r.drawCircle(px(0.69), py(0.50), Math.max(1.2, s * 0.08), K('orange'));
			break;
		}
		case 'eye': {
			// White almond sclera, vivid cyan-blue iris, dark pupil, white specular glint
			poly([0.10, 0.50, 0.30, 0.28, 0.50, 0.23, 0.70, 0.28, 0.90, 0.50, 0.70, 0.72, 0.50, 0.77, 0.30, 0.72], K('paper'), K('slate'), sw);
			r.drawCircle(px(0.50), py(0.50), s * 0.20, K('cyan'), K('blueDark'), Math.max(0.85, sw * 0.75));
			r.drawCircle(px(0.50), py(0.50), s * 0.095, K('ink'));
			r.drawCircle(px(0.45), py(0.44), Math.max(0.95, s * 0.048), K('white'));
			break;
		}
		case 'palette': {
			// Warm cream-wood artist palette with 4 rainbow paint dabs (red, amber, green, blue)
			r.drawCircle(px(0.50), py(0.50), s * 0.40, K('cream'), K('wood'), sw);
			const dotR = Math.max(1.3, s * 0.088);
			r.drawCircle(px(0.34), py(0.38), dotR, K('red'));
			r.drawCircle(px(0.55), py(0.30), dotR, K('amber'));
			r.drawCircle(px(0.70), py(0.46), dotR, K('green'));
			r.drawCircle(px(0.58), py(0.68), dotR, K('blue'));
			r.drawCircle(px(0.33), py(0.64), Math.max(1.2, s * 0.075), K('purple'));
			break;
		}
		case 'sliders': {
			// RGB colored equalizer tracks with matching jewel knobs
			const rows = [
				[0.24, 0.34, 'red', 'redDark'],
				[0.50, 0.68, 'green', 'greenDark'],
				[0.76, 0.46, 'blue', 'blueDark'],
			];
			for (const [ry, kx, col, dark] of rows) {
				ln(0.14, ry, 0.86, ry, K('slateHi'), Math.max(1.1, w * 0.85));
				ln(0.14, ry, kx, ry, K(col), Math.max(1.25, w));
				r.drawCircle(px(kx), py(ry), Math.max(1.7, s * 0.105), K(col), K(dark), Math.max(0.75, sw * 0.65));
			}
			break;
		}
		case 'command': {
			// Dark terminal badge with vivid emerald prompt chevron & golden cursor bar
			r.drawRoundedRect(px(0.10), py(0.16), s * 0.80, s * 0.68, 2.2, K('slateDark'), K('blue'), sw);
			pl([0.23, 0.35, 0.42, 0.50, 0.23, 0.65], K('greenHi'), Math.max(1.25, w * 1.05));
			ln(0.50, 0.64, 0.76, 0.64, K('amberHi'), Math.max(1.25, w * 1.05));
			break;
		}
		case 'inspector': {
			// Violet reticle ring, cyan crosshairs, bright orange center target
			r.drawCircle(px(0.50), py(0.50), s * 0.27, K('purple', 0.18), K('purple'), w);
			ln(0.50, 0.10, 0.50, 0.30, K('cyan'), w);
			ln(0.50, 0.70, 0.50, 0.90, K('cyan'), w);
			ln(0.10, 0.50, 0.30, 0.50, K('cyan'), w);
			ln(0.70, 0.50, 0.90, 0.50, K('cyan'), w);
			r.drawCircle(px(0.50), py(0.50), Math.max(1.4, s * 0.10), K('orange'));
			break;
		}
		case 'window': {
			// Crisp window frame with cobalt titlebar and traffic-light dots (red, amber, green)
			r.drawRoundedRect(px(0.10), py(0.14), s * 0.80, s * 0.72, 2, K('paper'), K('slate'), sw);
			r.drawRoundedRect(px(0.12), py(0.16), s * 0.76, s * 0.24, 1.2, K('blue'), null, 0);
			r.drawRoundedRect(px(0.10), py(0.14), s * 0.80, s * 0.72, 2, null, K('slate'), sw);
			const tr = Math.max(0.95, s * 0.055);
			r.drawCircle(px(0.25), py(0.28), tr, K('redHi'));
			r.drawCircle(px(0.39), py(0.28), tr, K('amberHi'));
			r.drawCircle(px(0.53), py(0.28), tr, K('greenHi'));
			ln(0.22, 0.56, 0.72, 0.56, K('slateHi'), Math.max(1.0, s * 0.075));
			ln(0.22, 0.70, 0.56, 0.70, K('blueHi'), Math.max(1.0, s * 0.075));
			break;
		}
		case 'plus': {
			// Emerald badge with crisp white plus
			r.drawCircle(px(0.50), py(0.50), s * 0.40, K('green'), K('greenDark'), sw);
			ln(0.50, 0.26, 0.50, 0.74, K('white'), w * 1.15);
			ln(0.26, 0.50, 0.74, 0.50, K('white'), w * 1.15);
			break;
		}
		case 'trash': {
			// Coral-red lid & handle over silver-slate bin with crisp ribs
			poly([0.26, 0.30, 0.74, 0.30, 0.68, 0.86, 0.32, 0.86], K('slateSoft'), K('slate'), sw);
			ln(0.18, 0.27, 0.82, 0.27, K('red'), w * 1.2);
			ln(0.37, 0.16, 0.63, 0.16, K('redDark'), w * 1.15);
			ln(0.43, 0.42, 0.44, 0.74, K('slate'), Math.max(0.95, sw * 0.85));
			ln(0.57, 0.42, 0.56, 0.74, K('slate'), Math.max(0.95, sw * 0.85));
			break;
		}
		case 'reset': {
			// Vibrant amber-orange rewind arc with counter-clockwise arrowhead & teal center pivot
			r.drawArc(px(0.52), py(0.52), s * 0.30, -Math.PI * 0.72, Math.PI * 0.85, w * 1.15, K('orange'));
			poly([0.16, 0.44, 0.23, 0.16, 0.42, 0.35], K('amber'), K('orangeDark'), Math.max(0.8, sw * 0.75));
			r.drawCircle(px(0.52), py(0.52), Math.max(1.2, s * 0.075), K('teal'));
			break;
		}
		case 'sparkles': {
			// Primary golden 4-point star + cyan secondary sparkle + magenta twinkle dot
			poly([0.42, 0.12, 0.50, 0.40, 0.74, 0.48, 0.50, 0.56, 0.42, 0.86, 0.34, 0.56, 0.10, 0.48, 0.34, 0.40], K('amberHi'), K('orange'), Math.max(0.8, sw * 0.75));
			ln(0.76, 0.14, 0.76, 0.38, K('cyan'), Math.max(1.1, w * 0.9));
			ln(0.64, 0.26, 0.88, 0.26, K('cyan'), Math.max(1.1, w * 0.9));
			r.drawCircle(px(0.76), py(0.74), Math.max(1.2, s * 0.075), K('magenta'));
			break;
		}
		case 'check': {
			// Filled emerald circle badge with bold crisp white checkmark
			r.drawCircle(px(0.50), py(0.50), s * 0.41, K('green'), K('greenDark'), sw);
			pl([0.27, 0.52, 0.44, 0.69, 0.74, 0.34], K('white'), w * 1.25);
			break;
		}
		case 'warn': {
			// Filled golden-amber triangle with dark orange outline and dark charcoal exclamation mark
			poly([0.50, 0.12, 0.89, 0.84, 0.11, 0.84], K('amber'), K('orangeDark'), sw, K('amberHi'));
			ln(0.50, 0.37, 0.50, 0.59, K('ink'), w * 1.1);
			r.drawCircle(px(0.50), py(0.72), Math.max(1.1, s * 0.068), K('ink'));
			break;
		}
		case 'cross': {
			// Filled crimson circle badge with bold crisp white X
			r.drawCircle(px(0.50), py(0.50), s * 0.41, K('red'), K('redDark'), sw);
			ln(0.32, 0.32, 0.68, 0.68, K('white'), w * 1.2);
			ln(0.68, 0.32, 0.32, 0.68, K('white'), w * 1.2);
			break;
		}
		case 'bookmark': {
			// Warm coral-red & gold ribbon bookmark with bright star glint
			poly([0.24, 0.12, 0.76, 0.12, 0.76, 0.88, 0.50, 0.67, 0.24, 0.88], K('amber'), K('orangeDark'), sw, K('orange'));
			r.drawCircle(px(0.50), py(0.36), Math.max(1.3, s * 0.095), K('amberHi'));
			break;
		}
		default: {
			r.drawCircle(px(0.50), py(0.50), s * 0.34, K('blue'), K('blueDark'), sw);
			r.drawCircle(px(0.50), py(0.50), s * 0.11, K('white'));
			break;
		}
	}
}

/**
 * Button with a crisp multi-color OpenSlug vector icon (and optional label).
 * Adapts contrast for light, dark, grayscale, and disabled states automatically.
 */
export class IconButton extends G.Button {
	constructor(parent, iconName, label = '') {
		super(parent);
		this.iconName = iconName;
		this.iconSize = 14;
		this.text = label;
		this.alignment = label ? (Pos.Left | Pos.CenterV) : Pos.Center;
		this.textPadding = label ? [22, 0, 6, 0] : [0, 0, 0, 0];
		this.setSize(label ? Math.max(60, label.length * 7 + 30) : 26, 22);
	}

	render(skin) {
		super.render(skin);
		const r = skin.renderer;
		const k = skin.colors.button;
		const col = this.disabled ? k.disabled
			: this._toggleState ? (skin.palette?.accent ?? skin.colors.accent ?? k.down)
			: this.isArmed ? k.down
			: this.isHovered ? k.hover : k.normal;
		const sz = this.iconSize;
		const ix = this.text ? 5 : Math.trunc((this._w - sz) / 2);
		const iy = Math.trunc((this._h - sz) / 2);
		drawVectorIcon(r, this.iconName, ix, iy, sz, col, {
			skin,
			disabled: this.disabled,
			hovered: this.isHovered,
			armed: this.isArmed,
		});
	}
}

/**
 * Visual mini-UI thumbnail card for the Preset Gallery.
 * Draws a miniature window (titleBar, panel, accent pill, text bars, status dots, palette strip)
 * in the preset's actual colors so users can browse themes visually.
 */
export class ThemePresetCard extends G.Base {
	constructor(parent, key, theme, isCustom = false) {
		super(parent);
		this.presetKey = key;
		this.theme = theme;
		this.isCustom = isCustom;
		this.active = false;
		this.onPick = new G.Event();
		this.mouseInputEnabled = true;
		this.setSize(128, 76);
		this.tooltipText = `${theme.name}${isCustom ? ' (Saved Custom Preset)' : ''}`;
	}

	onMouseClickLeft(_x, _y, down) {
		if (down) this.onPick.call(this, { key: this.presetKey, theme: this.theme, isCustom: this.isCustom });
	}

	render(skin) {
		const r = skin.renderer, P = skin.palette, tp = this.theme.palette ?? {};
		const w = this._w, h = this._h;
		const rad = Math.min(skin.metrics?.radius ?? 5, 6);
		const bg = Color.from(tp.panel ?? '#232529');
		const tb = Color.from(tp.titleBar ?? tp.panelAlt ?? '#2b2d32');
		const surf = Color.from(tp.surface ?? '#2f3237');
		const inp = Color.from(tp.input ?? '#1b1c1f');
		const txt = Color.from(tp.text ?? '#e4e6ea');
		const dim = Color.from(tp.textDim ?? '#9a9fa8');
		const acc = Color.from(tp.accent ?? '#4d8dff');
		const bdr = this.active ? (P?.accent ?? skin.colors.accent ?? acc) : this.isHovered ? (P?.borderStrong ?? P?.border ?? skin.colors.border) : Color.from(tp.border ?? '#3d4047');

		// Outer card body
		r.drawRoundedRect(0, 0, w, h, rad, bg, bdr, this.active ? 2 : 1);
		// Mini title bar
		r.drawRoundedRect(2, 2, w - 4, 15, Math.max(1, rad - 1), tb, null, 0);
		// Traffic dots (danger, warning, success)
		r.drawCircle(9, 9.5, 2.3, Color.from(tp.danger ?? '#e5484d'));
		r.drawCircle(16, 9.5, 2.3, Color.from(tp.warning ?? '#e8a317'));
		r.drawCircle(23, 9.5, 2.3, Color.from(tp.success ?? '#30a46c'));

		// Mini UI mock elements inside card
		r.drawRoundedRect(6, 21, w - 12, 11, 2, inp, Color.from(tp.border ?? '#444'), 1);
		r.drawRoundedRect(9, 25, 34, 3, 1, dim);
		r.drawRoundedRect(6, 36, 46, 11, 2, acc);
		r.drawRoundedRect(56, 36, 38, 11, 2, surf, Color.from(tp.border ?? '#444'), 1);
		r.drawRoundedRect(98, 36, Math.max(12, w - 104), 11, 2, surf, Color.from(tp.border ?? '#444'), 1);

		// Footer label band
		const font = skin.defaultFont;
		const ty = h - 18;
		r.setDrawColor(txt);
		r.pushClip();
		r.clipTo(6, ty - 1, w - 12, 16);
		r.renderText(font, 6, ty, this.theme.name || this.presetKey);
		r.popClip();
	}
}
