import { Event } from '../core/Event.js';
import { Base } from './Base.js';
import { Button } from './Button.js';
import { ScrollControl } from './ScrollControl.js';
/** An entry inside a category; rows alternate between two colour sets. */
declare class CategoryButton extends Button {
    #private;
    alt: boolean;
    constructor(parent: any);
    render(skin: any): void;
    updateColours(): void;
}
declare class CategoryHeaderButton extends Button {
    constructor(parent: any);
    updateColours(): void;
}
/** A titled, collapsible group of selectable entries (Gwen::Controls::CollapsibleCategory). */
export declare class CollapsibleCategory extends Base {
    #private;
    /** The CollapsibleList this category belongs to, if any. */
    list: any;
    onSelection: Event;
    _header: CategoryHeaderButton;
    constructor(parent: any, name: any);
    get text(): string;
    set text(t: string);
    get collapsed(): boolean;
    set collapsed(b: boolean);
    get entries(): any;
    /** Adds an entry and returns its button. */
    add(name: any): CategoryButton;
    unselectAll(): void;
    get selected(): any;
    render(skin: any): void;
    postLayout(_skin: any): void;
}
/** A scrolling stack of collapsible categories (Gwen::Controls::CollapsibleList). */
export declare class CollapsibleList extends ScrollControl {
    onSelection: Event;
    constructor(parent: any, name: any);
    get contentsAreDocked(): boolean;
    get categories(): any;
    /**
     * @param {string|CollapsibleCategory} nameOrCategory
     * @returns {CollapsibleCategory}
     */
    add(nameOrCategory: string | CollapsibleCategory): CollapsibleCategory;
    unselectAll(): void;
    /** The selected entry button across all categories, or null. */
    get selected(): any;
    render(skin: any): void;
}
export {};
