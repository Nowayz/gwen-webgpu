import { Point, Rect, clamp } from '../core/types.js';
import { Base } from './Base.js';

const ELLIPSIS = '…';
const NO_LINES = Object.freeze([]);

/** Whether caret positions rise with the index, as they do in text that runs left to right only. */
export function rising(offsets) {
	for (let i = 1; i < offsets.length; i++) if (offsets[i] < offsets[i - 1]) return false;
	return true;
}

/**
 * `text`, shortened with an ellipsis to fit `width` logical pixels in `font`.
 * @param {import('../render/Renderer.js').Renderer} r
 * @returns {[string, number]} the text to draw and its width
 */
export function fitText(r, font, text, width) {
	const full = r.measureText(font, text).x;
	if (full <= width) return [text, full];
	const offsets = r.textOffsets(font, text), dots = r.measureText(font, ELLIPSIS).x;
	let n = text.length;
	if (!rising(offsets)) {
		// Right-to-left text in it: caret positions are not widths. The longest beginning that fits, by measuring.
		let lo = 0, hi = n - 1;
		while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (r.measureText(font, text.slice(0, mid)).x + dots <= width) lo = mid; else hi = mid - 1; }
		if (lo > 0 && /[\ud800-\udbff]/.test(text[lo - 1])) lo--;
		return [text.slice(0, lo).trimEnd() + ELLIPSIS, r.measureText(font, text.slice(0, lo)).x + dots];
	}
	while (n > 0 && offsets[n] + dots > width) n--;
	// Do not split a surrogate pair.
	if (n > 0 && /[\ud800-\udbff]/.test(text[n - 1])) n--;
	return [text.slice(0, n).trimEnd() + ELLIPSIS, Math.ceil(offsets[n] + dots)];
}

/**
 * A run of text (Gwen::ControlsInternal::Text). Labels own exactly one.
 *
 * When wrapping is on, the string is split into child Text controls, one per
 * line; the line strings concatenate back to the full string, so character
 * indices map onto lines by simple accumulation.
 */
export class Text extends Base {
	constructor(parent, name) {
		super(parent, name);
		this._font = null;
		this._string = '';
		/** null follows the skin's label colour (and therefore theme changes). */
		this._color = null;
		this._colorOverride = null;
		/** Draw in the skin's disabled colour (see Label.updateColours). */
		this._dimmed = false;
		/** Shorten text that is wider than its parent with "…" (see Label.ellipsis). */
		this._ellipsis = false;
		this._fitted = null;
		this._wrap = false;
		this._textChanged = false;
		/** @type {Text[]} */
		this._lines = /** @type {any} */ (NO_LINES);
		this._metrics = null;
		this.mouseInputEnabled = false;
	}

	get font() { return this._font; }
	set font(font) {
		if (this._font === font) return;
		this._font = font;
		this.#changed();
		for (const line of this._lines) line.font = font;
	}

	get text() { return this._string; }
	set text(str) {
		str = String(str ?? '');
		if (this._string === str) return;
		this._string = str;
		this.#changed();
	}

	get length() { return this._string.length; }

	get textColor() { return this._color ?? this.skin.colors.label.default; }
	set textColor(c) {
		c ??= null;
		if (this._color === c || (c && this._color?.equals(c))) return;
		this._color = c;
		for (const line of this._lines) line.textColor = c;
		this.redraw();
	}
	/** When set, wins over textColor (which controls restyle on hover and the like). */
	get textColorOverride() { return this._colorOverride; }
	set textColorOverride(c) {
		c = c && c.a > 0 ? c : null;
		if (this._colorOverride === c || (c && this._colorOverride?.equals(c))) return;
		this._colorOverride = c;
		for (const line of this._lines) line.textColorOverride = c;
		this.redraw();
	}

	get dimmed() { return this._dimmed; }
	set dimmed(b) {
		b = !!b;
		if (this._dimmed === b) return;
		this._dimmed = b;
		for (const line of this._lines) line.dimmed = b;
		this.redraw();
	}

	get ellipsis() { return this._ellipsis; }
	set ellipsis(b) {
		if (this._ellipsis === !!b) return;
		this._ellipsis = !!b;
		this.redraw();
	}

	/**
	 * Room for the text inside the parent: from where the text starts to the end of what the
	 * parent's padding and docked children (controls embedded in a status bar) leave free.
	 */
	get #room() {
		const p = this._parent, pad = this._padding;
		if (!p) return Infinity;
		return p._ix + p._iw - Math.max(this._x, p._ix) - pad.left - pad.right;
	}

	/** True while an ellipsis stands in for the end of the text. */
	get truncated() {
		return this._ellipsis && !this._wrap && !!this._string && this._w - this._padding.left - this._padding.right > this.#room + 0.5;
	}

	get wrap() { return this._wrap; }
	set wrap(b) {
		if (this._wrap === !!b) return;
		this._wrap = !!b;
		this.#changed();
	}

	#changed() {
		this._textChanged = true;
		this._metrics = null;
		this._touch();
		this.invalidate();
	}

	onScaleChanged() {
		super.onScaleChanged();
		this.#changed();
	}

	/** Caret offsets and line height, measured once per string. */
	#measure() {
		const r = this.skin.renderer;
		if (!this._metrics) {
			const offsets = r.textOffsets(this._font, this._string);
			this._metrics = { offsets, rising: rising(offsets), lineHeight: r.measureText(this._font, ' ').y };
		}
		return this._metrics;
	}

	layout(_skin) {
		if (this._textChanged) {
			this.refreshSize();
			this._textChanged = false;
		}
	}

	// Text changed since the last layout pass (typically from a think() or an event during
	// rendering): size it now so that this frame is not clipped to the old extent.
	think() {
		if (this._textChanged && this._font) {
			this.refreshSize();
			this._textChanged = false;
		}
	}

	/** Rendered glyph span (excluding textPadding), accounting for ellipsis truncation. */
	shownWidth(skin) {
		if (!this._string || !this._font) return 0;
		if (this.truncated) {
			const r = (skin ?? this.skin).renderer;
			const room = Math.max(0, this.#room), key = `${room}|${r.scale}|${r.pixelRatio}|${this._font.key}|${this._string}`;
			if (this._fitted?.key !== key) {
				const [text, width] = fitText(r, this._font, this._string, room);
				this._fitted = { key, text, width };
			}
			return this._fitted.width;
		}
		return Math.max(0, this._w - this._padding.left - this._padding.right);
	}

	render(skin) {
		if (this._wrap || !this._string || !this._font) return;
		const r = skin.renderer;
		r.setDrawColor(this._colorOverride ?? (this._dimmed ? skin.colors.button.disabled : this._color ?? skin.colors.label.default));
		let text = this._string;
		if (this.truncated) {
			this.shownWidth(skin);
			text = this._fitted.text;
		}
		const clip = this._parent?._textClipRect;
		if (clip) {
			r.pushClip();
			r.clipTo(clip[0] - this._x, clip[1] - this._y, clip[2], clip[3]);
			r.renderText(this._font, this._padding.left, this._padding.top, text);
			r.popClip();
		} else {
			r.renderText(this._font, this._padding.left, this._padding.top, text);
		}
	}

	// ------------------------------------------------------------------------------------------
	// sizing

	refreshSize() {
		if (!this._font) throw new Error('Text.refreshSize(): no font set.');
		if (this._wrap) return this.#refreshSizeWrap();
		this.#clearLines();
		const pad = this._padding;
		// Without text it is still a line tall, so that what stands in for the text (a placeholder, the
		// caret of an empty box) is where the text will be.
		const p = this._string ? this.skin.renderer.measureText(this._font, this._string) : new Point(1, this.skin.renderer.measureText(this._font, ' ').y);
		const w = p.x + pad.left + pad.right;
		const h = Math.max(p.y + pad.top + pad.bottom, this._font.size);
		if (this.setSize(w, h)) {
			this.invalidateParent();
			this.invalidate();
		}
	}

	#clearLines() {
		if (!this._lines.length) return;
		for (const line of this._lines) line.dispose();
		this._lines = /** @type {any} */ (NO_LINES);
	}

	#refreshSizeWrap() {
		this.#clearLines();
		this._lines = [];
		const text = this._string, n = text.length;
		const { offsets, lineHeight } = this.#measure();
		const parent = this._parent;
		const width = parent.width - parent.padding.left - parent.padding.right;
		const limit = width >= 1 ? width : Infinity;

		let y = 0;
		const push = (from, to) => {
			const line = new Text(this);
			line._font = this._font;
			line._color = this._color;
			line._colorOverride = this._colorOverride;
			line._dimmed = this._dimmed;
			line._string = text.substring(from, to);
			line.refreshSize();
			line.setPos(0, y);
			this._lines.push(line);
			y += lineHeight;
		};

		// Greedy wrap over the prefix widths: break at the last space, or mid-word if a word is too long.
		let start = 0, lastBreak = -1, i = 0;
		while (i < n) {
			const ch = text[i];
			if (ch === '\n') {
				push(start, i + 1);
				start = ++i;
				lastBreak = -1;
			} else if (offsets[i + 1] - offsets[start] > limit && i > start) {
				const at = lastBreak > start ? lastBreak : i;
				push(start, at);
				start = at;
				lastBreak = -1;
			} else {
				if (ch === ' ') lastBreak = i + 1;
				i++;
			}
		}
		push(start, n);

		this.setSize(Number.isFinite(limit) ? width : this.childrenSize().x, y);
		this.invalidateParent();
		this.invalidate();
	}

	// ------------------------------------------------------------------------------------------
	// character geometry

	/** Rectangle of the caret before character `i`: x, y, 0, line height. */
	getCharacterPosition(i) {
		const lines = this._lines;
		if (lines.length) {
			// A caret sitting exactly on a line boundary belongs to the start of the next line.
			let chars = 0, line = lines.at(-1), local = line.length;
			for (const candidate of lines) {
				if (i < chars + candidate.length) { line = candidate; local = i - chars; break; }
				chars += candidate.length;
			}
			const r = line.getCharacterPosition(local);
			r.x += line.x;
			r.y += line.y;
			return r;
		}
		const m = this.#measure();
		return new Rect(m.offsets[clamp(i, 0, this._string.length)], 0, 0, m.lineHeight);
	}

	/** Bounding box of line `i` (of the whole text when not wrapped). */
	getLineBox(i) {
		const line = this._lines[i];
		const p = this.skin.renderer.measureText(this._font, line ? line._string : this._string);
		return new Rect(line ? line.x : 0, line ? line.y : 0, Math.max(p.x, 1), Math.max(p.y, 1));
	}

	/** Index of the caret position nearest to the point (in this control's space). */
	getClosestCharacter(x, y) {
		const lines = this._lines;
		if (lines.length) {
			const last = lines.at(-1);
			let chars = 0, line = last;
			for (const candidate of lines) {
				if (y < candidate.y + candidate.height || candidate === last) { line = candidate; break; }
				chars += candidate.length;
			}
			let local = line.getClosestCharacter(x - line.x, y - line.y);
			// The position after a line's final character is the start of the next line; stay on this one.
			if (line !== last && local >= line.length) local = line.length - 1;
			return chars + local;
		}
		const m = this.#measure(), offsets = m.offsets;
		if (!m.rising) {
			// With right-to-left text in it: the caret nearest to x, wherever in the string it is.
			let best = 0;
			for (let i = 1; i < offsets.length; i++) if (Math.abs(offsets[i] - x) < Math.abs(offsets[best] - x)) best = i;
			return best;
		}
		let lo = 0, hi = offsets.length - 1;
		while (lo < hi) {
			const mid = (lo + hi) >> 1;
			if ((offsets[mid] + offsets[mid + 1]) * 0.5 < x) lo = mid + 1; else hi = mid;
		}
		return lo;
	}

	get numLines() { return this._lines.length; }
	getLine(i) { return this._lines[i] ?? null; }

	getLineFromChar(i) {
		let chars = 0;
		for (let n = 0; n < this._lines.length; n++) {
			chars += this._lines[n].length;
			if (chars > i) return n;
		}
		return Math.max(0, this._lines.length - 1);
	}

	getStartCharFromLine(i) {
		let chars = 0;
		for (let n = 0; n < i && n < this._lines.length; n++) chars += this._lines[n].length;
		return clamp(chars, 0, this.length);
	}

	getEndCharFromLine(i) {
		return clamp(this.getStartCharFromLine(i) + (this._lines[i]?.length ?? 0), 0, this.length);
	}

	getCharPosOnLine(i) {
		const line = this.getLineFromChar(i);
		return this._lines[line] ? i - this.getStartCharFromLine(line) : 0;
	}
}
