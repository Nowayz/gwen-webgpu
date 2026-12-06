import { Event } from '../core/Event.js';
import { Base } from './Base.js';
import { LayoutFlow } from './Misc.js';
import { SearchBox } from './SearchBox.js';
import { VirtualList } from './VirtualList.js';
declare class ConsoleRow extends Base {
    _console: any;
    entry: any;
    index: number;
    constructor(list: any);
    get selected(): any;
    get parentHasFocus(): any;
    render(skin: any): void;
    onMouseClickLeft(_x: any, _y: any, down: any): void;
    onMouseDoubleClickLeft(): void;
}
declare class ConsoleList extends VirtualList {
    _console: any;
    constructor(owner: any);
    createRow(): ConsoleRow;
    bindRow(row: any, index: any): void;
    render(skin: any): void;
    layout(skin: any): void;
    onKeyUp(down: any): any;
    onKeyDown(down: any): any;
    onKeyPageUp(down: any): any;
    onKeyPageDown(down: any): any;
    onKeyHome(down: any): any;
    onKeyEnd(down: any): any;
    handleAccelerator(accel: any): boolean;
}
/**
 * A log view: messages with levels (error, warn, info, debug), a search box,
 * level toggles with counts, collapsing of repeated messages, selection and
 * copying, and room for many thousands of lines (older ones are dropped past
 * `maxEntries`). The view follows new messages unless scrolled away.
 *
 *     const log = new Console(parent);
 *     log.info('Loaded scene'); log.warn('Missing texture', 'warn');
 *     const unhook = log.hookConsole(); // mirror the browser console
 */
export declare class Console extends Base {
    #private;
    /** Oldest messages are dropped beyond this many. */
    maxEntries: number;
    /** Merge a message with the previous one when they are the same. */
    collapseRepeats: boolean;
    showTimestamps: boolean;
    font: any;
    /** @type {{ text: string, line: string, level: string, time: number, count: number, seq: number }[]} */
    _entries: {
        text: string;
        line: string;
        level: string;
        time: number;
        count: number;
        seq: number;
    }[];
    _view: any[];
    _seq: number;
    _levels: Set<string>;
    _levelMask: number;
    _filterText: string;
    _filterLower: string;
    _filterRegex: RegExp;
    _selection: Set<any>;
    _cursor: number;
    _anchor: number;
    _counts: {
        error: number;
        warn: number;
        info: number;
        debug: number;
    };
    _shownCounts: {
        error: number;
        warn: number;
        info: number;
        debug: number;
    };
    onEntryActivated: Event;
    onEntryAdded: Event;
    _toolbar: LayoutFlow;
    _search: SearchBox;
    _levelButtons: {};
    _list: ConsoleList;
    constructor(parent: any, name: any);
    get searchBox(): SearchBox;
    get entries(): {
        text: string;
        line: string;
        level: string;
        time: number;
        count: number;
        seq: number;
    }[];
    /** The entries passing the filter. */
    get visibleEntries(): any[];
    /** Adds a message; `level` is 'error', 'warn', 'info' (default) or 'debug'. */
    log(text: any, level?: string): {
        text: any;
        line: any;
        level: string;
        time: number;
        count: number;
        seq: number;
    };
    info(text: any): {
        text: any;
        line: any;
        level: string;
        time: number;
        count: number;
        seq: number;
    };
    warn(text: any): {
        text: any;
        line: any;
        level: string;
        time: number;
        count: number;
        seq: number;
    };
    error(text: any): {
        text: any;
        line: any;
        level: string;
        time: number;
        count: number;
        seq: number;
    };
    debug(text: any): {
        text: any;
        line: any;
        level: string;
        time: number;
        count: number;
        seq: number;
    };
    clear(): void;
    /** Copies log calls of a console object (the browser's by default) into this view; returns a function that undoes it. */
    hookConsole(target?: globalThis.Console): () => globalThis.Console;
    get filterText(): string;
    set filterText(t: string);
    isLevelVisible(level: any): boolean;
    setLevelVisible(level: any, visible: any): void;
    isSelected(entry: any): boolean;
    get selectedEntries(): any[];
    _click(index: any, fromKeyboard?: boolean): void;
    _move(by: any): boolean;
    selectAll(): void;
    /** Copies the selected messages (all shown ones if none are selected) to the clipboard. */
    copySelection(): void;
}
export {};
