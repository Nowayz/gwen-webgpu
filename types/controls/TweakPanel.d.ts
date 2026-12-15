import { Event } from '../core/Event.js';
import { Base } from './Base.js';
import { Label } from './Label.js';
import { ScrollControl } from './ScrollControl.js';
/**
 * Edits one property of an object; made by TweakFolder.add(). The methods
 * return the controller, so calls chain: `.name('Exposure').step(0.1).onChange(fn)`.
 */
export declare class Controller {
    #private;
    folder: any;
    object: any;
    property: any;
    kind: any;
    _name: string;
    _listen: boolean;
    _onChange: any[];
    _onFinishChange: any[];
    _initial: any;
    _min: number;
    _max: number;
    _step: number;
    _disabled: boolean;
    row: Base;
    _label: Label;
    editor: Base;
    constructor(folder: any, object: any, property: any, kind: any);
    /** Changes the label. */
    name(text: any): this;
    /** Called with the new value on every change. */
    onChange(fn: any): this;
    /** Called when a change is complete (drag released, Return pressed, focus left). */
    onFinishChange(fn: any): this;
    /** Polls the property every frame and shows changes made elsewhere. */
    listen(b?: boolean): this;
    disable(b?: boolean): this;
    enable(b?: boolean): this;
    show(b?: boolean): this;
    hide(): this;
    min(v: any): this;
    max(v: any): this;
    step(v: any): this;
    /** Clamp manually typed input to [min, max] (false lets typed values exceed slider bounds). */
    clampInput(_b?: boolean): this;
    _rangeChanged(): void;
    getValue(): any;
    /** Sets the property (as if edited) and fires the change handlers. */
    setValue(v: any): this;
    /** Writes the property; controllers that keep a format convert here. */
    _write(v: any): void;
    /** @internal A value from the editor. */
    _fromEditor(v: any): void;
    _changed(): void;
    _finish(): void;
    /** Shows the property's current value. */
    updateDisplay(): this;
    /** @internal Sizes the editors to `width`, the space beside the label. */
    _layout(_width: any): void;
    /** Puts the initial value back. */
    reset(): this;
    /** A copy of the value fit for saving. */
    save(): any;
    load(v: any): this;
    destroy(): void;
}
declare class FolderHeader extends Base {
    _folder: any;
    _depressed: boolean;
    _label: Label;
    constructor(folder: any, title: any);
    render(skin: any): void;
    onMouseMoved(): void;
    onCaptureLost(): void;
    onMouseClickLeft(x: any, y: any, down: any): void;
    onKeySpace(down: any): boolean;
    onKeyReturn(down: any): boolean;
    onKeyLeft(down: any): boolean;
    onKeyRight(down: any): boolean;
}
/**
 * A titled, collapsible group of controllers. TweakPanel is the root folder.
 */
export declare class TweakFolder extends Base {
    #private;
    _root: any;
    _title: any;
    _open: boolean;
    /** @type {Controller[]} */
    _controllers: Controller[];
    /** @type {TweakFolder[]} */
    _folders: TweakFolder[];
    _header: FolderHeader;
    _content: Base;
    constructor(parent: any, title: any, root?: any);
    get title(): any;
    get isOpen(): boolean;
    get controllers(): Controller[];
    get folders(): TweakFolder[];
    open(b?: boolean): this;
    close(): this;
    toggle(): this;
    /**
     * Adds a controller for `object[property]`, chosen by the value's type:
     *  - number → a number field; with `min` and `max` also a slider
     *  - boolean → a check box
     *  - string → a text field (a colour field if it looks like "#rrggbb")
     *  - function → a button
     *  - { x, y, z } object or short number array → a vector editor
     * Pass an array or an object as the third argument for a drop-down of options.
     */
    add(object: any, property: any, a: any, b: any, c: any): any;
    /**
     * Adds a colour editor. The value may be '#rrggbb[aa]', 0xrrggbb, a three.js
     * Color, { r, g, b[, a] } or [r, g, b[, a]] (components 0..1, or 0..255 with rgbScale 255).
     */
    addColor(object: any, property: any, rgbScale?: number, { alpha }?: {
        alpha?: any;
    }): any;
    /**
     * Adds a vector editor for { x, y[, z[, w]] } or an array of numbers.
     * @param {object} object
     * @param {string|number} property
     * @param {{ min?: number, max?: number, step?: number }} [range]
     */
    addVector(object: object, property: string | number, { min, max, step }?: {
        min?: number;
        max?: number;
        step?: number;
    }): any;
    /** Adds a live graph of `getter()`, sampled every frame. */
    addPlot(label: any, getter: any, options?: {}): any;
    /** Adds a nested folder. */
    addFolder(title: any): TweakFolder;
    /** Every controller in this folder and the folders inside it. */
    controllersRecursive(): any;
    /** Values of all controllers, by property name, with nested folders by title (lil-gui's format). */
    save(): {
        controllers: {};
        folders: {};
    };
    /** Restores values saved by save(). */
    load(state: any): this;
    /** Puts every value back to what it was when its controller was added. */
    reset(): this;
    /** @internal Folder heights follow their contents. */
    _resize(): void;
    layout(skin: any): void;
    postLayout(skin: any): void;
}
/**
 * A panel of controls bound to object properties, in the spirit of dat.gui /
 * lil-gui, for tuning parameters while an application runs.
 *
 *     const panel = new TweakPanel(canvas, { title: 'Lighting' });
 *     panel.add(params, 'exposure', 0, 4);          // slider
 *     panel.add(params, 'shadows');                 // check box
 *     panel.add(params, 'mode', ['ddgi', 'rc']);    // drop-down
 *     panel.addColor(params, 'sky');                // colour with alpha if the value has it
 *     panel.add(light, 'position');                 // vector
 *     panel.addPlot('GPU ms', () => timer.ms);      // live graph
 *     const f = panel.addFolder('Probes'); f.add(params, 'spacing', 0.1, 5).listen();
 *
 * Events: onChange (any value, while editing) and onFinishChange, both with
 * `{ controller, object, property, value }`.
 */
export declare class TweakPanel extends Base {
    /** Share of the width given to labels. */
    labelRatio: number;
    /** The panel grows with its contents up to this height (and its parent's). */
    maxHeight: number;
    /** Clamp manually typed numeric input to the slider's [min, max]. */
    clampInput: boolean;
    onChange: Event;
    onFinishChange: Event;
    _scroll: ScrollControl;
    root: TweakFolder;
    /** @type {Set<Controller>} */
    _listening: Set<Controller>;
    _poll: any;
    /**
     * @param {Base} parent
     * @param {{ title?: string, width?: number, labelRatio?: number, maxHeight?: number, clampInput?: boolean }} [options]
     */
    constructor(parent: Base, { title, width, labelRatio, maxHeight, clampInput }?: {
        title?: string;
        width?: number;
        labelRatio?: number;
        maxHeight?: number;
        clampInput?: boolean;
    });
    /** @internal Registers/unregisters a listening controller and starts polling lazily. */
    _setListening(controller: any, active: any): void;
    get title(): any;
    /** See TweakFolder.add(). */
    add(object: any, property: any, a: any, b: any, c: any): any;
    addColor(object: any, property: any, rgbScale?: number, options?: {}): any;
    addVector(object: any, property: any, range?: {}): any;
    addPlot(label: any, getter: any, options?: {}): any;
    addFolder(title: any): TweakFolder;
    open(b?: boolean): this;
    close(): this;
    save(): {
        controllers: {};
        folders: {};
    };
    load(state: any): this;
    reset(): this;
    get controllers(): any;
    /** @internal */
    _emit(type: any, controller: any, value: any): void;
    render(skin: any): void;
    layout(skin: any): void;
    postLayout(_skin: any): void;
}
export {};
