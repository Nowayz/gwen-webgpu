import { Event } from '../core/Event.js';
import { DataGrid } from './DataGrid.js';
/**
 * One entry of a ListBox: the texts of its cells plus optional controls in
 * cells. It is a plain object, not a control, so that lists stay cheap at any
 * length; the list draws it when it is scrolled into view.
 */
export declare class ListBoxRow {
    _list: any;
    cells: string[];
    name: string;
    /** Anything the application wants to keep with the row. */
    userData: any;
    /** Cell containers for controls placed with setCellContents. */
    _contents: any;
    disposed: boolean;
    onRowSelected: Event;
    constructor(list: any, text?: string, name?: string);
    get list(): any;
    get text(): string;
    set text(t: string);
    getText(i?: number): string;
    setCellText(i: any, text: any): void;
    /**
     * Puts a control into a cell; it fills the cell (docking works inside it).
     * @param enableMouseInput let the control take clicks (otherwise they select the row)
     */
    setCellContents(i: any, control: any, enableMouseInput?: boolean): void;
    getCellContents(i: any): any;
    get selected(): boolean;
    setSelected(b: any): void;
    /** Selects the row as a click would. */
    doSelect(): void;
    /** @internal */
    _dispose(): void;
}
/**
 * A scrolling list of selectable rows, optionally with several columns
 * (Gwen::Controls::ListBox). It is a DataGrid without a header whose rows are
 * ListBoxRow items, so it shares the grid's virtualisation (very long lists
 * stay fast), keyboard handling and multi-selection, and can show a header
 * (`headerVisible`) and sort.
 */
export declare class ListBox extends DataGrid {
    constructor(parent: any, name: any);
    /** Same as multiSelect (the GWEN name). */
    get allowMultiSelect(): boolean;
    set allowMultiSelect(b: boolean);
    get columnCount(): number;
    set columnCount(n: number);
    /** GWEN compatibility: the list itself (rows, rowCount, getRow). */
    get table(): this;
    /** @returns {ListBoxRow} */
    addItem(label: any, name?: string): ListBoxRow;
    removeItem(row: any): void;
    clear(): void;
    get selectedRowName(): any;
    setSelectedRow(row: any, clearOthers?: boolean): void;
    /** Selects every row whose first cell matches the pattern (one `*` wildcard allowed). */
    selectByString(pattern: any, clearOthers?: boolean): void;
    /** @internal A row gained cell controls: show them if it is visible. */
    _contentsAdded(row: any): void;
}
