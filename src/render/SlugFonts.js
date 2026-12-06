import {
	SLUG_POLYGON_TRIANGULATIONS,
	compileFontToSlug,
	computeTransformedMiterNormals,
	layoutText,
	parseSlugFont,
} from 'openslug';

/**
 * Default bundled `.slug` v7.6 font assets compiled with `openslug-font`
 * (Ubuntu Regular/Bold under UFL 1.0, IBM Plex Serif & JetBrains Mono NL under SIL OFL 1.1;
 * see `assets/NOTICE.txt`).
 */
export const DEFAULT_FONT_FILES = Object.freeze({
	'sans|0': 'sans-regular.slug',
	'sans|1': 'sans-bold.slug',
	'serif|0': 'serif-regular.slug',
	'mono|0': 'mono-regular.slug',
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

const MONO_RE = /^(mono|monospace|ui-monospace|consolas|menlo|courier(\s+new)?|cascadia.*|jetbrains.*|commitmono|fira\s*code|sf\s*mono|dejavu\s*sans\s*mono|liberation\s*mono)$/i;
const SANS_RE = /^(sans|sans-serif|ui-sans-serif|system-ui|-apple-system|blinkmacsystemfont|segoe\s*ui|roboto|inter|arial|helvetica(\s+neue)?|verdana|tahoma|ubuntu|cantarell|noto\s*sans|liberation\s*sans|dejavu\s*sans)$/i;
const SERIF_RE = /^(serif|ui-serif|georgia|times(\s+new\s+roman)?|cambria|garamond|baskerville|palatino|charter|didot|ibm\s*plex\s*serif|plex\s*serif)$/i;
const HEAVY_RE = /\b(impact|arial\s*black|heavy|black)\b/i;

/** @type {Map<string, Promise<import('openslug').SlugFontData>>} */
const parsedUrlCache = new Map();

/**
 * Detects whether a binary buffer is a `.slug` file (`0x736c7567` LE magic) or a raw
 * TrueType/OpenType font (`.ttf`/`.otf`/`.ttc`) and returns `SlugFontData`.
 * @param {ArrayBuffer | Uint8Array} buffer
 * @returns {import('openslug').SlugFontData}
 */
export function decodeSlugFontBuffer(buffer) {
	const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
	if (bytes.byteLength >= 4 && new DataView(bytes.buffer, bytes.byteOffset, 4).getUint32(0, true) === 0x736c7567) {
		const ab = bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength
			? /** @type {ArrayBuffer} */ (bytes.buffer)
			: bytes.slice().buffer;
		return parseSlugFont(ab);
	}
	return compileFontToSlug(bytes).font;
}

/**
 * Fetches and parses a `.slug`, `.ttf`, `.otf`, or `.ttc` font from `url`.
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
				const fsMod = 'node:fs/promises', urlMod = 'node:url';
				const fs = await import(fsMod);
				const { fileURLToPath } = await import(urlMod);
				const data = await fs.readFile(fileURLToPath(href));
				return decodeSlugFontBuffer(data);
			}
			const res = await fetch(href);
			if (!res.ok) throw new Error(`Failed to load font ${href} (HTTP ${res.status})`);
			return decodeSlugFontBuffer(await res.arrayBuffer());
		})();
		pending.catch(() => { parsedUrlCache.delete(href); });
		parsedUrlCache.set(href, pending);
	}
	return pending;
}

/**
 * Accepts a `SlugFontData`, URL string, `URL`, `ArrayBuffer`, or `Uint8Array`
 * and resolves to a `SlugFontData`.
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
		return decodeSlugFontBuffer(source);
	}
	throw new Error('Unsupported OpenSlug font source.');
}

/**
 * Loads the bundled default `.slug` fonts (`sans`, `sans` bold, `serif`, `mono`).
 * @param {string | URL} [baseUrl] directory containing the `.slug` font files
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
		this.asciiKern = new Float32Array(128 * 128).fill(NaN);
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

		/** Widest glyph horizontal reach in em units (for binary-search clip culling). */
		this.reachEm = Math.max(1.5, (m.bounds.maxX - m.bounds.minX) || 1.5);

		/** Two-generation string layout cache (em-space, shared across all sizes and scales). */
		this.shapes = new Map();
		this.oldShapes = new Map();
		this.shapeChars = 0;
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
		let layers = this._colorLayers[glyphIndex];
		if (layers !== undefined) return layers;
		const raw = this.font.getColorLayers(glyphIndex);
		layers = raw && raw.length > 0 ? raw : null;
		this._colorLayers[glyphIndex] = layers;
		return layers;
	}

	/** Horizontal kerning in em units between two ASCII code points, cached flat. */
	kernAscii(a, b) {
		const idx = (a << 7) | b;
		let k = this.asciiKern[idx];
		if (k === k) return k;
		const ga = this.asciiGid[a], gb = this.asciiGid[b];
		k = ga > 0 && gb > 0 ? this.font.getKerning(ga, gb) : 0;
		this.asciiKern[idx] = k;
		return k;
	}

	/** Clears cached shaped strings (e.g. when fallback fonts change). */
	clearShapeCache() {
		this.shapes.clear();
		this.oldShapes.clear();
		this.shapeChars = 0;
	}

	/**
	 * Resolves a non-ASCII code point against this face, then `fallbacks`.
	 * @param {number} cp
	 * @param {SlugFontFace[]} fallbacks
	 */
	resolveCodePoint(cp, fallbacks) {
		if (cp === 10 || cp === 13) return { face: this, gid: -1, advanceEm: 0 };
		if (cp === 9) return { face: this, gid: -1, advanceEm: this.spaceAdvanceEm * 4 };
		let gid = this.font.getGlyphIndex(cp);
		if (gid !== 0) {
			return { face: this, gid, advanceEm: this.font.glyphs[gid]?.advanceWidth ?? this.spaceAdvanceEm };
		}
		for (let i = 0; i < fallbacks.length; i++) {
			const fb = fallbacks[i];
			if (fb === this) continue;
			gid = fb.font.getGlyphIndex(cp);
			if (gid !== 0) {
				return { face: fb, gid, advanceEm: fb.font.glyphs[gid]?.advanceWidth ?? fb.spaceAdvanceEm };
			}
		}
		// Fallback to .notdef (glyph 0) of primary font so missing glyphs are visible as tofu.
		return { face: this, gid: 0, advanceEm: this.font.glyphs[0]?.advanceWidth ?? this.spaceAdvanceEm };
	}

	/**
	 * Computes kerned advance width of `text` in em units without allocating arrays.
	 * @param {string} text
	 * @param {SlugFontFace[]} fallbacks
	 */
	widthEm(text, fallbacks) {
		const n = text.length;
		let pen = 0, prevAscii = -1, prevFace = null, prevGid = -1;
		for (let i = 0; i < n; i++) {
			const c = text.charCodeAt(i);
			if (c < 128) {
				if (prevAscii >= 0) pen += this.kernAscii(prevAscii, c);
				else if (prevFace === this && prevGid > 0 && this.asciiGid[c] > 0) pen += this.font.getKerning(prevGid, this.asciiGid[c]);
				pen += this.asciiAdv[c];
				prevAscii = c;
				prevFace = this;
				prevGid = this.asciiGid[c];
			} else {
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
	 * Lays out `text` into per-glyph faces, glyph indices, and kerned em-space pen positions.
	 * @param {string} text
	 * @param {SlugFontFace[]} fallbacks
	 */
	layoutSimple(text, fallbacks) {
		const n = text.length;
		const faces = new Array(n);
		const gids = new Int32Array(n);
		const pensEm = new Float32Array(n);
		const advEm = new Float32Array(n);
		const index = n < 65536 ? new Uint16Array(n) : new Uint32Array(n);
		const isSurrogate = new Uint8Array(n);
		let count = 0, pen = 0, prevAscii = -1, prevFace = null, prevGid = -1;

		for (let i = 0; i < n; i++) {
			const c = text.charCodeAt(i);
			if (c < 128) {
				if (prevAscii >= 0) pen += this.kernAscii(prevAscii, c);
				else if (prevFace === this && prevGid > 0 && this.asciiGid[c] > 0) pen += this.font.getKerning(prevGid, this.asciiGid[c]);
				const gid = this.asciiGid[c];
				const adv = this.asciiAdv[c];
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
		return { complex: false, count, faces, gids, pensEm, advEm, index, isSurrogate, advanceEm: pen };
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

	/**
	 * Cached em-space layout (or width-only entry when `full` is false).
	 * @param {string} text
	 * @param {SlugFontFace[]} fallbacks
	 * @param {boolean} [full]
	 */
	shape(text, fallbacks, full = true) {
		let entry = this.shapes.get(text);
		if (entry && (!full || entry.faces || entry.complex)) return entry;
		entry = this.oldShapes.get(text);
		if (!entry || (full && !entry.faces && !entry.complex)) {
			if (COMPLEX_TEXT.test(text)) {
				entry = { complex: true, count: 0, faces: null, gids: null, pensEm: null, advEm: null, index: null, isSurrogate: null, advanceEm: this.measureComplexEm(text, fallbacks) };
			} else if (full) {
				entry = this.layoutSimple(text, fallbacks);
			} else {
				entry = { complex: false, count: 0, faces: null, gids: null, pensEm: null, advEm: null, index: null, isSurrogate: null, advanceEm: this.widthEm(text, fallbacks) };
			}
		}
		if (this.shapes.size >= SHAPE_CACHE_ENTRIES || this.shapeChars > SHAPE_CACHE_CHARS) {
			this.oldShapes = this.shapes;
			this.shapes = new Map();
			this.shapeChars = 0;
		}
		this.shapes.set(text, entry);
		this.shapeChars += text.length;
		return entry;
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
	 * Loads and registers the bundled default `.slug` fonts.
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
