import { Color } from '../core/types.js';
import { Event } from '../core/Event.js';
import { Base } from './Base.js';
import { Label } from './Label.js';
import { Button } from './Button.js';
import { CheckBox } from './CheckBox.js';
import { ComboBox } from './ComboBox.js';
import { TextBox } from './TextBox.js';
import { SplitterBar } from './Dragger.js';
import { TreeControl } from './Tree.js';
/**
 * The editor in the value column of a property row (Gwen::Controls::Property::Base).
 * Values travel as strings, as in GWEN.
 */
export declare class PropertyBase extends Base {
    onChange: Event;
    constructor(parent: any, name: any);
    get propertyValue(): string;
    setPropertyValue(_value: any, _fireChangeEvents?: boolean): void;
    get isEditing(): boolean;
    /** @protected */
    protected doChanged(): void;
}
export declare class PropertyText extends PropertyBase {
    _textBox: TextBox;
    constructor(parent: any, name: any);
    get textBox(): TextBox;
    get propertyValue(): string;
    setPropertyValue(value: any, fireChangeEvents?: boolean): void;
    get isEditing(): boolean;
    get isHovered(): boolean;
}
export declare class PropertyCheckbox extends PropertyBase {
    _checkbox: CheckBox;
    constructor(parent: any, name: any);
    get propertyValue(): "0" | "1";
    setPropertyValue(value: any, _fireChangeEvents?: boolean): void;
    get isEditing(): boolean;
    get isHovered(): boolean;
}
/** A drop-down; the property value is the *name* of the selected item. */
export declare class PropertyComboBox extends PropertyBase {
    _comboBox: ComboBox;
    constructor(parent: any, name: any);
    get comboBox(): ComboBox;
    get propertyValue(): any;
    setPropertyValue(value: any, fireChangeEvents?: boolean): void;
    get isEditing(): boolean;
    get isHovered(): boolean;
}
declare class ColourButton extends Button {
    color: Color;
    _menu: any;
    constructor(parent: any);
    get isMenuComponent(): any;
    render(skin: any): void;
}
/** An "r g b" text value with a swatch that opens a colour picker. */
export declare class PropertyColorSelector extends PropertyText {
    #private;
    _button: ColourButton;
    constructor(parent: any, name: any);
    setPropertyValue(value: any, fireChangeEvents?: boolean): void;
    doChanged(): void;
}
declare class PropertyBrowse extends PropertyText {
    dialogName: string;
    constructor(parent: any, name: any);
    /** @protected */
    protected _picked(info: any): void;
    browse(): void;
}
export declare class PropertyFile extends PropertyBrowse {
    fileExtension: string;
    constructor(parent: any, name: any);
    setExtension(ext: any): this;
    browse(): void;
}
export declare class PropertyFolder extends PropertyBrowse {
    constructor(parent: any, name: any);
    browse(): void;
}
declare class PropertyRowLabel extends Label {
    _row: any;
    constructor(row: any);
    updateColours(): void;
}
/** One name/value line of a Properties table. */
export declare class PropertyRow extends Base {
    _property: any;
    _lastEditing: boolean;
    _lastHover: boolean;
    /** Fires with `info.string` set to the new value. */
    onChange: Event;
    _label: PropertyRowLabel;
    constructor(parent: any, name: any);
    get label(): PropertyRowLabel;
    get property(): any;
    set property(prop: any);
    get value(): any;
    set value(v: any);
    get isEditing(): boolean;
    get isHovered(): boolean;
    think(): void;
    render(skin: any): void;
    layout(_skin: any): void;
}
/** A two-column table of named, editable values (Gwen::Controls::Properties). */
export declare class Properties extends Base {
    _splitter: SplitterBar;
    constructor(parent: any, name: any);
    /** Width of the name column. */
    get splitWidth(): number;
    set splitWidth(w: number);
    get rows(): any[];
    /**
     * Adds a row.
     * @param {string} text the property's name
     * @param {PropertyBase|string} [propOrValue] an editor, or the initial value for a text editor
     * @param {string} [value] initial value when an editor is given
     * @returns {PropertyRow}
     */
    add(text: string, propOrValue?: PropertyBase | string, value?: string): PropertyRow;
    find(text: any): any;
    clear(): void;
    postLayout(_skin: any): void;
}
/** Property tables grouped under collapsible headings (Gwen::Controls::PropertyTree). */
export declare class PropertyTree extends TreeControl {
    /** Adds a group and returns its Properties table. */
    add(text: any): Properties;
    find(text: any): any;
}
export {};
