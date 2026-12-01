import { Event } from '../core/Event.js';
import { Base } from './Base.js';
import { Button } from './Button.js';
import { Menu, MenuItem } from './Menu.js';
declare class DownArrow extends Base {
    _combo: any;
    constructor(combo: any);
    render(skin: any): void;
}
/**
 * A drop-down list of options (Gwen::Controls::ComboBox).
 *
 * Keyboard: Up/Down/Home/End change the selection, typing selects the next
 * option starting with what was typed, and Alt+Down, F4 or Space open the
 * list (which is then a menu: arrows, Return, Escape).
 */
export declare class ComboBox extends Button {
    #private;
    _selected: any;
    onSelection: Event;
    _menu: Menu;
    _arrow: DownArrow;
    constructor(parent: any, name: any);
    get isMenuComponent(): boolean;
    get isMenuOpen(): boolean;
    renderFocus(_skin: any): void;
    render(skin: any): void;
    layout(skin: any): void;
    updateColours(): void;
    /** @returns {MenuItem} */
    addItem(label: any, name?: string): MenuItem;
    clearItems(): void;
    get items(): MenuItem[];
    /** The chosen MenuItem (use `.text` / `.name`), or null. */
    get selectedItem(): any;
    get value(): any;
    set value(name: any);
    selectItem(item: any, fireChangeEvents?: boolean): void;
    selectItemByName(name: any, fireChangeEvents?: boolean): void;
    press(): void;
    openList(): void;
    closeList(): void;
    onKeyUp(down: any): boolean;
    onKeyDown(down: any): boolean;
    onKeyHome(down: any): boolean;
    onKeyEnd(down: any): boolean;
    onKeyF4(down: any): boolean;
    onKeySpace(down: any): boolean;
    onKeyPress(key: any, press?: boolean): any;
    onChar(char: any): boolean;
    onDispose(): void;
}
export {};
