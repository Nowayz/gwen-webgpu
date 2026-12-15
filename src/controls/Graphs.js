import { Color, Colors, CursorType, clamp } from '../core/types.js';
import { Event } from '../core/Event.js';
import { State } from '../core/State.js';
import { Input } from '../input/Input.js';
import { Base } from './Base.js';
import { openColorPopup } from './ColorEditor.js';

const PAD = 4;

/** Short text for a number on an axis. */
function formatNumber(v) {
	const a = Math.abs(v);
	if (a !== 0 && (a >= 1e5 || a < 1e-3)) return v.toExponential(1);
	return Number(v.toPrecision(a >= 100 ? 4 : 3)).toString();
}

/** A rounded-up limit for an axis (1, 2, 2.5 or 5 times a power of ten). */
function niceCeil(v) {
	if (!(v > 0)) return 1;
	const p = 10 ** Math.floor(Math.log10(v)), f = v / p;
	return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
}

// ----------------------------------------------------------------------------------------------

/**
 * A rolling line graph of one or more series, such as frame and GPU times.
 * Push a value per frame; the newest is at the right. The vertical range
 * follows the data unless `min`/`max` are set.
 *
 *     const plot = new Plot(panel);
 *     plot.addSeries('frame', { color: '#4d8dff' });
 *     plot.unit = ' ms';
 *     plot.push(16.6, 'frame');
 */
export class Plot extends Base {
	constructor(parent, name) {
		super(parent, name);
		/** Samples kept per series. */
		this.capacity = 240;
		/** Fixed range (null follows the data). */
		this.min = 0;
		this.max = null;
		this.unit = '';
		this.showLegend = true;
		/** @type {Map<string, { name: string, color: Color|null, data: Float32Array, start: number, count: number }>} */
		this._series = new Map();
		this._shownMax = 1;
		this.setSize(240, 80);
	}

	/** Adds a series; `color` may be any colour value (default: the skin's series colours in turn). */
	addSeries(name, { color = null, capacity = this.capacity } = {}) {
		const s = { name, color: color == null ? null : Color.from(color), data: new Float32Array(capacity), start: 0, count: 0 };
		this._series.set(name, s);
		return s;
	}

	/** Appends a sample to a series (created on first use). */
	push(value, name = 'value') {
		const s = this._series.get(name) ?? this.addSeries(name);
		const cap = s.data.length;
		s.data[(s.start + s.count) % cap] = value;
		if (s.count < cap) s.count++;
		else s.start = (s.start + 1) % cap;
		this.redraw();
	}

	/** Appends one sample to each named series: `plot.pushAll({ cpu: 3.1, gpu: 5.2 })`. */
	pushAll(values) {
		for (const [name, v] of Object.entries(values)) this.push(v, name);
	}

	clear() {
		for (const s of this._series.values()) s.start = s.count = 0;
		this.redraw();
	}

	/** Latest value of a series. */
	last(name = 'value') {
		const s = this._series.get(name);
		return s && s.count ? s.data[(s.start + s.count - 1) % s.data.length] : NaN;
	}

	#range() {
		let lo = Infinity, hi = -Infinity;
		for (const s of this._series.values()) {
			for (let i = 0; i < s.count; i++) {
				const v = s.data[(s.start + i) % s.data.length];
				if (v < lo) lo = v;
				if (v > hi) hi = v;
			}
		}
		const min = this.min ?? (Number.isFinite(lo) ? lo : 0);
		let max = this.max;
		if (max == null) {
			// Grow at once, shrink slowly: the scale should not jitter.
			const target = niceCeil(Math.max(hi - min, 1e-9) * 1.1) + min;
			this._shownMax = target > this._shownMax ? target : this._shownMax + (target - this._shownMax) * 0.05;
			max = this._shownMax;
		}
		return [min, max > min ? max : min + 1];
	}

	render(skin) {
		const r = skin.renderer, g = skin.colors.graph, w = this._w, h = this._h;
		skin.drawGraph(this, [], [0.25, 0.5, 0.75]);
		const [lo, hi] = this.#range();
		const font = skin.defaultFont, lineH = r.measureText(font, 'M').y;
		const y = v => PAD + (1 - (v - lo) / (hi - lo)) * (h - PAD * 2);
		r.pushClip();
		r.clipTo(1, 1, w - 2, h - 2);
		let n = 0;
		for (const s of this._series.values()) {
			const color = s.color ?? g.series[n++ % g.series.length];
			if (s.count < 2) continue;
			const cap = s.data.length, step = (w - PAD * 2) / (cap - 1);
			const x0 = w - PAD - (s.count - 1) * step;
			const pts = [];
			// More samples than pixels: draw each column's extremes.
			const perColumn = Math.max(1, Math.floor(1 / step));
			for (let i = 0; i < s.count; i += perColumn) {
				let a = Infinity, b = -Infinity;
				for (let j = i; j < Math.min(s.count, i + perColumn); j++) {
					const v = s.data[(s.start + j) % cap];
					if (v < a) a = v;
					if (v > b) b = v;
				}
				const x = x0 + i * step;
				pts.push(x, y(a));
				if (b !== a) pts.push(x, y(b));
			}
			r.drawPolyline(pts, 1.5, color);
		}
		// Axis labels and legend. Each sits on a plate of the background colour, so that a curve
		// passing behind it does not run through the letters.
		const plate = g.background.withAlpha(Math.round(g.background.a * 0.8));
		const label = (x, y, text, color, tw = r.measureText(font, text).x) => {
			r.setDrawColor(plate);
			r.drawFilledRect(x - 2, y, tw + 4, lineH);
			r.setDrawColor(color);
			r.renderText(font, x, y, text);
			return tw;
		};
		const top = formatNumber(hi) + this.unit;
		const topWidth = label(PAD + 2, 2, top, g.text);
		// The lower label goes where there is room for two lines of text.
		if (h >= lineH * 2 + 6) label(PAD + 2, h - lineH - 2, formatNumber(lo) + this.unit, g.text);
		if (this.showLegend) {
			// From the right, for as many series as fit beside the axis label.
			let x = w - PAD - 2;
			const limit = PAD + 2 + topWidth + 10;
			n = 0;
			for (const s of [...this._series.values()]) {
				const color = s.color ?? g.series[n++ % g.series.length];
				const text = `${s.name} ${s.count ? formatNumber(this.last(s.name)) : '–'}${this.unit}`;
				const tw = r.measureText(font, text).x;
				if (x - tw < limit) break;
				x -= tw;
				label(x, 2, text, color, tw);
				x -= 10;
			}
		}
		r.popClip();
	}
}

// ----------------------------------------------------------------------------------------------

/**
 * A bar chart of counts over value ranges. Give it the counts (setBins) or
 * raw values to count (setData). Hover a bar to read it.
 */
export class Histogram extends Base {
	constructor(parent, name) {
		super(parent, name);
		this._bins = [];
		this._min = 0;
		this._max = 1;
		/** Bar colour (null: the skin's first series colour). */
		this.color = null;
		/** Logarithmic heights, for counts that span orders of magnitude. */
		this.logScale = false;
		this._hover = -1;
		this.mouseInputEnabled = true;
		this.setSize(240, 80);
	}

	get bins() { return this._bins; }

	/** @param counts one count per bin, covering [min, max) in equal steps */
	setBins(counts, min = 0, max = counts.length) {
		this._bins = Array.from(counts);
		this._min = min;
		this._max = max;
		this.redraw();
	}

	/** Counts `values` into `bins` bins between `min` and `max` (default: the data's range). */
	setData(values, { bins = 32, min = null, max = null } = {}) {
		let lo = min, hi = max;
		if (lo == null || hi == null) {
			let a = Infinity, b = -Infinity;
			for (const v of values) { if (v < a) a = v; if (v > b) b = v; }
			lo ??= Number.isFinite(a) ? a : 0;
			hi ??= Number.isFinite(b) ? b : 1;
		}
		if (hi <= lo) hi = lo + 1;
		const counts = new Array(bins).fill(0), k = bins / (hi - lo);
		for (const v of values) if (v >= lo && v <= hi) counts[Math.min(bins - 1, Math.floor((v - lo) * k))]++;
		this.setBins(counts, lo, hi);
	}

	render(skin) {
		const r = skin.renderer, g = skin.colors.graph, w = this._w, h = this._h, bins = this._bins;
		skin.drawGraph(this, [], [0.5]);
		if (!bins.length) return;
		let peak = 0;
		for (const c of bins) peak = Math.max(peak, c);
		const height = c => (peak > 0 ? (this.logScale ? Math.log1p(c) / Math.log1p(peak) : c / peak) : 0) * (h - PAD * 2 - 12);
		const bw = (w - PAD * 2) / bins.length, color = this.color ? Color.from(this.color) : g.series[0];
		for (let i = 0; i < bins.length; i++) {
			const bh = height(bins[i]);
			r.setDrawColor(i === this._hover ? skin.colors.accent : color);
			r.drawFilledRect(PAD + i * bw, h - PAD - bh, Math.max(1, bw - (bw > 3 ? 1 : 0)), bh);
		}
		const font = skin.defaultFont;
		r.setDrawColor(g.text);
		if (this._hover >= 0) {
			const step = (this._max - this._min) / bins.length, a = this._min + step * this._hover;
			r.renderText(font, PAD + 2, 2, `${formatNumber(a)} – ${formatNumber(a + step)}: ${bins[this._hover]}`);
		} else {
			r.renderText(font, PAD + 2, 2, `max ${peak}`);
		}
	}

	onMouseMoved(x, y) {
		const p = this.canvasPosToLocal(x, y);
		const i = Math.floor((p.x - PAD) / ((this._w - PAD * 2) / Math.max(1, this._bins.length)));
		const hover = i >= 0 && i < this._bins.length ? i : -1;
		if (hover !== this._hover) {
			this._hover = hover;
			this.redraw();
		}
	}
	onMouseLeave() {
		super.onMouseLeave();
		this._hover = -1;
	}
}

// ----------------------------------------------------------------------------------------------

/** Room around the curve so that the handles at its ends show whole. */
const INSET = 7;

/** Tangents for monotone cubic interpolation (Fritsch–Carlson): no overshoot between points. */
function monotoneTangents(xs, ys) {
	const n = xs.length, d = new Array(n - 1), m = new Array(n);
	for (let k = 0; k < n - 1; k++) {
		const dx = xs[k + 1] - xs[k];
		d[k] = dx > 0 ? (ys[k + 1] - ys[k]) / dx : 0;
	}
	m[0] = d[0] ?? 0;
	m[n - 1] = d[n - 2] ?? 0;
	for (let k = 1; k < n - 1; k++) m[k] = d[k - 1] * d[k] > 0 ? (d[k - 1] + d[k]) / 2 : 0;
	for (let k = 0; k < n - 1; k++) {
		if (d[k] === 0) {
			m[k] = m[k + 1] = 0;
			continue;
		}
		const a = m[k] / d[k], b = m[k + 1] / d[k], s = a * a + b * b;
		if (s > 9) {
			const t = 3 / Math.sqrt(s);
			m[k] = t * a * d[k];
			m[k + 1] = t * b * d[k];
		}
	}
	return m;
}

/**
 * An editable curve y = f(x) for x in [0, 1], for tone curves, falloffs,
 * easing and the like. Drag points; double-click to add one; double-click,
 * right-click or Delete removes one. Points interpolate smoothly without
 * overshooting ('smooth'), or 'linear' or 'step'.
 *
 *     const curve = new CurveEditor(panel);
 *     curve.points = [{ x: 0, y: 0 }, { x: 0.5, y: 0.8 }, { x: 1, y: 1 }];
 *     curve.onChange.add(() => uploadLut(curve.sample(256)));
 */
export class CurveEditor extends Base {
	constructor(parent, name) {
		super(parent, name);
		this._points = [{ x: 0, y: 0 }, { x: 1, y: 1 }];
		this.yMin = 0;
		this.yMax = 1;
		/** 'smooth' | 'linear' | 'step' */
		this._interpolation = 'smooth';
		/** The first and last points stay at x = 0 and x = 1. */
		this.lockEnds = true;
		this._tangents = null;
		this._selected = -1;
		this._hover = -1;
		this._drag = false;
		this.onChange = new Event();
		this.onFinishChange = new Event();
		this.mouseInputEnabled = true;
		this.keyboardInputEnabled = true;
		this.tabable = true;
		this.setSize(200, 140);
	}

	/** The control points, sorted by x. Assigning copies them. */
	get points() { return this._points.map(p => ({ ...p })); }
	set points(pts) {
		this._points = pts.map(p => ({ x: clamp(p.x, 0, 1), y: p.y })).sort((a, b) => a.x - b.x);
		this._selected = -1;
		this.#changed(false);
	}

	get interpolation() { return this._interpolation; }
	set interpolation(mode) {
		this._interpolation = mode;
		this.#changed(false);
	}

	#changed(fire = true) {
		this._tangents = null;
		this.redraw();
		if (fire) this.onChange.call(this, { points: this.points });
	}

	/** The curve's value at `x` (clamped to [0, 1]). */
	evaluate(x) {
		const p = this._points, n = p.length;
		if (!n) return 0;
		if (x <= p[0].x) return p[0].y;
		if (x >= p[n - 1].x) return p[n - 1].y;
		let k = 0;
		while (k < n - 2 && x > p[k + 1].x) k++;
		const a = p[k], b = p[k + 1], h = b.x - a.x;
		if (h <= 0 || this._interpolation === 'step') return a.y;
		const t = (x - a.x) / h;
		if (this._interpolation === 'linear') return a.y + (b.y - a.y) * t;
		this._tangents ??= monotoneTangents(p.map(q => q.x), p.map(q => q.y));
		const m = this._tangents, t2 = t * t, t3 = t2 * t;
		return (2 * t3 - 3 * t2 + 1) * a.y + (t3 - 2 * t2 + t) * h * m[k] + (-2 * t3 + 3 * t2) * b.y + (t3 - t2) * h * m[k + 1];
	}

	/** `n` evenly spaced values from x = 0 to 1, e.g. for a lookup texture. */
	sample(n = 256) {
		const out = new Float32Array(n);
		for (let i = 0; i < n; i++) out[i] = this.evaluate(i / (n - 1));
		return out;
	}

	// --- mapping -----------------------------------------------------------------------------

	#toScreen(p) {
		const w = this._w - INSET * 2, h = this._h - INSET * 2;
		return [INSET + p.x * w, INSET + (1 - (p.y - this.yMin) / (this.yMax - this.yMin)) * h];
	}
	#fromScreen(x, y) {
		const w = this._w - INSET * 2, h = this._h - INSET * 2;
		return { x: clamp((x - INSET) / w, 0, 1), y: clamp(this.yMin + (1 - (y - INSET) / h) * (this.yMax - this.yMin), this.yMin, this.yMax) };
	}
	#pointAt(lx, ly) {
		let best = -1, dist = 8 * 8;
		this._points.forEach((p, i) => {
			const [sx, sy] = this.#toScreen(p), d = (sx - lx) ** 2 + (sy - ly) ** 2;
			if (d <= dist) { dist = d; best = i; }
		});
		return best;
	}

	render(skin) {
		const r = skin.renderer, w = this._w, k = skin.colors;
		skin.drawGraph(this, [0.25, 0.5, 0.75], [0.25, 0.5, 0.75]);
		r.pushClip();
		r.clipTo(1, 1, w - 2, this._h - 2);
		const pts = [], steps = Math.max(8, Math.ceil((w - INSET * 2) / 2));
		for (let i = 0; i <= steps; i++) {
			const x = i / steps;
			pts.push(...this.#toScreen({ x, y: this.evaluate(x) }));
		}
		r.drawPolyline(pts, 1.75, k.accent);
		this._points.forEach((p, i) => {
			const [sx, sy] = this.#toScreen(p);
			skin.drawHandle(sx, sy, 8, null, i === this._selected, i === this._hover);
		});
		r.popClip();
	}

	// --- interaction -------------------------------------------------------------------------

	get capturesTouchDrag() { return this._drag; }

	onMouseMoved(x, y) {
		const p = this.canvasPosToLocal(x, y);
		if (this._drag && this._selected >= 0) {
			const q = this.#fromScreen(p.x, p.y), pts = this._points, i = this._selected;
			const end = this.lockEnds && (i === 0 || i === pts.length - 1);
			// Points cannot pass their neighbours.
			const lo = i > 0 ? pts[i - 1].x : 0, hi = i < pts.length - 1 ? pts[i + 1].x : 1;
			pts[i] = { x: end ? pts[i].x : clamp(q.x, lo, hi), y: q.y };
			this.#changed();
			return;
		}
		const hover = this.#pointAt(p.x, p.y);
		if (hover !== this._hover) {
			this._hover = hover;
			this.cursor = hover >= 0 ? CursorType.SizeAll : CursorType.Normal;
			this.updateCursor();
			this.redraw();
		}
	}

	onMouseClickLeft(x, y, down) {
		const p = this.canvasPosToLocal(x, y);
		if (down) {
			this._selected = this.#pointAt(p.x, p.y);
			this._drag = this._selected >= 0;
			if (this._drag) State.mouseFocus = this;
			this.redraw();
		} else if (this._drag) {
			this._drag = false;
			State.mouseFocus = null;
			this.onFinishChange.call(this, { points: this.points });
		}
	}

	onMouseDoubleClickLeft(x, y) {
		const p = this.canvasPosToLocal(x, y), i = this.#pointAt(p.x, p.y);
		if (i >= 0) return this.removePoint(i);
		const q = this.#fromScreen(p.x, p.y);
		this._points.push(q);
		this._points.sort((a, b) => a.x - b.x);
		this._selected = this._points.indexOf(q);
		this.#changed();
		this.onFinishChange.call(this, { points: this.points });
	}

	onMouseClickRight(x, y, down) {
		if (!down) return;
		const p = this.canvasPosToLocal(x, y), i = this.#pointAt(p.x, p.y);
		if (i >= 0) this.removePoint(i);
	}

	/** Removes point `i` (the end points stay while `lockEnds`). */
	removePoint(i) {
		const n = this._points.length;
		if (n <= 2 || (this.lockEnds && (i === 0 || i === n - 1))) return;
		this._points.splice(i, 1);
		this._selected = -1;
		this._hover = -1;
		this.#changed();
		this.onFinishChange.call(this, { points: this.points });
	}

	onCaptureLost() { this._drag = false; }

	onKeyDelete(down) {
		if (down && this._selected >= 0) this.removePoint(this._selected);
		return true;
	}
	onKeyBackspace(down) { return this.onKeyDelete(down); }
	#nudge(dx, dy) {
		const i = this._selected;
		if (i < 0) return true;
		const pts = this._points, step = Input.isShiftDown ? 0.1 : 0.01;
		const end = this.lockEnds && (i === 0 || i === pts.length - 1);
		const lo = i > 0 ? pts[i - 1].x : 0, hi = i < pts.length - 1 ? pts[i + 1].x : 1;
		pts[i] = { x: end ? pts[i].x : clamp(pts[i].x + dx * step, lo, hi), y: clamp(pts[i].y + dy * step * (this.yMax - this.yMin), this.yMin, this.yMax) };
		this.#changed();
		return true;
	}
	onKeyLeft(down) { return down ? this.#nudge(-1, 0) : true; }
	onKeyRight(down) { return down ? this.#nudge(1, 0) : true; }
	onKeyUp(down) { return down ? this.#nudge(0, 1) : true; }
	onKeyDown(down) { return down ? this.#nudge(0, -1) : true; }
	onKeyTab(down) {
		// Tab steps through the points before leaving the control.
		if (down && !Input.isShiftDown && this._selected < this._points.length - 1) {
			this._selected++;
			this.redraw();
			return true;
		}
		return super.onKeyTab(down);
	}
}

// ----------------------------------------------------------------------------------------------

const BAR_MARGIN = 14;

/**
 * A colour gradient with alpha, edited by its stops: drag a stop along the
 * bar (or off it, to remove it), click the bar to add one, double-click a
 * stop to change its colour, Delete removes the selected stop.
 *
 *     const gradient = new GradientEditor(panel);
 *     gradient.stops = [{ t: 0, color: '#000000' }, { t: 1, color: '#ffffff' }];
 *     const rgba = gradient.toArray(256); // Uint8Array for a 256×1 texture
 */
export class GradientEditor extends Base {
	constructor(parent, name) {
		super(parent, name);
		this._stops = [{ t: 0, color: Colors.Black }, { t: 1, color: Colors.White }];
		this._selected = -1;
		this._drag = null;
		this.onChange = new Event();
		this.onFinishChange = new Event();
		this.mouseInputEnabled = true;
		this.keyboardInputEnabled = true;
		this.tabable = true;
		this.setSize(200, 40);
	}

	/** Stops sorted by position: `{ t, color }` with t in [0, 1]; colours may be any colour value. */
	get stops() { return this._stops.map(s => ({ t: s.t, color: s.color })); }
	set stops(stops) {
		this._stops = stops.map(s => ({ t: clamp(s.t, 0, 1), color: Color.from(s.color) })).sort((a, b) => a.t - b.t);
		this._selected = -1;
		this.redraw();
	}

	/** The colour at `t`, interpolated between the stops. */
	evaluate(t) {
		const s = this._stops, n = s.length;
		if (!n) return Colors.Transparent;
		if (t <= s[0].t) return s[0].color;
		if (t >= s[n - 1].t) return s[n - 1].color;
		let k = 0;
		while (k < n - 2 && t > s[k + 1].t) k++;
		const a = s[k], b = s[k + 1], span = b.t - a.t;
		return span > 0 ? a.color.lerp(b.color, (t - a.t) / span) : b.color;
	}

	/** `n` RGBA texels (straight alpha) sampling the gradient from 0 to 1. */
	toArray(n = 256) {
		const out = new Uint8Array(n * 4);
		for (let i = 0; i < n; i++) {
			const c = this.evaluate(i / (n - 1));
			out.set([c.r, c.g, c.b, c.a], i * 4);
		}
		return out;
	}

	/** A CSS linear-gradient() equivalent. */
	toCSS(angle = '90deg') {
		return `linear-gradient(${angle}, ${this._stops.map(s => `${s.color.toString()} ${(s.t * 100).toFixed(1)}%`).join(', ')})`;
	}

	get #bar() { return { x: PAD + 4, y: 2, w: this._w - PAD * 2 - 8, h: Math.max(8, this._h - BAR_MARGIN - 4) }; }

	render(skin) {
		const r = skin.renderer, b = this.#bar, s = this._stops, k = skin.colors;
		r.pushClip();
		r.clipTo(b.x, b.y, b.w, b.h);
		skin.drawChecker(b.x, b.y, b.w, b.h, 6);
		r.popClip();
		if (s.length) {
			const first = s[0], last = s.at(-1);
			if (first.t > 0) {
				r.setDrawColor(first.color);
				r.drawFilledRect(b.x, b.y, first.t * b.w, b.h);
			}
			for (let i = 0; i < s.length - 1; i++) {
				const x0 = b.x + s[i].t * b.w, x1 = b.x + s[i + 1].t * b.w;
				r.drawGradientRect(x0, b.y, x1 - x0, b.h, s[i].color, s[i + 1].color, s[i].color, s[i + 1].color);
			}
			if (last.t < 1) {
				r.setDrawColor(last.color);
				r.drawFilledRect(b.x + last.t * b.w, b.y, (1 - last.t) * b.w, b.h);
			}
		}
		r.setDrawColor(k.border);
		r.drawLinedRect(b.x, b.y, b.w, b.h);
		s.forEach((stop, i) => {
			const x = Math.round(b.x + stop.t * b.w), y = b.y + b.h + 6;
			r.setDrawColor(i === this._selected ? k.accent : k.border);
			r.drawFilledRect(x, b.y + b.h, 1, y - 3 - (b.y + b.h));
			skin.drawHandle(x + 0.5, y, 9, stop.color.withAlpha(255), i === this._selected, false);
		});
	}

	#stopAt(lx, ly) {
		const b = this.#bar;
		if (ly < b.y + b.h - 2) return -1;
		let best = -1, dist = 7;
		this._stops.forEach((s, i) => {
			const d = Math.abs(b.x + s.t * b.w - lx);
			if (d <= dist) { dist = d; best = i; }
		});
		return best;
	}

	get capturesTouchDrag() { return !!this._drag; }

	onMouseClickLeft(x, y, down) {
		const p = this.canvasPosToLocal(x, y), b = this.#bar;
		if (down) {
			let i = this.#stopAt(p.x, p.y);
			if (i < 0) {
				// A click on the bar adds a stop with the colour already there.
				const t = clamp((p.x - b.x) / b.w, 0, 1);
				const stop = { t, color: this.evaluate(t) };
				this._stops.push(stop);
				this._stops.sort((a, c) => a.t - c.t);
				i = this._stops.indexOf(stop);
				this.#changed();
			}
			this._selected = i;
			this._drag = { removed: null };
			State.mouseFocus = this;
			this.redraw();
		} else if (this._drag) {
			this._drag = null;
			State.mouseFocus = null;
			this.onFinishChange.call(this, { stops: this.stops });
		}
	}

	onMouseMoved(x, y) {
		const drag = this._drag;
		if (!drag || this._selected < 0 && !drag.removed) return;
		const p = this.canvasPosToLocal(x, y), b = this.#bar;
		const away = p.y > this._h + 24 || p.y < -24;
		// Dragging a stop well off the bar removes it; bringing it back restores it.
		if (away && !drag.removed && this._stops.length > 2) {
			drag.removed = this._stops.splice(this._selected, 1)[0];
			this._selected = -1;
			return this.#changed();
		}
		if (!away && drag.removed) {
			this._stops.push(drag.removed);
			drag.removed = null;
		}
		const stop = this._stops[this._selected] ?? this._stops.at(-1);
		stop.t = clamp((p.x - b.x) / b.w, 0, 1);
		this._stops.sort((a, c) => a.t - c.t);
		this._selected = this._stops.indexOf(stop);
		this.#changed();
	}

	onCaptureLost() { this._drag = null; }

	onMouseDoubleClickLeft(x, y) {
		const p = this.canvasPosToLocal(x, y), i = this.#stopAt(p.x, p.y);
		if (i < 0) return;
		this._selected = i;
		this.editStopColor(i);
	}

	/** Opens a colour popup for stop `i`. */
	editStopColor(i) {
		const stop = this._stops[i];
		if (!stop) return;
		openColorPopup(this, stop.color, {
			onChange: c => { stop.color = c; this.#changed(); },
			onFinishChange: () => this.onFinishChange.call(this, { stops: this.stops }),
		});
	}

	#changed() {
		this.redraw();
		this.onChange.call(this, { stops: this.stops });
	}

	onKeyDelete(down) {
		if (down && this._selected >= 0 && this._stops.length > 2) {
			this._stops.splice(this._selected, 1);
			this._selected = -1;
			this.#changed();
			this.onFinishChange.call(this, { stops: this.stops });
		}
		return true;
	}
	onKeyBackspace(down) { return this.onKeyDelete(down); }
	onKeyReturn(down) {
		if (!down && this._selected >= 0) this.editStopColor(this._selected);
		return true;
	}
	#nudge(dir) {
		const stop = this._stops[this._selected];
		if (!stop) return true;
		stop.t = clamp(stop.t + dir * (Input.isShiftDown ? 0.1 : 0.01), 0, 1);
		this._stops.sort((a, c) => a.t - c.t);
		this._selected = this._stops.indexOf(stop);
		this.#changed();
		return true;
	}
	onKeyLeft(down) { return down ? this.#nudge(-1) : true; }
	onKeyRight(down) { return down ? this.#nudge(1) : true; }
}
