import { Base } from './Base.js';
import { HorizontalScrollBar, VerticalScrollBar } from './ScrollBar.js';
/**
 * A viewport onto an inner panel larger than itself, with scroll bars that
 * appear as needed (Gwen::Controls::ScrollControl). Children added to the
 * control land in the inner panel.
 */
export declare class ScrollControl extends Base {
    #private;
    _canScrollH: boolean;
    _canScrollV: boolean;
    _frame: number;
    /**
     * Where the content is scrolled to, in pixels, per axis. The bars store a fraction of
     * the range; anchoring the position in pixels keeps the content still when that range
     * changes (rows added, a node expanded, the control resized).
     */
    _anchorX: {
        amount: number;
        range: number;
        px: number;
        end: boolean;
    };
    _anchorY: {
        amount: number;
        range: number;
        px: number;
        end: boolean;
    };
    /** Hide scroll bars when the content fits (otherwise they are shown disabled). */
    autoHideBars: boolean;
    /**
     * Give the undocked content the width of the view, for content that wraps to the width
     * it is given (text, a LayoutFlow) and scrolls up and down only. Use with setScroll(false, true).
     */
    fitWidth: boolean;
    /**
     * Stay at the bottom as the content grows, for as long as the bottom is where the user
     * left it: a log that shows its newest lines until someone scrolls up to read, and
     * again once they scroll back down.
     */
    followEnd: boolean;
    _stale: boolean;
    _rangeX: number;
    _rangeY: number;
    _extentW: number;
    _extentH: number;
    _extentValid: boolean;
    _cachedExtentW: number;
    _cachedExtentH: number;
    _vbar: VerticalScrollBar;
    _hbar: HorizontalScrollBar;
    _innerPanel: Base;
    /**
     * The largest the inner panel is made, in pixels per axis. Content larger than this (a
     * list of millions of rows) is scrolled by position rather than by moving the panel.
     */
    static MAX_EXTENT: number;
    constructor(parent: any, name: any);
    /**
     * Width of a border that render() draws around the control. The contents and
     * the scroll bars stay inside it, and are clipped to it while scrolling.
     */
    get frame(): number;
    set frame(width: number);
    get childClipInset(): number;
    get verticalScrollBar(): VerticalScrollBar;
    get horizontalScrollBar(): HorizontalScrollBar;
    get canScrollH(): boolean;
    get canScrollV(): boolean;
    /** Chooses which directions may scroll. */
    setScroll(horizontal: any, vertical: any): void;
    setInnerSize(w: any, h: any): void;
    onChildBoundsChanged(child: any): void;
    onChildAdded(child: any): void;
    onChildRemoved(child: any): void;
    onBoundsChanged(ox: any, oy: any, ow: any, oh: any): void;
    layout(skin: any): void;
    /** @protected Clips scrolled content to the viewport so it never bleeds behind semi-transparent scroll bars. */
    protected _renderChildren(skin: any): void;
    /**
     * @param delta vertical wheel movement, 120 per notch, positive towards the top
     * @param deltaX horizontal movement (trackpads, tilting wheels, Shift+wheel), positive towards the left
     */
    onMouseWheeled(delta: any, deltaX?: number): any;
    /** How far the content can scroll, in pixels: [x, y]. */
    get scrollRange(): number[];
    /** Size of the visible part of the content: [width, height]. */
    get viewSize(): number[];
    /**
     * Where the inner panel's own origin lies in the content: [x, y]. Zero unless the content
     * is larger than the inner panel can be (MAX_EXTENT): then the panel is a window that
     * travels over the content, and what is placed in it goes at its content position less this.
     */
    get contentOrigin(): number[];
    /** Horizontal scroll position in pixels. */
    get scrollX(): number;
    set scrollX(px: number);
    /** Vertical scroll position in pixels. */
    get scrollY(): number;
    set scrollY(px: number);
    /** True when scrolling by (dx, dy) along the gesture's main axis would move the content. */
    canScrollBy(dx: any, dy: any): boolean;
    /** Scrolls by a number of pixels; returns true if the content moved. */
    scrollBy(dx: any, dy: any): boolean;
    /** Scrolls the least distance that brings `control` (a descendant) into view. */
    ensureVisible(control: any): void;
    /** True when every child is docked, in which case the inner panel simply fills the control. */
    get contentsAreDocked(): boolean;
    /**
     * Size of the scrolled content, [width, height]: by default the extent of the visible
     * children. Override it when the size is known without measuring them.
     *
     * A docked child counts only in the direction it does not stretch in. Its size in the
     * other one is that of the inner panel, and a panel measured by what follows it would
     * never get smaller again.
     */
    contentExtent(): number[];
    updateScrollBars(): void;
    scrollToTop(): void;
    /** Shows the end of the content, and keeps showing it while the content grows, until the user scrolls. */
    scrollToBottom(): void;
    scrollToLeft(): void;
    scrollToRight(): void;
    /** Destroys the scrolled content. */
    clear(): void;
}
