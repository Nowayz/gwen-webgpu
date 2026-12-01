import { Event } from '../core/Event.js';
import { Base } from './Base.js';
/** Displays an image (Gwen::Controls::ImagePanel). Images load asynchronously. */
export declare class ImagePanel extends Base {
    #private;
    _texture: any;
    /** @type {import('../render/Renderer.js').Renderer|null} */
    _renderer: import('../render/Renderer.js').Renderer | null;
    _autoSize: boolean;
    _uv: number[];
    drawColor: import("../index.js").Color;
    /** Stretch the image over the control (true) or draw it at natural size (false). */
    stretch: boolean;
    /** Fires when the image finished loading (or failed). */
    onImageLoaded: Event;
    constructor(parent: any, name: any);
    setUV(u1: any, v1: any, u2: any, v2: any): void;
    get image(): any;
    set image(source: any);
    /** @param source URL, or any image object the renderer accepts */
    setImage(source: any): void;
    get imageName(): any;
    get textureWidth(): any;
    get textureHeight(): any;
    get failedToLoad(): boolean;
    /** Sizes the control to the image, now and again once the image has loaded. */
    sizeToContents(): void;
    render(skin: any): void;
    onDispose(): void;
}
