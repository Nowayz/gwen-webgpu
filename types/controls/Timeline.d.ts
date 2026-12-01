import { Color } from '../core/types.js';
import { Event } from '../core/Event.js';
import { Base } from './Base.js';
import { ScrollControl } from './ScrollControl.js';
/** One row of spans of a track that do not nest in each other, ordered by start. */
declare class Level {
    /** The spans of the level, as positions in the track's arrays, by rising start. */
    index: any;
    reach: Float64Array<any>;
    start: any;
    end: any;
    constructor(index: any, start: any, end: any);
    /** The first position whose span (or one before it) ends after `t`. */
    firstEndingAfter(t: any): number;
    /** The first position at or after `from` whose span starts at or after `t`. */
    firstStartingAt(t: any, from: any): any;
    /** The span that covers `t`, as a position in the track's arrays, or -1. */
    at(t: any): any;
}
export type TrackData = {
    /**
     * when each span starts
     */
    start: ArrayLike<number>;
    /**
     * when it ends
     */
    end: ArrayLike<number>;
    /**
     * its row in the track, 0 at the top (a call stack's depth); default all 0
     */
    depth?: ArrayLike<number>;
    /**
     * what to write in it and show in its tool tip
     */
    name?: (index: number) => string;
    /**
     * its colour; default: one per name
     */
    color?: (index: number) => Color | null;
    /**
     * spans to take from the arrays; default all
     */
    count?: number;
};
/**
 * @typedef {object} TrackData
 * @property {ArrayLike<number>} start when each span starts
 * @property {ArrayLike<number>} end when it ends
 * @property {ArrayLike<number>} [depth] its row in the track, 0 at the top (a call stack's depth); default all 0
 * @property {(index: number) => string} [name] what to write in it and show in its tool tip
 * @property {(index: number) => Color|null} [color] its colour; default: one per name
 * @property {number} [count] spans to take from the arrays; default all
 */
declare class Track {
    title: string;
    data: TrackData;
    count: number;
    levels: Level[];
    min: number;
    max: number;
    top: number;
    height: number;
    /** Colours by name, made as names are met. */
    _colors: Map<any, any>;
    /** @param {string} title @param {TrackData} data */
    constructor(title: string, data: TrackData);
    colorOf(index: any): any;
}
declare class Ruler extends Base {
    _timeline: any;
    constructor(timeline: any);
    render(skin: any): void;
    onMouseWheeled(delta: any, deltaX: any): any;
    onMouseClickLeft(x: any, y: any, down: any): void;
    onMouseMoved(x: any, y: any): void;
}
declare class Lanes extends Base {
    _timeline: any;
    constructor(timeline: any, parent: any);
    render(skin: any): void;
    onMouseWheeled(delta: any, deltaX: any): any;
    onMouseClickLeft(x: any, y: any, down: any): void;
    onMouseDoubleClickLeft(x: any, y: any): void;
    onMouseMoved(x: any, y: any): void;
    onMouseLeave(): void;
    get capturesTouchDrag(): boolean;
}
/**
 * Spans on a time axis, in tracks: a profiler's flame chart, GPU passes per frame, tasks per
 * thread, the clips of a sequence. Wheel zooms about the pointer, drag pans, a click selects
 * a span, a double click zooms to it.
 *
 *     const timeline = new Timeline(parent);
 *     timeline.addTrack('Main thread', { start, end, depth, name: i => names[id[i]] });
 *     timeline.onSpanSelected.add((_t, { track, index }) => …);
 *
 * The spans stay in the arrays they are given in (typed arrays for millions of them); the
 * timeline keeps one index per depth, ordered by start. Drawing a row starts at the first
 * span in view, found by bisection, and from a span narrower than a pixel jumps, by another
 * bisection, to the first span that starts in the next pixel. So a frame costs a few steps
 * per pixel column and row, whether the track holds a thousand spans or ten million, and
 * what is drawn is at most one rectangle per pixel.
 */
export declare class Timeline extends Base {
    #private;
    /** @type {Track[]} */
    _tracks: Track[];
    _t0: number;
    _t1: number;
    _tracksHeight: number;
    /** Width of the column of track names. */
    gutter: number;
    /** Written after the numbers of the ruler. */
    unit: string;
    /** The wheel zooms (and Ctrl+wheel scrolls the tracks); false swaps the two. */
    wheelZooms: boolean;
    /** Turns a time into the text of a ruler label; `step` is the distance between labels. @type {((t: number, step: number) => string)|null} */
    formatTime: ((t: number, step: number) => string) | null;
    _selected: {
        track: any;
        index: any;
    };
    _hovered: any;
    _drag: {
        x: any;
        y: any;
        t0: number;
        t1: number;
        scroll: number;
        moved: boolean;
    };
    /** Fired with { track, index } (index -1 when the selection is cleared). */
    onSpanSelected: Event;
    /** Fired with { start, end } when the visible range changes. */
    onRangeChanged: Event;
    _ruler: Ruler;
    _scroll: ScrollControl;
    _lanes: Lanes;
    constructor(parent: any, name: any);
    /** Adds a track of spans (see TrackData) and returns its number. The arrays are used as they are, not copied. */
    addTrack(title: any, data: any): number;
    removeTrack(track: any): void;
    clear(): void;
    get trackCount(): number;
    /** The arrays of a track changed (spans were added to them): reads them again. */
    refreshTrack(track: any): void;
    /** The time all tracks cover: [start, end]. */
    get extent(): number[];
    /** The time in view: [start, end]. */
    get range(): number[];
    /** Shows the time from `start` to `end`. */
    zoomTo(start: any, end: any): void;
    /** Shows everything. */
    zoomToFit(): void;
    /** Zooms by `factor` (above 1 is closer) keeping the time at `x` (in the lanes) where it is. */
    zoomAt(factor: any, x?: number): void;
    /** Moves the view by a number of pixels. */
    panBy(pixels: any): void;
    /** The time at lane coordinate `x`. */
    timeAt(x: any): number;
    /** The lane coordinate of time `t`. */
    xOf(t: any): number;
    /** The span at a position in the lanes: { track, index } or null. */
    spanAt(x: any, y: any): {
        track: number;
        index: any;
    };
    /** The selected span: { track, index } or null. */
    get selected(): {
        track: any;
        index: any;
    };
    select(track: any, index: any): void;
    /** @internal */
    _wheel(delta: any, deltaX?: number): boolean;
    /** @internal */
    _press(control: any, x: any, y: any, down: any): void;
    /** @internal */
    _move(control: any, x: any, y: any): void;
    /** @internal */
    _hover(hit: any, index: any): void;
    /** @internal */
    _doubleClick(x: any, y: any): any;
    onKeyLeft(down: any): boolean;
    onKeyRight(down: any): boolean;
    onKeyUp(down: any): boolean;
    onKeyDown(down: any): boolean;
    onKeyHome(down: any): boolean;
    onChar(char: any): boolean;
    onKeyEscape(down: any): boolean;
    render(skin: any): void;
    renderFocus(_skin: any): void;
    layout(skin: any): void;
    postLayout(_skin: any): void;
    /** @internal */
    _renderRuler(skin: any, ruler: any): void;
    /** @internal Draws the tracks: the rows in the clip rectangle, the spans in the time in view. */
    _renderLanes(skin: any, lanes: any): void;
}
export {};
