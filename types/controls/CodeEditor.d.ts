import { Color } from '../core/types.js';
import { Event } from '../core/Event.js';
import { Base } from './Base.js';
import { VirtualList } from './VirtualList.js';
/** Kinds of token a tokenizer hands out; the editor has a colour for each. */
export declare const Token: Readonly<{
    text: 0;
    keyword: 1;
    type: 2;
    number: 3;
    string: 4;
    comment: 5;
    function: 6;
    punctuation: 7;
    meta: 8;
}>;
/**
 * Makes a tokenizer for a language with C's lexical shape: // and block comments, quoted
 * strings, numbers, identifiers. A tokenizer is a function of a line and the state the line
 * before it ended in, returning the tokens as [start, kind, start, kind, …] and the state this
 * line ends in (0 normal, 1 inside a block comment, 2 inside a template string), which is how
 * a comment over a thousand lines costs nothing to carry.
 *
 * @param {object} [options]
 * @param {string[]} [options.keywords]
 * @param {string[]} [options.types]
 * @param {RegExp} [options.typePattern] identifiers that are types by their shape (vec3, mat4x4)
 * @param {boolean} [options.preprocessor] lines starting with # are directives
 * @param {boolean} [options.attributes] a name after an at sign is an attribute (WGSL)
 * @param {boolean} [options.templates] `…` strings that run over lines (JavaScript)
 */
export declare function clikeTokenizer({ keywords, types, typePattern, preprocessor, attributes, templates }?: {
    keywords?: string[];
    types?: string[];
    typePattern?: RegExp;
    preprocessor?: boolean;
    attributes?: boolean;
    templates?: boolean;
}): (text: any, state: any) => {
    tokens: any[];
    state: number;
};
/** Tokenizers by name, for `editor.language`. Add your own: a name and a tokenizer function. */
export declare const Languages: {
    text: any;
    js: (text: any, state: any) => {
        tokens: any[];
        state: number;
    };
    wgsl: (text: any, state: any) => {
        tokens: any[];
        state: number;
    };
    glsl: (text: any, state: any) => {
        tokens: any[];
        state: number;
    };
    c: (text: any, state: any) => {
        tokens: any[];
        state: number;
    };
};
/** One visible line; pooled and re-bound as the editor scrolls. */
declare class CodeLine extends Base {
    _editor: any;
    index: number;
    /** What drawing this line needed, kept until the line changes: its text with tabs expanded, the x of each character, its tokens. */
    _shown: any;
    constructor(editor: any);
    render(skin: any): void;
    onMouseClickLeft(x: any, y: any, down: any): void;
    onMouseDoubleClickLeft(x: any, y: any): void;
    onMouseMoved(x: any, y: any): void;
    get capturesTouchDrag(): boolean;
}
export type Marker = {
    /**
     * zero-based
     */
    line: number;
    /**
     * first column underlined; default the whole line
     */
    col?: number;
    endCol?: number;
    /**
     * shown as the line's tool tip
     */
    message?: string;
    /**
     * default 'error'
     */
    severity?: 'error' | 'warning' | 'info';
};
/**
 * @typedef {object} Marker a diagnostic shown in the text
 * @property {number} line zero-based
 * @property {number} [col] first column underlined; default the whole line
 * @property {number} [endCol]
 * @property {string} [message] shown as the line's tool tip
 * @property {'error'|'warning'|'info'} [severity] default 'error'
 */
/**
 * A text editor for code: shaders, scripts, configuration. Line numbers, syntax colours,
 * diagnostics under the text they are about, undo, and the keys of an editor (word and line
 * movement, selection, indent kept on Return, Tab indents a selection).
 *
 *     const editor = new CodeEditor(parent);
 *     editor.language = 'wgsl';
 *     editor.text = source;
 *     editor.onTextChanged.add(() => compile(editor.text));
 *     editor.markers = [{ line: 11, col: 4, endCol: 9, message: 'unknown identifier', severity: 'error' }];
 *
 * The text is an array of lines. Only the lines in view are measured, coloured and drawn, each
 * a control with its own cached drawing, so scrolling redraws the lines that come into view and
 * typing redraws one line. Colouring keeps the tokenizer's state at the end of every line it
 * has reached; an edit recolours from its line until the state comes out as it was before, and
 * a jump far ahead in a long file colours in the background, a few milliseconds a frame.
 */
export declare class CodeEditor extends VirtualList {
    #private;
    /** @type {string[]} */
    _lines: string[];
    _caret: {
        line: number;
        col: number;
    };
    _anchor: {
        line: number;
        col: number;
    };
    /** The column Up and Down try to keep, in expanded columns. */
    _goal: number;
    _undo: any[];
    _redo: any[];
    _tokenizer: any;
    /** The tokenizer's state at the end of each line, for the lines before `_valid`. */
    _states: any[];
    _valid: number;
    /** @type {Map<number, Marker[]>} */
    _markers: Map<number, Marker[]>;
    _markerList: any[];
    _longest: number;
    _metrics: {
        font: any;
        scale: any;
        revision: any;
        digits: number;
        numbers: boolean;
        dark: boolean;
        charWidth: any;
        lineHeight: number;
        gutter: number;
        colors: any[];
    };
    _blinkOn: boolean;
    _blinkAt: number;
    _blink: any;
    /** The animation that carries colouring on while it is behind the view. */
    _colouring: any;
    /** Columns a tab stop is apart. */
    tabSize: number;
    /** Tab inserts spaces. */
    insertSpaces: boolean;
    readOnly: boolean;
    lineNumbers: boolean;
    /** Edits kept for undo. */
    undoLimit: number;
    /** Font of the text; null uses the skin's fixed-pitch font. */
    font: any;
    /** Colours by token kind (see Token); null takes them from the skin. @type {Color[]|null} */
    tokenColors: Color[] | null;
    onTextChanged: Event;
    onCaretMoved: Event;
    constructor(parent: any, name: any);
    createRow(): CodeLine;
    bindRow(row: any, index: any): void;
    get text(): string;
    set text(text: string);
    get lineCount(): number;
    getLine(i: any): string;
    /** A tokenizer by name (see Languages), or 'text' for none. */
    set language(name: any);
    /** The function that splits a line into tokens (see clikeTokenizer); null draws plain text. */
    get tokenizer(): any;
    set tokenizer(fn: any);
    /** Diagnostics shown in the text. @returns {Marker[]} */
    get markers(): Marker[];
    set markers(list: Marker[]);
    /** Where the caret is: { line, col }, both from zero. */
    get caret(): {
        line: number;
        col: number;
    };
    /** The selection in text order: { start, end }, equal when nothing is selected. */
    get selection(): {
        start: {
            line: number;
            col: number;
        };
        end: {
            line: number;
            col: number;
        };
    };
    get hasSelection(): boolean;
    get selectedText(): string;
    /** Puts the caret at a line and column (clamped to the text), selecting from where it was if `extend`. */
    setCaret(line: any, col?: number, extend?: boolean): void;
    select(startLine: any, startCol: any, endLine: any, endCol: any): void;
    selectAll(): void;
    /** Types `text` at the caret, over the selection if there is one. */
    insert(text: any): void;
    undo(): void;
    redo(): void;
    copy(): void;
    cut(): void;
    paste(): void;
    keyRepeats(_key: any): boolean;
    onKeyLeft(down: any): boolean;
    onKeyRight(down: any): boolean;
    onKeyUp(down: any): boolean;
    onKeyDown(down: any): boolean;
    onKeyPageUp(down: any): boolean;
    onKeyPageDown(down: any): boolean;
    onKeyHome(down: any): boolean;
    onKeyEnd(down: any): boolean;
    onKeyReturn(down: any): boolean;
    onKeyBackspace(down: any): boolean;
    onKeyDelete(down: any): boolean;
    onKeyTab(down: any): boolean;
    onChar(char: any): boolean;
    onKeyboardFocus(): void;
    onLostKeyboardFocus(): void;
    /** @internal A press (down true), release (false) or drag (null) on a line. */
    _mouse(row: any, x: any, y: any, down: any, clicks: any): void;
    layout(skin: any): void;
    render(skin: any): void;
    renderFocus(_skin: any): void;
    /** @internal Draws one line. */
    _renderLine(skin: any, row: any): void;
}
export {};
