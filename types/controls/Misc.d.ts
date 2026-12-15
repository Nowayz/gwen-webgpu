import { Color, Point } from '../core/types.js';
import { Event } from '../core/Event.js';
import { Base } from './Base.js';
import { Label } from './Label.js';
import { Button } from './Button.js';
import { TextBox } from './TextBox.js';
/** A solid marker, e.g. the tab drop indicator. */
export declare class Highlight extends Base {
    render(skin: any): void;
}
/** A filled rectangle (Gwen::Controls::Rectangle). */
export declare class Rectangle extends Base {
    _color: Color;
    constructor(parent: any, name: any);
    get color(): Color;
    set color(c: Color);
    render(skin: any): void;
}
/** A captioned frame around a group of controls (Gwen::Controls::GroupBox). */
export declare class GroupBox extends Label {
    innerMargin: number;
    _innerPanel: Base;
    constructor(parent: any, name: any);
    get padding(): Readonly<import("../index.js").Margin>;
    set padding(p: Readonly<import("../index.js").Margin>);
    layout(skin: any): void;
    render(skin: any): void;
}
/** A progress indicator; `value` runs from 0 to 1 (Gwen::Controls::ProgressBar). */
export declare class ProgressBar extends Label {
    _progress: number;
    horizontal: boolean;
    /** Show the percentage as text. */
    autoLabel: boolean;
    /** Fractions per second; non-zero makes the bar cycle continuously. */
    cycleSpeed: number;
    constructor(parent: any, name: any);
    setVertical(): void;
    setHorizontal(): void;
    get value(): number;
    set value(v: number);
    cycleThink(delta: any): void;
    postLayout(skin: any): void;
    render(skin: any): void;
}
/**
 * Text made of differently coloured / sized runs that wraps to the control's
 * width (Gwen::Controls::RichLabel).
 */
export declare class RichLabel extends Base {
    #private;
    /** @type {{ text?: string, color?: Color, font?: object, newline?: boolean }[]} */
    _blocks: {
        text?: string;
        color?: Color;
        font?: object;
        newline?: boolean;
    }[];
    _needsRebuild: boolean;
    constructor(parent: any, name: any);
    addLineBreak(): void;
    addText(text: any, color?: any, font?: any): void;
    clear(): void;
    sizeToChildren(w?: boolean, h?: boolean): boolean;
    layout(skin: any): void;
    onBoundsChanged(ox: any, oy: any, ow: any, oh: any): void;
}
/** A wizard: numbered pages with Back / Next / Finish buttons (Gwen::Controls::PageControl). */
export declare class PageControl extends Base {
    #private;
    _pages: any[];
    _pageCount: number;
    _current: number;
    /** Replace Next with Finish on the last page. */
    useFinishButton: boolean;
    onPageChanged: Event;
    onFinish: Event;
    finishButton: Button;
    nextButton: Button;
    backButton: Button;
    label: Label;
    static MaxPages: number;
    constructor(parent: any, name: any);
    get pageCount(): number;
    set pageCount(n: number);
    get pageNumber(): number;
    getPage(i: any): any;
    get currentPage(): any;
    showPage(i: any): void;
    nextPage(): void;
    previousPage(): void;
    finish(): void;
}
/** A text strip docked to the bottom of its parent (Gwen::Controls::StatusBar). */
export declare class StatusBar extends Label {
    constructor(parent: any, name: any);
    /** Embeds a control at the left or right end of the bar. */
    addControl(control: any, right: any): void;
    render(skin: any): void;
}
/** Icon button for a ToolBarStrip; only draws its frame while hovered. */
export declare class ToolBarButton extends Button {
    constructor(parent: any, name: any);
    get shouldDrawBackground(): boolean;
    set shouldDrawBackground(_v: boolean);
}
export declare class ToolBarStrip extends Base {
    constructor(parent: any, name: any);
    render(skin: any): void;
    /** @returns {ToolBarButton} */
    add(text: any, icon: any): ToolBarButton;
}
/** Wraps a control with a caption on its left (Gwen::Controls::FieldLabel). */
export declare class FieldLabel extends Label {
    _field: any;
    /** Puts `control` into a new FieldLabel that takes over its place and docking. */
    static setup(control: any, text: any): FieldLabel;
    constructor(parent: any, name: any);
    get field(): any;
    set field(control: any);
    layout(skin: any): void;
}
/** A text box plus a browse button. Base of FilePicker and FolderPicker. */
declare class PathPicker extends Base {
    _button: Button;
    _textBox: TextBox;
    onPathChanged: Event;
    /** The host object behind the last pick (a File or file-system handle in the browser). */
    pickedData: any;
    constructor(parent: any, name: any);
    get path(): string;
    set path(value: string);
    get value(): string;
    set value(v: string);
    /** @protected */
    protected _picked(info: any): void;
    browse(): void;
}
export declare class FilePicker extends PathPicker {
    /** Filter in GWEN form, e.g. "Images | *.png;*.jpg". */
    fileType: string;
    onFileChanged: Event;
    constructor(parent: any, name: any);
    get fileName(): string;
    set fileName(v: string);
    browse(): void;
}
export declare class FolderPicker extends PathPicker {
    browseName: string;
    onFolderChanged: Event;
    constructor(parent: any, name: any);
    get folder(): string;
    set folder(v: string);
    browse(): void;
}
/** Aligns every undocked child the same way (Gwen::Controls::Layout::Position). */
export declare class LayoutPosition extends Base {
    _position: number;
    constructor(parent: any, name: any);
    get childPosition(): number;
    set childPosition(p: number);
    postLayout(_skin: any): void;
}
/** Centres its undocked children. */
export declare class LayoutCenter extends LayoutPosition {
    constructor(parent: any, name: any);
}
/** Flows its undocked children into a grid of fixed-size tiles (Gwen::Controls::Layout::Tile). */
export declare class LayoutTile extends Base {
    _tile: Point;
    constructor(parent: any, name: any);
    setTileSize(w: any, h: any): void;
    postLayout(_skin: any): void;
}
/**
 * Lays its undocked children out in a row and starts a new row whenever the next one does
 * not fit, the way words fill a paragraph: a tool bar that wraps in a narrow panel instead
 * of having its end cut off.
 *
 * The control is as tall as its rows need, so dock it to the top or bottom of what it
 * belongs to. Per child, optionally:
 *  - `flowStretch = true` – the child takes the space left over in its row;
 *  - `flowBasis = n` – the width it needs before it is stretched (default: 0 for a
 *    stretching child, else its width);
 *  - `flowKeepWithNext = true` – never separated from the next child by a row break
 *    (a caption and its field);
 *  - `flowFullRow = true` – the child has a row to itself, as wide as the control.
 *
 * A child that stretches or has a `flowBasis` is never wider than the control: alone on its
 * row and still too wide, it is made as wide as the row instead of being cut off.
 *
 * These are plain properties: after changing one on a flow that is already showing, call
 * invalidate() on the flow.
 */
export declare class LayoutFlow extends Base {
    /** Space between neighbours in a row, and between rows. */
    gap: number;
    rowGap: number;
    /** Rows start at the left (Pos.Left) or end at the right (Pos.Right). */
    align: number;
    /** Where children of different heights sit in their row: Pos.Top, Pos.CenterV or Pos.Bottom. */
    rowAlign: number;
    /** Grow and shrink to the height of the rows. */
    fitHeight: boolean;
    /** Number of rows at the last layout. */
    rowCount: number;
    constructor(parent: any, name: any);
    postLayout(_skin: any): void;
}
export {};
