import { Event } from '../core/Event.js';
import { Base } from './Base.js';
import { Dragger } from './Dragger.js';
/** The knob of a slider. */
export declare class SliderBar extends Dragger {
    horizontal: boolean;
    target: this;
    constructor(parent: any, name: any);
    get shouldClip(): boolean;
    render(skin: any): void;
}
/** A value picked by dragging a knob along a track (Gwen::Controls::Slider). */
export declare class Slider extends Base {
    #private;
    _horizontal: boolean;
    _fraction: number;
    _min: number;
    _max: number;
    /** Snap the value to `notchCount` equal steps. */
    clampToNotches: boolean;
    notchCount: number;
    onValueChanged: Event;
    _bar: SliderBar;
    constructor(parent: any, name: any, horizontal?: boolean);
    get min(): number;
    get max(): number;
    setRange(min: any, max: any): void;
    /** Position of the value between min (0) and max (1). */
    get fraction(): number;
    /** The current value, between min and max. */
    get value(): number;
    set value(v: number);
    /** Sets the value, optionally firing `onValueChanged`. */
    setValue(v: any, fire?: boolean): void;
    /** @protected Fraction (0..1) implied by where the knob currently is. */
    protected calculateValue(): number;
    /** @protected */
    protected updateBarFromValue(): void;
    layout(_skin: any): void;
    onMouseClickLeft(x: any, y: any, down: any): void;
    onKeyRight(down: any): boolean;
    onKeyUp(down: any): boolean;
    onKeyLeft(down: any): boolean;
    onKeyDown(down: any): boolean;
    onKeyPageUp(down: any): boolean;
    onKeyPageDown(down: any): boolean;
    onKeyHome(down: any): boolean;
    onKeyEnd(down: any): boolean;
    render(skin: any): void;
    renderFocus(skin: any): void;
    onBoundsChanged(ox: any, oy: any, ow: any, oh: any): void;
}
export declare class HorizontalSlider extends Slider {
    constructor(parent: any, name: any);
}
export declare class VerticalSlider extends Slider {
    constructor(parent: any, name: any);
}
