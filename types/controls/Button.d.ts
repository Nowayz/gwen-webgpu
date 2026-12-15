import { Event } from '../core/Event.js';
import { Label } from './Label.js';
import { ImagePanel } from './ImagePanel.js';
/** A push or toggle button (Gwen::Controls::Button). */
export declare class Button extends Label {
    #private;
    _image: ImagePanel;
    _imageGutter: number;
    _centerImage: boolean;
    _depressed: boolean;
    _pressButton: number;
    _keyHeld: boolean;
    _toggleState: boolean;
    /** @type {'left'|'right'|null} @internal */
    _joinSide: 'left' | 'right' | null;
    /** A toggle button flips its toggleState on every press. */
    isToggle: boolean;
    _onPress: Event;
    _onRightPress: Event;
    _onDown: Event;
    _onUp: Event;
    _onDoubleClick: Event;
    _onToggle: Event;
    _onToggleOn: Event;
    _onToggleOff: Event;
    constructor(parent: any, name: any);
    /** @returns {Event} */
    get onPress(): Event;
    set onPress(e: Event);
    /** @returns {Event} */
    get onRightPress(): Event;
    set onRightPress(e: Event);
    /** @returns {Event} */
    get onDown(): Event;
    set onDown(e: Event);
    /** @returns {Event} */
    get onUp(): Event;
    set onUp(e: Event);
    /** @returns {Event} */
    get onDoubleClick(): Event;
    set onDoubleClick(e: Event);
    /** @returns {Event} */
    get onToggle(): Event;
    set onToggle(e: Event);
    /** @returns {Event} */
    get onToggleOn(): Event;
    set onToggleOn(e: Event);
    /** @returns {Event} */
    get onToggleOff(): Event;
    set onToggleOff(e: Event);
    /**
     * Held down with the cursor still on the button. While a button is held it
     * captures the mouse, so "hovered" alone would stay true anywhere; GWEN
     * therefore fired a press even when the cursor was released elsewhere.
     */
    get isArmed(): boolean;
    render(skin: any): void;
    onMouseMoved(_x: any, _y: any, _dx: any, _dy: any): void;
    onMouseClickLeft(_x: any, _y: any, down: any): void;
    onMouseClickRight(_x: any, _y: any, down: any): void;
    onMouseDoubleClickLeft(x: any, y: any): void;
    onKeySpace(down: any): boolean;
    onLostKeyboardFocus(): void;
    /** Activates the button, exactly as a click would. */
    press(): void;
    rightPress(): void;
    acceleratePressed(): void;
    doAction(): void;
    setAction(fn: any, owner: any, data: any): void;
    /** A touch drag that turned into scrolling cancels the press. */
    onCaptureLost(): void;
    get isDepressed(): boolean;
    setDepressed(b: any): void;
    get toggleState(): boolean;
    set toggleState(b: boolean);
    toggle(): void;
    /** Shows an icon left of the text (or centred). Pass an empty value to remove it. */
    setImage(source: any, center?: boolean): void;
    /**
     * The least room kept left of the text while an icon shows. Menus set it to their icon
     * column so that text lines up whether or not an item has an icon, however late the
     * icon finishes loading.
     */
    get imageGutter(): number;
    set imageGutter(px: number);
    setImageAlpha(f: any): void;
    sizeToContents(): void;
    postLayout(skin: any): void;
    updateColours(): void;
}
/** A button that looks like a label (Gwen::Controls::LabelClickable). */
export declare class LabelClickable extends Button {
    cursor: 9;
    constructor(parent: any, name: any);
    render(_skin: any): void;
}
