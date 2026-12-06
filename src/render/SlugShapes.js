import {
	OpenSlugVectorBuilder,
	SlugTextureAtlasBuilder,
	makeEllipseContour,
	makeRectContour,
	strokeContours,
} from 'openslug';

const MAX_CACHED_SHAPES = 1024;
const MAX_POLYLINE_ALBUMS = 64;

/**
 * Reverses contour winding (reversing curve order and swapping p1/p3 of each
 * quadratic Bézier) so an inner contour punches a clean hole under OpenSlug's
 * nonzero winding rule.
 * @param {import('openslug').Contour} contour
 * @returns {import('openslug').Contour}
 */
function reverseContour(contour) {
	const src = contour.curves;
	const n = src.length;
	const out = new Array(n);
	for (let i = 0; i < n; i++) {
		const c = src[n - 1 - i];
		out[i] = c.isLine
			? { x1: c.x3, y1: c.y3, x2: c.x1, y2: c.y1, x3: c.x1, y3: c.y1, isLine: true }
			: { x1: c.x3, y1: c.y3, x2: c.x2, y2: c.y2, x3: c.x1, y3: c.y1, isLine: false };
	}
	return { curves: out };
}

/**
 * Appends an exact quadratic Bézier circular arc (<= 30° per segment) around
 * `(cx, cy)` of radius `r` from angle `a0` to `a1` (radians).
 * @param {import('openslug').QuadraticCurve[]} out
 */
function appendExactArc(out, cx, cy, r, a0, a1) {
	const d = a1 - a0;
	if (Math.abs(d) < 1e-6 || r <= 1e-6) return;
	const segs = Math.max(1, Math.ceil(Math.abs(d) / (Math.PI / 6)));
	const step = d / segs;
	const tanHalf = Math.tan(step * 0.5);
	for (let i = 0; i < segs; i++) {
		const s0 = a0 + i * step;
		const s1 = s0 + step;
		const x1 = cx + r * Math.cos(s0), y1 = cy + r * Math.sin(s0);
		const x3 = cx + r * Math.cos(s1), y3 = cy + r * Math.sin(s1);
		const x2 = x1 - r * Math.sin(s0) * tanHalf;
		const y2 = y1 + r * Math.cos(s0) * tanHalf;
		out.push({ x1, y1, x2, y2, x3, y3 });
	}
}

/**
 * Builds an exact quadratic Bézier contour for a round-capped circular arc on
 * the unit circle (`r = 1`), sweeping from angle `0` to `sweep` with half-width `h`.
 * Zero polygonal flattening and zero internal joint seams.
 * @param {number} sweep positive sweep angle in radians (0 < sweep < 2π)
 * @param {number} h half stroke thickness relative to unit radius
 * @returns {import('openslug').Contour}
 */
function makeRoundArcContour(sweep, h) {
	const curves = [];
	const rOut = 1 + h;
	const rIn = Math.max(1e-4, 1 - h);
	const ex = Math.cos(sweep), ey = Math.sin(sweep);
	// Outer arc 0 -> sweep
	appendExactArc(curves, 0, 0, rOut, 0, sweep);
	// End semicircular cap centered at (cos(sweep), sin(sweep)) from sweep -> sweep + π
	appendExactArc(curves, ex, ey, h, sweep, sweep + Math.PI);
	// Inner arc sweep -> 0
	appendExactArc(curves, 0, 0, rIn, sweep, 0);
	// Start semicircular cap centered at (1, 0) from π -> 2π
	appendExactArc(curves, 1, 0, h, Math.PI, Math.PI * 2);
	return { curves };
}

/**
 * Caches compiled OpenSlug vector shapes (rounded rectangles, hollow borders,
 * circles, annuli, round-capped lines, exact circular arcs, short polylines)
 * inside a shared `SlugTextureAtlasBuilder`, plus an LRU cache of direct-stroke
 * (`SLUG_STROKE`) albums for longer dynamic polylines (plots, curve editors).
 */
export class SlugShapeCache {
	constructor() {
		this._initAtlas();
		/** @type {Map<string, { album: import('openslug').SlugAlbumData, gpu: import('openslug').OpenSlugGPUTextures | null, usedFrame: number }>} */
		this._polylines = new Map();
		/** @type {import('openslug').OpenSlugGPUTextures[]} */
		this._retired = [];
		this._frame = 0;
		this.atlasResetPending = false;
	}

	_initAtlas() {
		this._atlas = new SlugTextureAtlasBuilder('rgba32float');
		/** @type {Map<string, import('openslug').SlugShapeData>} */
		this._shapes = new Map();
		this._dirty = true;
		/** @type {import('openslug').OpenSlugGPUTextures | null} */
		this._gpuTextures = null;
		// Permanent canonical unit circle (radius 1 centered at origin).
		this.unitCircle = this._atlas.addShape([makeEllipseContour(0, 0, 1, 1)], {
			polyVertexCount: 0,
			maxBands: 16,
		});
	}

	/** Advances the frame counter and frees GPU textures retired at least one frame ago. */
	beginFrame() {
		this._frame++;
		if (this._retired.length) {
			for (const tex of this._retired) tex.destroy();
			this._retired.length = 0;
		}
	}

	/**
	 * Resets the cached UI shape atlas when it exceeds `MAX_CACHED_SHAPES`.
	 * Returns true if a reset occurred (caller must bump its replay generation).
	 */
	resetIfNeeded() {
		if (!this.atlasResetPending) return false;
		this.atlasResetPending = false;
		if (this._gpuTextures) this._retired.push(this._gpuTextures);
		this._initAtlas();
		return true;
	}

	/**
	 * Returns the current GPU curve/band textures for the shared UI shape atlas,
	 * uploading only when new shapes were added since the last upload.
	 * @param {import('openslug').OpenSlugRenderer} openSlug
	 */
	ensureTextures(openSlug) {
		if (!this._dirty && this._gpuTextures) return this._gpuTextures;
		if (this._gpuTextures) this._retired.push(this._gpuTextures);
		const texData = this._atlas.buildTextures();
		this._gpuTextures = openSlug.createTextures(texData, 'gwen-slug-shapes');
		this._dirty = false;
		return this._gpuTextures;
	}

	/** @param {string} key @param {() => import('openslug').Contour[]} buildContours */
	#cachedShape(key, buildContours) {
		let shape = this._shapes.get(key);
		if (shape) return shape;
		shape = this._atlas.addShape(buildContours(), {
			polyVertexCount: 0,
			maxBands: 16,
		});
		this._shapes.set(key, shape);
		this._dirty = true;
		if (this._shapes.size >= MAX_CACHED_SHAPES) this.atlasResetPending = true;
		return shape;
	}

	/**
	 * Normalized filled rounded rectangle (`max(dw, dh) = 1`).
	 * @returns {{ shape: import('openslug').SlugShapeData, scale: number, nw: number, nh: number }}
	 */
	roundedRect(dw, dh, radius) {
		const scale = Math.max(dw, dh);
		const nw = dw / scale, nh = dh / scale;
		const nr = Math.max(0, Math.min(radius / scale, nw * 0.5, nh * 0.5));
		const qW = Math.round(nw * 2048), qH = Math.round(nh * 2048), qR = Math.round(nr * 2048);
		const shape = this.#cachedShape(`rr|${qW}|${qH}|${qR}`, () => [makeRectContour(0, 0, qW / 2048, qH / 2048, qR / 2048, qR / 2048)]);
		return { shape, scale, nw: qW / 2048, nh: qH / 2048 };
	}

	/**
	 * Normalized hollow rounded-rectangle border ring (`max(dw, dh) = 1`),
	 * drawn inside `[0, dw] × [0, dh]` with thickness `bw`.
	 * @returns {{ shape: import('openslug').SlugShapeData, scale: number }}
	 */
	roundedRectRing(dw, dh, radius, bw) {
		if (bw * 2 >= dw || bw * 2 >= dh) return this.roundedRect(dw, dh, radius);
		const scale = Math.max(dw, dh);
		const nw = dw / scale, nh = dh / scale;
		const nr = Math.max(0, Math.min(radius / scale, nw * 0.5, nh * 0.5));
		const nb = bw / scale;
		const qW = Math.round(nw * 2048), qH = Math.round(nh * 2048), qR = Math.round(nr * 2048), qB = Math.max(1, Math.round(nb * 2048));
		const shape = this.#cachedShape(`rb|${qW}|${qH}|${qR}|${qB}`, () => {
			const w = qW / 2048, h = qH / 2048, r = qR / 2048, b = qB / 2048;
			const iw = w - b * 2, ih = h - b * 2;
			if (iw <= 1e-5 || ih <= 1e-5) return [makeRectContour(0, 0, w, h, r, r)];
			const ir = Math.max(0, r - b);
			return [
				makeRectContour(0, 0, w, h, r, r),
				reverseContour(makeRectContour(b, b, iw, ih, ir, ir)),
			];
		});
		return { shape, scale };
	}

	/**
	 * Normalized hollow circle ring / annulus (outer radius `1`, inner radius `1 - bw/radius`).
	 */
	circleRing(radius, bw) {
		if (bw >= radius) return this.unitCircle;
		const innerRatio = Math.max(1e-4, (radius - bw) / radius);
		const qI = Math.round(innerRatio * 2048);
		return this.#cachedShape(`cr|${qI}`, () => {
			const rIn = qI / 2048;
			return [
				makeEllipseContour(0, 0, 1, 1),
				reverseContour(makeEllipseContour(0, 0, rIn, rIn)),
			];
		});
	}

	/**
	 * Normalized round-capped capsule extending from `(0, 0)` to `(len / scale, 0)`
	 * with half-width `hw / scale`.
	 * @returns {{ shape: import('openslug').SlugShapeData, scale: number }}
	 */
	capsule(len, hw) {
		const ratio = len / Math.max(hw, 1e-4);
		const q = Math.round(ratio * 128);
		const r = q / 128;
		const total = r + 2;
		const scale = hw * total;
		const shape = this.#cachedShape(`ln|${q}`, () => {
			const rad = 1 / total;
			return [makeRectContour(-rad, -rad, 1, 2 * rad, rad, rad)];
		});
		return { shape, scale };
	}

	/**
	 * Normalized exact quadratic Bézier round-capped circular arc on the unit
	 * circle sweeping `0 .. sweep` (radians) with stroke thickness `width / radius`.
	 */
	circularArc(sweep, widthRatio) {
		const clampedSweep = Math.min(Math.abs(sweep), Math.PI * 2);
		const qW = Math.max(1, Math.round(widthRatio * 512));
		if (clampedSweep >= Math.PI * 2 - 1e-3) {
			return this.#cachedShape(`arcfull|${qW}`, () => {
				const h = (qW / 512) * 0.5;
				const rOut = 1 + h, rIn = 1 - h;
				if (rIn <= 1e-4) return [makeEllipseContour(0, 0, rOut, rOut)];
				return [
					makeEllipseContour(0, 0, rOut, rOut),
					reverseContour(makeEllipseContour(0, 0, rIn, rIn)),
				];
			});
		}
		const qS = Math.max(1, Math.round(clampedSweep * 512));
		return this.#cachedShape(`arc|${qS}|${qW}`, () => [makeRoundArcContour(qS / 512, (qW / 512) * 0.5)]);
	}

	/**
	 * Normalized stroked short polyline (<= 6 vertices: chevrons, check marks, UI symbols)
	 * cached in the shared UI shape atlas.
	 * @param {number[]} pts device-pixel interleaved `[x0, y0, x1, y1, ...]`
	 * @param {number} width stroke width in device pixels
	 */
	shortPolyline(pts, width) {
		let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
		for (let i = 0; i < pts.length; i += 2) {
			const x = pts[i], y = pts[i + 1];
			if (x < minX) minX = x;
			if (y < minY) minY = y;
			if (x > maxX) maxX = x;
			if (y > maxY) maxY = y;
		}
		const span = Math.max(maxX - minX, maxY - minY, width, 1);
		const inv = 1 / span;
		let key = `pl|${Math.round(width * inv * 512)}`;
		const norm = new Array(pts.length);
		for (let i = 0; i < pts.length; i += 2) {
			const qx = Math.round((pts[i] - minX) * inv * 512);
			const qy = Math.round((pts[i + 1] - minY) * inv * 512);
			key += `|${qx},${qy}`;
			norm[i] = qx / 512;
			norm[i + 1] = qy / 512;
		}
		const shape = this.#cachedShape(key, () => {
			const curves = [];
			for (let i = 2; i < norm.length; i += 2) {
				curves.push({ x1: norm[i - 2], y1: norm[i - 1], x2: norm[i], y2: norm[i + 1], x3: norm[i], y3: norm[i + 1], isLine: true });
			}
			const w = Math.max(1 / 512, Math.round(width * inv * 512) / 512);
			return strokeContours([{ curves }], [false], { width: w, cap: 'round', join: 'round' });
		});
		return { shape, minX, minY, scale: span };
	}

	/**
	 * Compiles or fetches from LRU cache a multi-segment polyline as an OpenSlug
	 * `SLUG_STROKE` direct-stroke ribbon album (zero joint beads, exact round caps & joins).
	 * Coordinates are stored relative to `(minX, minY)` so moving/scrolling a plot or curve
	 * editor hits the exact same cached GPU album!
	 * @param {number[]} pts device-pixel interleaved `[x0, y0, ...]`
	 * @param {number} width device-pixel stroke width
	 * @param {number} rgba packed RGBA8 color
	 * @param {import('openslug').OpenSlugRenderer} openSlug
	 */
	longPolyline(pts, width, rgba, openSlug) {
		let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
		for (let i = 0; i < pts.length; i += 2) {
			const x = pts[i], y = pts[i + 1];
			if (x < minX) minX = x;
			if (y < minY) minY = y;
			if (x > maxX) maxX = x;
			if (y > maxY) maxY = y;
		}
		const qw = Math.round(width * 8);
		let h1 = (qw * 2654435761) ^ (rgba >>> 0);
		let h2 = 0x811c9dc5 ^ pts.length;
		for (let i = 0; i < pts.length; i += 2) {
			const rx = Math.round((pts[i] - minX) * 4);
			const ry = Math.round((pts[i + 1] - minY) * 4);
			h1 = Math.imul(h1 ^ rx, 16777619) >>> 0;
			h1 = Math.imul(h1 ^ ry, 16777619) >>> 0;
			h2 = Math.imul((h2 + rx) ^ (ry * 31), 2246822519) >>> 0;
		}
		const key = `${pts.length}|${qw}|${rgba}|${h1}|${h2}`;
		let entry = this._polylines.get(key);
		if (entry) {
			entry.usedFrame = this._frame;
			// Refresh LRU position
			this._polylines.delete(key);
			this._polylines.set(key, entry);
			if (!entry.gpu && openSlug) entry.gpu = openSlug.createTextures(entry.album.textures, 'gwen-slug-polyline');
			return { entry, album: entry.album, minX, minY, maxX, maxY };
		}

		const vecPts = [];
		for (let i = 0; i < pts.length; i += 2) {
			vecPts.push({ x: pts[i] - minX, y: pts[i + 1] - minY });
		}
		const r = (rgba & 255) / 255;
		const g = ((rgba >>> 8) & 255) / 255;
		const b = ((rgba >>> 16) & 255) / 255;
		const a = ((rgba >>> 24) & 255) / 255;
		const vb = new OpenSlugVectorBuilder('rgba32float');
		vb.strokePolyline(vecPts, {
			width,
			cap: 'round',
			join: 'round',
			color: { r, g, b, a },
		});
		const album = vb.build();
		const gpu = openSlug ? openSlug.createTextures(album.textures, 'gwen-slug-polyline') : null;
		entry = { album, gpu, usedFrame: this._frame };
		this._polylines.set(key, entry);

		// Evict oldest LRU entries beyond capacity (retiring GPU textures for next frame).
		if (this._polylines.size > MAX_POLYLINE_ALBUMS) {
			for (const [oldKey, oldEntry] of this._polylines) {
				if (this._polylines.size <= MAX_POLYLINE_ALBUMS) break;
				if (oldEntry.usedFrame >= this._frame - 1) continue; // Keep entries potentially replayed from previous frame.
				if (oldEntry.gpu) this._retired.push(oldEntry.gpu);
				this._polylines.delete(oldKey);
			}
		}
		return { entry, album, minX, minY, maxX, maxY };
	}

	/** Drops GPU texture handles after a GPUDevice loss while keeping CPU shape atlas intact. */
	onDeviceLost() {
		this._gpuTextures = null;
		this._dirty = true;
		this._retired.length = 0;
		for (const entry of this._polylines.values()) entry.gpu = null;
	}

	/** Releases all owned GPU resources. */
	destroy() {
		this._gpuTextures?.destroy();
		this._gpuTextures = null;
		for (const tex of this._retired) tex.destroy();
		this._retired.length = 0;
		for (const entry of this._polylines.values()) entry.gpu?.destroy();
		this._polylines.clear();
	}
}
