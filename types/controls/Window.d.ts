import { Point } from '../core/types.js';
import { Event } from '../core/Event.js';
import { Base } from './Base.js';
import { Button } from './Button.js';
import { Label } from './Label.js';
import { Dragger } from './Dragger.js';
/**
 * A control with drag handles on its edges and corners
 * (Gwen::Controls::ResizableControl). Handles are numbered like a numeric
 * keypad: 1 bottom-left … 9 top-right.
 */
export declare class ResizableControl extends Base {
    #private;
    _minimumSize: Point;
    /** Keep the control inside its parent when moved or resized. */
    clampMovement: boolean;
    onResize: Event;
    _resizers: any[];
    constructor(parent: any, name: any);
    get minimumSize(): Point;
    set minimumSize(p: Point);
    /** @param i keypad position 1–9 (there is no 5) */
    getResizer(i: any): any;
    disableResizing(): void;
    setBounds(x: any, y: any, w: any, h: any): boolean;
    layout(skin: any): void;
    /** Hook: the user resized the control. */
    onResized(): void;
}
/** Full-canvas blocker placed behind a modal window. */
export declare class Modal extends Base {
    constructor(parent: any, name: any);
    layout(_skin: any): void;
    render(skin: any): void;
    /** Tab stays inside the front-most modal, and Escape closes its window. */
    get isModal(): boolean;
}
export declare class WindowCloseButton extends Button {
    /** The window this button belongs to; nothing is drawn without one. */
    window: any;
    constructor(parent: any, name: any);
    /** @protected */
    protected _draw(skin: any, depressed: any, hovered: any): void;
    render(skin: any): void;
}
export declare class WindowMaximizeButton extends WindowCloseButton {
    maximized: boolean;
    constructor(parent: any, name: any);
    _draw(skin: any, depressed: any, hovered: any): void;
}
export declare class WindowMinimizeButton extends WindowCloseButton {
    _draw(skin: any, depressed: any, hovered: any): void;
}
/** A movable, resizable window with a title bar (Gwen::Controls::WindowControl). */
export declare class WindowControl extends ResizableControl {
    #private;
    _modal: Modal;
    /** Destroy the window when its close button is pressed (otherwise it is just hidden). */
    deleteOnClose: boolean;
    onWindowClosed: Event;
    _titleBar: Dragger;
    _title: Label;
    _closeButton: WindowCloseButton;
    _innerPanel: Base;
    constructor(parent: any, name: any);
    get title(): string;
    set title(text: string);
    get padding(): Readonly<import("../index.js").Margin>;
    set padding(p: Readonly<import("../index.js").Margin>);
    get closable(): boolean;
    set closable(b: boolean);
    renderFocus(_skin: any): void;
    /** True if this is the front-most window of its parent. */
    get isOnTop(): boolean;
    updateColours(): void;
    render(skin: any): void;
    renderUnder(skin: any): void;
    bringToFront(): void;
    setHidden(hidden: any): void;
    touch(): void;
    closeButtonPressed(): void;
    /** Blocks input to everything else on the canvas until the window closes. */
    makeModal(drawBackground?: boolean): void;
    destroyModal(): void;
    dispose(): void;
}
