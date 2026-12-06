import { Base } from './Base.js';
import { Text } from './Text.js';
/** A piece of static text (Gwen::Controls::Label), and the base of every control that shows text. */
export declare class Label extends Base {
    #private;
    _text: Text;
    /** @type {number} */
    _align: number;
    _fitHeight: any;
    constructor(parent: any, name: any);
    get text(): string;
    set text(str: string);
    /** @param doEvents pass false to change the text without notifying */
    setText(str: any, doEvents?: boolean): void;
    /** @protected Called after the text changed through setText(). */
    protected _textChanged(): void;
    /** @returns {any} */
    get value(): any;
    /** @param {any} v */
    set value(v: any);
    /** `Pos` flags placing the text inside the label. */
    get alignment(): number;
    set alignment(a: number);
    get font(): any;
    set font(f: any);
    /** Enables OpenSlug optical weight boost (`ShaderFlags.Weight`) for headings and titles. */
    get opticalWeight(): boolean;
    set opticalWeight(b: boolean);
    /** Gives the label its own font. */
    setFont(facename: any, size: any, bold?: boolean, opticalWeight?: boolean): void;
    get textColor(): any;
    set textColor(c: any);
    get textColorOverride(): any;
    set textColorOverride(c: any);
    get textWidth(): number;
    get textHeight(): number;
    get textRight(): number;
    get textX(): number;
    get textY(): number;
    get textLength(): number;
    /** @returns {Readonly<import('../core/types.js').Margin>} */
    get textPadding(): Readonly<import('../core/types.js').Margin>;
    /** @param {import('../core/types.js').MarginLike} p */
    set textPadding(p: import('../core/types.js').MarginLike);
    get wrap(): boolean;
    set wrap(b: boolean);
    /**
     * Show text that is too wide for the label with "…" at its end, instead of cutting it
     * off mid-letter. `truncated` tells whether that is happening.
     */
    get ellipsis(): boolean;
    set ellipsis(b: boolean);
    get truncated(): boolean;
    /** Keep the label exactly as tall as its (wrapped) text, e.g. for paragraphs docked to the top. */
    get fitHeight(): any;
    set fitHeight(b: any);
    makeColorNormal(): void;
    /** GWEN's "bright": in the textured skin that is white, for text on its dark panels. */
    makeColorBright(): void;
    makeColorDark(): void;
    makeColorHighlight(): void;
    /** Secondary text (captions, units, status lines): quieter than normal, readable on every skin's ordinary backgrounds. */
    makeColorDim(): void;
    updateColours(): void;
    /** Caret rectangle before character `i`, in this label's space. */
    getCharacterPosition(i: any): any;
    /** Resizes the label to fit its text plus padding. */
    sizeToContents(): void;
    postLayout(_skin: any): void;
    onBoundsChanged(ox: any, oy: any, ow: any, oh: any): void;
}
