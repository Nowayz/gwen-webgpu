/**
 * Measures how long render and compute passes take on the GPU, with
 * timestamp queries. Requires a device created with the 'timestamp-query'
 * feature; without it `supported` is false and every method does nothing.
 *
 *     const timer = new GpuTimer(device);
 *     // each frame:
 *     const pass = encoder.beginRenderPass({ ..., timestampWrites: timer.timestampWrites('shadows') });
 *     ...
 *     timer.resolve(encoder);              // before encoder.finish()
 *     device.queue.submit([encoder.finish()]);
 *     timer.collect();                     // after submit
 *     plot.push(timer.get('shadows'));     // milliseconds, smoothed; NaN until the first result
 *
 * Results arrive a frame or two late, as readbacks complete; nothing waits.
 */
export declare class GpuTimer {
    device: GPUDevice;
    supported: boolean;
    capacity: number;
    /** Weight of the old value in the running average (0 for none). */
    smoothing: number;
    /** Label → smoothed milliseconds. */
    results: Map<any, any>;
    /** Label → last measured milliseconds. */
    latest: Map<any, any>;
    _labels: any[];
    _pool: any[];
    _inFlight: number;
    _pending: any;
    _querySet: GPUQuerySet;
    _resolveBuffer: GPUBuffer;
    static isSupported(device: any): boolean;
    /**
     * @param {GPUDevice} device
     * @param {{ capacity?: number, smoothing?: number }} [options] capacity: passes per frame
     */
    constructor(device: GPUDevice, { capacity, smoothing }?: {
        capacity?: number;
        smoothing?: number;
    });
    /** The `timestampWrites` of a pass to measure under `label` (undefined when not available). */
    timestampWrites(label: any): {
        querySet: GPUQuerySet;
        beginningOfPassWriteIndex: number;
        endOfPassWriteIndex: number;
    };
    /** Records the copy of this frame's timestamps; call before finishing `encoder`. */
    resolve(encoder: any): void;
    /** Starts reading back the frame resolved last; call after submitting it. */
    collect(): void;
    /** Smoothed time of `label` in milliseconds (NaN before the first result). */
    get(label: any): any;
    destroy(): void;
}
