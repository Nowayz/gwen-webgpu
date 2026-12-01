import { Color } from '../core/types.js';
import { Event } from '../core/Event.js';
import { Base } from './Base.js';
/**
 * A rolling line graph of one or more series, such as frame and GPU times.
 * Push a value per frame; the newest is at the right. The vertical range
 * follows the data unless `min`/`max` are set.
 *
 *     const plot = new Plot(panel);
 *     plot.addSeries('frame', { color: '#4d8dff' });
 *     plot.unit = ' ms';
 *     plot.push(16.6, 'frame');
 */
export declare class Plot extends Base {
    #private;
    /** Samples kept per series. */
    capacity: number;
    /** Fixed range (null follows the data). */
    min: number;
    max: any;
    unit: string;
    showLegend: boolean;
    /** @type {Map<string, { name: string, color: Color|null, data: Float32Array, start: number, count: number }>} */
    _series: Map<string, {
        name: string;
        color: Color | null;
        data: Float32Array;
        start: number;
        count: number;
    }>;
    _shownMax: number;
    constructor(parent: any, name: any);
    /** Adds a series; `color` may be any colour value (default: the skin's series colours in turn). */
    addSeries(name: any, { color, capacity }?: {
        capacity?: number;
        color?: any;
    }): {
        name: any;
        color: Color;
        data: Float32Array<ArrayBuffer>;
        start: number;
        count: number;
    };
    /** Appends a sample to a series (created on first use). */
    push(value: any, name?: string): void;
    /** Appends one sample to each named series: `plot.pushAll({ cpu: 3.1, gpu: 5.2 })`. */
    pushAll(values: any): void;
    clear(): void;
    /** Latest value of a series. */
    last(name?: string): number;
    render(skin: any): void;
}
/**
 * A bar chart of counts over value ranges. Give it the counts (setBins) or
 * raw values to count (setData). Hover a bar to read it.
 */
export declare class Histogram extends Base {
    _bins: any[];
    _min: number;
    _max: number;
    /** Bar colour (null: the skin's first series colour). */
    color: any;
    /** Logarithmic heights, for counts that span orders of magnitude. */
    logScale: boolean;
    _hover: number;
    constructor(parent: any, name: any);
    get bins(): any[];
    /** @param counts one count per bin, covering [min, max) in equal steps */
    setBins(counts: any, min?: number, max?: any): void;
    /** Counts `values` into `bins` bins between `min` and `max` (default: the data's range). */
    setData(values: any, { bins, min, max }?: {
        bins?: number;
        max?: any;
        min?: any;
    }): void;
    render(skin: any): void;
    onMouseMoved(x: any, y: any): void;
    onMouseLeave(): void;
}
/**
 * An editable curve y = f(x) for x in [0, 1], for tone curves, falloffs,
 * easing and the like. Drag points; double-click to add one; double-click,
 * right-click or Delete removes one. Points interpolate smoothly without
 * overshooting ('smooth'), or 'linear' or 'step'.
 *
 *     const curve = new CurveEditor(panel);
 *     curve.points = [{ x: 0, y: 0 }, { x: 0.5, y: 0.8 }, { x: 1, y: 1 }];
 *     curve.onChange.add(() => uploadLut(curve.sample(256)));
 */
export declare class CurveEditor extends Base {
    #private;
    _points: {
        x: number;
        y: number;
    }[];
    yMin: number;
    yMax: number;
    /** 'smooth' | 'linear' | 'step' */
    _interpolation: string;
    /** The first and last points stay at x = 0 and x = 1. */
    lockEnds: boolean;
    _tangents: any;
    _selected: number;
    _hover: number;
    _drag: boolean;
    onChange: Event;
    onFinishChange: Event;
    constructor(parent: any, name: any);
    /** The control points, sorted by x. Assigning copies them. */
    get points(): {
        x: number;
        y: number;
    }[];
    set points(pts: {
        x: number;
        y: number;
    }[]);
    get interpolation(): string;
    set interpolation(mode: string);
    /** The curve's value at `x` (clamped to [0, 1]). */
    evaluate(x: any): number;
    /** `n` evenly spaced values from x = 0 to 1, e.g. for a lookup texture. */
    sample(n?: number): Float32Array<ArrayBuffer>;
    render(skin: any): void;
    get capturesTouchDrag(): boolean;
    onMouseMoved(x: any, y: any): void;
    onMouseClickLeft(x: any, y: any, down: any): void;
    onMouseDoubleClickLeft(x: any, y: any): void;
    onMouseClickRight(x: any, y: any, down: any): void;
    /** Removes point `i` (the end points stay while `lockEnds`). */
    removePoint(i: any): void;
    onCaptureLost(): void;
    onKeyDelete(down: any): boolean;
    onKeyBackspace(down: any): boolean;
    onKeyLeft(down: any): boolean;
    onKeyRight(down: any): boolean;
    onKeyUp(down: any): boolean;
    onKeyDown(down: any): boolean;
    onKeyTab(down: any): boolean;
}
/**
 * A colour gradient with alpha, edited by its stops: drag a stop along the
 * bar (or off it, to remove it), click the bar to add one, double-click a
 * stop to change its colour, Delete removes the selected stop.
 *
 *     const gradient = new GradientEditor(panel);
 *     gradient.stops = [{ t: 0, color: '#000000' }, { t: 1, color: '#ffffff' }];
 *     const rgba = gradient.toArray(256); // Uint8Array for a 256×1 texture
 */
export declare class GradientEditor extends Base {
    #private;
    _stops: {
        t: number;
        color: Color;
    }[];
    _selected: number;
    _drag: {
        removed: any;
    };
    onChange: Event;
    onFinishChange: Event;
    constructor(parent: any, name: any);
    /** Stops sorted by position: `{ t, color }` with t in [0, 1]; colours may be any colour value. */
    get stops(): {
        t: number;
        color: Color;
    }[];
    set stops(stops: {
        t: number;
        color: Color;
    }[]);
    /** The colour at `t`, interpolated between the stops. */
    evaluate(t: any): Color;
    /** `n` RGBA texels (straight alpha) sampling the gradient from 0 to 1. */
    toArray(n?: number): Uint8Array<ArrayBuffer>;
    /** A CSS linear-gradient() equivalent. */
    toCSS(angle?: string): string;
    render(skin: any): void;
    get capturesTouchDrag(): boolean;
    onMouseClickLeft(x: any, y: any, down: any): void;
    onMouseMoved(x: any, y: any): void;
    onCaptureLost(): void;
    onMouseDoubleClickLeft(x: any, y: any): void;
    /** Opens a colour popup for stop `i`. */
    editStopColor(i: any): void;
    onKeyDelete(down: any): boolean;
    onKeyBackspace(down: any): boolean;
    onKeyReturn(down: any): boolean;
    onKeyLeft(down: any): boolean;
    onKeyRight(down: any): boolean;
}
