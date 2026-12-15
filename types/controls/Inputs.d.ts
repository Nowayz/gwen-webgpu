import { Event } from '../core/Event.js';
import { Base } from './Base.js';
import { Button } from './Button.js';
import { Menu } from './Menu.js';
import { TextBox } from './TextBox.js';
/**
 * An on/off switch with a label, animated between its states. Space or a
 * click flips it.
 */
export declare class ToggleSwitch extends Button {
    _t: number;
    onChange: Event;
    constructor(parent: any, name: any);
    get checked(): boolean;
    set checked(b: boolean);
    /** Sets the state without the animation or the event. */
    setChecked(b: any): void;
    get value(): boolean;
    set value(b: boolean);
    updateColours(): void;
    layout(skin: any): void;
    render(skin: any): void;
    renderFocus(skin: any): void;
}
/**
 * A number field for real numbers. Drag across it to change the value
 * (Shift for coarse, Ctrl for fine steps), click to type — arithmetic such
 * as "2*pi" or "1/3" is accepted — or use the wheel, the arrow keys or the
 * small buttons.
 */
export declare class SpinBox extends TextBox {
    #private;
    _value: number;
    min: number;
    max: number;
    /** Clamp typed values to [min, max]. Set false to let typed input exceed slider/scrub bounds. */
    clampInput: boolean;
    /** Change per arrow press, wheel notch or button click. */
    step: number;
    /** Change per pixel dragged; null derives it from step. */
    dragStep: any;
    /** Decimals shown; null derives them from step. */
    precision: any;
    _unit: string;
    /** Show up/down buttons. */
    _buttons: Base;
    onChange: Event;
    /** Fires when an edit is complete: Return, focus loss, end of a drag. */
    onFinishChange: Event;
    _scrub: {
        x: any;
        start: number;
        moved: boolean;
        carry: number;
    };
    _shownValid: boolean;
    _shownVal: number;
    _shownPrec: any;
    _shownStep: number;
    _shownUnit: string;
    _spinUp: SpinButton;
    constructor(parent: any, name: any);
    get value(): number;
    set value(v: number);
    /**
     * @param v the new value (clamped to min/max unless `unclamped` is true)
     * @param fire send onChange
     * @param unclamped bypass [min, max] clamping (for manual typed input)
     * @param typed true when originating from manual text entry
     */
    setValue(v: any, fire?: boolean, unclamped?: boolean, typed?: boolean): void;
    /** Text after the number, e.g. "°" or " px". */
    get unit(): string;
    set unit(u: string);
    setRange(min: any, max: any): void;
    /** Adds small up/down buttons on the right. */
    set showButtons(b: boolean);
    get showButtons(): boolean;
    layout(skin: any): void;
    format(v: any): string;
    onKeyUp(down: any): boolean;
    onKeyDown(down: any): boolean;
    onKeyPageUp(down: any): boolean;
    onKeyPageDown(down: any): boolean;
    onKeyReturn(down: any): boolean;
    onKeyEscape(down: any): boolean;
    onLostKeyboardFocus(): void;
    onKeyboardFocus(): void;
    selectAll(): void;
    onMouseWheeled(delta: any, deltaX: any): any;
    get capturesTouchDrag(): boolean;
    onMouseClickLeft(x: any, y: any, down: any): void;
    onMouseDoubleClickLeft(x: any, y: any): void;
    onMouseMoved(x: any, y: any): void;
    onCaptureLost(): void;
}
declare class SpinButton extends Button {
    up: any;
    constructor(parent: any, up: any);
    render(skin: any): void;
}
/**
 * A rotary control. Drag up/down (or sideways) to turn it, use the wheel or
 * arrow keys, double-click to reset to `defaultValue`.
 */
export declare class Knob extends Base {
    #private;
    _value: number;
    min: number;
    max: number;
    /** Values snap to multiples of this (0 for none). */
    step: number;
    /** Value restored by double-click. */
    defaultValue: number;
    /** Pixels of drag for the full range. */
    dragRange: number;
    onChange: Event;
    onFinishChange: Event;
    cursor: 2;
    _drag: {
        x: any;
        y: any;
        start: number;
    };
    constructor(parent: any, name: any);
    get value(): number;
    set value(v: number);
    get fraction(): number;
    setValue(v: any, fire?: boolean): void;
    render(skin: any): void;
    get capturesTouchDrag(): boolean;
    onMouseClickLeft(x: any, y: any, down: any): void;
    onMouseMoved(x: any, y: any): void;
    onCaptureLost(): void;
    onMouseDoubleClickLeft(): void;
    onMouseWheeled(delta: any): boolean;
    onKeyUp(down: any): boolean;
    onKeyRight(down: any): boolean;
    onKeyDown(down: any): boolean;
    onKeyLeft(down: any): boolean;
    onKeyHome(down: any): boolean;
    onKeyEnd(down: any): boolean;
}
declare class SplitArrow extends Button {
    get isMenuComponent(): any;
    render(skin: any): void;
}
/**
 * A button with a drop-down part: the main part runs the default action, the
 * arrow opens a menu of alternatives (Alt+Down does too).
 */
export declare class SplitButton extends Base {
    _main: Button;
    _arrow: SplitArrow;
    _menu: Menu;
    /** Fires when the main part is pressed. */
    onPress: Event;
    constructor(parent: any, name: any);
    get text(): string;
    set text(t: string);
    get button(): Button;
    /** The drop-down menu, created on first use; add items to it. */
    get menu(): Menu;
    get isMenuOpen(): boolean;
    openMenu(fromKeyboard?: boolean): any;
    onDispose(): void;
}
export {};
