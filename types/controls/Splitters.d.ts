import { Event } from '../core/Event.js';
import { Base } from './Base.js';
import { SplitterBar } from './Dragger.js';
/** Four panels separated by a draggable cross (Gwen::Controls::CrossSplitter). */
export declare class CrossSplitter extends Base {
    #private;
    _hVal: number;
    _vVal: number;
    _zoomed: number;
    _sections: any[];
    /** Thickness of the bars. */
    splitterSize: number;
    onZoomed: Event;
    onUnZoomed: Event;
    onZoomChange: Event;
    _vSplitter: SplitterBar;
    _hSplitter: SplitterBar;
    _cSplitter: SplitterBar;
    constructor(parent: any, name: any);
    /** @param i 0 top-left, 1 top-right, 2 bottom-left, 3 bottom-right */
    setPanel(i: any, panel: any): void;
    getPanel(i: any): any;
    centerPanels(): void;
    get isZoomed(): boolean;
    /** Lets one panel take the whole control. */
    zoom(section: any): void;
    unZoom(): void;
    layout(_skin: any): void;
}
/**
 * Two panels, one above the other, separated by a draggable bar
 * (Gwen::Controls::SplitterVertical). One panel keeps a fixed size.
 */
export declare class SplitterVertical extends Base {
    #private;
    _vertical: boolean;
    _panels: Base[];
    _splitter: SplitterBar;
    splitterSize: number;
    _fromEnd: any;
    _size: any;
    constructor(parent: any, name: any, vertical?: boolean);
    /** Parents `a` and `b` to the first and second panel (defaulting undocked panels to `Pos.Fill`). */
    setPanels(a: any, b: any): void;
    getPanel(i: any): Base;
    /**
     * @param fromEnd measure `size` from the bottom/right edge instead of the top/left
     * @param size fixed size of the first (or, with fromEnd, the second) panel
     */
    setScaling(fromEnd: any, size: any): void;
    get splitterPos(): number;
    postLayout(_skin: any): void;
    refreshContainers(): void;
}
/** Two panels side by side (Gwen::Controls::SplitterHorizontal). */
export declare class SplitterHorizontal extends SplitterVertical {
    constructor(parent: any, name: any);
}
