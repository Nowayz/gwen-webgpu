import { SlugTextureAtlasBuilder } from 'openslug';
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
    _atlas: SlugTextureAtlasBuilder;
    /** @type {Map<string, import('openslug').SlugShapeData>} */
    _shapes: Map<string, import('openslug').SlugShapeData>;
    _dirty: boolean;
    /** @type {import('openslug').OpenSlugGPUTextures | null} */
    _gpuTextures: import('openslug').OpenSlugGPUTextures | null;
    unitCircle: import("openslug").SlugShapeData;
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
     * Normalized hollow rounded-rectangle border ring (`max(dw, dh) = 1`),
     * drawn inside `[0, dw] × [0, dh]` with thickness `bw`.
     * @returns {{ shape: import('openslug').SlugShapeData, scale: number }}
     */
    roundedRectRing(dw: any, dh: any, radius: any, bw: any): {
        shape: import('openslug').SlugShapeData;
        scale: number;
    };
    /**
     * Normalized hollow circle ring / annulus (outer radius `1`, inner radius `1 - bw/radius`).
     */
    circleRing(radius: any, bw: any): import("openslug").SlugShapeData;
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
     * Normalized exact quadratic Bézier round-capped circular arc on the unit
     * circle sweeping `0 .. sweep` (radians) with stroke thickness `width / radius`.
     */
    circularArc(sweep: any, widthRatio: any): import("openslug").SlugShapeData;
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
