import { Event } from '../core/Event.js';
import { Base } from './Base.js';
import { Button } from './Button.js';
import { Dragger } from './Dragger.js';
/** Arrow button at either end of a scroll bar; also used for tab strip scrolling. */
export declare class ScrollBarButton extends Button {
    /** One of Pos.Top / Bottom / Left / Right. */
    direction: number;
    constructor(parent: any, name: any);
    render(skin: any): void;
}
/** The draggable thumb of a scroll bar. */
export declare class ScrollBarBar extends Dragger {
    horizontal: boolean;
    target: this;
    constructor(parent: any, name: any);
    render(skin: any): void;
    onMouseMoved(x: any, y: any, dx: any, dy: any): void;
    onMouseClickLeft(x: any, y: any, down: any): void;
    layout(_skin: any): void;
}
/**
 * Scroll bar. `scrolledAmount` runs from 0 to 1; the thumb length reflects how
 * much of the content is visible. One class serves both orientations.
 */
export declare class BaseScrollBar extends Base {
    #private;
    _horizontal: boolean;
    _depressed: boolean;
    _scrolled: number;
    _contentSize: number;
    _viewableSize: number;
    /** Distance, in content pixels, of one arrow click. */
    nudgeDistance: number;
    onBarMoved: Event;
    _buttons: ScrollBarButton[];
    _bar: ScrollBarBar;
    constructor(parent: any, name: any, horizontal?: boolean);
    get isHorizontal(): boolean;
    get bar(): ScrollBarBar;
    get buttonSize(): number;
    get barSize(): number;
    set barSize(v: number);
    get barPos(): number;
    get contentSize(): number;
    set contentSize(size: number);
    get viewableContentSize(): number;
    set viewableContentSize(size: number);
    /** Fraction scrolled by one nudge: a line normally, a page while the track is held. */
    get nudgeAmount(): number;
    render(skin: any): void;
    layout(_skin: any): void;
    nudge(direction: any): void;
    scrollToStart(): void;
    scrollToEnd(): void;
    onCaptureLost(): void;
    onMouseMoved(): void;
    onMouseClickLeft(x: any, y: any, down: any): void;
    get scrolledAmount(): number;
    /**
     * @param amount 0..1
     * @param forceUpdate also move the thumb to match
     * @returns false only when nothing was done
     */
    setScrolledAmount(amount: any, forceUpdate: any): boolean;
}
export declare class VerticalScrollBar extends BaseScrollBar {
    constructor(parent: any, name: any);
    scrollToTop(): void;
    scrollToBottom(): void;
    nudgeUp(): void;
    nudgeDown(): void;
}
export declare class HorizontalScrollBar extends BaseScrollBar {
    constructor(parent: any, name: any);
    scrollToLeft(): void;
    scrollToRight(): void;
    nudgeLeft(): void;
    nudgeRight(): void;
}
