import { Font } from '../core/types.js';
import { Event } from '../core/Event.js';
import { Base } from './Base.js';
import { Label } from './Label.js';
import { VirtualList } from './VirtualList.js';
export type BufferField = {
    name: string;
    type: 'u8' | 'i8' | 'u16' | 'i16' | 'u32' | 'i32' | 'u64' | 'i64' | 'f16' | 'f32' | 'f64';
    /**
     * components (3 for a vec3); default 1
     */
    count?: number;
    /**
     * byte offset in the element; default: after the field before it
     */
    offset?: number;
    /**
     * show integers in hexadecimal
     */
    hex?: boolean;
};
/**
 * @typedef {object} BufferField
 * @property {string} name
 * @property {'u8'|'i8'|'u16'|'i16'|'u32'|'i32'|'u64'|'i64'|'f16'|'f32'|'f64'} type
 * @property {number} [count] components (3 for a vec3); default 1
 * @property {number} [offset] byte offset in the element; default: after the field before it
 * @property {boolean} [hex] show integers in hexadecimal
 */
declare class BufferRow extends Base {
    _view: any;
    index: number;
    constructor(list: any);
    render(skin: any): void;
    onMouseClickLeft(x: any, y: any, down: any): void;
    onMouseMoved(x: any, y: any): void;
    onMouseDoubleClickLeft(x: any, y: any): void;
    get capturesTouchDrag(): boolean;
}
declare class BufferList extends VirtualList {
    _view: any;
    constructor(view: any);
    createRow(): BufferRow;
    bindRow(row: any, index: any): void;
}
declare class BufferHeader extends Base {
    _view: any;
    constructor(view: any);
    render(skin: any): void;
}
/**
 * Shows the bytes of a buffer: as a hex dump with an ASCII column, or, given its fields, as
 * a table with a row per element and a column per component — a vertex buffer as
 * positions, normals and colours, a uniform block as its fields.
 *
 *     const view = new BufferView(parent);
 *     view.data = vertexData;                       // ArrayBuffer, typed array or DataView; not copied
 *     view.fields = [{ name: 'position', type: 'f32', count: 3 }, { name: 'uv', type: 'f32', count: 2 },
 *                    { name: 'color', type: 'u8', count: 4 }];
 *     view.fields = null;                           // back to hex
 *
 * Only the rows in view are read and drawn, so a gigabyte opens as fast as a kilobyte.
 * Click or drag selects bytes (in a table, components); the line at the bottom reads the bytes
 * at the caret as each number type. Arrows, Page keys, Home and End move, Shift extends,
 * Ctrl+C copies the selection as hex. Call refresh() when the bytes changed.
 */
export declare class BufferView extends Base {
    #private;
    _bytes: Uint8Array<ArrayBuffer>;
    _dv: DataView<ArrayBuffer>;
    /** @type {BufferField[]|null} */
    _layout: BufferField[] | null;
    _fields: any[];
    _stride: number;
    /** Bytes the fields take end to end. */
    _natural: number;
    _offset: number;
    _bytesPerRow: number;
    _littleEndian: boolean;
    _cursor: number;
    _anchor: number;
    _metrics: {
        font: any;
        headerFont: Font;
        scale: any;
        revision: any;
        digit: number;
        lineHeight: number;
        gap: number;
        byteGap: number;
        offsetDigits: number;
        hexX: number;
        pitch: number;
        asciiPitch: number;
        asciiX: number;
        cells: any[];
        width: number;
    };
    /** Font of the bytes; null uses the skin's fixed-pitch font. */
    font: any;
    /** Fired with { start, end } (end exclusive) when the selection changes. */
    onSelectionChanged: Event;
    _header: BufferHeader;
    _inspector: Label;
    _list: BufferList;
    constructor(parent: any, name: any);
    /** The bytes shown, as a Uint8Array over the data given. */
    get data(): Uint8Array<ArrayBuffer>;
    set data(data: Uint8Array<ArrayBuffer>);
    get byteLength(): number;
    /** Fields of one element, to show the buffer as a table; null shows a hex dump. @returns {BufferField[]|null} */
    get fields(): BufferField[] | null;
    /** @param {BufferField[]|null} fields */
    set fields(fields: BufferField[] | null);
    /** Bytes from one element to the next; 0 means the fields end to end. */
    get stride(): number;
    set stride(n: number);
    /** Where the first element starts, for a table. */
    get offset(): number;
    set offset(n: number);
    /** Bytes per row of the hex dump. */
    get bytesPerRow(): number;
    set bytesPerRow(n: number);
    get littleEndian(): boolean;
    set littleEndian(b: boolean);
    get inspectorVisible(): boolean;
    set inspectorVisible(b: boolean);
    /** Rows there are: lines of the dump, or elements of the table. */
    get rowCount(): number;
    /** Reads the bytes again and redraws, after they changed. */
    refresh(): void;
    /** The byte the caret is on. */
    get caret(): number;
    /** The selected bytes: [start, end), at least the byte (or component) under the cursor. */
    get selection(): number[];
    /** Selects bytes [start, end) and scrolls the start into view. */
    select(start: any, end?: any): void;
    /** Moves the cursor to a byte and scrolls it into view. */
    goTo(offset: any): void;
    /** The selected bytes as hex, separated by spaces. */
    get selectedHex(): string;
    copy(): void;
    /** The bytes at `offset` read as each type that fits: { u8, i8, u16, … }. */
    inspect(offset?: number): {};
    onKeyLeft(down: any): boolean;
    onKeyRight(down: any): boolean;
    onKeyUp(down: any): boolean;
    onKeyDown(down: any): boolean;
    onKeyPageUp(down: any): boolean;
    onKeyPageDown(down: any): boolean;
    onKeyHome(down: any): boolean;
    onKeyEnd(down: any): boolean;
    /** @internal A press (down true), release (false) or drag (null) on a row. */
    _mouse(row: any, x: any, y: any, down: any, double?: boolean): void;
    layout(skin: any): void;
    postLayout(skin: any): void;
    render(skin: any): void;
    renderFocus(_skin: any): void;
    /** @internal */
    _renderHeader(skin: any, header: any): void;
    /** @internal Draws one row: only this row's bytes are read. */
    _renderRow(skin: any, row: any): void;
}
export {};
