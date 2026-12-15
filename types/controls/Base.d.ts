import { Margin, Point, Rect, acceleratorKey } from '../core/types.js';
import { Event, Listener } from '../core/Event.js';
import { ControlList } from '../core/ControlList.js';
export { acceleratorKey };
/**
 * The root of the control hierarchy (Gwen::Controls::Base).
 *
 * A control has a rectangle relative to its parent, optional docking, a list
 * of children drawn back to front, and virtual hooks for layout, rendering and
 * input. State is exposed as properties (`x`, `width`, `dock`, `hidden`,
 * `margin`, …); behaviour as methods.
 *
 * Two parents exist, as in GWEN: `parent` is the logical owner, while the
 * control may physically live in that owner's inner panel (`_actualParent`).
 *
 * Change tracking: every control carries a paint stamp. redraw() stamps the
 * control, its whole subtree and its ancestors, so that an unstamped subtree
 * is known to look exactly as it did last frame and the renderer can replay
 * it instead of drawing it again.
 */
export declare class Base extends Listener {
    #private;
    _parent: any;
    _actualParent: any;
    _canvas: any;
    _innerPanel: any;
    _skin: any;
    /** Direct children, back to front. Treat as read-only. @type {any[]} */
    children: any[];
    name: string;
    _x: number;
    _y: number;
    _w: number;
    _h: number;
    _ix: number;
    _iy: number;
    _iw: number;
    _ih: number;
    _renderBounds: Rect;
    _innerBoundsObj: Rect;
    _padding: Readonly<Margin>;
    _margin: Readonly<Margin>;
    /** @type {number} */
    _dock: number;
    /** Number of direct children with `_dock !== Pos.None`. */
    _dockedCount: number;
    /** Single dirty child when exactly one needs layout, or `MANY` when several do. */
    _dirtyChild: any;
    _hidden: boolean;
    _disabled: boolean;
    _drawBackground: boolean;
    _tabable: boolean;
    _tabIndex: number;
    _opacity: number;
    _toolTip: any;
    _needsLayout: boolean;
    /** Something below this control needs layout (or this one a visit): see recurseLayout(). */
    _layoutBelow: boolean;
    _paintStamp: number;
    /** Stamp of the last redraw(): renderings of anything below made before it are void. */
    _forceStamp: number;
    _cacheToTexture: boolean;
    _dragPackage: any;
    _accelerators: any;
    _disposed: boolean;
    /** Renderer-private replay record. */
    _replay: any;
    /** Keep the control inside its parent when moved with moveTo(). */
    restrictToParent: boolean;
    mouseInputEnabled: boolean;
    keyboardInputEnabled: boolean;
    /** One of CursorType, shown while the pointer is over the control. @type {number} */
    cursor: number;
    /** Counted by childrenSize() / sizeToChildren(). */
    includeInSize: boolean;
    /** Take the space left over in the row. */
    flowStretch: boolean;
    /** Width needed before stretching; unset, that is 0 when stretching and the control's width otherwise. @type {number|undefined} */
    flowBasis: number | undefined;
    /** Never start a new row between this control and the next. */
    flowKeepWithNext: boolean;
    /** A row to itself, as wide as the flow. */
    flowFullRow: boolean;
    _userData: Map<any, any>;
    _onHoverEnter: Event;
    _onHoverLeave: Event;
    /** Installed by Label.js; builds the label used for text tooltips. */
    static createToolTipLabel: any;
    /**
     * @param {Base|null} parent
     * @param {string} [name]
     */
    constructor(parent?: Base | null, name?: string);
    /** Free-form storage for application data. @returns {Map<any, any>} */
    get userData(): Map<any, any>;
    set userData(map: Map<any, any>);
    /** Fired when the pointer comes over the control. @returns {Event} */
    get onHoverEnter(): Event;
    set onHoverEnter(event: Event);
    /** Fired when the pointer leaves the control. @returns {Event} */
    get onHoverLeave(): Event;
    set onHoverLeave(event: Event);
    /** Applies several properties at once: `new Button(p).set({ text: 'OK', dock: Pos.Top })`. */
    set(props: any): this;
    get typeName(): string;
    get disposed(): boolean;
    /** Destroys the control and its children immediately. Prefer delayedDelete() from event handlers. */
    dispose(): void;
    /** Destroys the control at the start of the next frame. */
    delayedDelete(): void;
    /** Hook for releasing resources (textures, …). */
    onDispose(): void;
    get parent(): any;
    set parent(p: any);
    setParent(parent: any): void;
    /** The canvas this control lives on, or null. */
    get canvas(): any;
    /** The panel that receives children added to this control, if it has one. */
    get innerPanel(): any;
    /** The children a user of this control added (those of the inner panel, when there is one). */
    getChildren(): any;
    get numChildren(): number;
    getChild(i: any): any;
    isChild(child: any): boolean;
    /** True if `control` is this control or lies anywhere below it. */
    contains(control: any): boolean;
    /** @protected */
    protected _addChild(child: any): any;
    /** @protected */
    protected _removeChild(child: any): void;
    onChildAdded(_child: any): void;
    onChildRemoved(_child: any): void;
    /** Detaches every child without destroying it. */
    removeAllChildren(): void;
    /** Destroys every child. */
    disposeChildren(): void;
    findChildByName(name: any, recursive?: boolean): any;
    /** @returns {ControlList} */
    getNamedChildren(name: any, deep?: boolean, list?: ControlList): ControlList;
    /** Visits this control and every descendant depth first; return false from `fn` to skip a subtree. */
    walk(fn: any): void;
    sendToBack(): void;
    bringToFront(): void;
    /** Moves this control next to `sibling` in the z-order (after it when `behind`). */
    bringNextToControl(sibling: any, behind: any): void;
    /** True if this is the front-most of its siblings. */
    get isOnTop(): boolean;
    get x(): number;
    set x(v: number);
    get y(): number;
    set y(v: number);
    get width(): number;
    set width(v: number);
    get height(): number;
    set height(v: number);
    /** Right / bottom edge including the margin. */
    get right(): number;
    get bottom(): number;
    get bounds(): Rect;
    set bounds(r: Rect);
    /** Bounds in this control's own space: (0, 0, width, height). Do not modify. */
    get renderBounds(): Rect;
    /** The area left for Fill-docked children after padding and docked siblings. Do not modify. */
    get innerBounds(): Rect;
    get pos(): Point;
    get size(): Point;
    get minimumSize(): Point;
    get maximumSize(): Point;
    setPos(x: any, y: any): boolean;
    setSize(w: any, h?: number): boolean;
    /** @returns {boolean} true if anything changed */
    setBounds(x: any, y: any, w: any, h: any): boolean;
    moveBy(dx: any, dy: any): void;
    moveTo(x: any, y: any): void;
    onBoundsChanged(_oldX: any, _oldY: any, oldW: any, oldH: any): void;
    onChildBoundsChanged(_child: any): void;
    onScaleChanged(): void;
    /** @returns {Readonly<Margin>} */
    get margin(): Readonly<Margin>;
    /** @param {import('../core/types.js').MarginLike} value */
    set margin(value: import('../core/types.js').MarginLike);
    /** @returns {Readonly<Margin>} */
    get padding(): Readonly<Margin>;
    /** @param {import('../core/types.js').MarginLike} value */
    set padding(value: import('../core/types.js').MarginLike);
    /** One of Pos.None, Left, Right, Top, Bottom, Fill. */
    get dock(): number;
    /** @param {number} value */
    set dock(value: number);
    /** Aligns this control inside its parent's inner bounds according to `Pos` flags. */
    position(pos: any, xPadding?: number, yPadding?: number): void;
    /** Converts a point in this control's space to canvas space. */
    localPosToCanvas(x?: number, y?: number): Point;
    /** Converts a canvas-space point to this control's space. */
    canvasPosToLocal(x: any, y: any): Point;
    /** The front-most control containing the point (given in this control's space). */
    getControlAt(x: any, y: any, onlyIfMouseEnabled?: boolean): any;
    /** Size needed to enclose the visible children. */
    childrenSize(): Point;
    sizeToChildren(width?: boolean, height?: boolean): boolean;
    /** Scrolls every scrolling ancestor so that this control is visible. */
    scrollIntoView(): void;
    get needsLayout(): boolean;
    /**
     * @protected Something that affects layout changed: the canvas must lay out again.
     * Nothing is laid out or drawn of a hidden control (or of anything inside one), so
     * its changes wait until it shows: a graph that is fed every frame in a hidden tab
     * costs no frames.
     */
    protected _touch(): void;
    /** Asks for layout() to run again on this control. */
    invalidate(): void;
    invalidateParent(): void;
    invalidateChildren(recursive?: boolean): void;
    /** Called when the control was invalidated, before its children are docked. */
    layout(_skin: any): void;
    /** Called on every layout pass, after the children were docked and laid out. */
    postLayout(_skin: any): void;
    /**
     * One layout pass over this control and what is in it.
     *
     * Only what has reason to change is visited: a control that was invalidated, one with
     * something invalidated inside it, and the children of a control whose own layout() ran
     * (`forced`). The rest, which is nearly everything in a large interface where one label
     * changed, is left exactly as it is: its layout depends on its own size and contents,
     * and a control that reads anything else in layout must be invalidated when that changes.
     * @param {import('../skin/Skin.js').Skin} skin
     * @param {boolean} [forced] the parent's layout() ran in this pass
     */
    recurseLayout(skin: import('../skin/Skin.js').Skin, forced?: boolean): void;
    /** Children are clipped to the control's bounds unless this returns false. */
    get shouldClip(): boolean;
    /**
     * Called before render() whenever the control is drawn. A control whose
     * subtree is replayed from the cache is not drawn, so think() does not run
     * for it; use an Animation for work that must happen every frame.
     */
    think(): void;
    render(_skin: any): void;
    /** Drawn before the control and outside its clip rectangle (shadows). */
    renderUnder(_skin: any): void;
    /** Drawn after the children, outside the clip rectangle. */
    renderOver(_skin: any): void;
    renderFocus(skin: any): void;
    doRender(skin: any): void;
    renderRecursive(skin: any, r?: any): void;
    /**
     * How far inside the control's edges its children are clipped: the width of
     * a frame that render() draws, which the contents must not cover.
     */
    get childClipInset(): number;
    /** @protected */
    protected _renderChildren(skin: any): void;
    /**
     * Requests a repaint of this control and everything in it. The cost does not depend on
     * how much is in it: the control records the request, and what is inside finds it there
     * when it is next drawn (State.forced).
     */
    redraw(): void;
    /** @protected Marks this control (not its children) and its ancestors as changed. */
    protected _markDirty(): void;
    updateColours(): void;
    /** Render this control and its children into a texture that is re-used until redraw(). */
    get cacheToTexture(): boolean;
    set cacheToTexture(v: boolean);
    /** 0 (invisible) to 1 (opaque); multiplies with the opacity of the parents. */
    get opacity(): number;
    set opacity(v: number);
    /** Shows the control and fades it in. */
    fadeIn(seconds?: number, delay?: number): void;
    /** Fades the control out, then hides it (or deletes it). */
    fadeOut(seconds?: number, { remove, delay }?: {
        delay?: number;
        remove?: boolean;
    }): void;
    get hidden(): boolean;
    set hidden(v: boolean);
    setHidden(hidden: any): void;
    hide(): void;
    show(): void;
    /** False if this control or any ancestor is hidden. */
    get visible(): boolean;
    /**
     * A disabled control takes no input, and neither does anything inside it: clicks are
     * swallowed, it cannot have the keyboard and its shortcuts do not fire. Reading the
     * property tells whether the control or any of its ancestors is disabled.
     */
    get disabled(): boolean;
    set disabled(v: boolean);
    get tabable(): boolean;
    set tabable(v: boolean);
    /**
     * Position in the Tab order. As in HTML: controls with a positive index come
     * first, in ascending order; the rest (0, the default) follow in layout order.
     */
    get tabIndex(): number;
    set tabIndex(i: number);
    get shouldDrawBackground(): boolean;
    set shouldDrawBackground(v: boolean);
    /** The skin in effect for this control (its own or the nearest ancestor's). */
    get skin(): any;
    set skin(skin: any);
    setSkin(skin: any, doChildren?: boolean): void;
    onSkinChanged(_skin: any): void;
    onMouseMoved(_x: any, _y: any, _deltaX: any, _deltaY: any): void;
    /**
     * @param delta vertical wheel movement, positive away from the user (120 per notch)
     * @param deltaX horizontal movement, positive towards the left (like `delta`, towards the start)
     */
    onMouseWheeled(delta: any, deltaX?: number): any;
    onMouseClickLeft(_x: any, _y: any, _down: any): void;
    onMouseClickRight(_x: any, _y: any, _down: any): void;
    onMouseDoubleClickLeft(x: any, y: any): void;
    onMouseDoubleClickRight(x: any, y: any): void;
    /**
     * Called when this control held the mouse capture and lost it without a
     * button release, e.g. when a touch turned into a scroll gesture.
     */
    onCaptureLost(): void;
    /** True for controls that are dragged by touch (sliders, splitters, …) rather than scrolled. */
    get capturesTouchDrag(): boolean;
    onMouseEnter(): void;
    onMouseLeave(): void;
    get isHovered(): boolean;
    /** True if the canvas-space point lies inside this control's rectangle. */
    containsCanvasPoint(x: any, y: any): boolean;
    /** Hover is only shown while no other control has captured the mouse. */
    get shouldDrawHover(): boolean;
    /** Called when the control is clicked; bubbles so that windows can come to the front. */
    touch(): void;
    onChildTouched(_child: any): void;
    updateCursor(): void;
    get toolTip(): any;
    set toolTip(v: any);
    /**
     * A tooltip shows while the pointer rests on the control or on anything inside it. The
     * control need not take mouse input: a plain label can have one.
     * @param {string|Base|null} tip text, or a control to show as the tooltip
     */
    setToolTip(tip: string | Base | null): void;
    get isMenuComponent(): any;
    closeMenus(): void;
    get hasFocus(): boolean;
    /** True if the keyboard focus is this control or one of its descendants. */
    get containsFocus(): boolean;
    focus(): void;
    blur(): void;
    onKeyboardFocus(): void;
    onLostKeyboardFocus(): void;
    get needsInputChars(): boolean;
    onChar(_char: any): boolean;
    /** Dispatches to the onKey* handler; unhandled keys bubble to the parent. */
    onKeyPress(key: any, press?: boolean): any;
    onKeyRelease(key: any): any;
    /**
     * Whether holding `key` down repeats it. Keys that act (Space, Return, Escape) work once
     * per press, so that holding one does not press a button or flip a folder many times a
     * second; a text editor overrides this to let Return repeat.
     */
    keyRepeats(key: any): boolean;
    onKeyTab(down: any): boolean;
    onKeySpace(_down: any): boolean;
    onKeyReturn(_down: any): boolean;
    onKeyBackspace(_down: any): boolean;
    onKeyDelete(_down: any): boolean;
    onKeyRight(_down: any): boolean;
    onKeyLeft(_down: any): boolean;
    onKeyHome(_down: any): boolean;
    onKeyEnd(_down: any): boolean;
    onKeyUp(_down: any): boolean;
    onKeyDown(_down: any): boolean;
    onKeyEscape(_down: any): boolean;
    onKeyPageUp(_down: any): boolean;
    onKeyPageDown(_down: any): boolean;
    onPaste(_from: any): void;
    onCopy(_from: any): void;
    onCut(_from: any): void;
    onSelectAll(_from: any): void;
    /** Default action of an accelerator registered without a handler. */
    acceleratePressed(): void;
    /** When true, this control's accelerators only fire while it has keyboard focus. */
    get accelOnlyFocus(): boolean;
    /**
     * Registers a keyboard shortcut such as "Ctrl + S", "Alt + F" or "F5".
     * @param {string} accelerator
     * @param {(control: Base) => void} [fn] defaults to acceleratePressed()
     * @param {object} [owner] `this` for the call
     */
    addAccelerator(accelerator: string, fn?: (control: Base) => void, owner?: object): void;
    removeAccelerator(accelerator: any): void;
    handleAccelerator(accelerator: any): boolean;
    /** Makes the control draggable (or not) and names what it carries. */
    dragSetPackage(draggable: any, name?: string, userData?: any): void;
    get dragDraggable(): boolean;
    dragGetPackage(_x: any, _y: any): any;
    dragShouldStart(): boolean;
    dragStart(pkg: any, x: any, y: any): void;
    dragEnd(_success: any, _x: any, _y: any): void;
    dropCanAccept(_pkg: any): boolean;
    dropHoverEnter(_pkg: any, _x: any, _y: any): void;
    dropHoverLeave(_pkg: any): void;
    dropHover(_pkg: any, _x: any, _y: any): void;
    dropHandle(_pkg: any, _x: any, _y: any): boolean;
    animWidthIn(length: any, delay?: number, ease?: number): void;
    animHeightIn(length: any, delay?: number, ease?: number): void;
    animWidthOut(length: any, hide?: boolean, delay?: number, ease?: number): void;
    animHeightOut(length: any, hide?: boolean, delay?: number, ease?: number): void;
    /**
     * The control's value, in whatever type suits it (text, number, boolean, Date…).
     * @returns {any}
     */
    get value(): any;
    /** @param {any} _v */
    set value(_v: any);
    getChildValue(name: any): any;
    doAction(): void;
    setAction(_fn: any, _owner: any, _data: any): void;
    /** Hook for the declarative builder: adopt a child described by `spec` (see util/Builder.js). */
    addBuiltChild(child: any, _spec: any): void;
}
