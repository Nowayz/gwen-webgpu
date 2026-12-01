import { Color } from '../core/types.js';
import { Event } from '../core/Event.js';
import { Base } from './Base.js';
import { GroupBox } from './Misc.js';
/** The saturation/value square of an HSV picker (Gwen::Controls::ColorLerpBox). */
export declare class ColorLerpBox extends Base {
    _hue: number;
    _cursorX: number;
    _cursorY: number;
    _depressed: boolean;
    onSelectionChanged: Event;
    constructor(parent: any, name: any);
    getColorAtPos(x: any, y: any): Color;
    get selectedColor(): Color;
    /** @param onlyHue keep the cursor where it is and only change the hue */
    setColor(color: any, onlyHue?: boolean): void;
    onMouseMoved(x: any, y: any): void;
    get capturesTouchDrag(): boolean;
    onCaptureLost(): void;
    onMouseClickLeft(x: any, y: any, down: any): void;
    render(skin: any): void;
}
/** The vertical hue strip of an HSV picker (Gwen::Controls::ColorSlider). */
export declare class ColorSlider extends Base {
    _selectedDist: number;
    _depressed: boolean;
    onSelectionChanged: Event;
    constructor(parent: any, name: any);
    getColorAtHeight(y: any): Color;
    get selectedColor(): Color;
    setColor(color: any): void;
    onMouseMoved(x: any, y: any): void;
    get capturesTouchDrag(): boolean;
    onCaptureLost(): void;
    onMouseClickLeft(x: any, y: any, down: any): void;
    render(skin: any): void;
}
/** A swatch showing one colour over a checker pattern (Gwen::ControlsInternal::ColorDisplay). */
export declare class ColorDisplay extends Base {
    _color: Color;
    drawCheckers: boolean;
    constructor(parent: any, name: any);
    get color(): Color;
    set color(c: Color);
    render(skin: any): void;
}
/** Four sliders for red, green, blue and alpha (Gwen::Controls::ColorPicker). */
export declare class ColorPicker extends Base {
    #private;
    _color: Color;
    _channels: {};
    _syncing: boolean;
    onColorChanged: Event;
    _resultGroup: GroupBox;
    _result: ColorDisplay;
    constructor(parent: any, name: any);
    get color(): Color;
    set color(c: Color);
    /** Shows or hides the alpha channel controls. */
    set alphaVisible(visible: any);
    layout(skin: any): void;
}
/** Hue strip, saturation/value square and RGB fields (Gwen::Controls::HSVColorPicker). */
export declare class HSVColorPicker extends Base {
    #private;
    onColorChanged: Event;
    _lerpBox: ColorLerpBox;
    _slider: ColorSlider;
    _after: ColorDisplay;
    _before: ColorDisplay;
    _boxes: {};
    constructor(parent: any, name: any);
    get color(): Color;
    set color(c: Color);
    /** The colour the picker was last reset to. */
    get defaultColor(): Color;
    /** @param reset also make this the "before" colour */
    setColor(color: any, onlyHue?: boolean, reset?: boolean): void;
}
