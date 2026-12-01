/**
 * Connects a Canvas control to an HTML <canvas>: sizing, input, clipboard,
 * cursors, file dialogs and the frame loop. This is the browser's counterpart
 * of GWEN's platform and input back-ends.
 *
 * Overlays: with `passThrough` the GUI shares its element with the
 * application (a three.js viewport, say). Input that is not over a control,
 * and keys while no control has the keyboard, go on to the application's own
 * listeners; input the GUI uses is stopped before it reaches them. The
 * listeners are registered in the capture phase on `inputElement`, so they
 * run before listeners the application added to the same element.
 */
export declare class DomHost {
    #private;
    element: HTMLCanvasElement;
    inputElement: HTMLElement;
    canvas: import("../index.js").Canvas;
    renderer: any;
    alwaysRedraw: boolean;
    passThrough: boolean;
    /** Last pointer position in client (viewport) coordinates. */
    pointer: {
        x: number;
        y: number;
    };
    /** Called after each frame with (host, rendered). */
    onFrame: any;
    /**
     * @param {HTMLCanvasElement} element the canvas drawn into
     * @param {import('../controls/Canvas.js').Canvas} canvas
     * @param {{ autoStart?: boolean, alwaysRedraw?: boolean, autoResize?: boolean,
     *           passThrough?: boolean, inputElement?: HTMLElement }} [options]
     *   alwaysRedraw: render every frame even if nothing changed (use when compositing over a live scene);
     *   passThrough: let input the GUI does not use reach the application;
     *   inputElement: element to take input from, when it is not `element` (a container, say)
     */
    constructor(element: HTMLCanvasElement, canvas: import('../controls/Canvas.js').Canvas, { autoStart, alwaysRedraw, autoResize, passThrough, inputElement }?: {
        autoStart?: boolean;
        alwaysRedraw?: boolean;
        autoResize?: boolean;
        passThrough?: boolean;
        inputElement?: HTMLElement;
    });
    /** @internal The cursor this host last set, so that an overlay can hand the cursor back. */
    _cursorSet: any;
    start(): void;
    stop(): void;
    /** Runs one frame. Returns true if the canvas was rendered. */
    frame(): boolean;
    /** Matches the backing store and the GUI to the element's CSS size and the display's pixel ratio. */
    resize(): void;
    /**
     * Sizes the GUI for a drawing surface of `cssWidth`×`cssHeight` CSS pixels at
     * `pixelRatio` device pixels each. resize() calls it; hosts that size the
     * canvas element themselves (e.g. three.js) can call it directly.
     */
    setViewport(cssWidth: any, cssHeight: any, pixelRatio: any): void;
    dispose(): void;
}
