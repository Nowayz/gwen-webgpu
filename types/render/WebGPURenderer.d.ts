import { Point } from '../core/types.js';
import { Renderer } from './Renderer.js';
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
     * `{ view, width, height, format?, encoder?, clearColor? }`: with an
     * `encoder` the passes are recorded into it and not submitted; with
     * `clearColor: null` the existing contents are kept.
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
        replayed: number;
        gpuMs: number;
    };
    /**
     * A GpuTimer measuring the GUI's passes (as 'gui') when the renderer
     * submits its own work. Assign `new GpuTimer(renderer.device)`.
     * @type {import('./GpuTimer.js').GpuTimer|null}
     */
    gpuTimer: import('./GpuTimer.js').GpuTimer | null;
    /**
     * Called with the GPUDeviceLostInfo when the device is lost. A device the
     * renderer created itself is replaced automatically; for a shared device
     * (e.g. three.js's) obtain a new one and pass it to setDevice().
     */
    onDeviceLost: any;
    /** Called after the renderer switched to a new device. */
    onDeviceRestored: any;
    /**
     * Requests a device and configures `element` for it.
     * @param {HTMLCanvasElement|OffscreenCanvas} element
     * @param {{ device?: GPUDevice, alphaMode?: GPUCanvasAlphaMode, powerPreference?: GPUPowerPreference,
     *           colorSpace?: 'auto'|'srgb'|'linear' }} [options]
     */
    static create(element: HTMLCanvasElement | OffscreenCanvas, options?: {
        device?: GPUDevice;
        alphaMode?: GPUCanvasAlphaMode;
        powerPreference?: GPUPowerPreference;
        colorSpace?: 'auto' | 'srgb' | 'linear';
    }): Promise<WebGPURenderer>;
    /** Requests a device, with timestamp queries when the adapter has them (for GpuTimer). */
    /** @param {{ powerPreference?: GPUPowerPreference }} [options] */
    static requestDevice({ powerPreference }?: {
        powerPreference?: GPUPowerPreference;
    }): Promise<GPUDevice>;
    /**
     * @param {GPUDevice} device
     * @param {{ context?: GPUCanvasContext, format?: GPUTextureFormat, colorSpace?: 'auto'|'srgb'|'linear' }} [options]
     */
    constructor(device: GPUDevice, { context, format, colorSpace }?: {
        context?: GPUCanvasContext;
        format?: GPUTextureFormat;
        colorSpace?: 'auto' | 'srgb' | 'linear';
    });
    /** True between a device loss and setDevice(). Frames are skipped meanwhile. */
    get deviceLost(): boolean;
    /**
     * Moves every resource to `device`: pipelines, the atlas (images are copied
     * back from their decoded sources, glyphs are re-rasterised on demand) and
     * the canvas configuration. Cached controls are re-rendered.
     */
    setDevice(device: any): void;
    /** @internal */
    _textureBindGroup(view: any): GPUBindGroup;
    /** @internal A uniform buffer + bind group describing one viewport. */
    _viewBinding(width: any, height: any): {
        buffer: GPUBuffer;
        bindGroup: GPUBindGroup;
        width: number;
        height: number;
        linear: number;
    };
    /** @internal Starts recording the instances `control` emits. */
    beginRecord(control: any): any;
    /** @internal Finishes the record started by beginRecord(). */
    endRecord(_control: any, rec: any): void;
    noteClipped(sides: any): void;
    /**
     * @internal Copies the instances of an unchanged subtree from the previous frame.
     *
     * Unchanged and in the same place under the same clip, the copy is exact. A subtree that
     * has only moved (scrolling) is copied too, with its quads shifted, when that gives what
     * drawing it again would: the move is a whole number of device pixels, and along each
     * axis either nothing was cut by the clip before and nothing would be now, or the
     * subtree did not move along that axis and the clip's edges on it are where they were.
     */
    replay(control: any): boolean;
    begin(): void;
    end(): void;
    drawFilledRect(x: any, y: any, w: any, h: any): void;
    drawGradientRect(x: any, y: any, w: any, h: any, c00: any, c10: any, c01: any, c11: any): void;
    drawTexturedRect(texture: any, x: any, y: any, w: any, h: any, u1?: number, v1?: number, u2?: number, v2?: number): void;
    drawRoundedRect(x: any, y: any, w: any, h: any, radius: any, fill: any, border?: any, borderWidth?: number, fillBottom?: any): void;
    drawShadow(x: any, y: any, w: any, h: any, radius: any, blur: any, color: any): void;
    drawLine(x0: any, y0: any, x1: any, y1: any, width: any, color: any): void;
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
    /** Forget every rasterised glyph, e.g. after a web font finished loading. */
    clearFontCache(): void;
    measureText(font: any, text: any): Point;
    textOffsets(font: any, text: any): Float32Array<any>;
    renderText(font: any, x: any, y: any, text: any): void;
    /** True if the cached image of `control` is current. */
    cacheValid(control: any): boolean;
    /** Redirects drawing into the cache of `control`, with the control's top-left at the origin. */
    beginCache(control: any): void;
    endCache(_control: any): void;
    hasCache(control: any): boolean;
    /** Draws the cached image of `control` at the current render offset. */
    drawCache(control: any): void;
    releaseCache(control: any): void;
    /** Frees every GPU resource owned by the renderer, and the device if the renderer created it. */
    destroy(): void;
}
