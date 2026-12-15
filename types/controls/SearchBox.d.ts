import { Event } from '../core/Event.js';
import { Base } from './Base.js';
import { TextBox } from './TextBox.js';
declare class ClearButton extends Base {
    _box: any;
    _depressed: boolean;
    cursor: 9;
    constructor(box: any);
    render(skin: any): void;
    onMouseMoved(): void;
    onCaptureLost(): void;
    onMouseClickLeft(x: any, y: any, down: any): void;
}
/**
 * A text box for filtering: a search icon, a placeholder, a button that
 * clears it, and an onSearch event that fires shortly after typing stops
 * (and at once on Return or when cleared). Escape clears the text.
 */
export declare class SearchBox extends TextBox {
    #private;
    /** Seconds of quiet typing before onSearch fires. */
    delay: number;
    onSearch: Event;
    _clear: ClearButton;
    _due: number;
    _timer: any;
    constructor(parent: any, name: any);
    /** The current search text, trimmed. */
    get query(): string;
    clear(): void;
    _textChanged(): void;
    onEnter(): void;
    onKeyReturn(down: any): boolean;
    onKeyEscape(down: any): boolean;
    layout(skin: any): void;
    render(skin: any): void;
}
export {};
