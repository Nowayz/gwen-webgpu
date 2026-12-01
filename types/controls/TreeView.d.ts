import { Event } from '../core/Event.js';
import { Base } from './Base.js';
import { VirtualList } from './VirtualList.js';
/** A node of the default TreeView model. */
export declare class TreeViewNode {
    text: string;
    userData: any;
    /** @type {TreeViewNode[]} */
    children: TreeViewNode[];
    parent: any;
    expanded: boolean;
    constructor(text?: string, userData?: any);
    /** Appends a child node and returns it. */
    add(text: any, userData?: any): TreeViewNode;
    remove(node: any): void;
}
export type TreeModel = {
    children: (node: any) => any[];
    text: (node: any) => string;
    /**
     * cheaper test, for lazily loaded children
     */
    hasChildren?: (node: any) => boolean;
    /**
     * a node's parent, where the data knows it: revealing a node
     * then follows the parents instead of searching the whole tree
     */
    parent?: (node: any) => any;
};
declare class Expander extends Base {
    _row: any;
    constructor(row: any);
    render(skin: any): void;
    onMouseClickLeft(_x: any, _y: any, down: any): void;
}
/** @internal One visible line of a TreeView; TreeGrid draws columns on it. */
export declare class TreeViewRow extends Base {
    _tree: any;
    /** What the row shows: { node, depth, hasChildren, expanded }. */
    entry: any;
    index: number;
    _expander: Expander;
    constructor(tree: any);
    get selected(): any;
    get even(): boolean;
    get parentHasFocus(): any;
    bind(index: any, entry: any): void;
    /** Where the text starts: past the indent and the expander. */
    get textX(): number;
    layout(_skin: any): void;
    render(skin: any): void;
    onMouseClickLeft(_x: any, _y: any, down: any): void;
    onMouseDoubleClickLeft(_x: any, _y: any): void;
    onMouseClickRight(_x: any, _y: any, down: any): void;
}
/**
 * A tree for large hierarchies. Only the expanded part of the tree is
 * flattened into rows, and only the rows on screen exist as controls, so a
 * scene graph or file system with millions of nodes stays fast.
 *
 * The rows are kept as two flat arrays (the node and a word of depth and
 * flags per row), not an object each. Opening or closing a node puts its
 * descendants into those arrays or takes them out; nothing else is walked
 * again, so it costs what that node shows, whatever the size of the tree.
 * Only refresh(), expandAll() and collapseAll() go over the whole of it.
 *
 * TreeControl (GWEN's) builds a control per node and can host arbitrary
 * controls in nodes, as PropertyTree does; TreeView trades that flexibility
 * for scale.
 *
 *     const tree = new TreeView(parent);
 *     const folder = tree.root.add('Assets');
 *     folder.add('mesh.glb');
 *     // or show your own objects:
 *     tree.setModel(scene, { children: o => o.children, text: o => o.name || o.type });
 */
export declare class TreeView extends VirtualList {
    #private;
    /** Root of the default model; its children are the top-level nodes. */
    root: TreeViewNode;
    /** @type {TreeModel} */
    model: TreeModel;
    _rootNode: TreeViewNode;
    /** Show the root node itself as a row. */
    showRoot: boolean;
    _expanded: Set<TreeViewNode>;
    /** The node of each row, top to bottom. @type {any[]} */
    _nodes: any[];
    /** Per row: depth << 2 | has children << 1 | expanded. @type {number[]} */
    _meta: number[];
    _flatDirty: boolean;
    _selection: Set<any>;
    _cursor: number;
    _anchor: number;
    /** Allow selecting several nodes (Ctrl toggles, Shift selects a range). */
    multiSelect: boolean;
    font: any;
    textColor: any;
    onSelect: Event;
    onActivate: Event;
    onExpand: Event;
    onCollapse: Event;
    onNodeRightClicked: Event;
    _typed: string;
    _typedAt: number;
    constructor(parent: any, name: any);
    /** Shows an object graph through `model` (see TreeModel), starting at `root`. */
    setModel(root: any, model: any): void;
    /** Rebuilds the rows after the data changed. */
    refresh(): void;
    render(skin: any): void;
    isExpanded(node: any): boolean;
    /** Opens `node`. `at` is its row, where the caller knows it. */
    expand(node: any, at?: number): void;
    collapse(node: any, at?: number): void;
    toggle(node: any, at?: number): void;
    /** Expands every ancestor of `node` (found by search from the root unless the model knows parents) and scrolls to it. */
    reveal(node: any): boolean;
    expandAll(): void;
    collapseAll(): void;
    /** @internal The children of a node, in the order they show. */
    _children(node: any): readonly any[];
    /** Rows showing: the nodes that are not inside a closed one. */
    get rowCount(): number;
    set rowCount(n: number);
    /** The row at `index`: { node, depth, hasChildren, expanded }, or null. */
    entryAt(index: any): {
        node: any;
        depth: number;
        hasChildren: boolean;
        expanded: boolean;
    };
    /** The node shown by row `index`. */
    nodeAt(index: any): any;
    /** The row that shows `node`, or -1 while it is inside a closed node. */
    indexOf(node: any): number;
    /**
     * The visible rows, top to bottom, as an array of entries. Made on request, an object per
     * row: with many rows, use rowCount and entryAt() instead.
     */
    get entries(): {
        node: any;
        depth: number;
        hasChildren: boolean;
        expanded: boolean;
    }[];
    /** @internal Width of the content, where it is wider than the view; TreeGrid has its columns decide. */
    _contentWidthFor(skin: any, font: any): number;
    layout(skin: any): void;
    createRow(): TreeViewRow;
    bindRow(row: any, index: any): void;
    isSelected(node: any): boolean;
    get selectedNodes(): any[];
    get selectedNode(): any;
    /** Selects `node`, revealing it. */
    select(node: any, add?: boolean): void;
    unselectAll(): void;
    _click(index: any, fromKeyboard?: boolean): void;
    activate(node: any): void;
    onKeyUp(down: any): boolean;
    onKeyDown(down: any): boolean;
    onKeyHome(down: any): boolean;
    onKeyEnd(down: any): boolean;
    onKeyPageUp(down: any): boolean;
    onKeyPageDown(down: any): boolean;
    onKeyRight(down: any): boolean;
    onKeyLeft(down: any): boolean;
    onKeyReturn(down: any): boolean;
    onKeySpace(down: any): boolean;
    onChar(char: any): boolean;
}
export {};
