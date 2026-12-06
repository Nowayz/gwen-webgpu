/**
 * Default bundled lossless `.osf` v1 OpenSlug font assets (compiled with `openslug-font`;
 * Ubuntu Regular/Bold under UFL 1.0, IBM Plex Serif & JetBrains Mono NL under SIL OFL 1.1;
 * see `assets/NOTICE.txt`).
 */
export declare const DEFAULT_FONT_FILES: Readonly<{
    'sans|0': "sans-regular.osf";
    'sans|1': "sans-bold.osf";
    'serif|0': "serif-regular.osf";
    'mono|0': "mono-regular.osf";
}>;
/**
 * Scripts whose glyphs depend on neighbours (combining marks, RTL BiDi,
 * Arabic cursive joining, variation selectors, emoji sequences) and therefore
 * go through OpenSlug's full `layoutText` shaping pipeline.
 */
export declare const COMPLEX_TEXT: RegExp;
/**
 * Compact layout entry for pure-ASCII strings. Stores only `gids` and `pensEm`
 * (2 TypedArrays instead of 6 arrays), materialising `faces`/`advEm`/`index`/`isSurrogate`
 * lazily only if an external caller accesses them, and supports incremental prefix shaping
 * for very long lines so characters past the clip edge are never shaped until scrolled into view.
 */
declare class AsciiShape {
    complex: boolean;
    singleFace: boolean;
    primaryFace: SlugFontFace;
    _text: string;
    gids: Int32Array<ArrayBufferLike>;
    pensEm: Float32Array<ArrayBufferLike>;
    count: number;
    advanceEm: number;
    _prevAscii: number;
    complete: boolean;
    _faces: any[];
    _advEm: Float32Array<ArrayBuffer>;
    _index: Uint16Array<ArrayBuffer> | Uint32Array<ArrayBuffer>;
    _isSurrogate: Uint8Array<ArrayBuffer>;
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
    constructor(face: SlugFontFace, text: string, gids: Int32Array, pensEm: Float32Array, count: number, advanceEm: number, prevAscii: number, complete: boolean);
    get faces(): any[];
    get advEm(): Float32Array<ArrayBuffer>;
    get index(): Uint16Array<ArrayBuffer> | Uint32Array<ArrayBuffer>;
    get isSurrogate(): Uint8Array<ArrayBuffer>;
    /**
     * Resumes incremental ASCII shaping from `this.count` until `this.advanceEm > limitEm`
     * (or the end of `this._text` is reached). Returns the number of newly shaped characters.
     * @param {number} limitEm
     */
    ensureTo(limitEm: number): number;
}
/**
 * Synchronously detects whether a binary buffer is a `.slug` v7.6 file (`0x736c7567` LE magic)
 * or a raw TrueType/OpenType font (`.ttf`/`.otf`/`.ttc`) and returns `SlugFontData`.
 * For lossless `.osf` v1 buffers (which decompress via async `DecompressionStream`), use
 * `decodeSlugFontBufferAsync()` or `loadSlugFontSource()`.
 * @param {ArrayBuffer | Uint8Array} buffer
 * @returns {import('openslug').SlugFontData}
 */
export declare function decodeSlugFontBuffer(buffer: ArrayBuffer | Uint8Array): import('openslug').SlugFontData;
/**
 * Detects whether a binary buffer is a lossless `.osf` v1 file (`'osf1'`), a `.slug` v7.6 file,
 * or a raw TrueType/OpenType font (`.ttf`/`.otf`/`.ttc`) and resolves to `SlugFontData`.
 * @param {ArrayBuffer | Uint8Array} buffer
 * @param {import('openslug').OsfCodecOptions} [options]
 * @returns {Promise<import('openslug').SlugFontData>}
 */
export declare function decodeSlugFontBufferAsync(buffer: ArrayBuffer | Uint8Array, options?: import('openslug').OsfCodecOptions): Promise<import('openslug').SlugFontData>;
/**
 * Fetches and parses an `.osf`, `.slug`, `.ttf`, `.otf`, or `.ttc` font from `url`.
 * Parsed `SlugFontData` is cached per URL across renderers.
 * @param {string | URL} url
 * @returns {Promise<import('openslug').SlugFontData>}
 */
export declare function loadSlugFontFromUrl(url: string | URL): Promise<import('openslug').SlugFontData>;
/**
 * Accepts a `SlugFontData`, URL string, `URL`, `ArrayBuffer`, or `Uint8Array`
 * (`.osf`, `.slug`, `.ttf`, `.otf`, or `.ttc`) and resolves to a `SlugFontData`.
 * @param {import('openslug').SlugFontData | string | URL | ArrayBuffer | Uint8Array} source
 * @returns {Promise<import('openslug').SlugFontData>}
 */
export declare function loadSlugFontSource(source: import('openslug').SlugFontData | string | URL | ArrayBuffer | Uint8Array): Promise<import('openslug').SlugFontData>;
/**
 * Loads the bundled default `.osf` OpenSlug fonts (`sans`, `sans` bold, `serif`, `mono`).
 * @param {string | URL} [baseUrl] directory containing the default font files
 */
export declare function loadDefaultSlugFonts(baseUrl?: string | URL): Promise<any>;
declare function buildGlyphRenderInfo(glyph: any): {
    glyph: any;
    emPts: any;
    verts: Float32Array<ArrayBuffer>;
    nVerts: any;
    normals: Float32Array<ArrayBufferLike>;
    tri: any;
    emOrigX: any;
    emOrigY: any;
    bScaleX: any;
    bScaleY: any;
    bOffX: number;
    bOffY: number;
    glyphLoc: number;
    bandMaxFlags: number;
    shaderFlags: any;
    meshShaderFlags: number;
    minX: any;
    minY: any;
    maxX: any;
    maxY: any;
};
/**
 * Scale-independent shaping and fast glyph lookup cache wrapping one `SlugFontData`.
 */
export declare class SlugFontFace {
    #private;
    font: import("openslug").SlugFontData;
    ascentEm: number;
    descentEm: number;
    heightEm: number;
    asciiGid: Int32Array<ArrayBuffer>;
    asciiAdv: Float32Array<ArrayBuffer>;
    /** @type {Array<ReturnType<typeof buildGlyphRenderInfo>>} */
    _renderInfo: Array<ReturnType<typeof buildGlyphRenderInfo>>;
    _colorLayers: any[];
    spaceAdvanceEm: number;
    hasAsciiKerning: boolean;
    /** @type {Float32Array | null} */
    asciiKern: Float32Array | null;
    hasColorLayers: boolean;
    minGlyphX: number;
    maxGlyphX: number;
    minGlyphY: number;
    maxGlyphY: number;
    uniformMeshFlags: number;
    maxGlyphVerts: number;
    maxGlyphIndices: number;
    /** Widest glyph horizontal reach in em units (for binary-search clip culling). */
    reachEm: number;
    /** Two-generation string layout cache (em-space, shared across all sizes and scales). */
    shapes: Map<any, any>;
    oldShapes: Map<any, any>;
    shapeChars: number;
    /** Separate lightweight width-only cache (string -> advanceEm) so measuring never evicts layouts. */
    widths: Map<any, any>;
    oldWidths: Map<any, any>;
    widthChars: number;
    /** Per-face cache for non-ASCII code point resolution (invalidated when fallbacks change). */
    _cpCache: Map<any, any>;
    /** @param {import('openslug').SlugFontData} font */
    constructor(font: import('openslug').SlugFontData);
    /** Lazily builds and caches scale-independent Y-down render info for `glyphIndex`. */
    glyphInfo(glyphIndex: any): {
        glyph: any;
        emPts: any;
        verts: Float32Array<ArrayBuffer>;
        nVerts: any;
        normals: Float32Array<ArrayBufferLike>;
        tri: any;
        emOrigX: any;
        emOrigY: any;
        bScaleX: any;
        bScaleY: any;
        bOffX: number;
        bOffY: number;
        glyphLoc: number;
        bandMaxFlags: number;
        shaderFlags: any;
        meshShaderFlags: number;
        minX: any;
        minY: any;
        maxX: any;
        maxY: any;
    };
    /** Lazily caches COLR/CPAL color layers for `glyphIndex` (or null). */
    colorLayers(glyphIndex: any): any;
    /** Horizontal kerning in em units between two ASCII code points, precomputed flat. */
    kernAscii(a: any, b: any): number;
    /** Clears cached shaped strings and widths (e.g. when fallback fonts change). */
    clearShapeCache(): void;
    /**
     * Resolves a non-ASCII code point against this face, then `fallbacks`, with caching.
     * @param {number} cp
     * @param {SlugFontFace[]} fallbacks
     */
    resolveCodePoint(cp: number, fallbacks: SlugFontFace[]): any;
    /**
     * Computes kerned advance width of `text` in em units without allocating arrays.
     * Fast pure-ASCII loop preserves progress on fallback to non-ASCII code points.
     * @param {string} text
     * @param {SlugFontFace[]} fallbacks
     */
    widthEm(text: string, fallbacks: SlugFontFace[]): any;
    /**
     * Cached em-space advance width of `text` with zero wrapper allocation.
     * Pure-ASCII strings skip `COMPLEX_TEXT` completely while accumulating advances in one pass.
     * @param {string} text
     * @param {SlugFontFace[]} fallbacks
     */
    measureEm(text: string, fallbacks: SlugFontFace[]): any;
    /**
     * Lays out `text` into per-glyph faces, glyph indices, and kerned em-space pen positions.
     * Pure-ASCII strings return a compact `AsciiShape` (only `gids` + `pensEm`); encountering
     * a non-ASCII code point preserves the shaped prefix and transitions to the full layout.
     * @param {string} text
     * @param {SlugFontFace[]} fallbacks
     */
    layoutSimple(text: string, fallbacks: SlugFontFace[]): AsciiShape | {
        complex: boolean;
        singleFace: boolean;
        complete: boolean;
        count: number;
        faces: any;
        gids: any;
        pensEm: any;
        advEm: any;
        index: any;
        isSurrogate: any;
        advanceEm: number;
        caretsEm: Float32Array | null;
    } | {
        caretsEm?: undefined;
        complex: boolean;
        singleFace: boolean;
        complete: boolean;
        count: any;
        faces: any[];
        gids: any;
        pensEm: any;
        advEm: Float32Array<any>;
        index: Uint16Array<any> | Uint32Array<any>;
        isSurrogate: Uint8Array<any>;
        advanceEm: any;
    };
    /**
     * Measures a complex-script string (Arabic/Hebrew/BiDi/combining marks) in em units
     * via OpenSlug's `layoutText`.
     * @param {string} text
     * @param {SlugFontFace[]} fallbacks
     */
    measureComplexEm(text: string, fallbacks: SlugFontFace[]): number;
    /**
     * Cached em-space layout for drawing, supporting incremental prefix shaping up to
     * `maxEm` on very long pure-ASCII lines so off-screen suffixes cost nothing until scrolled in.
     * @param {string} text
     * @param {SlugFontFace[]} fallbacks
     * @param {number} maxEm
     */
    shapeForDraw(text: string, fallbacks: SlugFontFace[], maxEm: number): any;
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
     * Loads and registers the bundled default `.osf` OpenSlug fonts.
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
