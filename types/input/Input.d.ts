import { Point } from '../core/types.js';
/** Seconds within which a second click counts as a double click. */
export declare const DOUBLE_CLICK_SPEED = 0.5;
/**
 * Routes raw input to controls (Gwen::Input): hover tracking, focus, double
 * clicks, key repeat, accelerators, and touch gestures (drag to scroll with
 * momentum, long press for the context menu). Hosts feed it through
 * Canvas.input*().
 */
export declare const Input: {
    mousePosition: Point;
    /** "mouse", "touch" or "pen": the kind of pointer that produced the last button event. */
    pointerType: string;
    /**
     * Repeat held keys. A host that passes on the system's own key repeat (DomHost does,
     * which keeps the user's repeat rate and delay) turns this off.
     */
    generateKeyRepeat: boolean;
    _keyState: any[];
    _nextRepeat: any[];
    /** The control each held key was pressed on. */
    _keyTargets: any[];
    _leftDown: boolean;
    _rightDown: boolean;
    _lastClickTime: any[];
    _lastClickX: number;
    _lastClickY: number;
    _altTap: boolean;
    _touch: any;
    isKeyDown(key: any): any;
    readonly isShiftDown: any;
    readonly isControlDown: any;
    readonly isAltDown: any;
    readonly isLeftMouseDown: boolean;
    readonly isRightMouseDown: boolean;
    /** Builds the canonical accelerator for `key` with the modifiers currently held. */
    acceleratorFor(key: any): string;
    _updateHovered(canvas: any): void;
    /**
     * Gives keyboard focus to the nearest ancestor that accepts it, keeping the
     * focus where it is if it already lies inside that ancestor. Returns false if
     * no ancestor accepts focus.
     */
    _findKeyboardFocus(control: any): boolean;
    /** Releases the mouse capture without a button release (the captor gets onCaptureLost). */
    cancelCapture(): void;
    onCanvasThink(canvas: any): void;
    /** @returns true if the move was consumed by a touch scroll gesture */
    onMouseMoved(canvas: any, x: any, y: any): boolean;
    /**
     * @param button 0 left, 1 right, 2 middle
     * @param pointerType "mouse", "touch" or "pen"
     */
    onMouseClicked(canvas: any, button: any, down: any, pointerType?: string): boolean;
    /** @param accel a canonical accelerator, see acceleratorKey() */
    handleAccelerator(canvas: any, accel: any): boolean;
    /** @param repeat the host's own key repeat for a key that is still held */
    onKeyEvent(canvas: any, key: any, down: any, repeat?: boolean): any;
    /**
     * Forgets all held keys, buttons and gestures, e.g. when the page loses focus.
     * Pass `canvas` when only one host canvas blurred so another canvas's active capture is untouched.
     */
    reset(canvas?: any): void;
};
