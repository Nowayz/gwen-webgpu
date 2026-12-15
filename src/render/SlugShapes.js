import {
	GlyphShaderFlags,
	OpenSlugVectorBuilder,
	ShaderFlags,
	SlugTextureAtlasBuilder,
	makeEllipseContour,
	makeRectContour,
	strokeContours,
} from 'openslug';

const MAX_CACHED_SHAPES = 1024;
const MAX_POLYLINE_ALBUMS = 64;

/**
 * Precomputed, transform-independent OpenSlug vertex metadata for one cached
 * axis-aligned bounding-rect shape (`polyVertexCount: 0`).
 * @param {import('openslug').SlugShapeData} shape
 */
function buildShapeInfo(shape) {
	const emOrigX = shape.emOriginX ?? 0;
	const emOrigY = shape.emOriginY ?? 0;
	const bScaleX = Number.isFinite(shape.bandScaleX) ? shape.bandScaleX : 0;
	const bScaleY = Number.isFinite(shape.bandScaleY) ? shape.bandScaleY : 0;
	const minX = shape.bounds.minX, minY = shape.bounds.minY;
	const maxX = shape.bounds.maxX, maxY = shape.bounds.maxY;
	const bOffX = Number.isFinite(minX) ? (emOrigX - minX) * bScaleX : 0;
	const bOffY = Number.isFinite(minY) ? (emOrigY - minY) * bScaleY : 0;
	const bandMaxX = Math.max(0, shape.bandCountX - 1);
	const bandMaxY = Math.max(0, shape.bandCountY - 1);
	const isMulticolor = shape.isMulticolor === true;
	const locX = isMulticolor && shape.colorBandLocX !== undefined ? shape.colorBandLocX : shape.bandLocX;
	const locY = isMulticolor && shape.colorBandLocY !== undefined ? shape.colorBandLocY : shape.bandLocY;
	const glyphLoc = (((locY & 0xffff) << 16) | (locX & 0xffff)) >>> 0;
	const bandMaxFlags = ((((bandMaxY & 0xff) | shape.shaderFlags) << 16) | (bandMaxX & 0xffff)) >>> 0;
	let meshShaderFlags = 0;
	if (shape.shaderFlags & GlyphShaderFlags.Linear) meshShaderFlags |= ShaderFlags.Linear;
	if (isMulticolor) meshShaderFlags |= ShaderFlags.Multicolor;
	if (shape.shaderFlags & GlyphShaderFlags.EvenOdd) meshShaderFlags |= ShaderFlags.EvenOdd;
	if (shape.shaderFlags >>> GlyphShaderFlags.GradientShift) meshShaderFlags |= ShaderFlags.Gradient;
	const valid = shape.bandCountX > 0 && shape.bandCountY > 0
		&& maxX > minX && maxY > minY
		&& Number.isFinite(bOffX) && Number.isFinite(bOffY);
	return {
		shape,
		valid,
		minX, minY, maxX, maxY,
		emOrigX, emOrigY,
		bScaleX, bScaleY, bOffX, bOffY,
		glyphLoc, bandMaxFlags, meshShaderFlags,
	};
}

/** @typedef {ReturnType<typeof buildShapeInfo>} ShapeRenderInfo */

/**
 * Removes degenerate zero-length line segments and snaps each curve's start point
 * bit-for-bit to the previous curve's end point. OpenSlug's sign-bit winding rule
 * requires closed contours to share exact vertex values; trig rounding gaps like
 * `sin(π) ≈ -1e-16` between adjacent arc segments otherwise let horizontal or
 * vertical rays slip through on exact symmetry axes (e.g. 1px snapped lines/pills).
 * @param {import('openslug').Contour} contour
 * @returns {import('openslug').Contour}
 */
function stitchContour(contour) {
	const raw = contour.curves;
	const curves = [];
	for (let i = 0; i < raw.length; i++) {
		const c = raw[i];
		const isLine = c.isLine || (c.x2 === c.x3 && c.y2 === c.y3) || (c.x2 === c.x1 && c.y2 === c.y1);
		if (isLine && Math.abs(c.x3 - c.x1) < 1e-12 && Math.abs(c.y3 - c.y1) < 1e-12) continue;
		curves.push({ x1: c.x1, y1: c.y1, x2: c.x2, y2: c.y2, x3: c.x3, y3: c.y3, isLine: c.isLine });
	}
	const n = curves.length;
	for (let i = 0; i < n; i++) {
		const prev = curves[(i + n - 1) % n];
		const cur = curves[i];
		cur.x1 = prev.x3;
		cur.y1 = prev.y3;
		if (cur.isLine) {
			cur.x2 = cur.x3;
			cur.y2 = cur.y3;
		}
	}
	return { curves };
}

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
		// Scratch outputs populated by the zero-allocation `*Info()` lookups.
		this.lastScale = 1;
		this.lastNw = 1;
		this.lastNh = 1;
		this.lastMinX = 0;
		this.lastMinY = 0;
		this._polyScratch = new Int32Array(16);
	}

	_initAtlas() {
		this._atlas = new SlugTextureAtlasBuilder('rgba32float');
		/** @type {Map<number, ShapeRenderInfo>} */
		this._rrMap = new Map();
		/** @type {Map<number, ShapeRenderInfo>} */
		this._rbMap = new Map();
		/** @type {Map<number, ShapeRenderInfo>} */
		this._crMap = new Map();
		/** @type {Map<number, ShapeRenderInfo>} */
		this._capMap = new Map();
		/** @type {Map<number, ShapeRenderInfo>} */
		this._arcFullMap = new Map();
		/** @type {Map<number, ShapeRenderInfo>} */
		this._arcMap = new Map();
		/** @type {Map<string, ShapeRenderInfo>} */
		this._shapes = new Map();
		this._shapeCount = 0;
		this._dirty = true;
		/** @type {import('openslug').OpenSlugGPUTextures | null} */
		this._gpuTextures = null;
		// Permanent canonical unit circle (radius 1 centered at origin).
		this.unitCircle = this._atlas.addShape([makeEllipseContour(0, 0, 1, 1)], {
			polyVertexCount: 0,
			maxBands: 16,
		});
		this.unitCircleInfo = buildShapeInfo(this.unitCircle);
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

	/** @param {import('openslug').Contour[]} contours */
	#compileShape(contours) {
		const shape = this._atlas.addShape(contours.map(stitchContour), {
			polyVertexCount: 0,
			maxBands: 16,
		});
		const info = buildShapeInfo(shape);
		this._dirty = true;
		if (++this._shapeCount >= MAX_CACHED_SHAPES) this.atlasResetPending = true;
		return info;
	}

	/**
	 * Zero-allocation lookup for a normalized filled rounded rectangle (`max(dw, dh) = 1`).
	 * Keyed in device pixels so wide controls never suffer quantization drift on straight edges.
	 * Populates `lastScale`, `lastNw`, `lastNh`.
	 * @returns {ShapeRenderInfo}
	 */
	roundedRectInfo(dw, dh, radius) {
		const qW = Math.max(1, Math.round(dw * 2));
		const qH = Math.max(1, Math.round(dh * 2));
		const wPx = qW * 0.5, hPx = qH * 0.5;
		const rPx = Math.round(Math.max(0, Math.min(radius, wPx * 0.5, hPx * 0.5)) * 4) * 0.25;
		const qR = Math.round(rPx * 4);
		const scale = Math.max(wPx, hPx);
		const w = wPx / scale, h = hPx / scale;
		this.lastScale = scale;
		this.lastNw = w;
		this.lastNh = h;
		if (qW < 16384 && qH < 16384 && qR < 16384) {
			const key = (qW * 16384 + qH) * 16384 + qR;
			let info = this._rrMap.get(key);
			if (!info) {
				const r = rPx / scale;
				info = this.#compileShape([makeRectContour(0, 0, w, h, r, r)]);
				this._rrMap.set(key, info);
			}
			return info;
		}
		const sKey = `rr|${qW}|${qH}|${qR}`;
		let info = this._shapes.get(sKey);
		if (!info) {
			const r = rPx / scale;
			info = this.#compileShape([makeRectContour(0, 0, w, h, r, r)]);
			this._shapes.set(sKey, info);
		}
		return info;
	}

	/**
	 * Normalized filled rounded rectangle (`max(dw, dh) = 1`).
	 * @returns {{ shape: import('openslug').SlugShapeData, scale: number, nw: number, nh: number }}
	 */
	roundedRect(dw, dh, radius) {
		const info = this.roundedRectInfo(dw, dh, radius);
		return { shape: info.shape, scale: this.lastScale, nw: this.lastNw, nh: this.lastNh };
	}

	/**
	 * Zero-allocation lookup for a normalized hollow rounded-rectangle border ring.
	 * Keyed in device pixels so outer edges and inner 1px border edges stay pixel-exact
	 * regardless of panel width or aspect ratio. Populates `lastScale`.
	 * @returns {ShapeRenderInfo}
	 */
	roundedRectRingInfo(dw, dh, radius, bw) {
		if (bw * 2 >= dw || bw * 2 >= dh) return this.roundedRectInfo(dw, dh, radius);
		const qW = Math.max(1, Math.round(dw));
		const qH = Math.max(1, Math.round(dh));
		const qB = Math.max(1, Math.round(bw));
		if (qB * 2 >= qW || qB * 2 >= qH) return this.roundedRectInfo(qW, qH, radius);
		const rPx = Math.round(Math.max(0, Math.min(radius, qW * 0.5, qH * 0.5)) * 4) * 0.25;
		const qR = Math.round(rPx * 4);
		const scale = Math.max(qW, qH);
		this.lastScale = scale;
		const build = () => {
			const w = qW / scale, h = qH / scale, r = rPx / scale, b = qB / scale;
			const iw = w - b * 2, ih = h - b * 2;
			let contours;
			if (iw <= 1e-5 || ih <= 1e-5) {
				contours = [makeRectContour(0, 0, w, h, r, r)];
			} else {
				const ir = Math.max(0, r - b);
				contours = [
					makeRectContour(0, 0, w, h, r, r),
					reverseContour(makeRectContour(b, b, iw, ih, ir, ir)),
				];
			}
			return this.#compileShape(contours);
		};
		if (qW < 4096 && qH < 4096 && qR < 4096 && qB < 256) {
			const key = ((qW * 4096 + qH) * 4096 + qR) * 256 + qB;
			let info = this._rbMap.get(key);
			if (!info) {
				info = build();
				this._rbMap.set(key, info);
			}
			return info;
		}
		const sKey = `rb|${qW}|${qH}|${qR}|${qB}`;
		let info = this._shapes.get(sKey);
		if (!info) {
			info = build();
			this._shapes.set(sKey, info);
		}
		return info;
	}

	/**
	 * Normalized hollow rounded-rectangle border ring (`max(dw, dh) = 1`),
	 * drawn inside `[0, dw] × [0, dh]` with thickness `bw`.
	 * @returns {{ shape: import('openslug').SlugShapeData, scale: number }}
	 */
	roundedRectRing(dw, dh, radius, bw) {
		const info = this.roundedRectRingInfo(dw, dh, radius, bw);
		return { shape: info.shape, scale: this.lastScale };
	}

	/**
	 * Zero-allocation lookup for a normalized hollow circle ring / annulus.
	 * @returns {ShapeRenderInfo}
	 */
	circleRingInfo(radius, bw) {
		if (bw >= radius) return this.unitCircleInfo;
		const innerRatio = Math.max(1e-4, (radius - bw) / radius);
		const qI = Math.round(innerRatio * 4096);
		let info = this._crMap.get(qI);
		if (!info) {
			const rIn = qI / 4096;
			info = this.#compileShape([
				makeEllipseContour(0, 0, 1, 1),
				reverseContour(makeEllipseContour(0, 0, rIn, rIn)),
			]);
			this._crMap.set(qI, info);
		}
		return info;
	}

	/**
	 * Normalized hollow circle ring / annulus (outer radius `1`, inner radius `1 - bw/radius`).
	 */
	circleRing(radius, bw) {
		return this.circleRingInfo(radius, bw).shape;
	}

	/**
	 * Zero-allocation lookup for a normalized round-capped capsule. Populates `lastScale`.
	 * @returns {ShapeRenderInfo}
	 */
	capsuleInfo(len, hw) {
		const ratio = len / Math.max(hw, 1e-4);
		const q = Math.round(ratio * 128);
		const total = q / 128 + 2;
		this.lastScale = hw * total;
		let info = this._capMap.get(q);
		if (!info) {
			const rad = 1 / total;
			info = this.#compileShape([makeRectContour(-rad, -rad, 1, 2 * rad, rad, rad)]);
			this._capMap.set(q, info);
		}
		return info;
	}

	/**
	 * Normalized round-capped capsule extending from `(0, 0)` to `(len / scale, 0)`
	 * with half-width `hw / scale`.
	 * @returns {{ shape: import('openslug').SlugShapeData, scale: number }}
	 */
	capsule(len, hw) {
		const info = this.capsuleInfo(len, hw);
		return { shape: info.shape, scale: this.lastScale };
	}

	/**
	 * Zero-allocation lookup for a normalized exact quadratic Bézier round-capped circular arc.
	 * @returns {ShapeRenderInfo}
	 */
	circularArcInfo(sweep, widthRatio) {
		const clampedSweep = Math.min(Math.abs(sweep), Math.PI * 2);
		const qW = Math.max(1, Math.round(widthRatio * 512));
		if (clampedSweep >= Math.PI * 2 - 1e-3) {
			let info = this._arcFullMap.get(qW);
			if (!info) {
				const h = (qW / 512) * 0.5;
				const rOut = 1 + h, rIn = 1 - h;
				const contours = rIn <= 1e-4
					? [makeEllipseContour(0, 0, rOut, rOut)]
					: [makeEllipseContour(0, 0, rOut, rOut), reverseContour(makeEllipseContour(0, 0, rIn, rIn))];
				info = this.#compileShape(contours);
				this._arcFullMap.set(qW, info);
			}
			return info;
		}
		const qS = Math.max(1, Math.round(clampedSweep * 512));
		if (qW < 1048576) {
			const key = qS * 1048576 + qW;
			let info = this._arcMap.get(key);
			if (!info) {
				info = this.#compileShape([makeRoundArcContour(qS / 512, (qW / 512) * 0.5)]);
				this._arcMap.set(key, info);
			}
			return info;
		}
		const sKey = `arc|${qS}|${qW}`;
		let info = this._shapes.get(sKey);
		if (!info) {
			info = this.#compileShape([makeRoundArcContour(qS / 512, (qW / 512) * 0.5)]);
			this._shapes.set(sKey, info);
		}
		return info;
	}

	/**
	 * Normalized exact quadratic Bézier round-capped circular arc on the unit
	 * circle sweeping `0 .. sweep` (radians) with stroke thickness `width / radius`.
	 */
	circularArc(sweep, widthRatio) {
		return this.circularArcInfo(sweep, widthRatio).shape;
	}

	/**
	 * Zero-allocation lookup for a normalized stroked short polyline (<= 6 vertices).
	 * Populates `lastMinX`, `lastMinY`, `lastScale`.
	 * @param {number[] | Float64Array} pts device-pixel interleaved `[x0, y0, x1, y1, ...]`
	 * @param {number} width stroke width in device pixels
	 * @param {number} [len] number of coordinate elements in `pts`
	 * @returns {ShapeRenderInfo}
	 */
	shortPolylineInfo(pts, width, len = pts.length) {
		let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
		for (let i = 0; i < len; i += 2) {
			const x = pts[i], y = pts[i + 1];
			if (x < minX) minX = x;
			if (y < minY) minY = y;
			if (x > maxX) maxX = x;
			if (y > maxY) maxY = y;
		}
		const span = Math.max(maxX - minX, maxY - minY, width, 1);
		const inv = 1 / span;
		const qw = Math.round(width * inv * 512);
		const q = this._polyScratch;
		let key = `pl|${qw}`;
		for (let i = 0; i < len; i += 2) {
			const qx = Math.round((pts[i] - minX) * inv * 512);
			const qy = Math.round((pts[i + 1] - minY) * inv * 512);
			q[i] = qx;
			q[i + 1] = qy;
			key += `|${qx},${qy}`;
		}
		this.lastMinX = minX;
		this.lastMinY = minY;
		this.lastScale = span;
		let info = this._shapes.get(key);
		if (!info) {
			const curves = [];
			for (let i = 2; i < len; i += 2) {
				curves.push({
					x1: q[i - 2] / 512, y1: q[i - 1] / 512,
					x2: q[i] / 512, y2: q[i + 1] / 512,
					x3: q[i] / 512, y3: q[i + 1] / 512,
					isLine: true,
				});
			}
			const w = Math.max(1 / 512, qw / 512);
			info = this.#compileShape(strokeContours([{ curves }], [false], { width: w, cap: 'round', join: 'round' }));
			this._shapes.set(key, info);
		}
		return info;
	}

	/**
	 * Normalized stroked short polyline (<= 6 vertices: chevrons, check marks, UI symbols)
	 * cached in the shared UI shape atlas.
	 * @param {number[]} pts device-pixel interleaved `[x0, y0, x1, y1, ...]`
	 * @param {number} width stroke width in device pixels
	 */
	shortPolyline(pts, width) {
		const info = this.shortPolylineInfo(pts, width);
		return { shape: info.shape, minX: this.lastMinX, minY: this.lastMinY, scale: this.lastScale };
	}

	/**
	 * Zero-allocation lookup for a normalized filled closed polygon.
	 * Populates `lastMinX`, `lastMinY`, `lastScale`, `lastNh`.
	 * @param {number[] | Float64Array} pts device-pixel interleaved `[x0, y0, x1, y1, ...]`
	 * @param {number} [len] number of coordinate elements in `pts`
	 * @returns {ShapeRenderInfo}
	 */
	filledPolygonInfo(pts, len = pts.length) {
		let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
		for (let i = 0; i < len; i += 2) {
			const x = pts[i], y = pts[i + 1];
			if (x < minX) minX = x;
			if (y < minY) minY = y;
			if (x > maxX) maxX = x;
			if (y > maxY) maxY = y;
		}
		const span = Math.max(maxX - minX, maxY - minY, 1);
		const inv = 1 / span;
		const q = len <= this._polyScratch.length ? this._polyScratch : new Int32Array(len);
		let key = 'fp';
		for (let i = 0; i < len; i += 2) {
			const qx = Math.round((pts[i] - minX) * inv * 512);
			const qy = Math.round((pts[i + 1] - minY) * inv * 512);
			q[i] = qx;
			q[i + 1] = qy;
			key += `|${qx},${qy}`;
		}
		this.lastMinX = minX;
		this.lastMinY = minY;
		this.lastScale = span;
		this.lastNh = (maxY - minY) * inv;
		let info = this._shapes.get(key);
		if (!info) {
			const curves = [];
			let area2 = 0;
			for (let i = 0; i < len; i += 2) {
				const j = (i + 2) % len;
				const x1 = q[i] / 512, y1 = q[i + 1] / 512;
				const x3 = q[j] / 512, y3 = q[j + 1] / 512;
				area2 += x1 * y3 - x3 * y1;
				curves.push({ x1, y1, x2: x3, y2: y3, x3, y3, isLine: true });
			}
			const contour = area2 < 0 ? reverseContour({ curves }) : { curves };
			info = this.#compileShape([contour]);
			this._shapes.set(key, info);
		}
		return info;
	}

	/**
	 * Zero-allocation lookup for a normalized closed polygon outline.
	 * Populates `lastMinX`, `lastMinY`, `lastScale`.
	 * @param {number[] | Float64Array} pts device-pixel interleaved `[x0, y0, x1, y1, ...]`
	 * @param {number} width stroke width in device pixels
	 * @param {number} [len] number of coordinate elements in `pts`
	 * @returns {ShapeRenderInfo}
	 */
	closedPolylineInfo(pts, width, len = pts.length) {
		let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
		for (let i = 0; i < len; i += 2) {
			const x = pts[i], y = pts[i + 1];
			if (x < minX) minX = x;
			if (y < minY) minY = y;
			if (x > maxX) maxX = x;
			if (y > maxY) maxY = y;
		}
		const span = Math.max(maxX - minX, maxY - minY, width, 1);
		const inv = 1 / span;
		const qw = Math.round(width * inv * 512);
		const q = len <= this._polyScratch.length ? this._polyScratch : new Int32Array(len);
		let key = `cp|${qw}`;
		for (let i = 0; i < len; i += 2) {
			const qx = Math.round((pts[i] - minX) * inv * 512);
			const qy = Math.round((pts[i + 1] - minY) * inv * 512);
			q[i] = qx;
			q[i + 1] = qy;
			key += `|${qx},${qy}`;
		}
		this.lastMinX = minX;
		this.lastMinY = minY;
		this.lastScale = span;
		let info = this._shapes.get(key);
		if (!info) {
			const curves = [];
			for (let i = 0; i < len; i += 2) {
				const j = (i + 2) % len;
				const x1 = q[i] / 512, y1 = q[i + 1] / 512;
				const x3 = q[j] / 512, y3 = q[j + 1] / 512;
				curves.push({ x1, y1, x2: x3, y2: y3, x3, y3, isLine: true });
			}
			const w = Math.max(1 / 512, qw / 512);
			info = this.#compileShape(strokeContours([{ curves }], [true], { width: w, cap: 'round', join: 'round' }));
			this._shapes.set(key, info);
		}
		return info;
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
