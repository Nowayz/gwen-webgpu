import { Event } from '../core/Event.js';
import { Base } from './Base.js';
/**
 * A floating panel that behaves like a menu: it sits above everything on the
 * canvas, takes the keyboard while open, and closes on Escape or a click
 * elsewhere, giving the keyboard back. Date pickers, colour pickers and
 * split buttons use it; put any controls inside.
 */
export declare class Popup extends Base {
    /** Control the popup was opened from; clicking it does not count as clicking away. */
    anchor: any;
    onClose: Event;
    constructor(canvas: any, name: any);
    get isMenuComponent(): boolean;
    get isMenu(): boolean;
    /** Tab stays inside an open popup. */
    get isPopup(): boolean;
    render(skin: any): void;
    renderUnder(skin: any): void;
    /**
     * Shows the popup below `anchor` (above it when there is no room below),
     * or at canvas position (x, y) when given numbers.
     */
    open(anchor: any, y?: any): void;
    get isOpen(): boolean;
    close(): void;
    /** Called by the canvas when menus close (a click elsewhere, Escape, another menu opening). */
    closeMenus(): void;
    onKeyEscape(down: any): boolean;
}
