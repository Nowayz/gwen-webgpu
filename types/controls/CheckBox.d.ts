import { Event } from '../core/Event.js';
import { Base } from './Base.js';
import { Button, LabelClickable } from './Button.js';
export declare class CheckBox extends Button {
    _checked: boolean;
    onChecked: Event;
    onUnChecked: Event;
    onCheckChanged: Event;
    constructor(parent: any, name: any);
    render(skin: any): void;
    /** Radio buttons cannot be unchecked by pressing them again. */
    get allowUncheck(): boolean;
    press(): void;
    toggle(): void;
    get checked(): boolean;
    set checked(b: boolean);
    get value(): any;
    /** @param {any} v true, 1, "1", "true" or "yes" check the box */
    set value(v: any);
}
/** A check box (or radio button) with a clickable caption docked beside it. */
declare class LabeledToggle extends Base {
    _toggle: any;
    _label: LabelClickable;
    constructor(parent: any, name: any, ToggleClass: any);
    get label(): LabelClickable;
    get text(): string;
    set text(t: string);
    get checked(): any;
    set checked(b: any);
    get value(): any;
    set value(v: any);
}
export declare class CheckBoxWithLabel extends LabeledToggle {
    _keyHeld: boolean;
    constructor(parent: any, name: any);
    get checkbox(): any;
    get onCheckChanged(): any;
    get onChecked(): any;
    get onUnChecked(): any;
    onKeySpace(down: any): boolean;
    onLostKeyboardFocus(): void;
}
export declare class RadioButton extends CheckBox {
    render(skin: any): void;
    get allowUncheck(): boolean;
}
export declare class LabeledRadioButton extends LabeledToggle {
    constructor(parent: any, name: any);
    get radioButton(): any;
    select(): void;
    onKeySpace(down: any): boolean;
    renderFocus(skin: any): void;
}
/** A group of mutually exclusive radio buttons (Gwen::Controls::RadioButtonController). */
export declare class RadioButtonController extends Base {
    #private;
    _selected: LabeledRadioButton;
    onSelectionChange: Event;
    constructor(parent: any, name: any);
    /** The selected LabeledRadioButton, or null. */
    get selected(): LabeledRadioButton;
    get selectedName(): string;
    get selectedLabel(): string;
    /** @returns {LabeledRadioButton} */
    addOption(text: any, optionName?: string): LabeledRadioButton;
}
export {};
