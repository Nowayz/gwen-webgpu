import { Rect } from '../core/types.js';
import { Event } from '../core/Event.js';
import { Base } from './Base.js';
import { Button } from './Button.js';
import { Label } from './Label.js';
import { ScrollBarButton } from './ScrollBar.js';
import { Highlight } from './Misc.js';
/** The clickable header of one tab page (Gwen::Controls::TabButton). */
export declare class TabButton extends Button {
    #private;
    _page: any;
    _control: any;
    constructor(parent: any, name: any);
    get shouldClip(): boolean;
    /** The control shown while this tab is selected. */
    get page(): any;
    set page(p: any);
    get tabControl(): any;
    setTabControl(control: any): void;
    get isActive(): any;
    /** Natural integer content size without mutating bounds. */
    _contentSize(): number[];
    sizeToContents(): void;
    layout(skin: any): void;
    render(skin: any): void;
    dragShouldStart(): boolean;
    dragStart(_pkg: any, _x: any, _y: any): void;
    dragEnd(_success: any, _x: any, _y: any): void;
    onKeyLeft(down: any): boolean;
    onKeyUp(down: any): boolean;
    onKeyRight(down: any): boolean;
    onKeyDown(down: any): boolean;
    updateColours(): void;
}
/** The row (or column) of tab buttons (Gwen::Controls::TabStrip). */
export declare class TabStrip extends Base {
    _dropMarker: Highlight;
    _clipWidth: number;
    /** Let the user drag tabs to reorder them or move them between tab controls. */
    allowReorder: boolean;
    constructor(parent: any, name: any);
    get shouldClip(): boolean;
    get buttons(): TabButton[];
    getControlAt(x: any, y: any, onlyIfMouseEnabled?: boolean): any;
    /** Paint inactive tabs first and the active tab last so neighbouring tabs never clip its border. */
    _renderChildren(skin: any): void;
    /** Docks the strip to an edge of the tab control. */
    setTabPosition(pos: any): void;
    layout(skin: any): void;
    dropCanAccept(pkg: any): boolean;
    dropHandle(_pkg: any, x: any, y: any): boolean;
    dropHoverEnter(_pkg: any, _x: any, _y: any): void;
    dropHoverLeave(_pkg: any): void;
    dropHover(_pkg: any, x: any, y: any): void;
}
declare class TabControlInner extends Base {
    render(skin: any): void;
}
/** Pages selected by tabs along one edge (Gwen::Controls::TabControl). */
export declare class TabControl extends Base {
    #private;
    _current: any;
    _scrollOffset: number;
    onLoseTab: Event;
    onAddTab: Event;
    _strip: TabStrip;
    _scroll: ScrollBarButton[];
    _innerPanel: TabControlInner;
    constructor(parent: any, name: any);
    get tabStrip(): TabStrip;
    get currentButton(): any;
    get tabCount(): number;
    getTab(i: any): TabButton;
    get doesAllowDrag(): boolean;
    set allowReorder(b: any);
    get tabStripPosition(): number;
    set tabStripPosition(dock: number);
    setTabStripPosition(dock: any): void;
    /** Selects a tab by zero-based index or `TabButton` instance. */
    selectTab(indexOrButton: any): any;
    /**
     * Adds a tab. Pass a caption (and optionally the page control), or an
     * existing TabButton to move it here from another tab control.
     * @returns {TabButton}
     */
    addPage(textOrButton: any, page?: any): TabButton;
    /** Removes a tab and destroys its page. */
    removePage(button: any): void;
    /** Shows the page of `button`. */
    onTabPressed(button: any): void;
    /** A tab left this control (it was removed or dragged elsewhere). */
    loseTab(button: any): void;
    postLayout(skin: any): void;
}
/** Title bar of a docked tab group; dragging it moves the whole group. */
export declare class TabTitleBar extends Label {
    constructor(parent: any, name: any);
    render(skin: any): void;
    dragStart(pkg: any, x: any, y: any): void;
    updateFromTab(button: any): void;
}
/** The tab control used inside dock panels: tabs at the bottom, a draggable title bar on top. */
export declare class DockedTabControl extends TabControl {
    _titleBar: TabTitleBar;
    constructor(parent: any, name: any);
    set showTitlebar(show: any);
    layout(skin: any): void;
    dragStart(pkg: any, x: any, y: any): void;
    dragEnd(success: any, _x: any, _y: any): void;
    /** Moves every tab to another docked tab control. */
    moveTabsTo(target: any): void;
}
/**
 * A panel that can sprout docked, resizable tab groups on each side and
 * accepts tabs dragged onto it (Gwen::Controls::DockBase).
 */
export declare class DockBase extends Base {
    #private;
    _docks: Map<any, any>;
    _tabControl: DockedTabControl;
    _drawHover: boolean;
    _dropFar: boolean;
    _hoverRect: Rect;
    constructor(parent: any, name: any);
    /** The tab control of this dock panel (null for the root, which holds the main content). */
    get tabControl(): DockedTabControl;
    get leftDock(): any;
    get rightDock(): any;
    get topDock(): any;
    get bottomDock(): any;
    /** The child dock on the given side, created on first use. */
    getChildDock(pos: any): any;
    get isEmpty(): boolean;
    dropCanAccept(pkg: any): boolean;
    dropHandle(pkg: any, x: any, y: any): boolean;
    dropHoverEnter(_pkg: any, _x: any, _y: any): void;
    dropHoverLeave(_pkg: any): void;
    dropHover(_pkg: any, x: any, y: any): void;
    renderOver(skin: any): void;
}
export {};
