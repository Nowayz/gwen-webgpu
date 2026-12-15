import { Color, Point } from '../core/types.js';
import { Event } from '../core/Event.js';
/** An image the renderer can draw. Loading is asynchronous; `onLoad` fires either way. */
export declare class Texture {
    name: string;
    width: number;
    height: number;
    loaded: boolean;
    failed: boolean;
    /** Fires once, when loading succeeded or failed. */
    onLoad: Event;
    /** Resolves with this texture once loading has settled. */
    ready: Promise<Awaited<this>>;
    /** RGBA pixels, only kept when the texture was loaded as `readable`. */
    pixels: any;
    /** Renderer-private. */
    data: any;
    /** Why loading failed, when it did. @type {Error|null} */
    error: Error | null;
    refs: number;
    constructor(name?: string);
}
export type TextureViewOptions = {
    /**
     * mip level to show
     */
    mip?: number;
    /**
     * array layer (or cube face) to show
     */
    layer?: number;
    channels?: 'rgba' | 'rgb' | 'r' | 'g' | 'b' | 'a' | 'luminance';
    /**
     * stops; colours are multiplied by 2^exposure
     */
    exposure?: number;
    /**
     * values mapped to black (depth and integer textures)
     */
    rangeMin?: number;
    /**
     * values mapped to white
     */
    rangeMax?: number;
    /**
     * encode linear values to sRGB for display
     */
    srgb?: boolean;
    flipY?: boolean;
    /**
     * draw a checkerboard under transparent texels
     */
    checker?: boolean;
};
/**
 * How a GPU texture is shown by drawTextureView(). All fields are optional.
 * @typedef {object} TextureViewOptions
 * @property {number} [mip] mip level to show
 * @property {number} [layer] array layer (or cube face) to show
 * @property {'rgba'|'rgb'|'r'|'g'|'b'|'a'|'luminance'} [channels]
 * @property {number} [exposure] stops; colours are multiplied by 2^exposure
 * @property {number} [rangeMin] values mapped to black (depth and integer textures)
 * @property {number} [rangeMax] values mapped to white
 * @property {boolean} [srgb] encode linear values to sRGB for display
 * @property {boolean} [flipY]
 * @property {boolean} [checker] draw a checkerboard under transparent texels
 */
/**
 * Renderer interface plus everything that can be expressed in terms of it:
 * the render offset, the clip stack, opacity and the derived primitives.
 *
 * Coordinates are logical (unscaled) control space. Rectangles are passed as
 * numbers so that drawing does not allocate.
 *
 * The base class is a complete "null" renderer: it draws nothing and measures
 * text with a fixed-pitch estimate, which is what headless tests run against.
 */
export declare class Renderer {
    #private;
    /** GUI scale, set by the canvas each frame. */
    scale: number;
    /** Device pixels per logical pixel, set by the host. */
    pixelRatio: number;
    offsetX: number;
    offsetY: number;
    clipX: number;
    clipY: number;
    clipW: number;
    clipH: number;
    color: Color;
    /** Product of the opacity stack; multiplies the alpha of everything drawn. */
    opacity: number;
    /**
     * Optional texture-space rectangle [u0, v0, u1, v1] that textured draws may not
     * sample outside of. Skins set it around nine-slice sprites so that filtering at
     * fractional scales cannot pick up neighbouring sprites on the sheet.
     */
    uvClamp: any;
    /** Set by renderers that implement cacheValid / beginCache / endCache / drawCache / releaseCache. */
    cacheToTexture: any;
    begin(): void;
    end(): void;
    setDrawColor(color: any): void;
    pushOpacity(alpha: any): void;
    popOpacity(): void;
    drawFilledRect(_x: any, _y: any, _w: any, _h: any): void;
    /** Bilinear gradient between four corner colours (top-left, top-right, bottom-left, bottom-right). */
    drawGradientRect(x: any, y: any, w: any, h: any, _c00: any, _c10: any, _c01: any, _c11: any): void;
    drawTexturedRect(_texture: any, _x: any, _y: any, _w: any, _h: any, _u1?: number, _v1?: number, _u2?: number, _v2?: number): void;
    renderText(_font: any, _x: any, _y: any, _text: any): void;
    /**
     * Anti-aliased rounded rectangle.
     * @param {number} radius corner radius (clamped to half the shorter side)
     * @param {Color|null} fill fill colour, or null for an outline only
     * @param {Color|null} [border] outline colour
     * @param {number} [borderWidth] outline width, drawn inside the rectangle
     * @param {Color|null} [fillBottom] when given, the fill is a vertical gradient from `fill` to this
     */
    drawRoundedRect(x: any, y: any, w: any, h: any, radius: number, fill: Color | null, border?: Color | null, borderWidth?: number, fillBottom?: Color | null): void;
    /** Soft drop shadow of a rounded rectangle; `blur` is the shadow's spread in pixels. */
    drawShadow(_x: any, _y: any, _w: any, _h: any, _radius: any, _blur: any, _color: any): void;
    /** Anti-aliased line with round caps. */
    drawLine(_x0: any, _y0: any, _x1: any, _y1: any, _width: any, _color: any): void;
    drawCircle(cx: any, cy: any, radius: any, fill: any, border?: any, borderWidth?: number): void;
    /** Connected line segments through `points` = [x0, y0, x1, y1, …]. */
    drawPolyline(points: any, width: any, color: any): void;
    /**
     * Anti-aliased closed polygon through `points` = [x0, y0, x1, y1, …].
     * @param {number[]} points interleaved vertex coordinates (at least 3 vertices / 6 numbers)
     * @param {Color|null} fill fill colour, or null for an outline only
     * @param {Color|null} [border] outline colour
     * @param {number} [borderWidth] outline width
     * @param {Color|null} [fillBottom] when given, the fill is a vertical gradient from `fill` to this
     */
    drawPolygon(points: number[], fill: Color | null, border?: Color | null, borderWidth?: number, fillBottom?: Color | null): void;
    /** Circular arc from angle `a0` to `a1` (radians, 0 = right, clockwise in screen space). */
    drawArc(cx: any, cy: any, radius: any, a0: any, a1: any, width: any, color: any): void;
    /**
     * Draws a GPUTexture (or GPUTextureView) owned by the application, e.g. a
     * render target. Renderers without GPU access draw a placeholder.
     * @param {TextureViewOptions} [_options]
     */
    drawTextureView(_texture: any, x: any, y: any, w: any, h: any, _u1?: number, _v1?: number, _u2?: number, _v2?: number, _options?: TextureViewOptions): void;
    /** Returns a Point holding the logical width and height of `text`. */
    measureText(font: any, text: any): Point;
    /**
     * Prefix widths: result[i] is the x of the caret before character i, so the
     * array has text.length + 1 entries. One call replaces the per-character
     * MeasureText loop GWEN used for carets and hit testing.
     */
    textOffsets(font: any, text: any): Float32Array<any>;
    /**
     * @param source a URL, an image, a Blob or ImageData
     * @param {{ readable?: boolean, atlas?: boolean, filter?: ((pixels: ImageData) => void)|null }} [_options]
     *   `readable` keeps the pixels for pixelColour(); `atlas: false` gives the texture a page of its own;
     *   `filter` changes the pixels in place before the texture is made of them (a skin sheet in gray)
     * @returns {Texture} immediately; see Texture.ready / Texture.onLoad
     */
    loadTexture(source: any, _options?: {
        readable?: boolean;
        atlas?: boolean;
        filter?: ((pixels: ImageData) => void) | null;
    }): Texture;
    freeTexture(_texture: any): void;
    pixelColour(texture: any, x: any, y: any, fallback?: Color): Color;
    drawLinedRect(x: any, y: any, w: any, h: any): void;
    drawPixel(x: any, y: any): void;
    drawShavedCornerRect(x: any, y: any, w: any, h: any, slight?: boolean): void;
    /** One-pixel dotted outline (the keyboard focus rectangle). */
    drawDottedRect(x: any, y: any, w: any, h: any): void;
    drawMissingImage(x: any, y: any, w: any, h: any): void;
    setRenderOffset(x: any, y: any): void;
    addRenderOffset(x: any, y: any): void;
    setClipRegion(x: any, y: any, w: any, h: any): void;
    /** Intersects the clip region with a w×h rectangle at the current render offset. */
    addClipRegion(w: any, h: any): void;
    /** Intersects the clip region with a rectangle given relative to the render offset. */
    clipTo(x: any, y: any, w: any, h: any): void;
    get clipRegionVisible(): boolean;
    /**
     * Tells the renderer that something was left undrawn because it lies beyond the given
     * sides of the current clip rectangle (1 left, 2 top, 4 right, 8 bottom). Drawing code
     * that skips what is out of sight must call this: a renderer that reuses last frame's
     * output for content that has only moved needs to know that the content was incomplete.
     */
    noteClipped(_sides: any): void;
    pushClip(): void;
    popClip(): void;
}
