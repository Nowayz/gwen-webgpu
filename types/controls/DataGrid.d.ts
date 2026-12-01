import { Event } from '../core/Event.js';
import { Base } from './Base.js';
import { Label } from './Label.js';
import { VirtualList } from './VirtualList.js';
export type ColumnSpec = {
    /**
     * header text
     */
    title?: string;
    /**
     * property (or array index) of a row holding the value
     */
    key?: string | number;
    /**
     * computes the value from a row (wins over `key`)
     */
    get?: (row: any) => any;
    /**
     * turns the value into cell text
     */
    format?: (value: any, row: any) => string;
    /**
     * in pixels; 0 shares the space the fixed columns leave
     */
    width?: number;
    minWidth?: number;
    align?: 'left' | 'center' | 'right';
    /**
     * default true
     */
    sortable?: boolean;
    /**
     * default true
     */
    resizable?: boolean;
    /**
     * orders two values (default: numbers first, then text in
     * natural order, ignoring case and accents)
     */
    compare?: (a: any, b: any) => number;
};
/**
 * @typedef {object} ColumnSpec
 * @property {string} [title] header text
 * @property {string|number} [key] property (or array index) of a row holding the value
 * @property {(row: any) => any} [get] computes the value from a row (wins over `key`)
 * @property {(value: any, row: any) => string} [format] turns the value into cell text
 * @property {number} [width] in pixels; 0 shares the space the fixed columns leave
 * @property {number} [minWidth]
 * @property {'left'|'center'|'right'} [align]
 * @property {boolean} [sortable] default true
 * @property {boolean} [resizable] default true
 * @property {(a: any, b: any) => number} [compare] orders two values (default: numbers first, then text in
 *   natural order, ignoring case and accents)
 */
/** A column of a DataGrid. */
export declare class GridColumn {
    title: string;
    key: string | number;
    get: (row: any) => any;
    format: (value: any, row: any) => string;
    width: number;
    minWidth: number;
    align: "center" | "left" | "right";
    sortable: boolean;
    resizable: boolean;
    compare: (a: any, b: any) => number;
    /** The grid's model's `value`, when it has one: asked before `key`. */
    source: any;
    /** Resolved position and width, in content pixels. */
    x: number;
    w: number;
    /** @param {ColumnSpec} spec */
    constructor(spec?: ColumnSpec);
    /** The value of this column for `row` (`index` is the column's position). */
    value(row: any, index: any): any;
    text(row: any, index: any): string;
}
/**
 * @internal Places `columns` side by side in a view `view` pixels wide: fixed widths first, the
 * rest shared between the columns without one. Returns whether any moved, and their width in all.
 * @returns {[boolean, number]}
 */
export declare function placeColumns(columns: any, view: any): [boolean, number];
/**
 * @internal Draws the text of the cells of one row: of the columns that show, which are found
 * by bisection, so a thousand columns cost what the dozen in view cost. The text of a cell is
 * fetched, formatted and fitted to its column once and kept in `row._cells` for as long as the
 * caller leaves it there. `inset` is room kept free at the left of the first column (a tree
 * draws its indent and expander there).
 */
export declare function drawCells(skin: any, row: any, columns: any, item: any, font: any, color: any, inset?: number): void;
/** One visible line of a grid; rows are pooled and re-bound as the grid scrolls. */
declare class GridRow extends Base {
    _grid: any;
    /** The data row shown, and its position in the grid's view. */
    item: any;
    index: number;
    /** Controls hosted in cells (see ListBoxRow.setCellContents). */
    _hosted: any[];
    /** Text of the cells drawn so far, fitted to their columns: [shown, width] per column. */
    _cells: any[];
    _cellsFor: number;
    constructor(grid: any, parent: any);
    get selected(): any;
    get even(): boolean;
    /** Skins dim the selection of a list that does not have the keyboard. */
    get parentHasFocus(): any;
    bind(index: any, item: any): void;
    layout(_skin: any): void;
    render(skin: any): void;
    onMouseClickLeft(_x: any, _y: any, down: any): void;
    onMouseDoubleClickLeft(_x: any, _y: any): void;
    onMouseClickRight(_x: any, _y: any, down: any): void;
}
/** The scrolling body of a grid. */
declare class GridBody extends VirtualList {
    _grid: any;
    constructor(grid: any);
    createRow(): GridRow;
    bindRow(row: any, index: any): void;
}
/** One column title; click to sort, drag its right edge to resize, double-click the edge to fit. */
export declare class ColumnHeader extends Label {
    #private;
    _grid: any;
    column: any;
    _depressed: boolean;
    _resizing: boolean;
    _grabX: number;
    _grabW: number;
    constructor(header: any, column: any);
    get capturesTouchDrag(): boolean;
    render(skin: any): void;
    onMouseMoved(x: any, _y: any): void;
    onMouseClickLeft(x: any, _y: any, down: any): void;
    onMouseDoubleClickLeft(x: any, _y: any): void;
    onCaptureLost(): void;
}
export declare class GridHeader extends Base {
    _grid: any;
    constructor(grid: any);
    render(skin: any): void;
    layout(_skin: any): void;
}
/**
 * A table of rows and columns with a header, sorting, column resizing and
 * multi-selection, virtualised so that it handles very many rows.
 *
 * Rows are any values: objects (columns pick properties by `key`, or compute
 * with `get`), arrays (columns read by index), or ListBoxRow items. The grid
 * shows a view of them, filtered and sorted, without changing the array.
 *
 *     const grid = new DataGrid(parent);
 *     grid.columns = [{ title: 'Name', key: 'name' }, { title: 'Size', key: 'size', width: 80, align: 'right' }];
 *     grid.rows = files;
 *     grid.onRowActivated.add((g, { row }) => open(row));
 *
 * Call refresh() after changing the rows array or the rows in it.
 *
 * The view is kept as an array of row numbers, and not at all while every row
 * shows in its own order, so a grid costs the same whether it holds a thousand
 * rows or ten million. Data that is not an array of objects (a column store, a
 * database cursor, a hundred million computed rows) is shown through a model:
 *
 *     grid.columns = [{ title: 'Time', key: 't' }, { title: 'Value', key: 'v' }];
 *     grid.setModel({ count: samples.length / 2, value: (row, column) => samples[row * 2 + (column.key === 'v' ? 1 : 0)] });
 *
 * where the rows handed to columns, events and the selection are the integers 0 to count - 1.
 */
export declare class DataGrid extends Base {
    #private;
    /** @type {GridColumn[]} */
    _columns: GridColumn[];
    /** The rows; null while a model stands for them. @type {any[]|null} */
    _rows: any[] | null;
    /** @type {GridModel|null} */
    _model: GridModel | null;
    /** Rows there are, shown or not. */
    _n: number;
    /** The rows shown, as positions in the source, in view order; null when that is all of them as they come. @type {Uint32Array|null} */
    _order: Uint32Array | null;
    /** Rows shown. */
    _count: number;
    _viewArray: any;
    _viewDirty: boolean;
    _selection: Set<any>;
    _anchor: number;
    _cursor: number;
    _cursorRow: any;
    _anchorRow: any;
    _sortColumn: GridColumn;
    _sortDir: number;
    /** Sort keys of every row for the column sorted by, while nothing is filtered out. */
    _sortCache: any;
    _filter: any;
    /** The filter being worked through: { test, source, total, pos, out, count, done, needle }. */
    _job: any;
    /** What the last text filter matched, for the next one to start from when it only adds letters. */
    _lastMatch: any;
    _rowHeight: number;
    _contentsChanged: boolean;
    /** Bumped whenever cell text fitted to the columns may no longer be right. */
    _cellRevision: number;
    /** Allow selecting several rows (Ctrl toggles, Shift selects a range). */
    multiSelect: boolean;
    /** Font of the cells; null uses the skin's. */
    font: any;
    /** Colour of the cell text; null uses the skin's. */
    textColor: any;
    /**
     * With more rows than this, a filter is worked through a slice per frame (`filterBudget`
     * milliseconds of it), the matches showing as they are found, so that typing into a search
     * box never waits for a million rows. Up to this many, it is done at once.
     */
    asyncFilterRows: number;
    /** Milliseconds a filter may take per frame; Infinity always finishes at once. */
    filterBudget: number;
    onRowSelected: Event;
    onRowActivated: Event;
    onRowRightClicked: Event;
    onSort: Event;
    onColumnResized: Event;
    /** Fired when a filter worked through over several frames has gone through every row. */
    onFilterDone: Event;
    _header: GridHeader;
    _body: GridBody;
    _holder: Base;
    _continuing: boolean;
    constructor(parent: any, name: any);
    /** @returns {GridColumn[]} */
    get columns(): GridColumn[];
    /** @param {(ColumnSpec|GridColumn)[]} specs */
    set columns(specs: (ColumnSpec | GridColumn)[]);
    /** Replaces the columns. @param {(ColumnSpec|GridColumn)[]} specs */
    setColumns(specs: (ColumnSpec | GridColumn)[]): void;
    /** A column by index, key or title. */
    column(which: any): GridColumn;
    setColumnWidth(which: any, width: any): void;
    /** Sizes a column to fit its title and the text of the visible rows. */
    autoSizeColumn(which: any): void;
    get headerVisible(): boolean;
    set headerVisible(b: boolean);
    /** Row height; 0 fits the font. */
    get rowHeight(): number;
    set rowHeight(h: number);
    /** The rows given, or null while a model stands for them. */
    get rows(): any[];
    set rows(rows: any[]);
    /**
     * Shows data that is not an array of rows. The rows are then the integers 0 to
     * `model.count` - 1: that is what `get` and `format` of the columns, the events and the
     * selection are given. Nothing is kept per row, so the count may be in the billions.
     *
     * Sorting and filtering are done by the grid, over row numbers, unless the model takes them
     * on (as one backed by a database would): then it rearranges what its rows stand for and
     * the grid reads `count` again.
     * @param {GridModel|null} model
     */
    setModel(model: GridModel | null): void;
    get model(): GridModel;
    /** Re-applies filter and sort and redraws, after the rows changed. */
    refresh(): void;
    /** Redraws one row after its contents changed. */
    refreshRow(row: any): void;
    /**
     * Adds a row at the end of the rows. It goes where it belongs in the view (by the sort,
     * if it passes the filter) without the view being worked out again, so rows can be added
     * as they arrive, however many there already are.
     */
    addRow(row: any): any;
    /** Adds several rows; see addRow(). */
    addRows(rows: any): void;
    removeRow(row: any): boolean;
    clear(): void;
    /**
     * The rows as shown, filtered and sorted, as an array. The grid does not keep one: this
     * builds it (once per change), so prefer rowCount and getRow() where there are many rows.
     */
    get view(): any;
    /** Number of rows shown. */
    get rowCount(): number;
    /** The shown row at `index`. */
    getRow(index: any): any;
    /** @internal The shown row at `index`, of the view as it stands. */
    _rowAt(index: any): any;
    /** Where `row` is in the view, or -1. */
    indexOfRow(row: any): any;
    /** Text of a cell, as drawn. */
    cellText(row: any, columnIndex: any): string;
    /** True while a filter is still being worked through (see asyncFilterRows). */
    get filtering(): boolean;
    /** @protected The rows shown have been worked out again (also for each slice of a filter in progress). */
    protected _viewChanged(): void;
    get sortColumn(): GridColumn;
    /** 1 ascending, -1 descending, 0 unsorted. */
    get sortDirection(): number;
    /** Sorts the view by a column (index, key, title or GridColumn); direction 0 restores the original order. */
    sortBy(which: any, direction?: number): void;
    /** Header click: ascending first, then flips. */
    toggleSort(which: any): void;
    /**
     * Hides rows. A function keeps the rows it returns true for; a string keeps
     * rows with a cell containing it (ignoring case); null shows everything.
     */
    get filter(): any;
    set filter(f: any);
    isSelected(row: any): boolean;
    /** Selected rows, in the order they were selected. */
    get selectedRows(): any[];
    get selectedRow(): any;
    /** Selects `row` (replacing the selection unless `add`). */
    select(row: any, add?: boolean): void;
    /** Changes one row's selection without touching the others. */
    setRowSelected(row: any, selected: any): void;
    unselectAll(): void;
    selectAll(): void;
    /** Selects the row at view index `i` as a click or arrow key does, honouring Ctrl and Shift. */
    _clickRow(i: any, fromKeyboard?: boolean): void;
    /** Fires onRowActivated (double click or Return). */
    activate(row: any): void;
    /** The control drawing `row` while it is scrolled into view, else null. */
    controlForRow(row: any): GridRow;
    /** Scrolls the least distance that shows `row`. */
    scrollToRow(row: any): void;
    scrollToTop(): void;
    scrollToBottom(): void;
    onKeyUp(down: any): boolean;
    onKeyDown(down: any): boolean;
    onKeyPageUp(down: any): boolean;
    onKeyPageDown(down: any): boolean;
    onKeyHome(down: any): boolean;
    onKeyEnd(down: any): boolean;
    onKeyReturn(down: any): boolean;
    onKeyLeft(down: any): boolean;
    onKeyRight(down: any): boolean;
    onChar(char: any): boolean;
    handleAccelerator(accel: any): boolean;
    render(skin: any): void;
    renderFocus(_skin: any): void;
    onScaleChanged(): void;
    layout(skin: any): void;
    postLayout(_skin: any): void;
    /** @internal Draws the text of the cells of one row (see drawCells). */
    _renderCells(skin: any, row: any): void;
}
export type GridModel = {
    /**
     * how many rows there are
     */
    count: number;
    /**
     * the value of a cell, for
     * columns without a `get` of their own
     */
    value?: (row: number, column: GridColumn, columnIndex: number) => any;
    /**
     * takes sorting on: the model
     * rearranges its rows itself (direction 1, -1, or 0 for the original order)
     */
    sort?: (column: GridColumn | null, direction: number) => void;
    /**
     * takes filtering on: the model changes `count`
     */
    filter?: (filter: string | Function | null) => void;
};
export {};
/**
 * @typedef {object} GridModel
 * @property {number} count how many rows there are
 * @property {(row: number, column: GridColumn, columnIndex: number) => any} [value] the value of a cell, for
 *   columns without a `get` of their own
 * @property {(column: GridColumn|null, direction: number) => void} [sort] takes sorting on: the model
 *   rearranges its rows itself (direction 1, -1, or 0 for the original order)
 * @property {(filter: string|Function|null) => void} [filter] takes filtering on: the model changes `count`
 */
