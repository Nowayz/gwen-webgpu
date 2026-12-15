import { Rect } from '../core/types.js';
import { Event } from '../core/Event.js';
import { Base } from './Base.js';
import { Label } from './Label.js';
import { Button } from './Button.js';
/**
 * A single-line text editor (Gwen::Controls::TextBox).
 *
 * Beyond GWEN: undo and redo (Ctrl+Z, Ctrl+Y or Ctrl+Shift+Z; typing is
 * grouped into words), word-wise movement and deletion with Ctrl,
 * double-click to select a word (dragging then extends by words),
 * triple-click to select the line, and colours taken from the skin.
 */
export declare class TextBox extends Label {
    #private;
    _cursorPos: number;
    _cursorEnd: number;
    _selectAll: boolean;
    _selectionBounds: Rect;
    _caretBounds: Rect;
    _caretVisible: boolean;
    _nextCaretChange: number;
    /** When false the text can be selected and copied but not changed. */
    editable: boolean;
    /** Number of undo steps kept. */
    maxUndo: number;
    /** Text shown, dimmed, while the box is empty. */
    placeholder: string;
    onTextChanged: Event;
    onReturnPressed: Event;
    constructor(parent: any, name: any);
    get needsInputChars(): boolean;
    get accelOnlyFocus(): boolean;
    renderFocus(_skin: any): void;
    /** Subclasses veto insertions here (see TextBoxNumeric). */
    isTextAllowed(_str: any, _pos: any): boolean;
    onChar(char: any): boolean;
    insertText(str: any): void;
    deleteText(start: any, length: any): void;
    get hasSelection(): boolean;
    get selection(): string;
    eraseSelection(): void;
    get cursorPos(): number;
    set cursorPos(i: number);
    /** The other end of the selection; equal to cursorPos when nothing is selected. */
    get cursorEnd(): number;
    set cursorEnd(i: number);
    /** Selects the characters from `start` to `end`, with the caret at `end`. */
    select(start: any, end?: any): void;
    /** Moves the caret, extending the selection while shift is held. */
    _moveCaret(pos: any): boolean;
    moveCaretToEnd(): void;
    moveCaretToStart(): void;
    /** Select everything the first time the box is clicked. */
    set selectAllOnFocus(b: any);
    _textChanged(): void;
    /** Called when Return was pressed in the box. */
    onEnter(): void;
    get canUndo(): boolean;
    get canRedo(): boolean;
    clearUndo(): void;
    undo(): boolean;
    redo(): boolean;
    onPaste(): void;
    onCopy(): void;
    onCut(): void;
    onSelectAll(): void;
    /** Whether Ctrl moves by words; a password box treats its contents as one word. */
    get _wordsVisible(): boolean;
    /** Start of the word before `i` (skipping spaces first). */
    wordStartBefore(i: any): any;
    /** Start of the next word after `i`. */
    wordStartAfter(i: any): any;
    /** [start, end) of the run of same-class characters at `i`. */
    wordAt(i: any): any[];
    /** [start, end) of the line containing `i`; the whole text in a single-line box. */
    lineAt(_i: any): number[];
    onKeyReturn(down: any): boolean;
    onKeyBackspace(down: any): boolean;
    onKeyDelete(down: any): boolean;
    onKeyLeft(down: any): boolean;
    onKeyRight(down: any): boolean;
    onKeyHome(down: any): boolean;
    onKeyEnd(down: any): boolean;
    onMouseClickLeft(x: any, y: any, down: any): void;
    onMouseDoubleClickLeft(x: any, y: any): void;
    onMouseMoved(x: any, y: any): void;
    onCaptureLost(): void;
    onKeyboardFocus(): void;
    updateCaretBlink(): void;
    /** Brings the text control up to date so that caret geometry reflects the current string. */
    _syncText(): void;
    refreshCursorBounds(): void;
    /** Scrolls the text horizontally so that the caret stays inside the box. */
    makeCaratVisible(): void;
    /** Keep children inside the 1px frame border when a box background is drawn. */
    get childClipInset(): 0 | 1;
    /** @internal Padded inner text viewport `[x, y, w, h]` so text never paints over borders, icons or spin buttons. */
    get _textClipRect(): number[];
    layout(skin: any): void;
    postLayout(_skin: any): void;
    /** @protected Selection fill colour. */
    protected _selectionColor(skin: any): any;
    /** @protected */
    protected _drawPlaceholder(skin: any): void;
    /** @protected */
    protected _drawCaret(skin: any): void;
    render(skin: any): void;
}
/** A text box that only accepts a number. */
export declare class TextBoxNumeric extends TextBox {
    constructor(parent: any, name: any);
    isTextAllowed(str: any, _pos: any): boolean;
    /** The text as a number (0 when it is not one). */
    get floatValue(): number;
}
/** A word-wrapping, multi-line text editor. */
export declare class TextBoxMultiline extends TextBox {
    #private;
    constructor(parent: any, name: any);
    onPaste(): void;
    onKeyReturn(down: any): boolean;
    keyRepeats(key: any): boolean;
    get currentLine(): number;
    /** [start, end) of the visual line containing `i`. */
    lineAt(i: any): any[];
    onKeyHome(down: any): boolean;
    onKeyEnd(down: any): boolean;
    onKeyPageUp(down: any): boolean;
    onKeyPageDown(down: any): boolean;
    onKeyUp(down: any): boolean;
    onKeyDown(down: any): boolean;
    /** Scrolls the text vertically so that the caret stays inside the box. */
    makeCaratVisible(): void;
    render(skin: any): void;
}
/** A text box that shows a mask character instead of its contents. */
export declare class PasswordTextBox extends TextBox {
    _passwordChar: string;
    _real: any;
    constructor(parent: any, name: any);
    get passwordChar(): string;
    set passwordChar(c: string);
    get text(): any;
    set text(str: any);
    setText(str: any, doEvents?: boolean): void;
    onCopy(): void;
    onCut(): void;
    get _wordsVisible(): boolean;
}
declare class NumericUpDownButton extends Button {
    up: any;
    constructor(parent: any, up: any);
    render(skin: any): void;
}
/** An integer entry with up/down buttons (Gwen::Controls::NumericUpDown). */
export declare class NumericUpDown extends TextBoxNumeric {
    #private;
    _number: number;
    _min: number;
    _max: number;
    onChanged: Event;
    _buttons: Base;
    _upButton: NumericUpDownButton;
    constructor(parent: any, name: any);
    layout(skin: any): void;
    get min(): number;
    set min(i: number);
    get max(): number;
    set max(i: number);
    /** Sets both bounds and clamps the current value into `[min, max]`. */
    setRange(min: any, max: any): void;
    get value(): number;
    set value(i: number);
    _textChanged(): void;
    onEnter(): void;
    onLostKeyboardFocus(): void;
    onKeyUp(down: any): boolean;
    onKeyDown(down: any): boolean;
}
export {};
