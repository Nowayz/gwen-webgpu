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
declare class TreeViewRow extends Base {
    _tree: any;
    /** The flattened entry shown: { node, depth, hasChildren, expanded }. */
    entry: any;
    index: number;
    _expander: Expander;
    constructor(tree: any);
    get selected(): any;
    get even(): boolean;
    get parentHasFocus(): any;
    bind(index: any, entry: any): void;
    layout(_skin: any): void;
    render(skin: any): void;
    onMouseClickLeft(_x: any, _y: any, down: any): void;
    onMouseDoubleClickLeft(_x: any, _y: any): void;
    onMouseClickRight(_x: any, _y: any, down: any): void;
}
/**
 * A tree for large hierarchies. Only the expanded part of the tree is
 * flattened into rows, and only the rows on screen exist as controls, so a
 * scene graph or file system with hundreds of thousands of nodes stays fast.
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
    /** @type {{ node: any, depth: number, hasChildren: boolean, expanded: boolean }[]} */
    _flat: {
        node: any;
        depth: number;
        hasChildren: boolean;
        expanded: boolean;
    }[];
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
    expand(node: any): void;
    collapse(node: any): void;
    toggle(node: any): void;
    /** Expands every ancestor of `node` (found by search from the root) and scrolls to it. */
    reveal(node: any): boolean;
    expandAll(): void;
    collapseAll(): void;
    /** The visible entries, top to bottom. */
    get entries(): {
        node: any;
        depth: number;
        hasChildren: boolean;
        expanded: boolean;
    }[];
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
