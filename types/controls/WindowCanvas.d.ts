import { Event } from '../core/Event.js';
import { WebGPURenderer } from '../render/WebGPURenderer.js';
import { DomHost } from '../platform/DomHost.js';
import { Canvas } from './Canvas.js';
import { Label } from './Label.js';
import { Dragger } from './Dragger.js';
/**
 * A canvas that is its own top-level window (Gwen::Controls::WindowCanvas).
 *
 * GWEN asked the platform for an OS window; in a browser the equivalent is a
 * floating <canvas> element with its own renderer. The skin draws the frame,
 * and the title bar moves, maximises and minimises that element.
 */
export declare class WindowCanvas extends Canvas {
    #private;
    element: HTMLCanvasElement;
    _windowX: number;
    _windowY: number;
    _holdX: number;
    _holdY: number;
    _maximized: boolean;
    _minimized: boolean;
    _restore: {
        x: number;
        y: number;
        w: number;
        h: number;
    };
    _canMaximize: boolean;
    /** Set once the window was closed. */
    wantsQuit: boolean;
    onQuit: Event;
    _titleBar: Dragger;
    _title: Label;
    _close: any;
    _maximize: any;
    _minimize: any;
    _sizer: Dragger;
    host: DomHost;
    _restoreHeight: number;
    /**
     * Creates the element, renderer and skin, and starts the frame loop.
     * @param {{ x?: number, y?: number, width?: number, height?: number, title?: string, container?: HTMLElement,
     *           skin: (renderer: WebGPURenderer) => object | Promise<object> }} options
     *   negative x / y centre the window in the viewport
     */
    static create({ x, y, width, height, title, container, skin }: {
        x?: number;
        y?: number;
        width?: number;
        height?: number;
        title?: string;
        container?: HTMLElement;
        skin: (renderer: WebGPURenderer) => object | Promise<object>;
    }): Promise<WindowCanvas>;
    /** @param {HTMLCanvasElement} element a fixed- or absolutely-positioned canvas, already configured for the skin's renderer */
    constructor(element: HTMLCanvasElement, skin: any, title?: string);
    get title(): string;
    set title(t: string);
    get windowPos(): {
        x: number;
        y: number;
    };
    /** Moves the window element (viewport coordinates). */
    moveWindow(x: any, y: any): void;
    resizeWindow(width: any, height: any): void;
    get sizable(): boolean;
    set sizable(b: boolean);
    get canMaximize(): boolean;
    set canMaximize(b: boolean);
    get isMaximized(): boolean;
    /** Fills the viewport, or restores the previous placement. */
    setMaximize(maximize: any): void;
    /** A browser has no task bar to minimise to, so the window rolls up into its title bar. */
    setMinimize(minimize: any): void;
    closeButtonPressed(): void;
    maximizeButtonPressed(): void;
    minimizeButtonPressed(): void;
    inputQuit(): boolean;
    /** Stops the frame loop, removes the element, and frees the window's controls and GPU resources. */
    destroyWindow(): void;
    get isOnTop(): boolean;
    layout(skin: any): void;
    render(skin: any): void;
}
