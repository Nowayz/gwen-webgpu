import { Event } from '../core/Event.js';
import { Base } from './Base.js';
import { Button } from './Button.js';
import { ScrollControl } from './ScrollControl.js';
declare class OpenToggleButton extends Button {
    constructor(parent: any);
    renderFocus(_skin: any): void;
    render(skin: any): void;
}
declare class TreeNodeText extends Button {
    constructor(parent: any);
    updateColours(): void;
}
/** One expandable entry of a tree (Gwen::Controls::TreeNode). */
export declare class TreeNode extends Base {
    _treeControl: any;
    _toggle: OpenToggleButton;
    _title: TreeNodeText;
    _root: boolean;
    _selected: boolean;
    selectable: boolean;
    onNamePress: Event;
    onRightPress: Event;
    onSelectChange: Event;
    onSelect: Event;
    onUnselect: Event;
    constructor(parent: any, name: any);
    /** @protected Creates the child controls; TreeControl replaces this. */
    protected _build(): void;
    render(skin: any): void;
    /** @returns {TreeNode} */
    addNode(label: any): TreeNode;
    layout(skin: any): void;
    postLayout(_skin: any): void;
    get text(): string;
    set text(t: string);
    setImage(source: any): void;
    /** The button showing the node's caption. */
    get button(): TreeNodeText;
    get isOpen(): boolean;
    open(): void;
    close(): void;
    expandAll(): void;
    /** The nodes directly below this one. */
    get childNodes(): any;
    get selected(): boolean;
    set selected(b: boolean);
    setSelected(b: any, fireEvents?: boolean): void;
    deselectAll(): void;
}
/** Tree content is docked, but unlike other docked content it must still be allowed to scroll. */
declare class TreeScroll extends ScrollControl {
    get contentsAreDocked(): boolean;
}
/** A scrolling tree of nodes (Gwen::Controls::TreeControl). */
export declare class TreeControl extends TreeNode {
    /** Ctrl-click selects several nodes. */
    allowMultiSelect: boolean;
    _scroll: TreeScroll;
    _build(): void;
    get scroller(): TreeScroll;
    render(skin: any): void;
    layout(_skin: any): void;
    postLayout(_skin: any): void;
    onChildBoundsChanged(_child: any): void;
    clear(): void;
    /** @protected */
    protected onNodeAdded(node: any): void;
}
export {};
