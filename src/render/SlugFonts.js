import {
	GlyphShaderFlags,
	SLUG_POLYGON_TRIANGULATIONS,
	ShaderFlags,
	compileFontToSlug,
	computeTransformedMiterNormals,
	decodeOsf,
	isOsfBuffer,
	layoutText,
	parseSlugFont,
} from 'openslug';

/**
 * Default bundled lossless `.osf` v1 OpenSlug font assets (compiled with `openslug-font`;
 * Ubuntu Regular/Bold under UFL 1.0, IBM Plex Serif & JetBrains Mono NL under SIL OFL 1.1;
 * see `assets/NOTICE.txt`).
 */
export const DEFAULT_FONT_FILES = Object.freeze({
	'sans|0': 'sans-regular.osf',
	'sans|1': 'sans-bold.osf',
	'serif|0': 'serif-regular.osf',
	'mono|0': 'mono-regular.osf',
});

/**
 * Scripts whose glyphs depend on neighbours (combining marks, RTL BiDi,
 * Arabic cursive joining, variation selectors, emoji sequences) and therefore
 * go through OpenSlug's full `layoutText` shaping pipeline.
 */
export const COMPLEX_TEXT = new RegExp('[' +
	'\\u0300-\\u036f\\u1ab0-\\u1aff\\u1dc0-\\u1dff\\u20d0-\\u20ff\\ufe20-\\ufe2f' + // combining marks
	'\\u0590-\\u08ff\\ufb1d-\\ufdff\\ufe70-\\ufeff' + // Hebrew, Arabic and presentation forms
	'\\u0900-\\u0dff\\u0e00-\\u0eff\\u1000-\\u109f\\u1780-\\u17ff' + // Indic, Thai, Lao, Myanmar, Khmer
	'\\u200c-\\u200f\\u202a-\\u202e\\u2066-\\u2069\\ufe00-\\ufe0f' + // joiners, BiDi controls, variation selectors
	']|\\ud83c[\\udde6-\\uddff\\udffb-\\udfff]|\\udb40[\\udc20-\\udc7f]'); // flags, skin tones, tag sequences

const SHAPE_CACHE_ENTRIES = 4096;
const SHAPE_CACHE_CHARS = 600000;
const WIDTH_CACHE_ENTRIES = 32768;
const WIDTH_CACHE_CHARS = 2000000;
const LAZY_PREFIX_MIN = 512;

/** Fast 4-way unrolled proof that every UTF-16 code unit in `text` is pure ASCII (< 128). */
function isPureAscii(text) {
	const n = text.length;
	let i = 0;
	const end4 = n - (n & 3);
	for (; i < end4; i += 4) {
		if ((text.charCodeAt(i) | text.charCodeAt(i + 1) | text.charCodeAt(i + 2) | text.charCodeAt(i + 3)) >= 128) return false;
	}
	for (; i < n; i++) if (text.charCodeAt(i) >= 128) return false;
	return true;
}

/**
 * Compact layout entry for pure-ASCII strings. Stores only `gids` and `pensEm`
 * (2 TypedArrays instead of 6 arrays), materialising `faces`/`advEm`/`index`/`isSurrogate`
 * lazily only if an external caller accesses them, and supports incremental prefix shaping
 * for very long lines so characters past the clip edge are never shaped until scrolled into view.
 */
class AsciiShape {
	/**
	 * @param {SlugFontFace} face
	 * @param {string} text
	 * @param {Int32Array} gids
	 * @param {Float32Array} pensEm
	 * @param {number} count
	 * @param {number} advanceEm
	 * @param {number} prevAscii
	 * @param {boolean} complete
	 */
	constructor(face, text, gids, pensEm, count, advanceEm, prevAscii, complete) {
		this.complex = false;
		this.singleFace = true;
		this.primaryFace = face;
		this._text = text;
		this.gids = gids;
		this.pensEm = pensEm;
		this.count = count;
		this.advanceEm = advanceEm;
		this._prevAscii = prevAscii;
		this.complete = complete;
		this._faces = null;
		this._advEm = null;
		this._index = null;
		this._isSurrogate = null;
	}

	get faces() {
		if (!this._faces || this._faces.length !== this.count) {
			this._faces = new Array(this.count).fill(this.primaryFace);
		}
		return this._faces;
	}

	get advEm() {
		if (!this._advEm || this._advEm.length !== this.count) {
			const n = this.count, text = this._text, adv = this.primaryFace.asciiAdv;
			const out = new Float32Array(n);
			for (let i = 0; i < n; i++) out[i] = adv[text.charCodeAt(i)];
			this._advEm = out;
		}
		return this._advEm;
	}

	get index() {
		if (!this._index || this._index.length !== this.count) {
			const n = this.count;
			const out = n < 65536 ? new Uint16Array(n) : new Uint32Array(n);
			for (let i = 0; i < n; i++) out[i] = i;
			this._index = out;
		}
		return this._index;
	}

	get isSurrogate() {
		if (!this._isSurrogate || this._isSurrogate.length !== this.count) {
			this._isSurrogate = new Uint8Array(this.count);
		}
		return this._isSurrogate;
	}

	/**
	 * Resumes incremental ASCII shaping from `this.count` until `this.advanceEm > limitEm`
	 * (or the end of `this._text` is reached). Returns the number of newly shaped characters.
	 * @param {number} limitEm
	 */
	ensureTo(limitEm) {
		if (this.complete || this.advanceEm > limitEm) return 0;
		const text = this._text, n = text.length, start = this.count;
		const face = this.primaryFace, asciiGid = face.asciiGid, asciiAdv = face.asciiAdv, kern = face.asciiKern;
		let gids = this.gids, pens = this.pensEm;
		let i = start, pen = this.advanceEm, prev = this._prevAscii;
		const grow = need => {
			if (need <= gids.length) return;
			const cap = Math.min(n, Math.max(need, gids.length * 2));
			const ng = new Int32Array(cap); ng.set(gids.subarray(0, i));
			const np = new Float32Array(cap); np.set(pens.subarray(0, i));
			this.gids = gids = ng;
			this.pensEm = pens = np;
		};
		if (kern) {
			while (i < n && pen <= limitEm) {
				if (i >= gids.length) grow(i + 256);
				const c = text.charCodeAt(i);
				if (prev >= 0) pen += kern[(prev << 7) | c];
				gids[i] = asciiGid[c];
				pens[i] = pen;
				pen += asciiAdv[c];
				prev = c;
				i++;
			}
		} else {
			while (i < n && pen <= limitEm) {
				if (i >= gids.length) grow(i + 256);
				const c = text.charCodeAt(i);
				gids[i] = asciiGid[c];
				pens[i] = pen;
				pen += asciiAdv[c];
				i++;
			}
		}
		this.count = i;
		this.advanceEm = pen;
		this._prevAscii = prev;
		if (i >= n) this.complete = true;
		return i - start;
	}
}

const MONO_RE = /^(mono|monospace|ui-monospace|consolas|menlo|courier(\s+new)?|cascadia.*|jetbrains.*|commitmono|fira\s*code|sf\s*mono|dejavu\s*sans\s*mono|liberation\s*mono)$/i;
const SANS_RE = /^(sans|sans-serif|ui-sans-serif|system-ui|-apple-system|blinkmacsystemfont|segoe\s*ui|roboto|inter|arial|helvetica(\s+neue)?|verdana|tahoma|ubuntu|cantarell|noto\s*sans|liberation\s*sans|dejavu\s*sans)$/i;
const SERIF_RE = /^(serif|ui-serif|georgia|times(\s+new\s+roman)?|cambria|garamond|baskerville|palatino|charter|didot|ibm\s*plex\s*serif|plex\s*serif)$/i;
const HEAVY_RE = /\b(impact|arial\s*black|heavy|black)\b/i;

/** @type {Map<string, Promise<import('openslug').SlugFontData>>} */
const parsedUrlCache = new Map();

/**
 * Synchronously detects whether a binary buffer is a `.slug` v7.6 file (`0x736c7567` LE magic)
 * or a raw TrueType/OpenType font (`.ttf`/`.otf`/`.ttc`) and returns `SlugFontData`.
 * For lossless `.osf` v1 buffers (which decompress via async `DecompressionStream`), use
 * `decodeSlugFontBufferAsync()` or `loadSlugFontSource()`.
 * @param {ArrayBuffer | Uint8Array} buffer
 * @returns {import('openslug').SlugFontData}
 */
export function decodeSlugFontBuffer(buffer) {
	const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
	if (isOsfBuffer(bytes)) {
		throw new Error('decodeSlugFontBuffer: .osf v1 buffers require async decoding; use decodeSlugFontBufferAsync() or loadSlugFontSource().');
	}
	if (bytes.byteLength >= 4 && new DataView(bytes.buffer, bytes.byteOffset, 4).getUint32(0, true) === 0x736c7567) {
		const ab = bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength
			? /** @type {ArrayBuffer} */ (bytes.buffer)
			: bytes.slice().buffer;
		return parseSlugFont(ab);
	}
	return compileFontToSlug(bytes).font;
}

/**
 * Detects whether a binary buffer is a lossless `.osf` v1 file (`'osf1'`), a `.slug` v7.6 file,
 * or a raw TrueType/OpenType font (`.ttf`/`.otf`/`.ttc`) and resolves to `SlugFontData`.
 * @param {ArrayBuffer | Uint8Array} buffer
 * @param {import('openslug').OsfCodecOptions} [options]
 * @returns {Promise<import('openslug').SlugFontData>}
 */
export async function decodeSlugFontBufferAsync(buffer, options) {
	const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
	if (isOsfBuffer(bytes)) {
		const decoded = await decodeOsf(bytes, options);
		if (decoded.kind !== 'font') throw new Error('Expected an OpenSlug font (.osf) buffer, got a vector album.');
		return decoded;
	}
	return decodeSlugFontBuffer(bytes);
}

/**
 * Fetches and parses an `.osf`, `.slug`, `.ttf`, `.otf`, or `.ttc` font from `url`.
 * Parsed `SlugFontData` is cached per URL across renderers.
 * @param {string | URL} url
 * @returns {Promise<import('openslug').SlugFontData>}
 */
export function loadSlugFontFromUrl(url) {
	const href = String(url);
	let pending = parsedUrlCache.get(href);
	if (!pending) {
		pending = (async () => {
			const proc = /** @type {any} */ (globalThis).process;
			if (href.startsWith('file://') && proc?.versions?.node) {
				const fsMod = 'node:fs/promises', urlMod = 'node:url', zlibMod = 'node:zlib';
				const [fs, { fileURLToPath }, { inflateRawSync }] = await Promise.all([
					import(fsMod), import(urlMod), import(zlibMod),
				]);
				const data = await fs.readFile(fileURLToPath(href));
				return decodeSlugFontBufferAsync(data, { inflateRaw: d => inflateRawSync(d) });
			}
			const res = await fetch(href);
			if (!res.ok) throw new Error(`Failed to load font ${href} (HTTP ${res.status})`);
			return decodeSlugFontBufferAsync(await res.arrayBuffer());
		})();
		pending.catch(() => { parsedUrlCache.delete(href); });
		parsedUrlCache.set(href, pending);
	}
	return pending;
}

/**
 * Accepts a `SlugFontData`, URL string, `URL`, `ArrayBuffer`, or `Uint8Array`
 * (`.osf`, `.slug`, `.ttf`, `.otf`, or `.ttc`) and resolves to a `SlugFontData`.
 * @param {import('openslug').SlugFontData | string | URL | ArrayBuffer | Uint8Array} source
 * @returns {Promise<import('openslug').SlugFontData>}
 */
export async function loadSlugFontSource(source) {
	if (source && typeof source === 'object' && 'kind' in source && source.kind === 'font') {
		return source;
	}
	if (typeof source === 'string' || source instanceof URL) {
		return loadSlugFontFromUrl(source);
	}
	if (source instanceof ArrayBuffer || source instanceof Uint8Array) {
		return decodeSlugFontBufferAsync(source);
	}
	throw new Error('Unsupported OpenSlug font source.');
}

/**
 * Loads the bundled default `.osf` OpenSlug fonts (`sans`, `sans` bold, `serif`, `mono`).
 * @param {string | URL} [baseUrl] directory containing the default font files
 */
export async function loadDefaultSlugFonts(baseUrl = new URL('../../assets/fonts/', import.meta.url)) {
	const base = baseUrl instanceof URL ? baseUrl : new URL(baseUrl, import.meta.url);
	const entries = await Promise.all(
		Object.entries(DEFAULT_FONT_FILES).map(async ([slot, file]) => [slot, await loadSlugFontFromUrl(new URL(file, base))])
	);
	return Object.fromEntries(entries);
}

/**
 * Precomputed, scale-independent render data for one OpenSlug glyph in Y-down
 * screen coordinates (`m00 = s, m11 = -s, m01 = m10 = 0`).
 *
 * Because uniform scaling plus Y-flip leaves transformed edge directions
 * unchanged, outward miter dilation normals, triangulation indices, band
 * offsets, and packed shader locations are constant per glyph and computed once.
 * @param {import('openslug').SlugGlyphData} glyph
 */
function glyphMeshFlags(glyph) {
	let flags = 0;
	if (glyph.shaderFlags & GlyphShaderFlags.Linear) flags |= ShaderFlags.Linear;
	if (glyph.shaderFlags & GlyphShaderFlags.EvenOdd) flags |= ShaderFlags.EvenOdd;
	if (glyph.shaderFlags >>> GlyphShaderFlags.GradientShift) flags |= ShaderFlags.Gradient;
	if (glyph.isMulticolor) flags |= ShaderFlags.Multicolor;
	return flags;
}

function buildGlyphRenderInfo(glyph) {
	if (glyph.bandCountX === 0 || glyph.bandCountY === 0) return null;
	const polyLen = glyph.polygon.length >>> 1;
	let emPts, nVerts, useCustomTri = false;
	if (polyLen >= 3) {
		emPts = glyph.polygon;
		nVerts = polyLen;
		useCustomTri = true;
	} else {
		const { minX, minY, maxX, maxY } = glyph.bounds;
		if (maxX <= minX || maxY <= minY) return null;
		emPts = new Float32Array([minX, minY, maxX, minY, maxX, maxY, minX, maxY]);
		nVerts = 4;
	}
	const normals = computeTransformedMiterNormals(emPts, nVerts, 1, 0, 0, -1);
	const emOrigX = glyph.emOriginX ?? 0;
	const emOrigY = glyph.emOriginY ?? 0;
	const bScaleX = Number.isFinite(glyph.bandScaleX) ? glyph.bandScaleX : 0;
	const bScaleY = Number.isFinite(glyph.bandScaleY) ? glyph.bandScaleY : 0;
	const bOffX = Number.isFinite(glyph.bounds.minX) ? (emOrigX - glyph.bounds.minX) * bScaleX : 0;
	const bOffY = Number.isFinite(glyph.bounds.minY) ? (emOrigY - glyph.bounds.minY) * bScaleY : 0;
	const bandMaxX = Math.max(0, glyph.bandCountX - 1);
	const bandMaxY = Math.max(0, glyph.bandCountY - 1);
	const locX = glyph.isMulticolor && glyph.colorBandLocX !== undefined ? glyph.colorBandLocX : glyph.bandLocX;
	const locY = glyph.isMulticolor && glyph.colorBandLocY !== undefined ? glyph.colorBandLocY : glyph.bandLocY;
	const glyphLoc = (((locY & 0xffff) << 16) | (locX & 0xffff)) >>> 0;
	const bandMaxFlags = ((((bandMaxY & 0xff) | glyph.shaderFlags) << 16) | (bandMaxX & 0xffff)) >>> 0;
	const meshShaderFlags = glyphMeshFlags(glyph);

	// Contiguous per-vertex template [ex, ey, nx, ny, emRelX, emRelY] for cache-friendly emission.
	const verts = new Float32Array(nVerts * 6);
	for (let v = 0; v < nVerts; v++) {
		const ex = emPts[v * 2], ey = emPts[v * 2 + 1], o = v * 6;
		verts[o] = ex;
		verts[o + 1] = ey;
		verts[o + 2] = normals[v * 2];
		verts[o + 3] = normals[v * 2 + 1];
		verts[o + 4] = ex - emOrigX;
		verts[o + 5] = ey - emOrigY;
	}

	const expectedIndices = (nVerts - 2) * 3;
	const triCode = useCustomTri ? glyph.polygonTriangulation : undefined;
	const pattern = triCode !== undefined && triCode >= 0 && triCode < SLUG_POLYGON_TRIANGULATIONS.length
		? SLUG_POLYGON_TRIANGULATIONS[triCode] : undefined;
	let tri;
	if (pattern && pattern.length === expectedIndices && pattern.every(idx => idx < nVerts)) {
		tri = pattern;
	} else {
		tri = new Uint8Array(expectedIndices);
		let k = 0;
		for (let t = 1; t < nVerts - 1; t++) {
			tri[k++] = 0; tri[k++] = t; tri[k++] = t + 1;
		}
	}

	return {
		glyph,
		emPts,
		verts,
		nVerts,
		normals,
		tri,
		emOrigX,
		emOrigY,
		bScaleX,
		bScaleY,
		bOffX,
		bOffY,
		glyphLoc,
		bandMaxFlags,
		shaderFlags: glyph.shaderFlags,
		meshShaderFlags,
		minX: glyph.bounds.minX,
		minY: glyph.bounds.minY,
		maxX: glyph.bounds.maxX,
		maxY: glyph.bounds.maxY,
	};
}

/**
 * Scale-independent shaping and fast glyph lookup cache wrapping one `SlugFontData`.
 */
export class SlugFontFace {
	/** @param {import('openslug').SlugFontData} font */
	constructor(font) {
		this.font = font;
		const m = font.metrics;
		this.ascentEm = m.ascent > 0 ? m.ascent : 0.85;
		this.descentEm = m.descent < 0 ? -m.descent : Math.max(0.2, m.descent);
		this.heightEm = this.ascentEm + this.descentEm;

		// Pre-index ASCII (0..127) for zero-allocation measuring and layout.
		this.asciiGid = new Int32Array(128);
		this.asciiAdv = new Float32Array(128);
		/** @type {Array<ReturnType<typeof buildGlyphRenderInfo>>} */
		this._renderInfo = new Array(font.glyphs.length);
		this._colorLayers = new Array(font.glyphs.length);

		const spaceGid = font.getGlyphIndex(32);
		const spaceAdv = font.glyphs[spaceGid]?.advanceWidth ?? 0.28;
		this.spaceAdvanceEm = spaceAdv;

		for (let cp = 0; cp < 128; cp++) {
			if (cp === 10 || cp === 13) {
				this.asciiGid[cp] = -1;
				this.asciiAdv[cp] = 0;
			} else if (cp === 9) {
				this.asciiGid[cp] = -1;
				this.asciiAdv[cp] = spaceAdv * 4;
			} else {
				const gid = font.getGlyphIndex(cp);
				this.asciiGid[cp] = gid;
				this.asciiAdv[cp] = font.glyphs[gid]?.advanceWidth ?? spaceAdv;
			}
		}

		// Pre-populate flat ASCII kerning table once so hot loops never check NaN or call getKerning().
		// Monospace and unkerned fonts drop the 64 KB table completely (asciiKern = null).
		const kernTable = new Float32Array(128 * 128);
		let anyAsciiKern = false;
		const compiledFont = font.version === 1888;
		for (let a = 32; a < 127; a++) {
			const ga = this.asciiGid[a];
			if (ga <= 0) continue;
			if (!compiledFont && font.glyphs[ga]?.kernCount === 0) continue;
			const row = a << 7;
			for (let b = 32; b < 127; b++) {
				const gb = this.asciiGid[b];
				if (gb <= 0) continue;
				const k = font.getKerning(ga, gb);
				if (k !== 0) {
					kernTable[row | b] = k;
					anyAsciiKern = true;
				}
			}
		}
		this.hasAsciiKerning = anyAsciiKern;
		/** @type {Float32Array | null} */
		this.asciiKern = anyAsciiKern ? kernTable : null;

		// Scan glyphs once for face-wide invariants used to prove unclipped/single-pipeline fast paths.
		let hasColor = false;
		let minGX = Infinity, maxGX = -Infinity, minGY = Infinity, maxGY = -Infinity;
		let uniformFlags = -2;
		let maxVerts = 4;
		for (let i = 0; i < font.glyphs.length; i++) {
			const g = font.glyphs[i];
			if (!g) continue;
			if (g.colorLayers && g.colorLayers.length > 0) hasColor = true;
			if (g.bandCountX === 0 || g.bandCountY === 0) continue;
			const b = g.bounds;
			if (b.minX < minGX) minGX = b.minX;
			if (b.maxX > maxGX) maxGX = b.maxX;
			if (b.minY < minGY) minGY = b.minY;
			if (b.maxY > maxGY) maxGY = b.maxY;
			const pv = g.polygon.length >>> 1;
			if (pv > maxVerts) maxVerts = pv;
			const mf = glyphMeshFlags(g);
			if (uniformFlags === -2) uniformFlags = mf;
			else if (uniformFlags !== mf) uniformFlags = -1;
		}
		this.hasColorLayers = hasColor;
		this.minGlyphX = Number.isFinite(minGX) ? minGX : 0;
		this.maxGlyphX = Number.isFinite(maxGX) ? maxGX : 1;
		this.minGlyphY = Number.isFinite(minGY) ? minGY : -0.3;
		this.maxGlyphY = Number.isFinite(maxGY) ? maxGY : 1;
		this.uniformMeshFlags = uniformFlags === -2 ? 0 : uniformFlags;
		this.maxGlyphVerts = maxVerts;
		this.maxGlyphIndices = (maxVerts - 2) * 3;

		/** Widest glyph horizontal reach in em units (for binary-search clip culling). */
		this.reachEm = Math.max(1.5, (m.bounds.maxX - m.bounds.minX) || 1.5);

		/** Two-generation string layout cache (em-space, shared across all sizes and scales). */
		this.shapes = new Map();
		this.oldShapes = new Map();
		this.shapeChars = 0;

		/** Separate lightweight width-only cache (string -> advanceEm) so measuring never evicts layouts. */
		this.widths = new Map();
		this.oldWidths = new Map();
		this.widthChars = 0;

		/** Per-face cache for non-ASCII code point resolution (invalidated when fallbacks change). */
		this._cpCache = new Map();
	}

	/** Lazily builds and caches scale-independent Y-down render info for `glyphIndex`. */
	glyphInfo(glyphIndex) {
		let info = this._renderInfo[glyphIndex];
		if (info !== undefined) return info;
		const glyph = this.font.glyphs[glyphIndex];
		info = glyph ? buildGlyphRenderInfo(glyph) : null;
		this._renderInfo[glyphIndex] = info;
		return info;
	}

	/** Lazily caches COLR/CPAL color layers for `glyphIndex` (or null). */
	colorLayers(glyphIndex) {
		if (!this.hasColorLayers) return null;
		let layers = this._colorLayers[glyphIndex];
		if (layers !== undefined) return layers;
		const raw = this.font.getColorLayers(glyphIndex);
		layers = raw && raw.length > 0 ? raw : null;
		this._colorLayers[glyphIndex] = layers;
		return layers;
	}

	/** Horizontal kerning in em units between two ASCII code points, precomputed flat. */
	kernAscii(a, b) {
		return this.asciiKern ? this.asciiKern[(a << 7) | b] : 0;
	}

	/** Clears cached shaped strings and widths (e.g. when fallback fonts change). */
	clearShapeCache() {
		this.shapes.clear();
		this.oldShapes.clear();
		this.shapeChars = 0;
		this.widths.clear();
		this.oldWidths.clear();
		this.widthChars = 0;
		this._cpCache.clear();
	}

	/**
	 * Resolves a non-ASCII code point against this face, then `fallbacks`, with caching.
	 * @param {number} cp
	 * @param {SlugFontFace[]} fallbacks
	 */
	resolveCodePoint(cp, fallbacks) {
		if (cp === 10 || cp === 13) return { face: this, gid: -1, advanceEm: 0 };
		if (cp === 9) return { face: this, gid: -1, advanceEm: this.spaceAdvanceEm * 4 };
		const cache = this._cpCache;
		let entry = cache.get(cp);
		if (entry !== undefined) return entry;
		let gid = this.font.getGlyphIndex(cp);
		if (gid !== 0) {
			entry = { face: this, gid, advanceEm: this.font.glyphs[gid]?.advanceWidth ?? this.spaceAdvanceEm };
		} else {
			for (let i = 0; i < fallbacks.length; i++) {
				const fb = fallbacks[i];
				if (fb === this) continue;
				gid = fb.font.getGlyphIndex(cp);
				if (gid !== 0) {
					entry = { face: fb, gid, advanceEm: fb.font.glyphs[gid]?.advanceWidth ?? fb.spaceAdvanceEm };
					break;
				}
			}
			// Fallback to .notdef (glyph 0) of primary font so missing glyphs are visible as tofu.
			entry ??= { face: this, gid: 0, advanceEm: this.font.glyphs[0]?.advanceWidth ?? this.spaceAdvanceEm };
		}
		if (cache.size < 4096) cache.set(cp, entry);
		return entry;
	}

	/**
	 * Computes kerned advance width of `text` in em units without allocating arrays.
	 * Fast pure-ASCII loop preserves progress on fallback to non-ASCII code points.
	 * @param {string} text
	 * @param {SlugFontFace[]} fallbacks
	 */
	widthEm(text, fallbacks) {
		const n = text.length;
		if (!n) return 0;
		const adv = this.asciiAdv, kern = this.asciiKern;
		const c0 = text.charCodeAt(0);
		if (c0 >= 128) return this.#widthEmSlow(text, 0, 0, -1, null, -1, fallbacks, false);
		let pen = adv[c0], prev = c0;
		if (kern) {
			for (let i = 1; i < n; i++) {
				const c = text.charCodeAt(i);
				if (c >= 128) return this.#widthEmSlow(text, i, pen, prev, this, this.asciiGid[prev], fallbacks, false);
				pen += kern[(prev << 7) | c] + adv[c];
				prev = c;
			}
		} else {
			for (let i = 1; i < n; i++) {
				const c = text.charCodeAt(i);
				if (c >= 128) return this.#widthEmSlow(text, i, pen, prev, this, this.asciiGid[prev], fallbacks, false);
				pen += adv[c];
				prev = c;
			}
		}
		return pen;
	}

	#widthEmSlow(text, i, pen, prevAscii, prevFace, prevGid, fallbacks, checkComplex) {
		const n = text.length, adv = this.asciiAdv, kern = this.asciiKern, asciiGid = this.asciiGid;
		for (; i < n; i++) {
			const c = text.charCodeAt(i);
			if (c < 128) {
				if (prevAscii >= 0) { if (kern) pen += kern[(prevAscii << 7) | c]; }
				else if (prevFace === this && prevGid > 0 && asciiGid[c] > 0) pen += this.font.getKerning(prevGid, asciiGid[c]);
				pen += adv[c];
				prevAscii = c;
				prevFace = this;
				prevGid = asciiGid[c];
			} else {
				// All COMPLEX_TEXT code units are >= 0x0300 (combining marks, RTL, Indic, emoji surrogates).
				if (checkComplex && c >= 0x0300 && COMPLEX_TEXT.test(text)) {
					return this.measureComplexEm(text, fallbacks);
				}
				const cp = text.codePointAt(i);
				const resolved = this.resolveCodePoint(cp, fallbacks);
				if (prevFace === resolved.face && prevGid > 0 && resolved.gid > 0) {
					pen += resolved.face.font.getKerning(prevGid, resolved.gid);
				}
				pen += resolved.advanceEm;
				prevAscii = -1;
				prevFace = resolved.face;
				prevGid = resolved.gid;
				if (cp > 0xffff) i++;
			}
		}
		return pen;
	}

	/**
	 * Cached em-space advance width of `text` with zero wrapper allocation.
	 * Pure-ASCII strings skip `COMPLEX_TEXT` completely while accumulating advances in one pass.
	 * @param {string} text
	 * @param {SlugFontFace[]} fallbacks
	 */
	measureEm(text, fallbacks) {
		const n = text.length;
		if (!n) return 0;
		let w = this.widths.get(text);
		if (w !== undefined) return w;
		w = this.oldWidths.get(text);
		if (w === undefined) {
			const adv = this.asciiAdv, kern = this.asciiKern;
			const c0 = text.charCodeAt(0);
			if (c0 >= 128) {
				w = this.#widthEmSlow(text, 0, 0, -1, null, -1, fallbacks, true);
			} else {
				let pen = adv[c0], prev = c0, slow = -1;
				if (kern) {
					for (let i = 1; i < n; i++) {
						const c = text.charCodeAt(i);
						if (c >= 128) { slow = i; break; }
						pen += kern[(prev << 7) | c] + adv[c];
						prev = c;
					}
				} else {
					for (let i = 1; i < n; i++) {
						const c = text.charCodeAt(i);
						if (c >= 128) { slow = i; break; }
						pen += adv[c];
						prev = c;
					}
				}
				w = slow >= 0 ? this.#widthEmSlow(text, slow, pen, prev, this, this.asciiGid[prev], fallbacks, true) : pen;
			}
		}
		if (this.widths.size >= WIDTH_CACHE_ENTRIES || this.widthChars > WIDTH_CACHE_CHARS) {
			this.oldWidths = this.widths;
			this.widths = new Map();
			this.widthChars = 0;
		}
		this.widths.set(text, w);
		this.widthChars += n;
		return w;
	}

	/**
	 * Lays out `text` into per-glyph faces, glyph indices, and kerned em-space pen positions.
	 * Pure-ASCII strings return a compact `AsciiShape` (only `gids` + `pensEm`); encountering
	 * a non-ASCII code point preserves the shaped prefix and transitions to the full layout.
	 * @param {string} text
	 * @param {SlugFontFace[]} fallbacks
	 */
	layoutSimple(text, fallbacks) {
		const n = text.length;
		const gids = new Int32Array(n);
		const pensEm = new Float32Array(n);
		if (!n) return new AsciiShape(this, text, gids, pensEm, 0, 0, -1, true);
		const asciiGid = this.asciiGid, asciiAdv = this.asciiAdv, kern = this.asciiKern;
		const c0 = text.charCodeAt(0);
		if (c0 >= 128) return this.#layoutSlow(text, 0, gids, pensEm, 0, -1, null, -1, fallbacks, false);
		let pen = 0, prev = c0;
		gids[0] = asciiGid[c0];
		pensEm[0] = 0;
		pen = asciiAdv[c0];
		if (kern) {
			for (let i = 1; i < n; i++) {
				const c = text.charCodeAt(i);
				if (c >= 128) return this.#layoutSlow(text, i, gids, pensEm, pen, prev, this, asciiGid[prev], fallbacks, false);
				pen += kern[(prev << 7) | c];
				gids[i] = asciiGid[c];
				pensEm[i] = pen;
				pen += asciiAdv[c];
				prev = c;
			}
		} else {
			for (let i = 1; i < n; i++) {
				const c = text.charCodeAt(i);
				if (c >= 128) return this.#layoutSlow(text, i, gids, pensEm, pen, prev, this, asciiGid[prev], fallbacks, false);
				gids[i] = asciiGid[c];
				pensEm[i] = pen;
				pen += asciiAdv[c];
				prev = c;
			}
		}
		return new AsciiShape(this, text, gids, pensEm, n, pen, prev, true);
	}

	#layoutSlow(text, start, gids, pensEm, pen, prevAscii, prevFace, prevGid, fallbacks, checkComplex) {
		const n = text.length;
		if (checkComplex) {
			// Scan remaining characters for any complex-script code unit >= 0x0300 before materialising arrays.
			for (let j = start; j < n; j++) {
				if (text.charCodeAt(j) >= 0x0300) {
					if (COMPLEX_TEXT.test(text)) {
						return { complex: true, singleFace: false, complete: true, count: 0, faces: null, gids: null, pensEm: null, advEm: null, index: null, isSurrogate: null, advanceEm: this.measureComplexEm(text, fallbacks), caretsEm: /** @type {Float32Array | null} */ (null) };
					}
					break;
				}
			}
		}
		const faces = new Array(n);
		const advEm = new Float32Array(n);
		const index = n < 65536 ? new Uint16Array(n) : new Uint32Array(n);
		const isSurrogate = new Uint8Array(n);
		const asciiGid = this.asciiGid, asciiAdv = this.asciiAdv, kern = this.asciiKern;
		for (let k = 0; k < start; k++) {
			faces[k] = this;
			advEm[k] = asciiAdv[text.charCodeAt(k)];
			index[k] = k;
		}
		let count = start, singleFace = true;
		for (let i = start; i < n; i++) {
			const c = text.charCodeAt(i);
			if (c < 128) {
				if (prevAscii >= 0) { if (kern) pen += kern[(prevAscii << 7) | c]; }
				else if (prevFace === this && prevGid > 0 && asciiGid[c] > 0) pen += this.font.getKerning(prevGid, asciiGid[c]);
				const gid = asciiGid[c], adv = asciiAdv[c];
				faces[count] = this;
				gids[count] = gid;
				pensEm[count] = pen;
				advEm[count] = adv;
				index[count] = i;
				isSurrogate[count] = 0;
				count++;
				pen += adv;
				prevAscii = c;
				prevFace = this;
				prevGid = gid;
			} else {
				const cp = text.codePointAt(i);
				const resolved = this.resolveCodePoint(cp, fallbacks);
				if (resolved.face !== this) singleFace = false;
				if (prevFace === resolved.face && prevGid > 0 && resolved.gid > 0) {
					pen += resolved.face.font.getKerning(prevGid, resolved.gid);
				}
				faces[count] = resolved.face;
				gids[count] = resolved.gid;
				pensEm[count] = pen;
				advEm[count] = resolved.advanceEm;
				index[count] = i;
				isSurrogate[count] = cp > 0xffff ? 1 : 0;
				count++;
				pen += resolved.advanceEm;
				prevAscii = -1;
				prevFace = resolved.face;
				prevGid = resolved.gid;
				if (cp > 0xffff) i++;
			}
		}
		faces.length = count;
		return { complex: false, singleFace, complete: true, count, faces, gids, pensEm, advEm, index, isSurrogate, advanceEm: pen };
	}

	/**
	 * Measures a complex-script string (Arabic/Hebrew/BiDi/combining marks) in em units
	 * via OpenSlug's `layoutText`.
	 * @param {string} text
	 * @param {SlugFontFace[]} fallbacks
	 */
	measureComplexEm(text, fallbacks) {
		const fbFonts = fallbacks.map(f => f.font);
		const res = layoutText(this.font, text, {
			fontSize: 1,
			yDown: true,
			richText: false,
			originX: 0,
			originY: 0,
			fallbackFonts: fbFonts,
		});
		let w = Math.max(0, res.bounds.maxX - Math.min(0, res.bounds.minX));
		// Trailing spaces do not extend glyph bounds; include their advance width.
		let trailing = 0;
		for (let i = text.length - 1; i >= 0 && text.charCodeAt(i) === 32; i--) trailing++;
		if (trailing > 0) w += trailing * this.spaceAdvanceEm;
		return w;
	}

	#storeShape(text, entry, chars) {
		if (this.shapes.size >= SHAPE_CACHE_ENTRIES || this.shapeChars > SHAPE_CACHE_CHARS) {
			this.oldShapes = this.shapes;
			this.shapes = new Map();
			this.shapeChars = 0;
		}
		this.shapes.set(text, entry);
		this.shapeChars += chars;
	}

	/**
	 * Cached em-space layout for drawing, supporting incremental prefix shaping up to
	 * `maxEm` on very long pure-ASCII lines so off-screen suffixes cost nothing until scrolled in.
	 * @param {string} text
	 * @param {SlugFontFace[]} fallbacks
	 * @param {number} maxEm
	 */
	shapeForDraw(text, fallbacks, maxEm) {
		let entry = this.shapes.get(text);
		if (entry) {
			if (entry instanceof AsciiShape && !entry.complete) {
				this.shapeChars += entry.ensureTo(maxEm);
			}
			return entry;
		}
		entry = this.oldShapes.get(text);
		if (entry) {
			if (entry instanceof AsciiShape && !entry.complete) entry.ensureTo(maxEm);
			this.#storeShape(text, entry, entry.complete ? text.length : entry.count);
			return entry;
		}
		const n = text.length;
		if (n >= LAZY_PREFIX_MIN && Number.isFinite(maxEm) && isPureAscii(text)) {
			const initCap = Math.min(n, Math.max(256, Math.ceil(Math.max(0, maxEm) * 2.5) + 64));
			const lazy = new AsciiShape(this, text, new Int32Array(initCap), new Float32Array(initCap), 0, 0, -1, false);
			const shaped = lazy.ensureTo(maxEm);
			this.#storeShape(text, lazy, shaped);
			return lazy;
		}
		return this.#shapeFull(text, fallbacks);
	}

	#shapeFull(text, fallbacks) {
		const n = text.length;
		const gids = new Int32Array(n);
		const pensEm = new Float32Array(n);
		let entry;
		if (!n) {
			entry = new AsciiShape(this, text, gids, pensEm, 0, 0, -1, true);
		} else {
			const asciiGid = this.asciiGid, asciiAdv = this.asciiAdv, kern = this.asciiKern;
			const c0 = text.charCodeAt(0);
			if (c0 >= 128) {
				entry = this.#layoutSlow(text, 0, gids, pensEm, 0, -1, null, -1, fallbacks, true);
			} else {
				let pen = asciiAdv[c0], prev = c0, slow = -1;
				gids[0] = asciiGid[c0];
				pensEm[0] = 0;
				if (kern) {
					for (let i = 1; i < n; i++) {
						const c = text.charCodeAt(i);
						if (c >= 128) { slow = i; break; }
						pen += kern[(prev << 7) | c];
						gids[i] = asciiGid[c];
						pensEm[i] = pen;
						pen += asciiAdv[c];
						prev = c;
					}
				} else {
					for (let i = 1; i < n; i++) {
						const c = text.charCodeAt(i);
						if (c >= 128) { slow = i; break; }
						gids[i] = asciiGid[c];
						pensEm[i] = pen;
						pen += asciiAdv[c];
						prev = c;
					}
				}
				entry = slow >= 0
					? this.#layoutSlow(text, slow, gids, pensEm, pen, prev, this, asciiGid[prev], fallbacks, true)
					: new AsciiShape(this, text, gids, pensEm, n, pen, prev, true);
			}
		}
		this.#storeShape(text, entry, n);
		return entry;
	}

	/**
	 * Cached em-space layout (or width-only entry when `full` is false).
	 * @param {string} text
	 * @param {SlugFontFace[]} fallbacks
	 * @param {boolean} [full]
	 */
	shape(text, fallbacks, full = true) {
		if (!full) {
			return { complex: false, singleFace: true, complete: true, count: 0, faces: null, gids: null, pensEm: null, advEm: null, index: null, isSurrogate: null, advanceEm: this.measureEm(text, fallbacks) };
		}
		let entry = this.shapes.get(text);
		if (entry) {
			if (entry instanceof AsciiShape && !entry.complete) this.shapeChars += entry.ensureTo(Infinity);
			return entry;
		}
		entry = this.oldShapes.get(text);
		if (entry) {
			if (entry instanceof AsciiShape && !entry.complete) entry.ensureTo(Infinity);
			this.#storeShape(text, entry, text.length);
			return entry;
		}
		return this.#shapeFull(text, fallbacks);
	}
}

/**
 * Registry mapping GWEN `Font` descriptors to loaded OpenSlug `SlugFontFace`s.
 */
export class SlugFontRegistry {
	constructor() {
		/** @type {Map<string, SlugFontFace>} key = `${lowerName}|${bold?1:0}` */
		this.faces = new Map();
		/** @type {Map<import('openslug').SlugFontData, SlugFontFace>} */
		this._byData = new Map();
		/** @type {SlugFontFace[]} */
		this.fallbacks = [];
		this.generation = 0;
	}

	/** True once at least one OpenSlug font face is registered. */
	get ready() { return this.faces.size > 0; }

	/** Returns the cached `SlugFontFace` wrapper for a `SlugFontData`. */
	wrap(slugFont) {
		let face = this._byData.get(slugFont);
		if (!face) {
			face = new SlugFontFace(slugFont);
			this._byData.set(slugFont, face);
		}
		return face;
	}

	/**
	 * Registers a parsed/compiled `SlugFontData` under `name`.
	 * @param {string} name family name or slot (`'sans'`, `'serif'`, `'mono'`, or a custom name)
	 * @param {import('openslug').SlugFontData} slugFont
	 * @param {{ bold?: boolean, fallback?: boolean }} [options]
	 */
	register(name, slugFont, { bold = false, fallback = false } = {}) {
		const face = this.wrap(slugFont);
		const key = `${name.trim().toLowerCase()}|${bold ? 1 : 0}`;
		this.faces.set(key, face);
		// Also register by the font's own embedded family name if not already occupied.
		const embedded = slugFont.metrics?.familyName?.trim().toLowerCase();
		if (embedded) {
			const eKey = `${embedded}|${bold ? 1 : 0}`;
			if (!this.faces.has(eKey)) this.faces.set(eKey, face);
		}
		if (fallback && !this.fallbacks.includes(face)) {
			this.fallbacks.push(face);
			this.clearShapeCaches();
		}
		this.generation++;
		return face;
	}

	/**
	 * Appends a fallback font for code points missing from the primary face.
	 * @param {import('openslug').SlugFontData} slugFont
	 */
	addFallback(slugFont) {
		const face = this.wrap(slugFont);
		if (!this.fallbacks.includes(face)) {
			this.fallbacks.push(face);
			this.clearShapeCaches();
			this.generation++;
		}
		return face;
	}

	/**
	 * Loads and registers the bundled default `.osf` OpenSlug fonts.
	 * @param {string | URL} [baseUrl]
	 */
	async loadDefaults(baseUrl) {
		const loaded = await loadDefaultSlugFonts(baseUrl);
		for (const [slot, slugFont] of Object.entries(loaded)) {
			const [name, boldFlag] = slot.split('|');
			if (!this.faces.has(slot)) this.register(name, slugFont, { bold: boldFlag === '1' });
		}
		// Keep mono as a last-resort symbol fallback (arrows, box/math glyphs) if a face lacks them.
		const mono = this.faces.get('mono|0');
		if (mono && !this.fallbacks.includes(mono)) this.fallbacks.push(mono);
		const sans = this.faces.get('sans|0');
		if (sans && !this.fallbacks.includes(sans)) this.fallbacks.push(sans);
		this.clearShapeCaches();
		this.generation++;
	}

	/** Clears per-string layout caches across all registered faces. */
	clearShapeCaches() {
		for (const face of this._byData.values()) face.clearShapeCache();
		this.generation++;
	}

	/**
	 * Resolves a GWEN `Font` to the best registered `SlugFontFace`, or null if no
	 * fonts have been registered yet.
	 * @param {{ facename: string, size: number, bold?: boolean }} font
	 * @returns {SlugFontFace | null}
	 */
	resolve(font) {
		if (!this.faces.size) return null;
		const bold = !!font.bold;
		const b = bold ? 1 : 0;
		const raw = font.facename || '';
		const tokens = raw.split(',');

		// 1. Exact match on any named family in the CSS-style family list.
		const cleaned = [];
		for (let i = 0; i < tokens.length; i++) {
			const name = tokens[i].trim().replace(/^["']|["']$/g, '').toLowerCase();
			if (!name) continue;
			cleaned.push(name);
			const exact = this.faces.get(`${name}|${b}`) ?? (bold ? this.faces.get(`${name}|0`) : null);
			if (exact) return exact;
		}

		// 2. Category classification in CSS family-list priority order.
		const wantHeavy = bold || HEAVY_RE.test(raw);
		for (let i = 0; i < cleaned.length; i++) {
			const name = cleaned[i];
			if (MONO_RE.test(name)) {
				return this.faces.get(`mono|${b}`) ?? this.faces.get('mono|0') ?? this.faces.get(`sans|${b}`) ?? this.faces.get('sans|0');
			}
			if (SERIF_RE.test(name)) {
				return this.faces.get(`serif|${b}`) ?? this.faces.get('serif|0') ?? this.faces.get(`sans|${b}`) ?? this.faces.get('sans|0');
			}
			if (SANS_RE.test(name)) {
				return (wantHeavy ? this.faces.get('sans|1') : null) ?? this.faces.get('sans|0') ?? this.faces.values().next().value;
			}
		}
		if (wantHeavy) {
			return this.faces.get('sans|1') ?? this.faces.get('sans|0') ?? this.faces.values().next().value;
		}
		return this.faces.get('sans|0') ?? this.faces.get('sans|1') ?? this.faces.values().next().value;
	}
}
