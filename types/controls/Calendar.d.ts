import { Event } from '../core/Event.js';
import { Base } from './Base.js';
import { Button } from './Button.js';
import { Label } from './Label.js';
import { Popup } from './Popup.js';
import { TextBox } from './TextBox.js';
declare class DayCell extends Base {
    _calendar: any;
    date: any;
    _depressed: boolean;
    constructor(calendar: any);
    render(skin: any): void;
    onMouseMoved(): void;
    onCaptureLost(): void;
    onMouseClickLeft(x: any, y: any, down: any): void;
}
/**
 * A month calendar. Click a day, or use the arrows (days and weeks),
 * Page Up/Down (months) and Return; the wheel and the arrow buttons turn the
 * months.
 */
export declare class Calendar extends Base {
    #private;
    _value: any;
    _shown: Date;
    /** BCP 47 locale for month and weekday names; undefined uses the browser's. */
    locale: any;
    /** 0 Sunday … 6 Saturday; defaults to the locale's. */
    firstDayOfWeek: number;
    /** Earliest and latest selectable dates (null for no limit). */
    minDate: any;
    maxDate: any;
    onChange: Event;
    /** A day was chosen by click or Return (date pickers close on it). */
    onPick: Event;
    _head: Base;
    _title: Label;
    _weekdays: Label[];
    _cells: DayCell[];
    constructor(parent: any, name: any);
    /** The selected day (a Date at local midnight), or null. */
    get value(): any;
    set value(d: any);
    setValue(d: any, fire?: boolean): void;
    /** Month shown, 0–11, and its year. */
    get month(): number;
    get year(): number;
    showMonth(d: any): void;
    isEnabled(d: any): boolean;
    /** Selects `d` as a click does. */
    pick(d: any): void;
    layout(skin: any): void;
    onKeyLeft(down: any): boolean;
    onKeyRight(down: any): boolean;
    onKeyUp(down: any): boolean;
    onKeyDown(down: any): boolean;
    onKeyPageUp(down: any): boolean;
    onKeyPageDown(down: any): boolean;
    onKeyHome(down: any): boolean;
    onKeyEnd(down: any): boolean;
    onKeyReturn(down: any): boolean;
    onKeySpace(down: any): boolean;
    onMouseWheeled(delta: any): boolean;
}
declare class CalendarButton extends Button {
    render(skin: any): void;
}
/**
 * A date field with a drop-down calendar. Type a date (YYYY-MM-DD, or
 * anything Date.parse understands) or pick one; Alt+Down opens the calendar.
 */
export declare class DatePicker extends TextBox {
    #private;
    _value: any;
    onChange: Event;
    _button: CalendarButton;
    _popup: Popup;
    _calendar: Calendar;
    constructor(parent: any, name: any);
    get value(): any;
    set value(d: any);
    /** How a date is shown; replace for another format (parse() should accept it back). */
    format(d: any): string;
    parse(text: any): Date;
    setValue(d: any, fire?: boolean): void;
    get calendar(): Calendar;
    get isOpen(): boolean;
    get isMenuComponent(): any;
    toggleCalendar(): any;
    layout(skin: any): void;
    onLostKeyboardFocus(): void;
    onKeyReturn(down: any): boolean;
    onKeyDown(down: any): boolean;
    onDispose(): void;
}
export {};
