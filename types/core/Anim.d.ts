/** Something that is ticked once per frame while attached to a control. */
export declare class Animation {
    control: any;
    think(): void;
    get finished(): boolean;
}
/**
 * Easing curves for TimedAnimation. GWEN's numeric convention still works:
 * a negative number is a cosine ease in/out, a positive one an exponent.
 */
export declare const Ease: Readonly<{
    linear: (t: any) => any;
    inQuad: (t: any) => number;
    outQuad: (t: any) => number;
    inOutQuad: (t: any) => number;
    inCubic: (t: any) => number;
    outCubic: (t: any) => number;
    inOutCubic: (t: any) => number;
    inOutSine: (t: any) => number;
    outBack: (t: any) => number;
    outElastic: (t: any) => any;
}>;
export declare class TimedAnimation extends Animation {
    #private;
    start: number;
    end: any;
    ease: number | ((t: number) => number);
    /** @param {number|((t: number) => number)} [ease] a function from Ease, a negative number for a cosine ease in/out, otherwise an exponent */
    constructor(length: any, delay?: number, ease?: number | ((t: number) => number));
    think(): void;
    get finished(): boolean;
    onStart(): void;
    run(_delta: any): void;
    onFinish(): void;
}
/** Animates one numeric property of the control from `from` to `to`. */
export declare class PropertyAnimation extends TimedAnimation {
    apply: (control: any, value: number) => void;
    from: number;
    delta: number;
    hide: boolean;
    /**
     * @param {(control: any, value: number) => void} apply
     * @param {number} from
     * @param {number} to
     * @param {number} length seconds
     * @param {boolean} [hide] hide the control at the end
     * @param {number} [delay] seconds
     * @param {number|((t: number) => number)} [ease]
     */
    constructor(apply: (control: any, value: number) => void, from: number, to: number, length: number, hide?: boolean, delay?: number, ease?: number | ((t: number) => number));
    onStart(): void;
    run(t: any): void;
    onFinish(): void;
}
export declare class AnimHeight extends PropertyAnimation {
    constructor(from: any, to: any, length: any, hide: any, delay: any, ease: any);
}
export declare class AnimWidth extends PropertyAnimation {
    constructor(from: any, to: any, length: any, hide: any, delay: any, ease: any);
}
export declare class AnimPosX extends PropertyAnimation {
    constructor(from: any, to: any, length: any, hide: any, delay: any, ease?: number);
}
export declare class AnimPosY extends PropertyAnimation {
    constructor(from: any, to: any, length: any, hide: any, delay: any, ease?: number);
}
export declare class AnimOpacity extends PropertyAnimation {
    constructor(from: any, to: any, length: any, hide: any, delay: any, ease?: (t: any) => number);
    onFinish(): void;
}
/**
 * Tweens any numeric property (or setter function) of any object.
 *   Anim.add(control, new AnimValue(plot, 'zoom', 1, 4, 0.3))
 */
export declare class AnimValue extends TimedAnimation {
    #private;
    target: any;
    property: any;
    from: any;
    to: any;
    constructor(target: any, property: any, from: any, to: any, length: any, delay?: number, ease?: (t: any) => number);
    onStart(): void;
    run(t: any): void;
    onFinish(): void;
}
/** Calls `fn(seconds)` every frame until it returns false. */
export declare class AnimCallback extends Animation {
    #private;
    fn: any;
    constructor(fn: any);
    think(): void;
    get finished(): boolean;
}
/** Deletes the control after `delay` seconds. */
export declare class AnimRemove extends TimedAnimation {
    constructor(delay?: number);
    onFinish(): void;
}
/** Registry of running animations, keyed by control. */
export declare const Anim: {
    /** @type {Map<object, Animation[]>} */
    running: Map<object, Animation[]>;
    add(control: any, animation: any): any;
    cancel(control: any): void;
    /** Removes the animations of `control` that are instances of `Type` (all of them without a type). */
    stop(control: any, Type?: any): void;
    think(): void;
};
