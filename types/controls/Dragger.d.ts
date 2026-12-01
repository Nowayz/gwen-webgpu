import { Event } from '../core/Event.js';
import { Base } from './Base.js';
/** An invisible handle that moves a target control while dragged (Gwen::ControlsInternal::Dragger). */
export declare class Dragger extends Base {
    _depressed: boolean;
    _holdX: number;
    _holdY: number;
    /** The control that follows the drag. */
    target: any;
    /** Set to false to only receive onDragged without moving the target. */
    doMove: boolean;
    onDragged: Event;
    onDragStart: Event;
    onDoubleClickLeft: Event;
    constructor(parent: any, name: any);
    get isDepressed(): boolean;
    /** Dragging a handle with a finger moves the handle instead of scrolling what contains it. */
    get capturesTouchDrag(): boolean;
    onCaptureLost(): void;
    onMouseClickLeft(x: any, y: any, down: any): void;
    onMouseMoved(x: any, y: any, deltaX: any, deltaY: any): void;
    onMouseDoubleClickLeft(_x: any, _y: any): void;
}
/** The draggable bar between split panels. */
export declare class SplitterBar extends Dragger {
    target: this;
    constructor(parent: any, name: any);
    layout(_skin: any): void;
}
/** An edge or corner handle that resizes its target (Gwen::ControlsInternal::Resizer). */
export declare class Resizer extends Dragger {
    _dir: number;
    onResize: Event;
    constructor(parent: any, name: any);
    get resizeDir(): number;
    set resizeDir(dir: number);
    onMouseMoved(x: any, y: any): void;
}
