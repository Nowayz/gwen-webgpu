import { Event } from '../core/Event.js';
import { Base } from './Base.js';
import { TreeView, TreeViewRow } from './TreeView.js';
import { GridColumn, GridHeader } from './DataGrid.js';
declare class TreeGridRow extends TreeViewRow {
    /** Text of the cells drawn so far, fitted to their columns (see drawCells). */
    _cells: any[];
    _cellsFor: number;
    _cellsFont: any;
    constructor(tree: any);
    bind(index: any, entry: any): void;
    render(skin: any): void;
}
/** The scrolling body of a TreeGrid: a TreeView whose rows draw columns. */
declare class TreeGridBody extends TreeView {
    _grid: any;
    constructor(grid: any);
    createRow(): TreeGridRow;
    render(_skin: any): void;
    _contentWidthFor(_skin: any, _font: any): any;
    _children(node: any): any;
}
/**
 * A tree with columns: a scene outliner with type and visibility, a profiler's call tree
 * with times, a file tree with sizes. It is a TreeView (virtualised, opened and closed in
 * place) under a DataGrid's header (columns that resize, auto-fit and sort), drawing only
 * the columns in view.
 *
 *     const grid = new TreeGrid(parent);
 *     grid.columns = [{ title: 'Name', key: 'name' }, { title: 'Self ms', key: 'self', width: 80, align: 'right' }];
 *     grid.setModel(profile, { children: n => n.calls });
 *
 * The first column carries the indent and the expander. Columns read a node as grid columns
 * read a row (`key`, `get`, `format`), or the model gives the values (`value(node, column,
 * index)`). Sorting by a column orders the children of every node, each list when it is
 * first shown.
 */
export declare class TreeGrid extends Base {
    #private;
    /** @type {GridColumn[]} */
    _columns: GridColumn[];
    _sortColumn: GridColumn;
    _sortDir: number;
    /** Node → its children in sorted order, for the nodes shown since the sort changed. */
    _sorted: Map<any, any>;
    _cellRevision: number;
    _contentWidth: number;
    _model: any;
    /** Font of the cells; null uses the skin's. */
    font: any;
    /** Colour of the cell text; null uses the skin's. */
    textColor: any;
    onSort: Event;
    onColumnResized: Event;
    onSelect: Event;
    onActivate: Event;
    onExpand: Event;
    onCollapse: Event;
    onNodeRightClicked: Event;
    _header: GridHeader;
    _body: TreeGridBody;
    constructor(parent: any, name: any);
    /** Root of the default model (TreeViewNode); its children are the top-level rows. */
    get root(): import("./TreeView.js").TreeViewNode;
    /** The TreeView doing the rows, for anything not passed through here. */
    get tree(): TreeGridBody;
    /**
     * Shows an object graph. `model` is a TreeModel (children, and optionally hasChildren,
     * parent, text) that may also give cell values: `value(node, column, columnIndex)`.
     */
    setModel(root: any, model: any): void;
    /** Rebuilds the rows after the data changed. */
    refresh(): void;
    get showRoot(): boolean;
    set showRoot(b: boolean);
    get multiSelect(): boolean;
    set multiSelect(b: boolean);
    /** Rows showing: the nodes that are not inside a closed one. */
    get rowCount(): number;
    entryAt(index: any): {
        node: any;
        depth: number;
        hasChildren: boolean;
        expanded: boolean;
    };
    nodeAt(index: any): any;
    isExpanded(node: any): boolean;
    expand(node: any): void;
    collapse(node: any): void;
    toggle(node: any): void;
    reveal(node: any): boolean;
    expandAll(): void;
    collapseAll(): void;
    select(node: any, add?: boolean): void;
    unselectAll(): void;
    isSelected(node: any): boolean;
    get selectedNode(): any;
    get selectedNodes(): any[];
    focus(): void;
    /** @returns {GridColumn[]} */
    get columns(): GridColumn[];
    /** @param {(import('./DataGrid.js').ColumnSpec|GridColumn)[]} specs */
    set columns(specs: (import('./DataGrid.js').ColumnSpec | GridColumn)[]);
    setColumns(specs: any): void;
    /** A column by index, key or title. */
    column(which: any): GridColumn;
    setColumnWidth(which: any, width: any): void;
    /** Sizes a column to fit its title and the text of the visible rows. */
    autoSizeColumn(which: any): void;
    get headerVisible(): boolean;
    set headerVisible(b: boolean);
    get sortColumn(): GridColumn;
    /** 1 ascending, -1 descending, 0 as the model gives them. */
    get sortDirection(): number;
    /** Orders the children of every node by a column (index, key, title or GridColumn); direction 0 restores the model's order. */
    sortBy(which: any, direction?: number): void;
    /** Header click: ascending first, then flips. */
    toggleSort(which: any): void;
    /** @internal The children of `node` in the order they show. */
    _sortedChildren(node: any, list: any): any;
    render(skin: any): void;
    onScaleChanged(): void;
    layout(skin: any): void;
    postLayout(_skin: any): void;
}
export {};
