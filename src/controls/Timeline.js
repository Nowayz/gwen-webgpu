import { Color, Pos, clamp } from '../core/types.js';
import { Event } from '../core/Event.js';
import { State } from '../core/State.js';
import { Input } from '../input/Input.js';
import { radixSortNumbers } from '../core/Sort.js';
import { Base } from './Base.js';
import { ScrollControl } from './ScrollControl.js';
import { fitText } from './Text.js';

const LANE = 18, RULER = 22, TRACK_GAP = 6, MIN_LABEL = 28;
const DARK_TEXT = Object.freeze(new Color(20, 22, 26));
const HOVER_WASH = Object.freeze(new Color(255, 255, 255, 60));

/** One row of spans of a track that do not nest in each other, ordered by start. */
class Level {
	constructor(index, start, end, noOverlap = false) {
		/** The spans of the level, as positions in the track's arrays, by rising start. */
		this.index = index;
		const n = index.length;
		// Where spans overlap (they should not, in a call stack, but data is data), the latest end
		// of all spans up to each one, so that "the first span still showing at t" is a bisection.
		let overlap = false;
		if (!noOverlap) {
			for (let i = 1; i < n; i++) {
				if (end[index[i - 1]] > end[index[i]]) { overlap = true; break; }
			}
		}
		this.reach = null;
		if (overlap) {
			const reach = (this.reach = new Float64Array(n));
			let most = -Infinity;
			for (let i = 0; i < n; i++) reach[i] = most = Math.max(most, end[index[i]]);
		}
		this.start = start;
		this.end = end;
	}

	/** The first position whose span (or one before it) ends after `t`. */
	firstEndingAfter(t) {
		const { index, end, reach } = this;
		let lo = 0, hi = index.length;
		while (lo < hi) {
			const mid = (lo + hi) >> 1;
			if ((reach ? reach[mid] : end[index[mid]]) > t) hi = mid; else lo = mid + 1;
		}
		return lo;
	}

	/**
	 * The first position at or after `from` whose span starts at or after `t`.
	 * Uses exponential (galloping) search from `from` so sequential pixel-column
	 * jumps stay warm in CPU cache instead of bisecting across the whole array.
	 */
	firstStartingAt(t, from) {
		const { index, start } = this, n = index.length;
		if (from >= n || start[index[from]] >= t) return from;
		let step = 1, hi = from + 1;
		while (hi < n && start[index[hi]] < t) {
			from = hi;
			step <<= 1;
			hi = from + step;
		}
		if (hi > n) hi = n;
		let lo = from + 1;
		while (lo < hi) {
			const mid = (lo + hi) >> 1;
			if (start[index[mid]] >= t) hi = mid; else lo = mid + 1;
		}
		return lo;
	}

	/** The span that covers `t`, as a position in the track's arrays, or -1. */
	at(t) {
		const { index, start, end } = this;
		for (let i = this.firstStartingAt(t, 0) - 1, tries = 0; i >= 0 && tries < 64; i--, tries++) {
			const k = index[i];
			if (start[k] <= t && end[k] > t) return k;
			if (!this.reach || this.reach[i] <= t) break;
		}
		const next = index[this.firstStartingAt(t, 0)];
		return next !== undefined && start[next] === t ? next : -1;
	}
}

/**
 * @typedef {object} TrackData
 * @property {ArrayLike<number>} start when each span starts
 * @property {ArrayLike<number>} end when it ends
 * @property {ArrayLike<number>} [depth] its row in the track, 0 at the top (a call stack's depth); default all 0
 * @property {(index: number) => string} [name] what to write in it and show in its tool tip
 * @property {(index: number) => Color|null} [color] its colour; default: one per name
 * @property {number} [count] spans to take from the arrays; default all
 */

class Track {
	/** @param {string} title @param {TrackData} data */
	constructor(title, data) {
		this.title = title;
		this.data = data;
		const { start, end, depth } = data, n = (this.count = data.count ?? start.length);
		// Spans by depth: find deepest & count in a single pass, then deal out while checking sort & overlap.
		let deepest = 0;
		let counts = new Uint32Array(64);
		if (depth) {
			for (let i = 0; i < n; i++) {
				const d = depth[i];
				if (d > deepest) {
					deepest = d;
					if (d >= counts.length) {
						let cap = counts.length * 2;
						while (cap <= d) cap *= 2;
						const next = new Uint32Array(cap);
						next.set(counts);
						counts = next;
					}
				}
				counts[d]++;
			}
		} else {
			counts[0] = n;
		}
		const numLevels = deepest + 1;
		const lists = new Array(numLevels);
		for (let d = 0; d < numLevels; d++) lists[d] = new Uint32Array(counts[d]);
		const fill = new Uint32Array(numLevels);
		const sorted = new Uint8Array(numLevels).fill(1);
		const noOverlap = new Uint8Array(numLevels).fill(1);
		const prevStart = new Float64Array(numLevels).fill(-Infinity);
		const prevEnd = new Float64Array(numLevels).fill(-Infinity);
		let min = Infinity, max = -Infinity;
		if (depth) {
			for (let i = 0; i < n; i++) {
				const d = depth[i], s = start[i], e = end[i];
				const at = fill[d]++;
				lists[d][at] = i;
				if (s < prevStart[d]) sorted[d] = 0;
				prevStart[d] = s;
				if (e < prevEnd[d]) noOverlap[d] = 0;
				prevEnd[d] = e;
				if (s < min) min = s;
				if (e > max) max = e;
			}
		} else {
			const list0 = lists[0];
			let ps = -Infinity, pe = -Infinity, sOk = 1, oOk = 1;
			for (let i = 0; i < n; i++) {
				const s = start[i], e = end[i];
				list0[i] = i;
				if (s < ps) sOk = 0;
				ps = s;
				if (e < pe) oOk = 0;
				pe = e;
				if (s < min) min = s;
				if (e > max) max = e;
			}
			sorted[0] = sOk;
			noOverlap[0] = oOk;
		}
		// Trace data comes in order; anything else is put in order, in linear time.
		const levels = new Array(numLevels);
		for (let d = 0; d < numLevels; d++) {
			let list = lists[d];
			if (!sorted[d]) {
				const m = list.length, keys = new Float64Array(m), perm = new Uint32Array(m);
				for (let i = 0; i < m; i++) keys[i] = start[list[i]];
				radixSortNumbers(perm, keys, false, true);
				const ordered = new Uint32Array(m);
				for (let i = 0; i < m; i++) ordered[i] = list[perm[i]];
				list = ordered;
				noOverlap[d] = 0;
			}
			levels[d] = new Level(list, start, end, noOverlap[d] === 1);
		}
		this.levels = levels;
		this.min = n ? min : 0;
		this.max = n ? max : 0;
		this.top = 0;
		this.height = this.levels.length * LANE;
		/** Colours by name, made as names are met. */
		this._colors = new Map();
	}

	colorOf(index) {
		const data = this.data, own = data.color?.(index);
		if (own) return own;
		const name = String(data.name?.(index) ?? '');
		let color = this._colors.get(name);
		if (!color) {
			// A hue from the name, so that the same function is the same colour in every frame.
			let h = 2166136261;
			for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 16777619);
			color = Color.fromHSV((h >>> 0) % 360, 0.42 + ((h >>> 9) % 20) / 100, 0.78 + ((h >>> 16) % 14) / 100);
			if (this._colors.size < 4096) this._colors.set(name, color);
		}
		return color;
	}
}

class Ruler extends Base {
	constructor(timeline) {
		super(timeline);
		this._timeline = timeline;
		this.dock = Pos.Top;
		this.height = RULER;
		this.mouseInputEnabled = true;
	}
	render(skin) { this._timeline._renderRuler(skin, this); }
	onMouseWheeled(delta, deltaX) { return this._timeline._wheel(delta, deltaX); }
	onMouseClickLeft(x, y, down) { this._timeline._press(this, x, y, down); }
	onMouseMoved(x, y) { this._timeline._move(this, x, y); }
	onCaptureLost() { this._timeline._cancelDrag(); }
}

class Lanes extends Base {
	constructor(timeline, parent) {
		super(parent);
		this._timeline = timeline;
		this.dock = Pos.Top;
		this.mouseInputEnabled = true;
	}
	render(skin) { this._timeline._renderLanes(skin, this); }
	onMouseWheeled(delta, deltaX) { return this._timeline._wheel(delta, deltaX) || super.onMouseWheeled(delta, deltaX); }
	onMouseClickLeft(x, y, down) { this._timeline._press(this, x, y, down); }
	onMouseDoubleClickLeft(x, y) { this._timeline._doubleClick(x, y); }
	onMouseMoved(x, y) { this._timeline._move(this, x, y); }
	onMouseLeave() { super.onMouseLeave(); this._timeline._hover(null, -1); }
	onCaptureLost() { this._timeline._cancelDrag(); }
	get capturesTouchDrag() { return true; }
}

/**
 * Spans on a time axis, in tracks: a profiler's flame chart, GPU passes per frame, tasks per
 * thread, the clips of a sequence. Wheel zooms about the pointer, drag pans, a click selects
 * a span, a double click zooms to it.
 *
 *     const timeline = new Timeline(parent);
 *     timeline.addTrack('Main thread', { start, end, depth, name: i => names[id[i]] });
 *     timeline.onSpanSelected.add((_t, { track, index }) => …);
 *
 * The spans stay in the arrays they are given in (typed arrays for millions of them); the
 * timeline keeps one index per depth, ordered by start. Drawing a row starts at the first
 * span in view, found by bisection, and from a span narrower than a pixel jumps, by another
 * bisection, to the first span that starts in the next pixel. So a frame costs a few steps
 * per pixel column and row, whether the track holds a thousand spans or ten million, and
 * what is drawn is at most one rectangle per pixel.
 */
export class Timeline extends Base {
	constructor(parent, name) {
		super(parent, name);
		/** @type {Track[]} */
		this._tracks = [];
		this._t0 = 0;
		this._t1 = 1;
		this._tracksHeight = 0;
		/** Width of the column of track names. */
		this.gutter = 90;
		/** Written after the numbers of the ruler. */
		this.unit = 'ms';
		/** The wheel zooms (and Ctrl+wheel scrolls the tracks); false swaps the two. */
		this.wheelZooms = true;
		/** Turns a time into the text of a ruler label; `step` is the distance between labels. @type {((t: number, step: number) => string)|null} */
		this.formatTime = null;
		this._selected = null;
		this._hovered = null;
		this._drag = null;
		/** Fired with { track, index } (index -1 when the selection is cleared). */
		this.onSpanSelected = new Event();
		/** Fired with { start, end } when the visible range changes. */
		this.onRangeChanged = new Event();

		this.set({ padding: [1, 1, 1, 1] });
		this.keyboardInputEnabled = true;
		this.tabable = true;
		this._ruler = new Ruler(this);
		this._scroll = new ScrollControl(this);
		this._scroll.dock = Pos.Fill;
		this._scroll.setScroll(false, true);
		this._scroll.autoHideBars = true;
		this._lanes = new Lanes(this, this._scroll);
	}

	// ------------------------------------------------------------------------------------------
	// data

	/** Adds a track of spans (see TrackData) and returns its number. The arrays are used as they are, not copied. */
	addTrack(title, data) {
		const first = !this._tracks.length;
		this._tracks.push(new Track(title, data));
		this.#arrange();
		if (first) this.zoomToFit();
		return this._tracks.length - 1;
	}

	removeTrack(track) {
		this._tracks.splice(track, 1);
		if (this._selected?.track === track) this._selected = null;
		this._hovered = null;
		this.#arrange();
	}

	clear() {
		this._tracks = [];
		this._selected = this._hovered = null;
		this.#arrange();
	}

	get trackCount() { return this._tracks.length; }

	/** The arrays of a track changed (spans were added to them): reads them again. */
	refreshTrack(track) {
		const old = this._tracks[track];
		if (!old) return;
		this._tracks[track] = new Track(old.title, old.data);
		this.#arrange();
	}

	#arrange() {
		let y = TRACK_GAP;
		for (const track of this._tracks) { track.top = y; y += track.height + TRACK_GAP; }
		this._tracksHeight = y;
		this._lanes.height = Math.max(y, this._lanes.height);
		this._scroll.invalidate();
		this.invalidate();
		this.#redraw();
	}

	#redraw() {
		this._lanes.redraw();
		this._ruler.redraw();
	}

	/** The time all tracks cover: [start, end]. */
	get extent() {
		let min = Infinity, max = -Infinity;
		for (const t of this._tracks) if (t.count) { min = Math.min(min, t.min); max = Math.max(max, t.max); }
		return min <= max ? [min, max] : [0, 1];
	}

	// ------------------------------------------------------------------------------------------
	// the view

	/** The time in view: [start, end]. */
	get range() { return [this._t0, this._t1]; }

	/** Shows the time from `start` to `end`. */
	zoomTo(start, end) {
		if (!(end > start)) return;
		// Not closer than a span can be told from the next in a double.
		const least = Math.max(Math.abs(start), Math.abs(end), 1e-300) * 1e-12;
		if (end - start < least) { const mid = (start + end) / 2; start = mid - least / 2; end = mid + least / 2; }
		if (start === this._t0 && end === this._t1) return;
		this._t0 = start;
		this._t1 = end;
		this.#redraw();
		this.onRangeChanged.call(this, { start, end });
	}

	/** Shows everything. */
	zoomToFit() {
		const [a, b] = this.extent, pad = (b - a) * 0.02 || 0.5;
		this.zoomTo(a - pad, b + pad);
	}

	/** Zooms by `factor` (above 1 is closer) keeping the time at `x` (in the lanes) where it is. */
	zoomAt(factor, x = this.gutter + this.#width / 2) {
		const t = this.timeAt(x), span = (this._t1 - this._t0) / factor, f = clamp((x - this.gutter) / Math.max(1, this.#width), 0, 1);
		this.zoomTo(t - span * f, t + span * (1 - f));
	}

	/** Moves the view by a number of pixels. */
	panBy(pixels) {
		const dt = (pixels / Math.max(1, this.#width)) * (this._t1 - this._t0);
		this.zoomTo(this._t0 + dt, this._t1 + dt);
	}

	get #width() { return Math.max(1, this._lanes.width - this.gutter); }
	/** The time at lane coordinate `x`. */
	timeAt(x) { return this._t0 + ((x - this.gutter) / this.#width) * (this._t1 - this._t0); }
	/** The lane coordinate of time `t`. */
	xOf(t) { return this.gutter + ((t - this._t0) / (this._t1 - this._t0)) * this.#width; }

	/** The span at a position in the lanes: { track, index } or null. */
	spanAt(x, y) {
		if (x < this.gutter) return null;
		const t = this.timeAt(x);
		for (let i = 0; i < this._tracks.length; i++) {
			const track = this._tracks[i], level = track.levels[Math.floor((y - track.top) / LANE)];
			if (y < track.top || !level) continue;
			const index = level.at(t);
			return index >= 0 ? { track: i, index } : null;
		}
		return null;
	}

	/** The selected span: { track, index } or null. */
	get selected() { return this._selected; }
	select(track, index) {
		const next = index >= 0 && this._tracks[track] ? { track, index } : null;
		if (next?.track === this._selected?.track && next?.index === this._selected?.index) return;
		this._selected = next;
		this._lanes.redraw();
		this.onSpanSelected.call(this, next ?? { track: -1, index: -1 });
	}

	// ------------------------------------------------------------------------------------------
	// input

	/** @internal */
	_wheel(delta, deltaX = 0) {
		const zoom = this.wheelZooms !== Input.isControlDown;
		if (deltaX || Input.isShiftDown) { this.panBy(-(deltaX || delta) * 0.5); return true; }
		if (!zoom) return false;
		const p = this._lanes.canvasPosToLocal(Input.mousePosition.x, 0);
		this.zoomAt(1.2 ** (delta / 120), clamp(p.x, this.gutter, this._lanes.width));
		return true;
	}

	/** @internal */
	_cancelDrag() {
		this._drag = null;
	}

	/** @internal */
	_press(control, x, y, down) {
		if (down) {
			this.focus();
			State.mouseFocus = control;
			this._drag = { x, y, t0: this._t0, t1: this._t1, scroll: this._scroll.scrollY, moved: false };
			return;
		}
		const drag = this._drag;
		if (!drag) return;
		this._drag = null;
		if (State.mouseFocus === control) State.mouseFocus = null;
		if (!drag.moved && control === this._lanes) {
			const p = control.canvasPosToLocal(x, y), hit = this.spanAt(p.x, p.y);
			this.select(hit?.track ?? -1, hit?.index ?? -1);
		}
	}

	/** @internal */
	_move(control, x, y) {
		const drag = this._drag;
		if (drag && State.mouseFocus === control) {
			if (!drag.moved && Math.abs(x - drag.x) + Math.abs(y - drag.y) < 4) return;
			drag.moved = true;
			const dt = ((drag.x - x) / this.#width) * (drag.t1 - drag.t0);
			this.zoomTo(drag.t0 + dt, drag.t1 + dt);
			if (control === this._lanes) this._scroll.scrollY = drag.scroll + (drag.y - y);
			return;
		}
		if (control !== this._lanes) return;
		const p = control.canvasPosToLocal(x, y), hit = this.spanAt(p.x, p.y);
		this._hover(hit, hit ? hit.index : -1);
	}

	/** @internal */
	_hover(hit, index) {
		const old = this._hovered;
		if ((old?.index ?? -1) === index && old?.track === hit?.track) return;
		this._hovered = hit;
		this._lanes.redraw();
		if (!hit) { this._lanes.setToolTip(null); return; }
		const data = this._tracks[hit.track].data, name = data.name?.(index) ?? `span ${index}`;
		this._lanes.setToolTip(`${name}  ${this.#duration(data.end[index] - data.start[index])}`);
	}

	/** @internal */
	_doubleClick(x, y) {
		const p = this._lanes.canvasPosToLocal(x, y), hit = this.spanAt(p.x, p.y);
		if (!hit) return void this.zoomToFit();
		const data = this._tracks[hit.track].data, a = data.start[hit.index], b = data.end[hit.index], pad = (b - a) * 0.1;
		this.select(hit.track, hit.index);
		this.zoomTo(a - pad, b + pad);
	}

	onKeyLeft(down) { if (down) this.panBy(-this.#width * 0.1); return true; }
	onKeyRight(down) { if (down) this.panBy(this.#width * 0.1); return true; }
	onKeyUp(down) { if (down) this.zoomAt(1.25); return true; }
	onKeyDown(down) { if (down) this.zoomAt(0.8); return true; }
	onKeyHome(down) { if (down) this.zoomToFit(); return true; }
	onChar(char) {
		if (char === '+' || char === '=') this.zoomAt(1.25);
		else if (char === '-') this.zoomAt(0.8);
		else return false;
		return true;
	}
	onKeyEscape(down) {
		if (!this._selected) return false;
		if (down) this.select(-1, -1);
		return true;
	}

	// ------------------------------------------------------------------------------------------
	// drawing

	render(skin) { if (this.shouldDrawBackground) skin.drawListBox(this); }
	renderFocus(_skin) {}

	layout(skin) {
		// The column of names is as wide as the longest of them, within reason.
		const r = skin.renderer, font = skin.defaultFont;
		let widest = 0;
		for (const track of this._tracks) widest = Math.max(widest, r.measureText(font, track.title).x);
		this.gutter = this._tracks.length ? clamp(Math.ceil(widest) + 14, 40, 180) : 0;
		super.layout(skin);
	}

	postLayout(_skin) {
		// The lanes fill the view where the tracks do not, so that the wheel and a drag work in the empty part too.
		const height = Math.max(this._tracksHeight, this._scroll.viewSize[1]);
		if (this._lanes.height !== height) this._lanes.height = height;
	}

	#duration(d) {
		const a = Math.abs(d);
		return `${a >= 100 ? d.toFixed(0) : a >= 10 ? d.toFixed(1) : a >= 1 ? d.toFixed(2) : +d.toPrecision(3)} ${this.unit}`.trim();
	}

	/** Distance between ruler labels: 1, 2 or 5 times a power of ten, at least `minPixels` apart. */
	#tick(minPixels) {
		const raw = ((this._t1 - this._t0) / this.#width) * minPixels, pow = 10 ** Math.floor(Math.log10(raw)), f = raw / pow;
		return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * pow;
	}

	/** @internal */
	_renderRuler(skin, ruler) {
		const r = skin.renderer, font = skin.defaultFont, colors = skin.colors, h = ruler.height, g = this.gutter;
		skin.drawColumnHeader(ruler, false, false, 0);
		if (!this._tracks.length) return;
		const step = this.#tick(90), first = Math.ceil(this._t0 / step) * step, decimals = Math.max(0, -Math.floor(Math.log10(step) + 1e-9));
		const y = Math.round((h - r.measureText(font, 'Mg').y) / 2);
		r.pushClip();
		r.clipTo(g, 0, ruler.width - g, h);
		for (let i = 0; i < 400; i++) {
			const t = first + i * step;
			if (t > this._t1) break;
			const x = Math.round(g + ((t - this._t0) / (this._t1 - this._t0)) * (ruler.width - g));
			r.setDrawColor(colors.border);
			r.drawFilledRect(x, h - 5, 1, 5);
			r.setDrawColor(colors.label.default);
			const value = Math.abs(t) < step / 2 ? 0 : t;
			r.renderText(font, x + 3, y, this.formatTime ? this.formatTime(value, step) : `${value.toFixed(Math.min(decimals, 12))} ${this.unit}`.trim());
		}
		r.popClip();
	}

	/** @internal Draws the tracks: the rows in the clip rectangle, the spans in the time in view. */
	_renderLanes(skin, lanes) {
		const r = skin.renderer, font = skin.defaultFont, colors = skin.colors, g = this.gutter, width = lanes.width - g;
		if (width <= 0) return;
		const t0 = this._t0, t1 = this._t1, perPixel = (t1 - t0) / width, scale = 1 / perPixel;
		const clipTop = r.clipY - r.offsetY, clipBottom = clipTop + r.clipH;
		const lineHeight = r.measureText(font, 'Mg').y, textY = Math.round((LANE - 1 - lineHeight) / 2);
		if (this._gridSrc !== colors.border) { this._gridSrc = colors.border; this._gridCol = colors.border.withAlpha(40); }
		if (this._denseSrc !== colors.textDim) { this._denseSrc = colors.textDim; this._denseCol = colors.textDim.withAlpha(150); }
		const grid = this._gridCol, dense = this._denseCol;
		const selected = this._selected, hovered = this._hovered;
		let cut = 0;
		// Lines down from the ruler's labels.
		const step = this.#tick(90);
		r.setDrawColor(grid);
		for (let t = Math.ceil(t0 / step) * step, i = 0; t <= t1 && i < 400; t += step, i++) r.drawFilledRect(Math.round(g + (t - t0) * scale), clipTop, 1, r.clipH);
		for (let ti = 0; ti < this._tracks.length; ti++) {
			const track = this._tracks[ti];
			if (track.top + track.height < clipTop) { cut |= 2; continue; }
			if (track.top > clipBottom) { cut |= 8; break; }
			r.setDrawColor(colors.label.default);
			r.renderText(font, 6, track.top + textY, fitText(r, font, track.title, g - 10)[0]);
			r.pushClip();
			r.clipTo(g, track.top, width, track.height);
			const data = track.data, start = data.start, end = data.end;
			for (let d = 0; d < track.levels.length; d++) {
				const y = track.top + d * LANE;
				if (y + LANE < clipTop || y > clipBottom) continue;
				const level = track.levels[d], index = level.index, n = index.length;
				let i = level.firstEndingAfter(t0), inDense = false;
				// Guards the loop against data that defeats the jumps (ends before starts).
				for (let guard = width * 4 + 64; i < n && guard > 0; guard--) {
					const k = index[i], s = start[k];
					if (s >= t1) break;
					const e = end[k], x0 = (s - t0) * scale, x1 = (e - t0) * scale;
					if (e <= t0) { i++; continue; }
					if (x1 - x0 < 1) {
						// Narrower than a pixel: one mark for this pixel column, and on to the first span that starts beyond it.
						const px = Math.max(0, Math.floor(x0));
						if (!inDense) { r.setDrawColor(dense); inDense = true; }
						r.drawFilledRect(g + px, y, 1, LANE - 1);
						i = level.firstStartingAt(t0 + (px + 1) * perPixel, i + 1);
						continue;
					}
					inDense = false;
					const left = Math.max(-1, Math.round(x0)), right = Math.min(width + 1, Math.round(x1)), w = Math.max(1, right - left - (right - left > 2 ? 1 : 0));
					const isSelected = selected && selected.track === ti && selected.index === k, isHovered = hovered && hovered.track === ti && hovered.index === k;
					const color = track.colorOf(k);
					r.setDrawColor(color);
					r.drawFilledRect(g + left, y, w, LANE - 1);
					if (isHovered && !isSelected) { r.setDrawColor(HOVER_WASH); r.drawFilledRect(g + left, y, w, LANE - 1); }
					if (isSelected) { r.setDrawColor(colors.accent); r.drawLinedRect(g + left, y, w, LANE - 1); r.drawLinedRect(g + left + 1, y + 1, Math.max(0, w - 2), LANE - 3); }
					if (w >= MIN_LABEL && data.name) {
						// The name where the span shows, not where it starts off screen.
						const from = Math.max(left, 0), room = Math.min(right, width) - from - 8;
						const label = room > 12 ? fitText(r, font, String(data.name(k) ?? ''), room)[0] : '';
						if (label) { r.setDrawColor(DARK_TEXT); r.renderText(font, g + from + 4, y + textY, label); }
					}
					i++;
				}
			}
			r.popClip();
		}
		// A scrolled list of tracks is redrawn where it was cut off, not shifted.
		if (cut) r.noteClipped(cut);
	}
}
