import { Event } from '../core/Event.js';
import { Base } from './Base.js';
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
    /** Resolved position and width, in content pixels. */
    x: number;
    w: number;
    /** @param {ColumnSpec} spec */
    constructor(spec?: ColumnSpec);
    /** The value of this column for `row` (`index` is the column's position). */
    value(row: any, index: any): any;
    text(row: any, index: any): string;
}
/** One visible line of a grid; rows are pooled and re-bound as the grid scrolls. */
declare class GridRow extends Base {
    _grid: any;
    /** The data row shown, and its position in the grid's view. */
    item: any;
    index: number;
    /** Controls hosted in cells (see ListBoxRow.setCellContents). */
    _hosted: any[];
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
declare class GridHeader extends Base {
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
 */
export declare class DataGrid extends Base {
    #private;
    /** @type {GridColumn[]} */
    _columns: GridColumn[];
    _rows: any[];
    _view: any[];
    _viewDirty: boolean;
    _selection: Set<any>;
    _anchor: number;
    _cursor: number;
    _sortColumn: GridColumn;
    _sortDir: number;
    _filter: any;
    _rowHeight: number;
    _contentsChanged: boolean;
    /** Allow selecting several rows (Ctrl toggles, Shift selects a range). */
    multiSelect: boolean;
    /** Font of the cells; null uses the skin's. */
    font: any;
    /** Colour of the cell text; null uses the skin's. */
    textColor: any;
    onRowSelected: Event;
    onRowActivated: Event;
    onRowRightClicked: Event;
    onSort: Event;
    onColumnResized: Event;
    _header: GridHeader;
    _body: GridBody;
    _holder: Base;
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
    get rows(): any[];
    set rows(rows: any[]);
    /** Re-applies filter and sort and redraws, after the rows changed. */
    refresh(): void;
    /** Redraws one row after its contents changed. */
    refreshRow(row: any): void;
    addRow(row: any): any;
    removeRow(row: any): boolean;
    clear(): void;
    /** The rows as shown: filtered and sorted. */
    get view(): any[];
    /** Number of rows shown. */
    get rowCount(): number;
    /** The shown row at `index`. */
    getRow(index: any): any;
    indexOfRow(row: any): number;
    /** Text of a cell, as drawn. */
    cellText(row: any, columnIndex: any): string;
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
    controlForRow(row: any): any;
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
    layout(skin: any): void;
    postLayout(_skin: any): void;
    /** @internal Draws the text of the cells of one row. */
    _renderCells(skin: any, row: any): void;
}
export {};
