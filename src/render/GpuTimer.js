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
export class GpuTimer {
	static isSupported(device) { return !!device?.features?.has('timestamp-query'); }

	/**
	 * @param {GPUDevice} device
	 * @param {{ capacity?: number, smoothing?: number }} [options] capacity: passes per frame
	 */
	constructor(device, { capacity = 16, smoothing = 0.9 } = {}) {
		this.device = device;
		this.supported = GpuTimer.isSupported(device);
		this.capacity = capacity;
		/** Weight of the old value in the running average (0 for none). */
		this.smoothing = smoothing;
		/** Label → smoothed milliseconds. */
		this.results = new Map();
		/** Label → last measured milliseconds. */
		this.latest = new Map();
		this._labels = [];
		this._pool = [];
		this._inFlight = 0;
		this._pending = null;
		if (!this.supported) return;
		this._querySet = device.createQuerySet({ type: 'timestamp', count: capacity * 2 });
		this._resolveBuffer = device.createBuffer({ size: capacity * 16, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC });
	}

	/** The `timestampWrites` of a pass to measure under `label` (undefined when not available). */
	timestampWrites(label) {
		if (!this.supported || this._labels.length >= this.capacity) return undefined;
		const i = this._labels.length;
		this._labels.push(label);
		return { querySet: this._querySet, beginningOfPassWriteIndex: i * 2, endOfPassWriteIndex: i * 2 + 1 };
	}

	/** Records the copy of this frame's timestamps; call before finishing `encoder`. */
	resolve(encoder) {
		const labels = this._labels;
		if (!this.supported || !labels.length) return;
		this._labels = [];
		// At most three readbacks in flight; a frame beyond that is not measured.
		if (!this._pool.length && this._inFlight + (this._pending ? 1 : 0) >= 3) return;
		const count = labels.length * 2;
		// A frame resolved but never collected gives its buffer to this one.
		const buffer = this._pending?.buffer ?? this._pool.pop() ??
			this.device.createBuffer({ size: this.capacity * 16, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
		encoder.resolveQuerySet(this._querySet, 0, count, this._resolveBuffer, 0);
		encoder.copyBufferToBuffer(this._resolveBuffer, 0, buffer, 0, count * 8);
		this._pending = { buffer, labels };
	}

	/** Starts reading back the frame resolved last; call after submitting it. */
	collect() {
		const pending = this._pending;
		if (!pending) return;
		this._pending = null;
		this._inFlight++;
		const { buffer, labels } = pending;
		buffer.mapAsync(GPUMapMode.READ).then(() => {
			const t = new BigInt64Array(buffer.getMappedRange(), 0, labels.length * 2);
			const sums = new Map();
			labels.forEach((label, i) => {
				const ms = Number(t[i * 2 + 1] - t[i * 2]) / 1e6;
				// Counters can be reset or reordered by the driver; ignore nonsense.
				if (ms >= 0 && ms < 10000) sums.set(label, (sums.get(label) ?? 0) + ms);
			});
			buffer.unmap();
			this._pool.push(buffer);
			for (const [label, ms] of sums) {
				this.latest.set(label, ms);
				const old = this.results.get(label);
				this.results.set(label, old === undefined ? ms : old * this.smoothing + ms * (1 - this.smoothing));
			}
		}, () => {}).finally(() => { this._inFlight--; });
	}

	/** Smoothed time of `label` in milliseconds (NaN before the first result). */
	get(label) { return this.results.get(label) ?? NaN; }

	destroy() {
		this._querySet?.destroy();
		this._resolveBuffer?.destroy();
		for (const b of this._pool) b.destroy();
		this._pool = [];
		this.supported = false;
	}
}
