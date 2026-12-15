import { SlugTextureAtlasBuilder } from 'openslug';
/**
 * Precomputed, transform-independent OpenSlug vertex metadata for one cached
 * axis-aligned bounding-rect shape (`polyVertexCount: 0`).
 * @param {import('openslug').SlugShapeData} shape
 */
declare function buildShapeInfo(shape: import('openslug').SlugShapeData): {
    shape: import("openslug").SlugShapeData;
    valid: boolean;
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
    emOrigX: number;
    emOrigY: number;
    bScaleX: number;
    bScaleY: number;
    bOffX: number;
    bOffY: number;
    glyphLoc: number;
    bandMaxFlags: number;
    meshShaderFlags: number;
};
export type ShapeRenderInfo = ReturnType<typeof buildShapeInfo>;
/**
 * Caches compiled OpenSlug vector shapes (rounded rectangles, hollow borders,
 * circles, annuli, round-capped lines, exact circular arcs, short polylines)
 * inside a shared `SlugTextureAtlasBuilder`, plus an LRU cache of direct-stroke
 * (`SLUG_STROKE`) albums for longer dynamic polylines (plots, curve editors).
 */
export declare class SlugShapeCache {
    #private;
    /** @type {Map<string, { album: import('openslug').SlugAlbumData, gpu: import('openslug').OpenSlugGPUTextures | null, usedFrame: number }>} */
    _polylines: Map<string, {
        album: import('openslug').SlugAlbumData;
        gpu: import('openslug').OpenSlugGPUTextures | null;
        usedFrame: number;
    }>;
    /** @type {import('openslug').OpenSlugGPUTextures[]} */
    _retired: import('openslug').OpenSlugGPUTextures[];
    _frame: number;
    atlasResetPending: boolean;
    lastScale: number;
    lastNw: number;
    lastNh: number;
    lastMinX: number;
    lastMinY: number;
    _polyScratch: Int32Array<ArrayBuffer>;
    _atlas: SlugTextureAtlasBuilder;
    /** @type {Map<number, ShapeRenderInfo>} */
    _rrMap: Map<number, ShapeRenderInfo>;
    /** @type {Map<number, ShapeRenderInfo>} */
    _rbMap: Map<number, ShapeRenderInfo>;
    /** @type {Map<number, ShapeRenderInfo>} */
    _crMap: Map<number, ShapeRenderInfo>;
    /** @type {Map<number, ShapeRenderInfo>} */
    _capMap: Map<number, ShapeRenderInfo>;
    /** @type {Map<number, ShapeRenderInfo>} */
    _arcFullMap: Map<number, ShapeRenderInfo>;
    /** @type {Map<number, ShapeRenderInfo>} */
    _arcMap: Map<number, ShapeRenderInfo>;
    /** @type {Map<string, ShapeRenderInfo>} */
    _shapes: Map<string, ShapeRenderInfo>;
    _shapeCount: number;
    _dirty: boolean;
    /** @type {import('openslug').OpenSlugGPUTextures | null} */
    _gpuTextures: import('openslug').OpenSlugGPUTextures | null;
    unitCircle: import("openslug").SlugShapeData;
    unitCircleInfo: {
        shape: import("openslug").SlugShapeData;
        valid: boolean;
        minX: number;
        minY: number;
        maxX: number;
        maxY: number;
        emOrigX: number;
        emOrigY: number;
        bScaleX: number;
        bScaleY: number;
        bOffX: number;
        bOffY: number;
        glyphLoc: number;
        bandMaxFlags: number;
        meshShaderFlags: number;
    };
    constructor();
    _initAtlas(): void;
    /** Advances the frame counter and frees GPU textures retired at least one frame ago. */
    beginFrame(): void;
    /**
     * Resets the cached UI shape atlas when it exceeds `MAX_CACHED_SHAPES`.
     * Returns true if a reset occurred (caller must bump its replay generation).
     */
    resetIfNeeded(): boolean;
    /**
     * Returns the current GPU curve/band textures for the shared UI shape atlas,
     * uploading only when new shapes were added since the last upload.
     * @param {import('openslug').OpenSlugRenderer} openSlug
     */
    ensureTextures(openSlug: import('openslug').OpenSlugRenderer): import("openslug").OpenSlugGPUTextures;
    /**
     * Zero-allocation lookup for a normalized filled rounded rectangle (`max(dw, dh) = 1`).
     * Keyed in device pixels so wide controls never suffer quantization drift on straight edges.
     * Populates `lastScale`, `lastNw`, `lastNh`.
     * @returns {ShapeRenderInfo}
     */
    roundedRectInfo(dw: any, dh: any, radius: any): ShapeRenderInfo;
    /**
     * Normalized filled rounded rectangle (`max(dw, dh) = 1`).
     * @returns {{ shape: import('openslug').SlugShapeData, scale: number, nw: number, nh: number }}
     */
    roundedRect(dw: any, dh: any, radius: any): {
        shape: import('openslug').SlugShapeData;
        scale: number;
        nw: number;
        nh: number;
    };
    /**
     * Zero-allocation lookup for a normalized hollow rounded-rectangle border ring.
     * Keyed in device pixels so outer edges and inner 1px border edges stay pixel-exact
     * regardless of panel width or aspect ratio. Populates `lastScale`.
     * @returns {ShapeRenderInfo}
     */
    roundedRectRingInfo(dw: any, dh: any, radius: any, bw: any): ShapeRenderInfo;
    /**
     * Normalized hollow rounded-rectangle border ring (`max(dw, dh) = 1`),
     * drawn inside `[0, dw] × [0, dh]` with thickness `bw`.
     * @returns {{ shape: import('openslug').SlugShapeData, scale: number }}
     */
    roundedRectRing(dw: any, dh: any, radius: any, bw: any): {
        shape: import('openslug').SlugShapeData;
        scale: number;
    };
    /**
     * Zero-allocation lookup for a normalized hollow circle ring / annulus.
     * @returns {ShapeRenderInfo}
     */
    circleRingInfo(radius: any, bw: any): ShapeRenderInfo;
    /**
     * Normalized hollow circle ring / annulus (outer radius `1`, inner radius `1 - bw/radius`).
     */
    circleRing(radius: any, bw: any): import("openslug").SlugShapeData;
    /**
     * Zero-allocation lookup for a normalized round-capped capsule. Populates `lastScale`.
     * @returns {ShapeRenderInfo}
     */
    capsuleInfo(len: any, hw: any): ShapeRenderInfo;
    /**
     * Normalized round-capped capsule extending from `(0, 0)` to `(len / scale, 0)`
     * with half-width `hw / scale`.
     * @returns {{ shape: import('openslug').SlugShapeData, scale: number }}
     */
    capsule(len: any, hw: any): {
        shape: import('openslug').SlugShapeData;
        scale: number;
    };
    /**
     * Zero-allocation lookup for a normalized exact quadratic Bézier round-capped circular arc.
     * @returns {ShapeRenderInfo}
     */
    circularArcInfo(sweep: any, widthRatio: any): ShapeRenderInfo;
    /**
     * Normalized exact quadratic Bézier round-capped circular arc on the unit
     * circle sweeping `0 .. sweep` (radians) with stroke thickness `width / radius`.
     */
    circularArc(sweep: any, widthRatio: any): import("openslug").SlugShapeData;
    /**
     * Zero-allocation lookup for a normalized stroked short polyline (<= 6 vertices).
     * Populates `lastMinX`, `lastMinY`, `lastScale`.
     * @param {number[] | Float64Array} pts device-pixel interleaved `[x0, y0, x1, y1, ...]`
     * @param {number} width stroke width in device pixels
     * @param {number} [len] number of coordinate elements in `pts`
     * @returns {ShapeRenderInfo}
     */
    shortPolylineInfo(pts: number[] | Float64Array, width: number, len?: number): ShapeRenderInfo;
    /**
     * Normalized stroked short polyline (<= 6 vertices: chevrons, check marks, UI symbols)
     * cached in the shared UI shape atlas.
     * @param {number[]} pts device-pixel interleaved `[x0, y0, x1, y1, ...]`
     * @param {number} width stroke width in device pixels
     */
    shortPolyline(pts: number[], width: number): {
        shape: import("openslug").SlugShapeData;
        minX: number;
        minY: number;
        scale: number;
    };
    /**
     * Zero-allocation lookup for a normalized filled closed polygon.
     * Populates `lastMinX`, `lastMinY`, `lastScale`, `lastNh`.
     * @param {number[] | Float64Array} pts device-pixel interleaved `[x0, y0, x1, y1, ...]`
     * @param {number} [len] number of coordinate elements in `pts`
     * @returns {ShapeRenderInfo}
     */
    filledPolygonInfo(pts: number[] | Float64Array, len?: number): ShapeRenderInfo;
    /**
     * Zero-allocation lookup for a normalized closed polygon outline.
     * Populates `lastMinX`, `lastMinY`, `lastScale`.
     * @param {number[] | Float64Array} pts device-pixel interleaved `[x0, y0, x1, y1, ...]`
     * @param {number} width stroke width in device pixels
     * @param {number} [len] number of coordinate elements in `pts`
     * @returns {ShapeRenderInfo}
     */
    closedPolylineInfo(pts: number[] | Float64Array, width: number, len?: number): ShapeRenderInfo;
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
    longPolyline(pts: number[], width: number, rgba: number, openSlug: import('openslug').OpenSlugRenderer): {
        entry: {
            album: import('openslug').SlugAlbumData;
            gpu: import('openslug').OpenSlugGPUTextures | null;
            usedFrame: number;
        };
        album: import("openslug").SlugAlbumData;
        minX: number;
        minY: number;
        maxX: number;
        maxY: number;
    };
    /** Drops GPU texture handles after a GPUDevice loss while keeping CPU shape atlas intact. */
    onDeviceLost(): void;
    /** Releases all owned GPU resources. */
    destroy(): void;
}
export {};
