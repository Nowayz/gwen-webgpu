import { Event } from '../core/Event.js';
import { Base } from './Base.js';
import { Button } from './Button.js';
import { Label } from './Label.js';
import { ScrollControl } from './ScrollControl.js';
declare class RightArrow extends Base {
    constructor(parent: any);
    render(skin: any): void;
}
export declare class MenuDivider extends Base {
    constructor(parent: any, name: any);
    render(skin: any): void;
}
/** One entry of a menu; may own a submenu, a check mark and a shortcut (Gwen::Controls::MenuItem). */
export declare class MenuItem extends Button {
    _menu: Menu;
    _submenuArrow: RightArrow;
    _accelerator: Label;
    _checked: boolean;
    /** True for the top-level items of a MenuStrip. */
    onStrip: boolean;
    /** Show a check mark that toggles on every press. */
    checkable: boolean;
    _onMenuItemSelected: Event;
    _onChecked: Event;
    _onUnChecked: Event;
    _onCheckChange: Event;
    constructor(parent: any, name: any);
    /** @returns {Event} */
    get onMenuItemSelected(): Event;
    set onMenuItemSelected(e: Event);
    /** @returns {Event} */
    get onChecked(): Event;
    set onChecked(e: Event);
    /** @returns {Event} */
    get onUnChecked(): Event;
    set onUnChecked(e: Event);
    /** @returns {Event} */
    get onCheckChange(): Event;
    set onCheckChange(e: Event);
    onMouseEnter(): void;
    onMouseLeave(): void;
    /** True while the keyboard is on this item. */
    get isHighlighted(): boolean;
    render(skin: any): void;
    layout(skin: any): void;
    sizeToContents(): void;
    /** The submenu, created on first use. */
    get menu(): Menu;
    get checked(): boolean;
    set checked(b: boolean);
    press(): void;
    get isMenuOpen(): boolean;
    toggleMenu(): void;
    /**
     * Shows the submenu. Menus dropped from the menu bar take the keyboard so
     * that the arrow keys work at once.
     * @param fromKeyboard also highlight the first item
     */
    openMenu(fromKeyboard?: boolean): void;
    closeMenu(): void;
    /** Runs `fn` when the item is chosen, and on its shortcut if it has one. */
    setAction(fn: any, owner?: any): this;
    /** Shows shortcut text such as "Ctrl + S" at the right edge. */
    setAccelerator(text: any): void;
    onDispose(): void;
}
/**
 * A popup list of menu items (Gwen::Controls::Menu).
 *
 * Keyboard: Up/Down/Home/End move the highlight, Right opens a submenu (or
 * moves to the next menu of the menu bar), Left goes back, Return or Space
 * chooses, Escape closes one level, and typing a letter jumps to the next
 * item starting with it.
 */
export declare class Menu extends ScrollControl {
    #private;
    /** Drop the 24px icon gutter on the left. */
    _iconMarginDisabled: boolean;
    /** Destroy the menu when it closes (for one-shot context menus). */
    deleteOnClose: boolean;
    /** The item whose submenu this is, if any. */
    ownerItem: any;
    _highlighted: any;
    /** Where the menu was asked to open; layout keeps it on the canvas from there. */
    _place: {
        x: number;
        y: number;
        flipX: number;
        flipY: number;
    };
    onMenuClosed: Event;
    constructor(parent: any, name: any);
    get isMenuComponent(): boolean;
    get isMenu(): boolean;
    /** Drop the 24px icon gutter on the left; updating after items are added re-aligns them. */
    get iconMarginDisabled(): boolean;
    set iconMarginDisabled(disabled: boolean);
    /** The item the keyboard is on. */
    get highlighted(): any;
    set highlighted(item: any);
    /** Items the keyboard can land on. */
    get navigableItems(): MenuItem[];
    /** Gives the menu the keyboard, remembering where it was so that closing gives it back. */
    takeFocus(highlightFirst?: boolean): void;
    /** Moves the highlight by `dir` items, wrapping around. */
    moveHighlight(dir: any): MenuItem;
    /** Closes this level and hands the keyboard to whatever opened it. */
    closeLevel(): void;
    onKeyUp(down: any): boolean;
    onKeyDown(down: any): boolean;
    onKeyHome(down: any): boolean;
    onKeyEnd(down: any): boolean;
    onKeyPageUp(down: any): boolean;
    onKeyPageDown(down: any): boolean;
    onKeyTab(_down: any): boolean;
    onKeyRight(down: any): boolean;
    onKeyLeft(down: any): boolean;
    onKeyReturn(down: any): boolean;
    onKeySpace(down: any): boolean;
    onKeyEscape(down: any): boolean;
    onChar(char: any): boolean;
    /** Whether hovering an item opens its submenu. */
    get shouldHoverOpenMenu(): boolean;
    render(skin: any): void;
    renderUnder(skin: any): void;
    /**
     * Opens the menu's top-left corner at canvas position (x, y), or as near to it as keeps
     * the menu on the canvas. Its size is only known once it is laid out, so the place is
     * settled then: a menu that does not fit below moves up (to end at `flipY`, the top of
     * what it drops from, if given), one that does not fit to the right moves left (to end
     * at `flipX`, the left edge of the menu it belongs to, if given).
     * @param {number} x
     * @param {number} y
     * @param {{ flipX?: number, flipY?: number }} [flip]
     */
    placeAt(x: number, y: number, { flipX, flipY }?: {
        flipX?: number;
        flipY?: number;
    }): void;
    layout(skin: any): void;
    /**
     * Adds a menu item. `iconOrAction` may be an icon image path or a click callback
     * (in which case it is wired via `setAction` after any `accelerator`).
     * @param {string} text
     * @param {string | ((sender: MenuItem, info?: any) => void)} [iconOrAction]
     * @param {string} [accelerator]
     * @returns {MenuItem}
     */
    addItem(text: string, iconOrAction?: string | ((sender: MenuItem, info?: any) => void), accelerator?: string): MenuItem;
    /** @protected */
    protected onAddItem(item: any): void;
    /** The pointer leaving an item takes the highlight with it, unless its submenu is open. */
    onLeaveItem(item: any): void;
    addDivider(): MenuDivider;
    /** The MenuItems of this menu, in order. */
    get items(): MenuItem[];
    clearItems(): void;
    closeAll(): void;
    get isMenuOpen(): boolean;
    onHoverItem(item: any): void;
    /**
     * Shows the menu at the mouse position (a context menu), or at (x, y) on
     * the canvas, and gives it the keyboard.
     * @param fromKeyboard highlight the first item
     */
    open(x?: number, y?: number, fromKeyboard?: boolean): void;
    close(): void;
    closeMenus(): void;
}
/**
 * The horizontal menu bar docked to the top of a window (Gwen::Controls::MenuStrip).
 * Alt (pressed and released on its own) or F10 activates it from the keyboard.
 */
export declare class MenuStrip extends Menu {
    constructor(parent: any, name: any);
    get isMenuStrip(): boolean;
    /** Highlights the first title; pressing it again (or Alt) leaves the bar. */
    activateFromKeyboard(): void;
    /** Moves from the open menu of `item` to the menu `dir` titles along. */
    switchMenu(item: any, dir: any): void;
    onKeyLeft(down: any): boolean;
    onKeyRight(down: any): boolean;
    onKeyDown(down: any): boolean;
    onKeyUp(down: any): boolean;
    onKeyReturn(down: any): boolean;
    onKeyEscape(down: any): boolean;
    onLostKeyboardFocus(): void;
    render(skin: any): void;
    renderUnder(_skin: any): void;
    layout(_skin: any): void;
    onAddItem(item: any): void;
    onLeaveItem(item: any): void;
    get shouldHoverOpenMenu(): boolean;
    close(): void;
    closeMenus(): void;
}
export {};
