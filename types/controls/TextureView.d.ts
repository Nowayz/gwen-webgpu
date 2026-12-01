import { Event } from '../core/Event.js';
import { Base } from './Base.js';
import { Button } from './Button.js';
import { Label } from './Label.js';
import { LayoutFlow } from './Misc.js';
declare class TextureArea extends Base {
    _view: any;
    cursor: 6;
    _drag: {
        x: any;
        y: any;
        px: any;
        py: any;
    };
    constructor(view: any);
    /** Where the image sits: [x, y, w, h] in this control's space. */
    get imageRect(): any[];
    render(skin: any): void;
    get capturesTouchDrag(): boolean;
    onMouseClickLeft(x: any, y: any, down: any): void;
    onMouseMoved(x: any, y: any): void;
    onCaptureLost(): void;
    onBoundsChanged(ox: any, oy: any, ow: any, oh: any): void;
    onMouseDoubleClickLeft(): void;
    onMouseWheeled(delta: any): boolean;
}
/**
 * Shows a GPU texture of the application — a render target, G-buffer, depth
 * or shadow map, a probe atlas — inside the GUI: any float, integer or depth
 * format, one channel or all, with exposure, a value range, mip level and
 * array layer or depth slice. Zoom with the wheel (about the cursor), pan by
 * dragging, double-click for 1:1 or fit.
 *
 * The texture must come from the renderer's GPUDevice and have
 * TEXTURE_BINDING usage. GWEN Textures (images) work too.
 *
 * The tool bars wrap onto further rows in a narrow view, so every control stays
 * in reach at any size.
 */
export declare class TextureView extends Base {
    #private;
    /** @type {GPUTexture|import('../render/Renderer.js').Texture|null} */
    /** @type {any} GPUTexture or GWEN Texture */
    _texture: any;
    /** @type {import('../render/Renderer.js').TextureViewOptions} */
    options: import('../render/Renderer.js').TextureViewOptions;
    /** Image pixels per texel; null fits the image to the view. */
    zoom: any;
    panX: number;
    panY: number;
    onOptionsChanged: Event;
    _hover: number[];
    _captions: any[];
    _buttons: any[];
    _toolbar: LayoutFlow;
    _bottom: LayoutFlow;
    _area: TextureArea;
    _status: Label;
    _channels: any;
    _exposure: any;
    _mip: any;
    _layer: any;
    _min: any;
    _max: any;
    _srgb: Button;
    _checker: Button;
    _flip: Button;
    constructor(parent: any, name: any);
    get texture(): any;
    set texture(t: any);
    get showToolbar(): boolean;
    set showToolbar(b: boolean);
    /** Call when the texture's contents changed (e.g. every frame for a render target). */
    redrawImage(): void;
    /** Changes display options: `{ channels, exposure, mip, layer, rangeMin, rangeMax, srgb, checker, flipY }`. */
    setOptions(options: any): void;
    fit(): void;
    setZoom(z: any): void;
    _zoomChanged(): void;
    _pointer(): number[];
    _hoverAt(p: any): void;
    layout(skin: any): void;
    onScaleChanged(): void;
}
export {};
