import { Color } from '../core/types.js';
import { Event } from '../core/Event.js';
import { Base } from './Base.js';
import { TextBox } from './TextBox.js';
/**
 * A compact colour editor with alpha: a saturation/value square, hue and
 * alpha strips, before/after swatches and a hex field (#rrggbb or
 * #rrggbbaa). It keeps hue and saturation while the colour passes through
 * grey or black, so dragging never makes the hue jump.
 */
export declare class ColorEditor extends Base {
    #private;
    _hue: number;
    _sat: number;
    _val: number;
    _alpha: number;
    _before: Color;
    /** Show the alpha strip and accept alpha in the hex field. */
    _alphaEnabled: boolean;
    _drag: string;
    onChange: Event;
    onFinishChange: Event;
    _hex: TextBox;
    constructor(parent: any, name: any);
    get alpha(): boolean;
    set alpha(b: boolean);
    get color(): Color;
    set color(c: Color);
    /** @param reset also make it the "before" colour */
    setColor(color: any, reset?: boolean): void;
    layout(skin: any): void;
    render(skin: any): void;
    get capturesTouchDrag(): boolean;
    onMouseClickLeft(x: any, y: any, down: any): void;
    onMouseMoved(x: any, y: any): void;
    onCaptureLost(): void;
}
/**
 * Opens a ColorEditor in a popup next to `anchor`.
 * @param {Base} anchor the control to open next to
 * @param {Color|string} color
 * @param {{ alpha?: boolean, onChange?: (c: Color) => void, onFinishChange?: (c: Color) => void }} [options]
 * @returns {ColorEditor}
 */
export declare function openColorPopup(anchor: Base, color: Color | string, { alpha, onChange, onFinishChange }?: {
    alpha?: boolean;
    onChange?: (c: Color) => void;
    onFinishChange?: (c: Color) => void;
}): ColorEditor;
