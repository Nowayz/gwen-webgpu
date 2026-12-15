import { Point } from '../core/types.js';
/** What a dragged control carries (Gwen::DragAndDrop::Package). */
export declare class DragPackage {
    name: string;
    userData: any;
    draggable: boolean;
    /** Control drawn under the cursor while dragging. */
    drawControl: any;
    holdOffset: Point;
}
/** Drag and drop state machine. One drag can be in flight at a time. */
export declare const DragAndDrop: {
    currentPackage: any;
    /** Control that would receive a drop right now. */
    hoveredControl: any;
    sourceControl: any;
    _lastPressed: any;
    _pressX: number;
    _pressY: number;
    _mouseX: number;
    _mouseY: number;
    controlDeleted(control: any): void;
    /** Starts a drag programmatically. */
    start(control: any, pkg: any): boolean;
    /** @returns true if the button event was consumed by a drop */
    onMouseButton(hovered: any, x: any, y: any, down: any): boolean;
    /** Aborts an in-flight or pending drag without completing a drop (e.g. blur, pointercancel, touch pan). */
    cancel(): void;
    _drop(x: any, y: any): void;
    _shouldStartDragging(x: any, y: any): boolean;
    _updateHovered(control: any, x: any, y: any): void;
    onMouseMoved(hovered: any, x: any, y: any): void;
    /** Draws the dragged control under the cursor. */
    renderOverlay(canvas: any, skin: any): void;
};
