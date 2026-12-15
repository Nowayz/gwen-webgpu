import { OpenSlugRenderer } from 'openslug';
import { Point } from '../core/types.js';
import { Renderer } from './Renderer.js';
export type FontSource = import('openslug').SlugFontData | string | URL | ArrayBuffer | Uint8Array;
/**
 * @typedef {import('openslug').SlugFontData | string | URL | ArrayBuffer | Uint8Array} FontSource
 */
export declare class WebGPURenderer extends Renderer {
    #private;
    device: GPUDevice;
    context: GPUCanvasContext;
    format: GPUTextureFormat;
    cacheToTexture: this;
    /**
     * How colours are written. "srgb" writes them unchanged (right for 8-bit
     * canvases and for float canvases in the sRGB colour space); "linear"
     * converts to linear light (right for `*-srgb` targets and for HDR
     * float targets that are tone-mapped later); "auto" picks "linear" for
     * `*-srgb` formats and "srgb" otherwise.
     */
    colorSpace: "auto" | "linear" | "srgb";
    /**
     * Where the next frame goes. Leave null to draw to `context`. To composite
     * the GUI over your own frame set
     * `{ view, texture?, width, height, format?, encoder?, clearColor? }`: with an
     * `encoder` the passes are recorded into it and not submitted; with
     * `clearColor: null` the existing contents are kept; pass `texture` (with
     * `GPUTextureUsage.COPY_SRC`) for per-pixel backdrop-aware text blending.
     */
    output: any;
    /** Background used when the renderer clears its own context. */
    clearColor: {
        r: number;
        g: number;
        b: number;
        a: number;
    };
    /** Replay unchanged subtrees from the previous frame (see Base.doRender). */
    replayEnabled: boolean;
    /** Counters for the last finished frame; gpuMs needs a gpuTimer. */
    stats: {
        quads: number;
        drawCalls: number;
        passes: number;
        backdropCopies: number;
        replayed: number;
        bytes: number;
        gpuMs: number;
        slugVertices: number;
        slugTriangles: number;
        slugDrawCalls: number;
        slugShaderFlags: number;
    };
    /**
     * A GpuTimer measuring the GUI's passes (as 'gui') when the renderer
     * submits its own work. Assign `new GpuTimer(renderer.device)`.
     * @type {import('./GpuTimer.js').GpuTimer|null}
     */
    gpuTimer: import('./GpuTimer.js').GpuTimer | null;
    /** Called with the GPUDeviceLostInfo when the device is lost. */
    onDeviceLost: any;
    /** Called after the renderer switched to a new device. */
    onDeviceRestored: any;
    /** Called whenever a new OpenSlug font finishes loading. */
    onFontLoaded: any;
    /**
     * Requests a device, configures `element` for it, and loads the bundled default
     * OpenSlug `.osf` fonts (unless `defaultFonts: false` is passed).
     * @param {HTMLCanvasElement|OffscreenCanvas} element
     * @param {{ device?: GPUDevice, alphaMode?: GPUCanvasAlphaMode, powerPreference?: GPUPowerPreference,
     *           colorSpace?: 'auto'|'srgb'|'linear', defaultFonts?: boolean, fontBaseUrl?: string|URL,
     *           fonts?: Record<string, FontSource>, fallbackFonts?: FontSource[],
     *           slugWeight?: boolean|'auto', slugSupersample?: boolean }} [options]
     */
    static create(element: HTMLCanvasElement | OffscreenCanvas, options?: {
        device?: GPUDevice;
        alphaMode?: GPUCanvasAlphaMode;
        powerPreference?: GPUPowerPreference;
        colorSpace?: 'auto' | 'srgb' | 'linear';
        defaultFonts?: boolean;
        fontBaseUrl?: string | URL;
        fonts?: Record<string, FontSource>;
        fallbackFonts?: FontSource[];
        slugWeight?: boolean | 'auto';
        slugSupersample?: boolean;
    }): Promise<WebGPURenderer>;
    /** Requests a device, with timestamp queries when the adapter has them (for GpuTimer). */
    /** @param {{ powerPreference?: GPUPowerPreference }} [options] */
    static requestDevice({ powerPreference }?: {
        powerPreference?: GPUPowerPreference;
    }): Promise<GPUDevice>;
    /**
     * @param {GPUDevice} device
     * @param {{ context?: GPUCanvasContext, format?: GPUTextureFormat, colorSpace?: 'auto'|'srgb'|'linear',
     *           slugWeight?: boolean|'auto', slugSupersample?: boolean }} [options]
     */
    constructor(device: GPUDevice, { context, format, colorSpace, slugWeight, slugSupersample }?: {
        context?: GPUCanvasContext;
        format?: GPUTextureFormat;
        colorSpace?: 'auto' | 'srgb' | 'linear';
        slugWeight?: boolean | 'auto';
        slugSupersample?: boolean;
    });
    /**
     * OpenSlug optical weight boost (`ShaderFlags.Weight`).
     * `false` (default) disables it everywhere; `'auto'` enables per-pixel backdrop-aware
     * perceptual linear blending (`weightMode: 'backdrop'`) on linear-light targets when
     * `COPY_SRC` is available (falling back to single-pass `'adaptive'` otherwise); `true`
     * forces uniform `sqrt(cov)`.
     * @type {boolean|'auto'}
     */
    get slugWeight(): boolean | 'auto';
    set slugWeight(v: boolean | 'auto');
    /**
     * OpenSlug adaptive up-to-4×4 supersampling (`ShaderFlags.Super`) for vector text and shapes.
     * Disabled (`false`) by default.
     * @type {boolean}
     */
    get slugSupersample(): boolean;
    set slugSupersample(v: boolean);
    /** The underlying `OpenSlugRenderer` instance powering vector glyphs and shapes. */
    get openSlug(): OpenSlugRenderer;
    /** True between a device loss and setDevice(). Frames are skipped meanwhile. */
    get deviceLost(): boolean;
    /**
     * Moves every resource to `device`: quad pipelines, OpenSlug renderer, raster
     * image atlas, OpenSlug font/shape textures, and canvas configuration.
     */
    setDevice(device: any): void;
    /**
     * Loads the bundled default OpenSlug `.osf` fonts (sans regular/bold, serif, mono).
     * @param {string | URL} [baseUrl]
     */
    loadDefaultFonts(baseUrl?: string | URL): Promise<void>;
    /**
     * Loads an `.osf`, `.slug`, `.ttf`, `.otf`, or `.ttc` font (from URL, ArrayBuffer, Uint8Array,
     * or `SlugFontData`) and registers it with OpenSlug under `name`.
     * @param {string} name family name or slot (`'sans'`, `'serif'`, `'mono'`, or custom)
     * @param {FontSource} source
     * @param {{ bold?: boolean, fallback?: boolean }} [options]
     */
    loadFont(name: string, source: FontSource, options?: {
        bold?: boolean;
        fallback?: boolean;
    }): Promise<import("openslug").SlugFontData>;
    /**
     * Synchronously registers an already-parsed/compiled OpenSlug `SlugFontData`.
     * @param {string} name
     * @param {import('openslug').SlugFontData} slugFont
     * @param {{ bold?: boolean, fallback?: boolean }} [options]
     */
    registerFont(name: string, slugFont: import('openslug').SlugFontData, options?: {
        bold?: boolean;
        fallback?: boolean;
    }): void;
    /**
     * Appends an OpenSlug `SlugFontData` to the fallback font chain for missing code points
     * (e.g. CJK, Arabic, Emoji).
     * @param {import('openslug').SlugFontData} slugFont
     */
    addFallbackFont(slugFont: import('openslug').SlugFontData): void;
    /** Clears shaped-string caches (keeps registered OpenSlug fonts). */
    clearFontCache(): void;
    /** @internal */
    _textureBindGroup(view: any): GPUBindGroup;
    /** @internal A uniform buffer + bind group describing one viewport. */
    _viewBinding(width: any, height: any, linear?: boolean): {
        buffer: GPUBuffer;
        bindGroup: GPUBindGroup;
        width: number;
        height: number;
        linear: number;
    };
    /** @internal Starts recording the quads and OpenSlug primitives `control` emits. */
    beginRecord(control: any): any;
    /** @internal Finishes the record started by beginRecord(). */
    endRecord(_control: any, rec: any): void;
    noteClipped(sides: any): void;
    /**
     * @internal Copies the quads and OpenSlug vertices/indices of an unchanged subtree
     * from the previous frame, shifting positions in place when the control moved by
     * whole device pixels.
     */
    replay(control: any): boolean;
    begin(): void;
    end(): void;
    drawFilledRect(x: any, y: any, w: any, h: any): void;
    drawLinedRect(x: any, y: any, w: any, h: any): void;
    drawGradientRect(x: any, y: any, w: any, h: any, c00: any, c10: any, c01: any, c11: any): void;
    drawTexturedRect(texture: any, x: any, y: any, w: any, h: any, u1?: number, v1?: number, u2?: number, v2?: number): void;
    drawRoundedRect(x: any, y: any, w: any, h: any, radius: any, fill: any, border?: any, borderWidth?: number, fillBottom?: any): void;
    drawCircle(cx: any, cy: any, radius: any, fill: any, border?: any, borderWidth?: number): void;
    drawShadow(x: any, y: any, w: any, h: any, radius: any, blur: any, color: any): void;
    drawLine(x0: any, y0: any, x1: any, y1: any, width: any, color: any): void;
    drawPolyline(points: any, width: any, color: any): void;
    drawPolygon(points: any, fill: any, border?: any, borderWidth?: number, fillBottom?: any): void;
    drawArc(cx: any, cy: any, radius: any, a0: any, a1: any, width: any, color: any): void;
    drawTextureView(texture: any, x: any, y: any, w: any, h: any, u1?: number, v1?: number, u2?: number, v2?: number, options?: {}): void;
    /**
     * @param {string|ImageBitmap|HTMLImageElement|HTMLCanvasElement|OffscreenCanvas|ImageData|Blob} source
     * @param {{ readable?: boolean, atlas?: boolean, filter?: ((pixels: ImageData) => void)|null }} [options] `readable` keeps
     *   the pixels for pixelColour(); `filter` changes them in place before the texture is made of them
     */
    loadTexture(source: string | ImageBitmap | HTMLImageElement | HTMLCanvasElement | OffscreenCanvas | ImageData | Blob, options?: {
        readable?: boolean;
        atlas?: boolean;
        filter?: ((pixels: ImageData) => void) | null;
    }): any;
    freeTexture(texture: any): void;
    measureText(font: any, text: any): Point;
    textOffsets(font: any, text: any): Float32Array<any>;
    renderText(font: any, x: any, y: any, text: any): void;
    cacheValid(control: any): boolean;
    beginCache(control: any): void;
    endCache(_control: any): void;
    hasCache(control: any): boolean;
    drawCache(control: any): void;
    releaseCache(control: any): void;
    /** Frees every GPU resource owned by the renderer, and the device if the renderer created it. */
    destroy(): void;
}
