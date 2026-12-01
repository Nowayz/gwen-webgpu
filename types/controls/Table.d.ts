import { Event } from '../core/Event.js';
import { Base } from './Base.js';
import { Label } from './Label.js';
/** One row of a Table: a label per column (Gwen::Controls::Layout::TableRow). */
export declare class TableRow extends Base {
    /** @type {Label[]} */
    _columns: Label[];
    /** Natural width of each cell, measured by sizeToContents(). */
    _contentWidths: any[];
    /** Alternates per row; skins use it for zebra striping. */
    even: boolean;
    onRowSelected: Event;
    static MaxColumns: number;
    constructor(parent: any, name: any);
    get columnCount(): number;
    set columnCount(count: number);
    setColumnWidth(i: any, width: any): void;
    setCellText(i: any, text: any): void;
    getText(i?: number): string;
    /** Puts a control into a cell. */
    setCellContents(i: any, control: any, enableMouseInput?: boolean): void;
    getCellContents(i: any): Label;
    /** Sets the row height to fit its tallest cell and records each cell's natural width. */
    sizeToContents(): void;
    set textColor(color: any);
    get selected(): boolean;
    setSelected(_b: any): void;
}
/** Rows of equally-divided columns (Gwen::Controls::Layout::Table). */
export declare class Table extends Base {
    _columnCount: number;
    _columnWidths: any[];
    _sizeToContents: boolean;
    defaultRowHeight: number;
    constructor(parent: any, name: any);
    get rows(): any[];
    get rowCount(): number;
    getRow(i: any): any;
    get columnCount(): number;
    set columnCount(count: number);
    /** A width of 0 lets the column share whatever space is left. */
    setColumnWidth(i: any, width: any): void;
    /** Adds `row`, or creates a plain TableRow. */
    addRow(row?: TableRow): TableRow;
    remove(row: any): void;
    clear(): void;
    /** Sizes every column to its widest cell on the next layout. */
    sizeToContents(): void;
    layout(skin: any): void;
    postLayout(_skin: any): void;
}
