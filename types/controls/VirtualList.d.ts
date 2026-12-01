import { Base } from './Base.js';
import { ScrollControl } from './ScrollControl.js';
/**
 * A scrolling list of any length whose rows are created only for what is
 * visible. Rows have one fixed height; the list keeps a small pool of row
 * controls and binds each to the item it currently shows, so a list of a
 * million entries costs no more to lay out and draw than one of twenty.
 *
 * Subclasses (or users, through the hooks) provide:
 *  - `rowCount`, the number of items;
 *  - `createRow()`, which makes a row control;
 *  - `bindRow(row, index)`, which makes `row` show item `index`.
 *
 * Call `refresh()` after the items changed, or `refreshRow(index)` for one.
 */
export declare class VirtualList extends ScrollControl {
    #private;
    _rowCount: number;
    _rowHeight: number;
    /** Width of the content; 0 makes it as wide as the view (no horizontal scrolling). */
    contentWidth: number;
    /** @type {Base[]} */
    _pool: Base[];
    /** Row control → index it shows (-1 for none). */
    _bound: Map<any, any>;
    _refreshAll: boolean;
    /** A row asked to be scrolled to before the list had a size. */
    _revealLater: number;
    /** Hooks for use without subclassing. */
    onCreateRow: any;
    onBindRow: any;
    /** The most rows a list takes: positions stay exact integers in a double up to here. */
    static MAX_ROWS: number;
    constructor(parent: any, name: any);
    /** Number of items. Not limited by pixels: the list scrolls by position (ScrollControl.MAX_EXTENT). */
    get rowCount(): number;
    set rowCount(n: number);
    /**
     * Sets the number of items. With `keep`, the rows showing stay as they are bound: for
     * items added at the end (a log growing), where nothing that shows has changed.
     */
    setRowCount(n: any, keep?: boolean): any;
    /** @protected Top of row `i` in the content, in pixels. */
    protected _rowTop(i: any): number;
    /** @protected Height of row `i`. */
    protected _rowSize(_i: any): number;
    /** @protected Index of the row that content position `y` falls in (unclamped). */
    protected _rowAt(y: any): number;
    /** @protected Height of all the rows. */
    protected _rowsHeight(): number;
    get rowHeight(): number;
    set rowHeight(h: number);
    /** Makes a row control; override or set `onCreateRow`. */
    createRow(): any;
    /** Makes `row` show item `index`; override or set `onBindRow`. */
    bindRow(row: any, index: any): void;
    /** Rebinds every visible row at the next layout. */
    refresh(): void;
    /** Rebinds the row showing `index`, if it is visible. */
    refreshRow(index: any): void;
    /** The row control showing item `index`, or null when that item is not visible. */
    rowFor(index: any): any;
    /** The item index a row control shows (-1 if none). */
    indexOf(row: any): any;
    /** Index of the item at a canvas position, or -1. */
    indexAt(x: any, y: any): number;
    /** First and last (inclusive) item indices that are at least partly visible. */
    get visibleRange(): number[];
    /** Number of rows that fit in the view, for paging. */
    get pageRows(): number;
    /** Scrolls the least distance that shows item `index` whole. */
    scrollToIndex(index: any): void;
    ensureVisible(control: any): void;
    /** The content's size follows from the number of rows; the row controls are only a window onto it. */
    contentExtent(): number[];
    layout(skin: any): void;
    /** The row controls currently showing items. */
    get visibleRows(): Base[];
    /** Destroys the row pool, e.g. after the row layout changed fundamentally. */
    resetRows(): void;
    renderFocus(_skin: any): void;
    get contentsAreDocked(): boolean;
}
