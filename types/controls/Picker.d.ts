import { Event } from '../core/Event.js';
import { Base } from './Base.js';
import { Button } from './Button.js';
import { Popup } from './Popup.js';
import { SearchBox } from './SearchBox.js';
import { DataGrid } from './DataGrid.js';
/**
 * How well `query` matches `text` as an abbreviation of it: every character of the query must
 * occur in the text, in order ("gcm" matches "git commit --amend"). Returns a score, higher for
 * better matches, or -Infinity when it does not match. Case is ignored.
 *
 * Characters score more at the start of a word (after a space or sign, or a capital after a
 * small letter) and when they follow the previous match directly, the more the longer the run;
 * a gap costs unless it ends at the start of a word, so that initials count as much as a run.
 * The best placement is found, not the first: a table of the best score ending at each
 * position of the text is carried from one query character to the next, which is query
 * length × text length steps.
 */
export declare function fuzzyScore(query: any, text: any): number;
/** The text box of a picker: it keeps the keyboard, and passes the keys that move through the list on to it. */
declare class FilterBox extends SearchBox {
    _picker: any;
    constructor(picker: any);
    _textChanged(): void;
    onKeyUp(down: any): any;
    onKeyDown(down: any): any;
    onKeyPageUp(down: any): any;
    onKeyPageDown(down: any): any;
    onKeyReturn(down: any): boolean;
    onKeyEscape(down: any): boolean;
    onKeyTab(_down: any): boolean;
}
/** The list of a picker: a grid without a header where a click chooses, and the first row is the one Return takes. */
declare class PickList extends DataGrid {
    _picker: any;
    constructor(picker: any);
    get containsFocus(): boolean;
    _clickRow(i: any, fromKeyboard?: boolean): void;
    layout(skin: any): void;
    /** Forgets which row was chosen: the first of the next rows will be. */
    restart(): void;
    _viewChanged(): void;
}
/**
 * @internal A popup with a text box over a list: what a DropDown opens and what a
 * CommandPalette is. The list is a DataGrid, so it is virtualised, filters in slices and
 * takes a model as a grid does.
 */
export declare class PickerPopup extends Popup {
    /** Most rows shown before the list scrolls. */
    maxRows: number;
    box: FilterBox;
    list: PickList;
    /** Fired with { row } when a row is clicked or Return is pressed on it. */
    onChoose: Event;
    _placed: {
        anchor: any;
        width: any;
    };
    constructor(canvas: any, name: any);
    /** @internal The text in the box changed. */
    _typed(_text: any): void;
    _chooseCursor(): void;
    /** Shows the popup with an empty box, at `anchor` (a control, or [x, y] on the canvas). */
    showAt(anchor: any, width: any): void;
    /** As tall as its rows, up to maxRows of them. */
    _fit(): void;
    close(): void;
}
declare class DropArrow extends Base {
    _owner: any;
    constructor(owner: any);
    render(skin: any): void;
}
/**
 * A drop-down for long lists: it opens a list that is virtualised and has a box to type in,
 * which narrows the list to the items containing what was typed. A ComboBox builds a menu
 * item per option, which suits a dozen; this suits a dozen or ten million (every font on the
 * system, every asset of a project, every country).
 *
 *     const pick = new DropDown(parent);
 *     pick.items = ['Albania', 'Algeria', …];
 *     // or, without making the items:
 *     pick.setItems(assets.count, i => assets.name(i));
 *     pick.onSelection.add((_c, { index, text }) => …);
 *
 * Keyboard: Up and Down change the selection, Space or Return open the list, and typing
 * opens it with what was typed. In the list, arrows and Page keys move, Return chooses,
 * Escape closes.
 */
export declare class DropDown extends Button {
    #private;
    _count: number;
    _getText: (_i: any) => string;
    _items: any;
    _selected: number;
    /** Shown while nothing is selected. */
    placeholder: string;
    /** Most rows the open list shows before it scrolls. */
    maxVisibleRows: number;
    /** Fired with { index, text } when the user chooses an item. */
    onSelection: Event;
    _popup: PickerPopup;
    _arrow: DropArrow;
    constructor(parent: any, name: any);
    /** The items, when they were given as an array. */
    get items(): any;
    set items(list: any);
    /** Shows `count` items whose texts `getText(index)` gives: nothing is made per item. */
    setItems(count: any, getText: any): void;
    get count(): number;
    get selectedIndex(): number;
    set selectedIndex(i: number);
    get selectedText(): string;
    /** The selected item, when the items were given as an array. */
    get selectedItem(): any;
    get isOpen(): boolean;
    get isMenuComponent(): boolean;
    /** Opens the list, with `typed` in its box. */
    open(typed?: string): void;
    close(): void;
    press(): void;
    onKeyUp(down: any): boolean;
    onKeyDown(down: any): boolean;
    onKeyHome(down: any): boolean;
    onKeyEnd(down: any): boolean;
    onChar(char: any): boolean;
    render(skin: any): void;
    renderFocus(_skin: any): void;
    layout(skin: any): void;
    dispose(): void;
}
export type Command = {
    /**
     * what the palette shows and matches against, e.g. "View: Toggle Wireframe"
     */
    title: string;
    /**
     * shown at the right, e.g. "Ctrl+Shift+W"
     */
    shortcut?: string;
    /**
     * called when the command is chosen
     */
    run?: () => void;
    /**
     * false leaves the command out
     */
    enabled?: boolean;
};
/**
 * @typedef {object} Command
 * @property {string} title what the palette shows and matches against, e.g. "View: Toggle Wireframe"
 * @property {string} [shortcut] shown at the right, e.g. "Ctrl+Shift+W"
 * @property {() => void} [run] called when the command is chosen
 * @property {boolean} [enabled] false leaves the command out
 */
/**
 * A command palette: a box in the middle of the canvas that finds a command by a few of its
 * letters ("tw" for "View: Toggle Wireframe") and runs it on Return.
 *
 *     const palette = new CommandPalette(canvas);
 *     palette.commands = [{ title: 'File: Save', shortcut: 'Ctrl+S', run: save }, …];
 *     canvas.addAccelerator('CTRL+SHIFT+P', () => palette.open());
 *
 * With nothing typed, the commands run last come first. Matching is fuzzyScore().
 */
export declare class CommandPalette extends PickerPopup {
    /** @type {Command[]} */
    _commands: Command[];
    /** Commands run, the latest first. */
    _recent: any[];
    /** Width of the palette, at most (it is narrower on a narrow canvas). */
    maxWidth: number;
    /** Fired with { command } after a command ran. */
    onRun: Event;
    constructor(canvas: any, name: any);
    get commands(): Command[];
    set commands(list: Command[]);
    /** Adds one command and returns it. */
    add(title: any, run: any, shortcut: any): {
        title: any;
        run: any;
        shortcut: any;
    };
    /** The commands that match `query`, the best first. */
    match(query: any): any[];
    _typed(text: any): void;
    /** Opens the palette near the top of the canvas. */
    open(): void;
    /** Closes the palette and runs `command`. */
    run(command: any): void;
}
export {};
