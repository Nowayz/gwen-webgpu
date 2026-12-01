import { Color } from '../core/types.js';
import { Base } from './Base.js';
/**
 * The root control. It owns the skin, receives raw input from the host and
 * drives layout and rendering (Gwen::Controls::Canvas).
 *
 * Per frame a host calls `doThink()` and then, if `needsRedraw` is set,
 * `renderCanvas()`. Both are cheap when nothing happened: layout only runs
 * after something on *this* canvas asked for it, an unchanged canvas need not
 * be redrawn, and an unchanged subtree is replayed rather than drawn again.
 */
export declare class Canvas extends Base {
    #private;
    _canvas: this;
    _needsRedraw: boolean;
    _layoutWanted: boolean;
    _inLayout: boolean;
    _scale: number;
    _deleteSet: Set<any>;
    /** Tabable controls in layout order; rebuilt by every layout pass. */
    _tabList: any[];
    _menuReturnFocus: any;
    backgroundColor: Color;
    drawBackground: boolean;
    /** Layout passes run by the last doThink(), for diagnostics. */
    layoutPasses: number;
    /**
     * Functions `(skin, renderer, canvas) => void` drawn above everything else,
     * after tooltips (debug overlays, the inspector's highlight, …).
     */
    overlays: any[];
    /** @param {import('../skin/Skin.js').Skin} skin */
    constructor(skin: import('../skin/Skin.js').Skin);
    dispose(): void;
    get needsRedraw(): boolean;
    /** Requests a new frame. Use redrawAll() to also discard every cached subtree. */
    redraw(): void;
    redrawAll(): void;
    setSkin(skin: any, doChildren?: boolean): void;
    get scale(): number;
    set scale(f: number);
    onBoundsChanged(ox: any, oy: any, ow: any, oh: any): void;
    /** Advances animations, deferred deletes, layout and key repeat. Call once per frame. */
    doThink(): void;
    /** Runs layout passes until the tree is stable (bounded per frame). */
    doLayout(): void;
    /** Draws the whole canvas through the skin's renderer. */
    renderCanvas(): void;
    addDelayedDelete(control: any): void;
    /** @internal */
    _forgetDelayedDelete(control: any): void;
    processDelayedDeletes(): void;
    /** Destroys every child control. */
    releaseChildren(): void;
    /** The backdrop of the front-most modal window, or null: everything outside it is out of reach. */
    get modalControl(): any;
    /** Tabable controls in Tab order: positive tabIndex ascending first, then the rest in layout order. */
    get tabOrder(): any[];
    /** The control Tab would move to. */
    get nextTab(): any;
    /** Moves the keyboard focus to the next (or previous) control in Tab order and scrolls it into view. */
    focusNext(reverse?: boolean): boolean;
    /** Gives the keyboard to the first visible menu strip (Alt or F10). */
    activateMenuBar(): boolean;
    /** @internal Remembers where the keyboard was before a menu took it. */
    _menuTookFocus(): void;
    closeMenus(): void;
    onKeyPress(key: any, press?: boolean): any;
    /** Escape that no control used: close menus, else the front-most closable modal window. */
    onKeyEscape(down: any): boolean;
    inputMouseMoved(x: any, y: any, deltaX?: number, deltaY?: number): boolean;
    /**
     * @param button 0 = left, 1 = right, 2 = middle
     * @param pointerType "mouse", "touch" or "pen"; touch enables scroll gestures and long press
     */
    inputMouseButton(button: any, down: any, pointerType?: string): boolean;
    /**
     * @param key one of `Key`
     * @param repeat the system's key repeat for a key that is still down; only hosts that turned
     *   Input.generateKeyRepeat off pass it
     */
    inputKey(key: any, down: any, repeat?: boolean): any;
    /**
     * @param char a single printable character. While Ctrl or Alt is held it fires the matching
     *   accelerator; otherwise it is typed into the focused control, and where nothing takes it as
     *   text it fires an accelerator registered for the bare key ("F", "Shift + F", "?").
     * @param asText type the character even with modifiers held (AltGr, macOS Option characters)
     */
    inputCharacter(char: any, asText?: boolean): boolean;
    /**
     * Fires the keyboard shortcut `accelerator` ("Ctrl + S", "Alt+F", "F5", …).
     * Hosts call this for key combinations that produce no character.
     */
    inputAccelerator(accelerator: any): boolean;
    /**
     * @param delta vertical wheel movement, positive away from the user (120 per notch)
     * @param deltaX horizontal wheel movement, positive towards the left (like `delta`, towards the start)
     */
    inputMouseWheel(delta: any, deltaX?: number): any;
    /** True when the pointer is over a control (rather than empty canvas) or a control has captured it. */
    get wantsPointer(): boolean;
    /** True when a control on this canvas has the keyboard. */
    get wantsKeyboard(): boolean;
    /** The host is closing. */
    inputQuit(): boolean;
}
