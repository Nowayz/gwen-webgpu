/**
 * Value types shared by the whole library.
 *
 * Everything here is a plain, allocation-light value object. Colours are
 * treated as immutable so that constants can be shared freely.
 */
/** Docking / alignment bit flags (Gwen::Pos). */
export declare const Pos: Readonly<{
    None: 0;
    Left: number;
    Right: number;
    Top: number;
    Bottom: number;
    CenterV: number;
    CenterH: number;
    Fill: number;
    Center: number;
}>;
/** Keys understood by Canvas.inputKey (Gwen::Key, extended with paging, Insert and F-keys). */
export declare const Key: Readonly<{
    Invalid: 0;
    Return: 1;
    Backspace: 2;
    Delete: 3;
    Left: 4;
    Right: 5;
    Shift: 6;
    Tab: 7;
    Space: 8;
    Home: 9;
    End: 10;
    Control: 11;
    Up: 12;
    Down: 13;
    Escape: 14;
    Alt: 15;
    PageUp: 16;
    PageDown: 17;
    Insert: 18;
    F1: 19;
    F2: 20;
    F3: 21;
    F4: 22;
    F5: 23;
    F6: 24;
    F7: 25;
    F8: 26;
    F9: 27;
    F10: 28;
    F11: 29;
    F12: 30;
    Count: 31;
}>;
/**
 * Normalises an accelerator such as "Shift + Ctrl + s" to its canonical form
 * "CTRL+SHIFT+S": modifiers in the order CTRL, ALT, SHIFT, then one key name
 * (a character, or ENTER, ESCAPE, DELETE, F1–F12, PAGEUP, …).
 */
export declare function acceleratorKey(text: any): string;
/** Mouse cursors (Gwen::CursorType). */
export declare const CursorType: Readonly<{
    Normal: 0;
    Beam: 1;
    SizeNS: 2;
    SizeWE: 3;
    SizeNWSE: 4;
    SizeNESW: 5;
    SizeAll: 6;
    No: 7;
    Wait: 8;
    Finger: 9;
}>;
/** Symbols a skin can be asked to draw (Gwen::Skin::Symbol). */
export declare const SkinSymbol: Readonly<{
    None: 0;
    ArrowRight: 1;
    Check: 2;
    Dot: 3;
}>;
export declare const clamp: (v: any, lo: any, hi: any) => any;
/** Moves `current` towards `target` by at most `delta` (Gwen::Approach). */
export declare const approach: (current: any, target: any, delta: any) => any;
export declare class Point {
    x: number;
    y: number;
    constructor(x?: number, y?: number);
    clone(): Point;
    set(x: any, y: any): this;
    equals(o: any): boolean;
}
export declare class Rect {
    x: number;
    y: number;
    w: number;
    h: number;
    constructor(x?: number, y?: number, w?: number, h?: number);
    clone(): Rect;
    set(x: any, y: any, w: any, h: any): this;
    get right(): number;
    get bottom(): number;
    equals(o: any): boolean;
    contains(x: any, y: any): boolean;
    /** Component-wise sum, as Gwen::Rect::operator+ does. */
    plus(o: any): Rect;
    /** Keeps this rect inside `outer` without resizing it (Utility::ClampRectToRect). */
    clampInside(outer: any, resize?: boolean): this;
}
export type MarginLike = Margin | number[] | number;
/**
 * What margin and padding setters accept: a Margin, [left, top, right, bottom],
 * or one number for all four edges.
 * @typedef {Margin | number[] | number} MarginLike
 */
/** Four edge distances. Used for both margins and paddings. */
export declare class Margin {
    left: number;
    top: number;
    right: number;
    bottom: number;
    constructor(left?: number, top?: number, right?: number, bottom?: number);
    clone(): Margin;
    equals(o: any): boolean;
    scaled(f: any): Margin;
    static all(v: any): Margin;
}
export { Margin as Padding };
/**
 * The gray level (0 to 255) that stands for an sRGB colour.
 *
 * It starts from the gray that is as bright as the colour. The channels are weighed in linear
 * light, as the eye adds them up, not as they are stored: a saturated blue comes out darker and
 * a yellow lighter than averaging the numbers would make them, and a shaded gradient keeps the
 * steps it had.
 *
 * `emphasis` then darkens it by how saturated the colour was (0 leaves it as bright as it was).
 * A design that marks things with colour (white text on a blue selection, a yellow highlight
 * on a white list) loses the mark when the colour goes, because the blue and the yellow are no
 * darker than what is around them; with emphasis, what was coloured stays apart, as a darker
 * gray. Only what was coloured: below 8% saturation nothing is darkened at all, and the full
 * amount is reached at 30%, so the faint tints of shading, bevels and inset shadows come out
 * at exactly their own brightness.
 */
export declare function grayLevel(r: any, g: any, b: any, emphasis?: number): any;
/** Straight-alpha 8-bit RGBA colour. Treat instances as immutable. */
export declare class Color {
    r: number;
    g: number;
    b: number;
    a: number;
    /** Packed little-endian RGBA, the layout the renderer uploads. */
    rgba: number;
    constructor(r?: number, g?: number, b?: number, a?: number);
    withAlpha(a: any): Color;
    /** The gray that stands for this colour (see grayLevel), with its alpha. */
    toGray(emphasis?: number): Color;
    with({ r, g, b, a }: {
        a?: number;
        b?: number;
        g?: number;
        r?: number;
    }): Color;
    equals(o: any): boolean;
    lerp(to: any, t: any): Color;
    toString(): string;
    /** h in degrees [0,360], s and v in [0,1]. */
    static fromHSV(h: any, s: any, v: any, a?: number): Color;
    /** Returns { h: degrees, s: 0..1, v: 0..1 }. */
    toHSV(): {
        h: number;
        s: number;
        v: number;
    };
    /**
     * Converts a colour description to a Color: a Color, "#rgb", "#rrggbb",
     * "#rrggbbaa", "rgb(r, g, b)", "rgba(r, g, b, a)" (a in 0..1), [r, g, b, a?]
     * (0..255), or { r, g, b, a? } with components in 0..1 (three.js style).
     */
    static from(spec: any, fallback?: Color): Color;
    /** "#rrggbb" or "#rrggbbaa". */
    toHex(alpha?: boolean): string;
    /** Parses "r g b" / "r g b a" (the format GWEN property rows use). */
    static parse(str: any, fallback?: Color): Color;
}
export declare const Colors: Readonly<{
    Black: Color;
    Red: Color;
    Yellow: Color;
    White: Color;
    Blue: Color;
    Green: Color;
    Grey: Color;
    GreyLight: Color;
    GwenPink: Color;
    Transparent: Color;
}>;
/** Description of a font. Renderers attach their own cached data to it. */
export declare class Font {
    facename: string;
    size: number;
    bold: boolean;
    /** Renderer-private cache slot. */
    data: any;
    constructor(facename?: string, size?: number, bold?: boolean);
    get key(): string;
}
