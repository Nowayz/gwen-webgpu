/**
 * Value types shared by the whole library.
 *
 * Everything here is a plain, allocation-light value object. Colours are
 * treated as immutable so that constants can be shared freely.
 */

/** Docking / alignment bit flags (Gwen::Pos). */
export const Pos = Object.freeze({
	None: 0,
	Left: 1 << 1,
	Right: 1 << 2,
	Top: 1 << 3,
	Bottom: 1 << 4,
	CenterV: 1 << 5,
	CenterH: 1 << 6,
	Fill: 1 << 7,
	Center: (1 << 5) | (1 << 6),
});

/** Keys understood by Canvas.inputKey (Gwen::Key, extended with paging, Insert and F-keys). */
export const Key = Object.freeze({
	Invalid: 0, Return: 1, Backspace: 2, Delete: 3, Left: 4, Right: 5, Shift: 6, Tab: 7,
	Space: 8, Home: 9, End: 10, Control: 11, Up: 12, Down: 13, Escape: 14, Alt: 15,
	PageUp: 16, PageDown: 17, Insert: 18,
	F1: 19, F2: 20, F3: 21, F4: 22, F5: 23, F6: 24, F7: 25, F8: 26, F9: 27, F10: 28, F11: 29, F12: 30,
	Count: 31,
});

const MODIFIERS = ['CTRL', 'ALT', 'SHIFT'];
const KEY_ALIASES = {
	CONTROL: 'CTRL', CMD: 'CTRL', COMMAND: 'CTRL', META: 'CTRL', OPTION: 'ALT', ESC: 'ESCAPE', DEL: 'DELETE',
	RETURN: 'ENTER', INS: 'INSERT', PGUP: 'PAGEUP', PGDN: 'PAGEDOWN', SPACEBAR: 'SPACE',
	ARROWUP: 'UP', ARROWDOWN: 'DOWN', ARROWLEFT: 'LEFT', ARROWRIGHT: 'RIGHT',
};

/**
 * Normalises an accelerator such as "Shift + Ctrl + s" to its canonical form
 * "CTRL+SHIFT+S": modifiers in the order CTRL, ALT, SHIFT, then one key name
 * (a character, or ENTER, ESCAPE, DELETE, F1–F12, PAGEUP, …).
 */
export function acceleratorKey(text) {
	const tokens = String(text).split(/\s*\+\s*/);
	// "Ctrl++" splits into a trailing empty token: that key is "+".
	if (tokens.length > 1 && tokens.at(-1) === '' && tokens.at(-2) === '') tokens.splice(-2, 2, '+');
	const mods = new Set();
	let key = '';
	for (const raw of tokens) {
		const t = raw.trim().toUpperCase();
		if (!t && raw !== ' ') continue;
		const name = KEY_ALIASES[t] ?? (raw === ' ' ? 'SPACE' : t);
		if (MODIFIERS.includes(name)) mods.add(name); else key = name;
	}
	return [...MODIFIERS.filter(m => mods.has(m)), key].join('+');
}

/** Mouse cursors (Gwen::CursorType). */
export const CursorType = Object.freeze({
	Normal: 0, Beam: 1, SizeNS: 2, SizeWE: 3, SizeNWSE: 4, SizeNESW: 5, SizeAll: 6, No: 7, Wait: 8, Finger: 9,
});

/** Symbols a skin can be asked to draw (Gwen::Skin::Symbol). */
export const SkinSymbol = Object.freeze({ None: 0, ArrowRight: 1, Check: 2, Dot: 3 });

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

/** Moves `current` towards `target` by at most `delta` (Gwen::Approach). */
export const approach = (current, target, delta) =>
	current < target ? Math.min(current + delta, target) : current > target ? Math.max(current - delta, target) : target;

export class Point {
	constructor(x = 0, y = 0) { this.x = x; this.y = y; }
	clone() { return new Point(this.x, this.y); }
	set(x, y) { this.x = x; this.y = y; return this; }
	equals(o) { return this.x === o.x && this.y === o.y; }
}

export class Rect {
	constructor(x = 0, y = 0, w = 0, h = 0) { this.x = x; this.y = y; this.w = w; this.h = h; }
	clone() { return new Rect(this.x, this.y, this.w, this.h); }
	set(x, y, w, h) { this.x = x; this.y = y; this.w = w; this.h = h; return this; }
	get right() { return this.x + this.w; }
	get bottom() { return this.y + this.h; }
	equals(o) { return this.x === o.x && this.y === o.y && this.w === o.w && this.h === o.h; }
	contains(x, y) { return x >= this.x && y >= this.y && x < this.x + this.w && y < this.y + this.h; }
	/** Component-wise sum, as Gwen::Rect::operator+ does. */
	plus(o) { return new Rect(this.x + o.x, this.y + o.y, this.w + o.w, this.h + o.h); }
	/** Keeps this rect inside `outer` without resizing it (Utility::ClampRectToRect). */
	clampInside(outer, resize = false) {
		if (this.x < outer.x) this.x = outer.x;
		if (this.y < outer.y) this.y = outer.y;
		if (this.x + this.w > outer.x + outer.w) {
			if (resize) this.w = outer.w; else this.x = outer.x + outer.w - this.w;
		}
		if (this.y + this.h > outer.y + outer.h) {
			if (resize) this.h = outer.h; else this.y = outer.y + outer.h - this.h;
		}
		return this;
	}
}

/**
 * What margin and padding setters accept: a Margin, [left, top, right, bottom],
 * or one number for all four edges.
 * @typedef {Margin | number[] | number} MarginLike
 */

/** Four edge distances. Used for both margins and paddings. */
export class Margin {
	constructor(left = 0, top = 0, right = 0, bottom = 0) {
		this.left = left; this.top = top; this.right = right; this.bottom = bottom;
	}
	clone() { return new Margin(this.left, this.top, this.right, this.bottom); }
	equals(o) { return this.left === o.left && this.top === o.top && this.right === o.right && this.bottom === o.bottom; }
	scaled(f) { return new Margin(this.left * f, this.top * f, this.right * f, this.bottom * f); }
	static all(v) { return new Margin(v, v, v, v); }
}
export { Margin as Padding };

const byte = v => (v < 0 ? 0 : v > 255 ? 255 : v | 0);

/** sRGB levels as linear light. */
const TO_LINEAR = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
/** Linear light back to sRGB levels, in 65,536 steps: fine enough to give back every level it is given. */
let toLevel = null;

/**
 * The gray level (0 to 255) that stands for an sRGB colour.
 *
 * It starts from the gray that is as bright as the colour. The channels are weighed in linear
 * light, as the eye adds them up, not as they are stored: a saturated blue comes out darker and
 * a yellow lighter than averaging the numbers would make them, and a shaded gradient keeps the
 * steps it had.
 *
 * `emphasis` then darkens it by how saturated the colour was (0 leaves it as bright as it was).
 * A design that marks things with colour (white text on a blue selection, a yellow highlight
 * on a white list) loses the mark when the colour goes, because the blue and the yellow are no
 * darker than what is around them; with emphasis, what was coloured stays apart, as a darker
 * gray. Only what was coloured: below 8% saturation nothing is darkened at all, and the full
 * amount is reached at 30%, so the faint tints of shading, bevels and inset shadows come out
 * at exactly their own brightness.
 */
export function grayLevel(r, g, b, emphasis = 0) {
	if (r === g && g === b) return r;
	if (!toLevel) {
		toLevel = new Uint8Array(65536);
		for (let i = 0; i < 65536; i++) { const y = i / 65535; toLevel[i] = Math.round((y <= 0.0031308 ? y * 12.92 : 1.055 * y ** (1 / 2.4) - 0.055) * 255); }
	}
	const level = toLevel[Math.round((0.2126 * TO_LINEAR[r] + 0.7152 * TO_LINEAR[g] + 0.0722 * TO_LINEAR[b]) * 65535)];
	if (!emphasis) return level;
	const max = Math.max(r, g, b), saturation = (max - Math.min(r, g, b)) / max;
	if (saturation <= 0.08) return level;
	const t = Math.min(1, (saturation - 0.08) / 0.22), coloured = t * t * (3 - 2 * t);
	return Math.round(level * (1 - emphasis * saturation * coloured));
}

/** Straight-alpha 8-bit RGBA colour. Treat instances as immutable. */
export class Color {
	constructor(r = 255, g = 255, b = 255, a = 255) {
		this.r = byte(r); this.g = byte(g); this.b = byte(b); this.a = byte(a);
		/** Packed little-endian RGBA, the layout the renderer uploads. */
		this.rgba = ((this.a << 24) | (this.b << 16) | (this.g << 8) | this.r) >>> 0;
	}
	withAlpha(a) { return new Color(this.r, this.g, this.b, a); }
	/** The gray that stands for this colour (see grayLevel), with its alpha. */
	toGray(emphasis = 0) { const v = grayLevel(this.r, this.g, this.b, emphasis); return new Color(v, v, v, this.a); }
	with({ r = this.r, g = this.g, b = this.b, a = this.a }) { return new Color(r, g, b, a); }
	equals(o) { return !!o && this.rgba === o.rgba; }
	lerp(to, t) {
		return new Color(this.r + (to.r - this.r) * t, this.g + (to.g - this.g) * t, this.b + (to.b - this.b) * t, this.a + (to.a - this.a) * t);
	}
	toString() { return `rgba(${this.r},${this.g},${this.b},${(this.a / 255).toFixed(3)})`; }

	/** h in degrees [0,360], s and v in [0,1]. */
	static fromHSV(h, s, v, a = 255) {
		h = ((h % 360) + 360) % 360;
		const c = v * s, hp = h / 60, x = c * (1 - Math.abs((hp % 2) - 1)), m = v - c;
		const [r, g, b] = hp < 1 ? [c, x, 0] : hp < 2 ? [x, c, 0] : hp < 3 ? [0, c, x] : hp < 4 ? [0, x, c] : hp < 5 ? [x, 0, c] : [c, 0, x];
		return new Color(Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255), a);
	}
	/** Returns { h: degrees, s: 0..1, v: 0..1 }. */
	toHSV() {
		const r = this.r / 255, g = this.g / 255, b = this.b / 255;
		const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
		let h = 0;
		if (d > 0) {
			h = max === r ? (g - b) / d : max === g ? 2 + (b - r) / d : 4 + (r - g) / d;
			h *= 60;
			if (h < 0) h += 360;
		}
		return { h, s: max === 0 ? 0 : d / max, v: max };
	}
	/**
	 * Converts a colour description to a Color: a Color, "#rgb", "#rrggbb",
	 * "#rrggbbaa", "rgb(r, g, b)", "rgba(r, g, b, a)" (a in 0..1), [r, g, b, a?]
	 * (0..255), or { r, g, b, a? } with components in 0..1 (three.js style).
	 */
	static from(spec, fallback = Colors.Black) {
		if (spec instanceof Color) return spec;
		if (Array.isArray(spec)) return new Color(spec[0], spec[1], spec[2], spec[3] ?? 255);
		if (spec && typeof spec === 'object' && 'r' in spec) {
			const k = Math.max(spec.r, spec.g, spec.b) > 1 ? 1 : 255;
			return new Color(spec.r * k, spec.g * k, spec.b * k, spec.a === undefined ? 255 : spec.a * (spec.a > 1 ? 1 : 255));
		}
		if (typeof spec !== 'string') return fallback;
		const s = spec.trim();
		let m = /^#([0-9a-f]{3,8})$/i.exec(s);
		if (m) {
			let h = m[1];
			if (h.length <= 4) h = [...h].map(c => c + c).join('');
			if (h.length !== 6 && h.length !== 8) return fallback;
			const n = i => parseInt(h.slice(i, i + 2), 16);
			return new Color(n(0), n(2), n(4), h.length === 8 ? n(6) : 255);
		}
		m = /^rgba?\(([^)]*)\)$/i.exec(s);
		if (m) {
			const v = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
			return new Color(v[0], v[1], v[2], v.length > 3 ? v[3] * 255 : 255);
		}
		return Color.parse(s, fallback);
	}

	/** "#rrggbb" or "#rrggbbaa". */
	toHex(alpha = this.a !== 255) {
		const h = v => v.toString(16).padStart(2, '0');
		return `#${h(this.r)}${h(this.g)}${h(this.b)}${alpha ? h(this.a) : ''}`;
	}

	/** Parses "r g b" / "r g b a" (the format GWEN property rows use). */
	static parse(str, fallback = Colors.Black) {
		const n = String(str).trim().split(/[\s,]+/).map(Number);
		return n.length >= 3 && n.every(Number.isFinite) ? new Color(n[0], n[1], n[2], n[3] ?? 255) : fallback;
	}
}

export const Colors = Object.freeze({
	Black: new Color(0, 0, 0), Red: new Color(255, 0, 0), Yellow: new Color(255, 255, 0),
	White: new Color(255, 255, 255), Blue: new Color(0, 0, 255), Green: new Color(0, 255, 0),
	Grey: new Color(200, 200, 200), GreyLight: new Color(230, 230, 230),
	GwenPink: new Color(255, 65, 199), Transparent: new Color(0, 0, 0, 0),
});

/** Description of a font. Renderers attach their own cached data to it. */
export class Font {
	constructor(facename = 'Ubuntu', size = 10, bold = false) {
		this.facename = facename;
		this.size = size;
		this.bold = bold;
		/** Renderer-private cache slot. */
		this.data = null;
	}
	get key() { return `${this.bold ? 'b' : 'n'}|${this.size}|${this.facename}`; }
}
