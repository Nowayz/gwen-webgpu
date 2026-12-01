import { Rect } from '../core/types.js';
import { Base } from './Base.js';
/**
 * A run of text (Gwen::ControlsInternal::Text). Labels own exactly one.
 *
 * When wrapping is on, the string is split into child Text controls, one per
 * line; the line strings concatenate back to the full string, so character
 * indices map onto lines by simple accumulation.
 */
export declare class Text extends Base {
    #private;
    _font: any;
    _string: string;
    /** null follows the skin's label colour (and therefore theme changes). */
    _color: any;
    _colorOverride: any;
    /** Draw in the skin's disabled colour (see Label.updateColours). */
    _dimmed: boolean;
    _wrap: boolean;
    _textChanged: boolean;
    /** @type {Text[]} */
    _lines: Text[];
    _metrics: any;
    constructor(parent: any, name: any);
    get font(): any;
    set font(font: any);
    get text(): string;
    set text(str: string);
    get length(): number;
    get textColor(): any;
    set textColor(c: any);
    /** When set, wins over textColor (which controls restyle on hover and the like). */
    get textColorOverride(): any;
    set textColorOverride(c: any);
    get dimmed(): boolean;
    set dimmed(b: boolean);
    get wrap(): boolean;
    set wrap(b: boolean);
    onScaleChanged(): void;
    layout(_skin: any): void;
    think(): void;
    render(skin: any): void;
    refreshSize(): void;
    /** Rectangle of the caret before character `i`: x, y, 0, line height. */
    getCharacterPosition(i: any): any;
    /** Bounding box of line `i` (of the whole text when not wrapped). */
    getLineBox(i: any): Rect;
    /** Index of the caret position nearest to the point (in this control's space). */
    getClosestCharacter(x: any, y: any): any;
    get numLines(): number;
    getLine(i: any): Text;
    getLineFromChar(i: any): number;
    getStartCharFromLine(i: any): any;
    getEndCharFromLine(i: any): any;
    getCharPosOnLine(i: any): number;
}
