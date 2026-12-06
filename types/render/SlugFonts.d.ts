/**
 * Default bundled `.slug` v7.6 font assets compiled with `openslug-font`
 * (Ubuntu Regular/Bold under UFL 1.0, IBM Plex Serif & JetBrains Mono NL under SIL OFL 1.1;
 * see `assets/NOTICE.txt`).
 */
export declare const DEFAULT_FONT_FILES: Readonly<{
    'sans|0': "sans-regular.slug";
    'sans|1': "sans-bold.slug";
    'serif|0': "serif-regular.slug";
    'mono|0': "mono-regular.slug";
}>;
/**
 * Scripts whose glyphs depend on neighbours (combining marks, RTL BiDi,
 * Arabic cursive joining, variation selectors, emoji sequences) and therefore
 * go through OpenSlug's full `layoutText` shaping pipeline.
 */
export declare const COMPLEX_TEXT: RegExp;
/**
 * Detects whether a binary buffer is a `.slug` file (`0x736c7567` LE magic) or a raw
 * TrueType/OpenType font (`.ttf`/`.otf`/`.ttc`) and returns `SlugFontData`.
 * @param {ArrayBuffer | Uint8Array} buffer
 * @returns {import('openslug').SlugFontData}
 */
export declare function decodeSlugFontBuffer(buffer: ArrayBuffer | Uint8Array): import('openslug').SlugFontData;
/**
 * Fetches and parses a `.slug`, `.ttf`, `.otf`, or `.ttc` font from `url`.
 * Parsed `SlugFontData` is cached per URL across renderers.
 * @param {string | URL} url
 * @returns {Promise<import('openslug').SlugFontData>}
 */
export declare function loadSlugFontFromUrl(url: string | URL): Promise<import('openslug').SlugFontData>;
/**
 * Accepts a `SlugFontData`, URL string, `URL`, `ArrayBuffer`, or `Uint8Array`
 * and resolves to a `SlugFontData`.
 * @param {import('openslug').SlugFontData | string | URL | ArrayBuffer | Uint8Array} source
 * @returns {Promise<import('openslug').SlugFontData>}
 */
export declare function loadSlugFontSource(source: import('openslug').SlugFontData | string | URL | ArrayBuffer | Uint8Array): Promise<import('openslug').SlugFontData>;
/**
 * Loads the bundled default `.slug` fonts (`sans`, `sans` bold, `serif`, `mono`).
 * @param {string | URL} [baseUrl] directory containing the `.slug` font files
 */
export declare function loadDefaultSlugFonts(baseUrl?: string | URL): Promise<any>;
/**
 * Precomputed, scale-independent render data for one OpenSlug glyph in Y-down
 * screen coordinates (`m00 = s, m11 = -s, m01 = m10 = 0`).
 *
 * Because uniform scaling plus Y-flip leaves transformed edge directions
 * unchanged, outward miter dilation normals, triangulation indices, band
 * offsets, and packed shader locations are constant per glyph and computed once.
 * @param {import('openslug').SlugGlyphData} glyph
 */
declare function buildGlyphRenderInfo(glyph: import('openslug').SlugGlyphData): {
    glyph: import("openslug").SlugGlyphData;
    emPts: any;
    nVerts: any;
    normals: Float32Array<ArrayBufferLike>;
    tri: any;
    emOrigX: number;
    emOrigY: number;
    bScaleX: number;
    bScaleY: number;
    bOffX: number;
    bOffY: number;
    glyphLoc: number;
    bandMaxFlags: number;
    shaderFlags: number;
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
};
/**
 * Scale-independent shaping and fast glyph lookup cache wrapping one `SlugFontData`.
 */
export declare class SlugFontFace {
    font: import("openslug").SlugFontData;
    ascentEm: number;
    descentEm: number;
    heightEm: number;
    asciiGid: Int32Array<ArrayBuffer>;
    asciiAdv: Float32Array<ArrayBuffer>;
    asciiKern: Float32Array<ArrayBuffer>;
    /** @type {Array<ReturnType<typeof buildGlyphRenderInfo>>} */
    _renderInfo: Array<ReturnType<typeof buildGlyphRenderInfo>>;
    _colorLayers: any[];
    spaceAdvanceEm: number;
    /** Widest glyph horizontal reach in em units (for binary-search clip culling). */
    reachEm: number;
    /** Two-generation string layout cache (em-space, shared across all sizes and scales). */
    shapes: Map<any, any>;
    oldShapes: Map<any, any>;
    shapeChars: number;
    /** @param {import('openslug').SlugFontData} font */
    constructor(font: import('openslug').SlugFontData);
    /** Lazily builds and caches scale-independent Y-down render info for `glyphIndex`. */
    glyphInfo(glyphIndex: any): {
        glyph: import("openslug").SlugGlyphData;
        emPts: any;
        nVerts: any;
        normals: Float32Array<ArrayBufferLike>;
        tri: any;
        emOrigX: number;
        emOrigY: number;
        bScaleX: number;
        bScaleY: number;
        bOffX: number;
        bOffY: number;
        glyphLoc: number;
        bandMaxFlags: number;
        shaderFlags: number;
        minX: number;
        minY: number;
        maxX: number;
        maxY: number;
    };
    /** Lazily caches COLR/CPAL color layers for `glyphIndex` (or null). */
    colorLayers(glyphIndex: any): any;
    /** Horizontal kerning in em units between two ASCII code points, cached flat. */
    kernAscii(a: any, b: any): number;
    /** Clears cached shaped strings (e.g. when fallback fonts change). */
    clearShapeCache(): void;
    /**
     * Resolves a non-ASCII code point against this face, then `fallbacks`.
     * @param {number} cp
     * @param {SlugFontFace[]} fallbacks
     */
    resolveCodePoint(cp: number, fallbacks: SlugFontFace[]): {
        face: SlugFontFace;
        gid: number;
        advanceEm: number;
    };
    /**
     * Computes kerned advance width of `text` in em units without allocating arrays.
     * @param {string} text
     * @param {SlugFontFace[]} fallbacks
     */
    widthEm(text: string, fallbacks: SlugFontFace[]): number;
    /**
     * Lays out `text` into per-glyph faces, glyph indices, and kerned em-space pen positions.
     * @param {string} text
     * @param {SlugFontFace[]} fallbacks
     */
    layoutSimple(text: string, fallbacks: SlugFontFace[]): {
        complex: boolean;
        count: number;
        faces: any[];
        gids: Int32Array<ArrayBuffer>;
        pensEm: Float32Array<ArrayBuffer>;
        advEm: Float32Array<ArrayBuffer>;
        index: Uint16Array<ArrayBuffer> | Uint32Array<ArrayBuffer>;
        isSurrogate: Uint8Array<ArrayBuffer>;
        advanceEm: number;
    };
    /**
     * Measures a complex-script string (Arabic/Hebrew/BiDi/combining marks) in em units
     * via OpenSlug's `layoutText`.
     * @param {string} text
     * @param {SlugFontFace[]} fallbacks
     */
    measureComplexEm(text: string, fallbacks: SlugFontFace[]): number;
    /**
     * Cached em-space layout (or width-only entry when `full` is false).
     * @param {string} text
     * @param {SlugFontFace[]} fallbacks
     * @param {boolean} [full]
     */
    shape(text: string, fallbacks: SlugFontFace[], full?: boolean): any;
}
/**
 * Registry mapping GWEN `Font` descriptors to loaded OpenSlug `SlugFontFace`s.
 */
export declare class SlugFontRegistry {
    /** @type {Map<string, SlugFontFace>} key = `${lowerName}|${bold?1:0}` */
    faces: Map<string, SlugFontFace>;
    /** @type {Map<import('openslug').SlugFontData, SlugFontFace>} */
    _byData: Map<import('openslug').SlugFontData, SlugFontFace>;
    /** @type {SlugFontFace[]} */
    fallbacks: SlugFontFace[];
    generation: number;
    constructor();
    /** True once at least one OpenSlug font face is registered. */
    get ready(): boolean;
    /** Returns the cached `SlugFontFace` wrapper for a `SlugFontData`. */
    wrap(slugFont: any): SlugFontFace;
    /**
     * Registers a parsed/compiled `SlugFontData` under `name`.
     * @param {string} name family name or slot (`'sans'`, `'serif'`, `'mono'`, or a custom name)
     * @param {import('openslug').SlugFontData} slugFont
     * @param {{ bold?: boolean, fallback?: boolean }} [options]
     */
    register(name: string, slugFont: import('openslug').SlugFontData, { bold, fallback }?: {
        bold?: boolean;
        fallback?: boolean;
    }): SlugFontFace;
    /**
     * Appends a fallback font for code points missing from the primary face.
     * @param {import('openslug').SlugFontData} slugFont
     */
    addFallback(slugFont: import('openslug').SlugFontData): SlugFontFace;
    /**
     * Loads and registers the bundled default `.slug` fonts.
     * @param {string | URL} [baseUrl]
     */
    loadDefaults(baseUrl?: string | URL): Promise<void>;
    /** Clears per-string layout caches across all registered faces. */
    clearShapeCaches(): void;
    /**
     * Resolves a GWEN `Font` to the best registered `SlugFontFace`, or null if no
     * fonts have been registered yet.
     * @param {{ facename: string, size: number, bold?: boolean }} font
     * @returns {SlugFontFace | null}
     */
    resolve(font: {
        facename: string;
        size: number;
        bold?: boolean;
    }): SlugFontFace | null;
}
export {};
