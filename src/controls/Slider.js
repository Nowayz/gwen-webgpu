import { clamp } from '../core/types.js';
import { Event } from '../core/Event.js';
import { State } from '../core/State.js';
import { Base } from './Base.js';
import { Dragger } from './Dragger.js';

/** The knob of a slider. */
export class SliderBar extends Dragger {
	constructor(parent, name) {
		super(parent, name);
		this.horizontal = true;
		this.target = this;
		this.restrictToParent = true;
	}
	get shouldClip() { return false; }
	render(skin) { skin.drawSlideButton(this, this._depressed, this.horizontal); }
}

/** A value picked by dragging a knob along a track (Gwen::Controls::Slider). */
export class Slider extends Base {
	constructor(parent, name, horizontal = true) {
		super(parent, name);
		this._horizontal = horizontal;
		this._fraction = 0;
		this._min = 0;
		this._max = 1;
		/** Snap the value to `notchCount` equal steps. */
		this.clampToNotches = false;
		this.notchCount = 5;
		this.onValueChanged = new Event();

		this._bar = new SliderBar(this);
		this._bar.horizontal = horizontal;
		this._bar.onDragged.add(() => this.#setFraction(this.calculateValue()));
		this.tabable = true;
		// Clicking it gives it the keyboard, so that the arrow keys work on it afterwards.
		this.keyboardInputEnabled = true;
		this.setBounds(0, 0, horizontal ? 128 : 32, horizontal ? 32 : 128);
	}

	get min() { return this._min; }
	get max() { return this._max; }
	setRange(min, max) {
		this._min = min;
		this._max = max;
	}

	/** Position of the value between min (0) and max (1). */
	get fraction() { return this._fraction; }

	/** The current value, between min and max. */
	get value() { return this._min + this._fraction * (this._max - this._min); }
	set value(v) { this.setValue(v, true); }

	/** Sets the value, optionally firing `onValueChanged`. */
	setValue(v, fire = true) {
		const span = this._max - this._min;
		this.#setFraction(span ? (clamp(Number(v) || 0, Math.min(this._min, this._max), Math.max(this._min, this._max)) - this._min) / span : 0, fire);
		this.redraw();
	}

	#setFraction(f, fire = true) {
		if (this.clampToNotches && this.notchCount > 0) f = Math.floor(f * this.notchCount + 0.5) / this.notchCount;
		f = clamp(f, 0, 1);
		if (this._fraction !== f) {
			this._fraction = f;
			if (fire) this.onValueChanged.call(this);
		}
		this.updateBarFromValue();
	}

	/** @protected Fraction (0..1) implied by where the knob currently is. */
	calculateValue() {
		const bar = this._bar;
		if (this._horizontal) return this._w > bar.width ? bar.x / (this._w - bar.width) : 0;
		return this._h > bar.height ? 1 - bar.y / (this._h - bar.height) : 0;
	}

	/** @protected */
	updateBarFromValue() {
		const bar = this._bar;
		if (!bar) return;
		if (this._horizontal) bar.moveTo((this._w - bar.width) * this._fraction, bar.y);
		else bar.moveTo(bar.x, (this._h - bar.height) * (1 - this._fraction));
	}

	layout(_skin) {
		if (this._horizontal) this._bar.setSize(15, this._h); else this._bar.setSize(this._w, 15);
		this.updateBarFromValue();
	}

	// Clicking the track jumps the knob there and starts dragging it.
	onMouseClickLeft(x, y, down) {
		if (!down || this.disabled) return;
		const p = this.canvasPosToLocal(x, y), bar = this._bar;
		if (this._horizontal) bar.moveTo(p.x - bar.width * 0.5, bar.y); else bar.moveTo(bar.x, p.y - bar.height * 0.5);
		bar.onMouseClickLeft(x, y, true);
		this.#setFraction(this.calculateValue());
	}

	/** Moves by a share of the range: one notch when snapping to notches, else `share`. */
	#step(down, dir, share = 0.01) {
		if (!down) return true;
		const notched = this.clampToNotches && this.notchCount > 0;
		const by = notched ? Math.max(1, Math.round(share * this.notchCount)) / this.notchCount : share;
		this.#setFraction(this._fraction + dir * by);
		this.redraw();
		return true;
	}
	// A hundredth of the range per press, whatever the range is: a 0..1 slider is not thrown
	// from one end to the other, nor does a 0..10000 one crawl.
	onKeyRight(down) { return this.#step(down, 1); }
	onKeyUp(down) { return this.#step(down, 1); }
	onKeyLeft(down) { return this.#step(down, -1); }
	onKeyDown(down) { return this.#step(down, -1); }
	onKeyPageUp(down) { return this.#step(down, 1, 0.1); }
	onKeyPageDown(down) { return this.#step(down, -1, 0.1); }
	onKeyHome(down) { return this.#step(down, -1, 1); }
	onKeyEnd(down) { return this.#step(down, 1, 1); }

	render(skin) {
		skin.drawSlider(this, this._horizontal, this.clampToNotches ? this.notchCount : 0, this._horizontal ? this._bar.width : this._bar.height);
	}

	renderFocus(skin) {
		if (State.keyboardFocus !== this || !this._tabable) return;
		skin.drawKeyboardHighlight(this, 0, 0, this._w, this._h, 0);
	}

	onBoundsChanged(ox, oy, ow, oh) {
		super.onBoundsChanged(ox, oy, ow, oh);
		this.updateBarFromValue();
	}
}

export class HorizontalSlider extends Slider {
	constructor(parent, name) { super(parent, name, true); }
}

export class VerticalSlider extends Slider {
	constructor(parent, name) { super(parent, name, false); }
}
