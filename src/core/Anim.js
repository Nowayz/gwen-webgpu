import { Platform } from './State.js';

/** Something that is ticked once per frame while attached to a control. */
export class Animation {
	control = null;
	think() {}
	get finished() { return false; }
}

/**
 * Easing curves for TimedAnimation. GWEN's numeric convention still works:
 * a negative number is a cosine ease in/out, a positive one an exponent.
 */
export const Ease = Object.freeze({
	linear: t => t,
	inQuad: t => t * t,
	outQuad: t => t * (2 - t),
	inOutQuad: t => (t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t),
	inCubic: t => t * t * t,
	outCubic: t => 1 - Math.pow(1 - t, 3),
	inOutCubic: t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
	inOutSine: t => -(Math.cos(Math.PI * t) - 1) / 2,
	outBack: t => 1 + 2.70158 * Math.pow(t - 1, 3) + 1.70158 * Math.pow(t - 1, 2),
	outElastic: t => (t === 0 || t === 1 ? t : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1),
});

const ease = (t, e) => (typeof e === 'function' ? e(t) : e < 0 ? (-t / 2) * (Math.cos(Math.PI * t) - 1) : Math.pow(t, e));

export class TimedAnimation extends Animation {
	#started = false;
	#finished = false;

	/** @param {number|((t: number) => number)} [ease] a function from Ease, a negative number for a cosine ease in/out, otherwise an exponent */
	constructor(length, delay = 0, ease = -1) {
		super();
		this.start = Platform.now() + delay;
		this.end = this.start + length;
		this.ease = ease;
	}

	think() {
		if (this.#finished) return;
		const secondsIn = Platform.now() - this.start;
		if (secondsIn < 0) return;
		if (!this.#started) { this.#started = true; this.onStart(); }
		const span = this.end - this.start;
		const delta = span <= 0 ? 1 : Math.min(1, Math.max(0, secondsIn / span));
		this.run(ease(delta, this.ease));
		if (delta === 1) { this.#finished = true; this.onFinish(); }
	}

	get finished() { return this.#finished; }
	onStart() {}
	run(_delta) {}
	onFinish() {}
}

/** Animates one numeric property of the control from `from` to `to`. */
export class PropertyAnimation extends TimedAnimation {
	/**
	 * @param {(control: any, value: number) => void} apply
	 * @param {number} from
	 * @param {number} to
	 * @param {number} length seconds
	 * @param {boolean} [hide] hide the control at the end
	 * @param {number} [delay] seconds
	 * @param {number|((t: number) => number)} [ease]
	 */
	constructor(apply, from, to, length, hide = false, delay = 0, ease = -1) {
		super(length, delay, ease);
		this.apply = apply;
		this.from = from;
		this.delta = to - from;
		this.hide = hide;
	}
	onStart() { this.apply(this.control, this.from); }
	run(t) { this.apply(this.control, this.from + this.delta * t); }
	onFinish() { this.apply(this.control, this.from + this.delta); this.control.hidden = this.hide; }
}

export class AnimHeight extends PropertyAnimation {
	constructor(from, to, length, hide, delay, ease) { super((c, v) => { c.height = v; }, from, to, length, hide, delay, ease); }
}
export class AnimWidth extends PropertyAnimation {
	constructor(from, to, length, hide, delay, ease) { super((c, v) => { c.width = v; }, from, to, length, hide, delay, ease); }
}
export class AnimPosX extends PropertyAnimation {
	constructor(from, to, length, hide, delay, ease = 1) { super((c, v) => c.setPos(v, c.y), from, to, length, hide, delay, ease); }
}
export class AnimPosY extends PropertyAnimation {
	constructor(from, to, length, hide, delay, ease = 1) { super((c, v) => c.setPos(c.x, v), from, to, length, hide, delay, ease); }
}
export class AnimOpacity extends PropertyAnimation {
	constructor(from, to, length, hide, delay, ease = Ease.inOutSine) { super((c, v) => { c.opacity = v; }, from, to, length, hide, delay, ease); }
	onFinish() {
		this.apply(this.control, this.from + this.delta);
		if (this.hide) this.control.hidden = true;
	}
}

/**
 * Tweens any numeric property (or setter function) of any object.
 *   Anim.add(control, new AnimValue(plot, 'zoom', 1, 4, 0.3))
 */
export class AnimValue extends TimedAnimation {
	constructor(target, property, from, to, length, delay = 0, ease = Ease.inOutCubic) {
		super(length, delay, ease);
		this.target = target;
		this.property = property;
		this.from = from;
		this.to = to;
	}
	#set(v) {
		if (typeof this.property === 'function') this.property(v); else this.target[this.property] = v;
	}
	onStart() { this.#set(this.from); }
	run(t) { this.#set(this.from + (this.to - this.from) * t); }
	onFinish() { this.#set(this.to); }
}

/** Calls `fn(seconds)` every frame until it returns false. */
export class AnimCallback extends Animation {
	#done = false;
	#last = null;
	constructor(fn) { super(); this.fn = fn; }
	think() {
		if (this.#done) return;
		const now = Platform.now(), dt = this.#last === null ? 0 : now - this.#last;
		this.#last = now;
		if (this.fn(dt) === false) this.#done = true;
	}
	get finished() { return this.#done; }
}

/** Deletes the control after `delay` seconds. */
export class AnimRemove extends TimedAnimation {
	constructor(delay = 0) { super(0, delay); }
	onFinish() { this.control.delayedDelete(); }
}

/** Registry of running animations, keyed by control. */
export const Anim = {
	/** @type {Map<object, Animation[]>} */
	running: new Map(),

	add(control, animation) {
		animation.control = control;
		const list = this.running.get(control);
		if (list) list.push(animation); else this.running.set(control, [animation]);
		return animation;
	},

	cancel(control) { this.running.delete(control); },

	/** Removes the animations of `control` that are instances of `Type` (all of them without a type). */
	stop(control, Type = null) {
		const list = this.running.get(control);
		if (!list) return;
		const keep = Type ? list.filter(a => !(a instanceof Type)) : [];
		if (keep.length) this.running.set(control, keep); else this.running.delete(control);
	},

	think() {
		if (!this.running.size) return;
		for (const [control, list] of this.running) {
			let anyFinished = false;
			if (list.length === 1) {
				const anim = list[0];
				anim.think();
				anyFinished = anim.finished;
			} else {
				// Iterate over a snapshot: an animation may add another or delete its control.
				for (const anim of [...list]) {
					anim.think();
					anyFinished ||= anim.finished;
				}
			}
			if (!anyFinished) continue;
			const current = this.running.get(control);
			if (!current) continue;
			const alive = current.filter(a => !a.finished);
			if (alive.length) this.running.set(control, alive); else this.running.delete(control);
		}
	},
};
