/**
 * Tracks which control's tooltip is pending or showing and draws it next to
 * the cursor. A tooltip appears after the pointer rested on its control for
 * `delay` seconds and fades in over `fade` seconds.
 */
export declare const ToolTip: {
    /** The control whose tooltip is pending or showing (not the tooltip itself). */
    owner: any;
    delay: number;
    fade: number;
    _since: number;
    /** True once the tooltip is visible. */
    readonly active: boolean;
    /** True while waiting for the delay to pass or while fading in: the canvas keeps redrawing. */
    readonly animating: boolean;
    enable(control: any): void;
    disable(control: any): void;
    controlDeleted(control: any): void;
    /**
     * Called as the pointer moves: finds the tooltip for what is under it. That is the
     * nearest control with a tooltip, from the hovered control upwards; failing that, from
     * whatever is drawn under the pointer inside the hovered control, so that controls
     * which let the mouse through (labels, images) can have tooltips too.
     */
    track(canvas: any, hovered: any, x: any, y: any): void;
    render(skin: any, canvas: any): void;
};
