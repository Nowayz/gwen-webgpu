import { Pos, clamp } from '../core/types.js';
import { Event } from '../core/Event.js';
import { State } from '../core/State.js';
import { Base } from './Base.js';
import { Button } from './Button.js';
import { Dragger } from './Dragger.js';

/** Arrow button at either end of a scroll bar; also used for tab strip scrolling. */
export class ScrollBarButton extends Button {
	constructor(parent, name) {
		super(parent, name);
		/** One of Pos.Top / Bottom / Left / Right. */
		this.direction = Pos.Top;
	}
	render(skin) { skin.drawScrollButton(this, this.direction, this.isArmed, this.isHovered, this.disabled); }
}

/** The draggable thumb of a scroll bar. */
export class ScrollBarBar extends Dragger {
	constructor(parent, name) {
		super(parent, name);
		this.horizontal = false;
		this.restrictToParent = true;
		this.target = this;
	}
	render(skin) { skin.drawScrollBarBar(this, this._depressed, this.isHovered, this.horizontal); }
	onMouseMoved(x, y, dx, dy) {
		super.onMouseMoved(x, y, dx, dy);
		if (this._depressed) this.invalidateParent();
	}
	onMouseClickLeft(x, y, down) {
		super.onMouseClickLeft(x, y, down);
		this.invalidateParent();
	}
	layout(_skin) { if (this._parent) this.moveTo(this._x, this._y); }
}

/**
 * Scroll bar. `scrolledAmount` runs from 0 to 1; the thumb length reflects how
 * much of the content is visible. One class serves both orientations.
 */
export class BaseScrollBar extends Base {
	constructor(parent, name, horizontal = false) {
		super(parent, name);
		this._horizontal = horizontal;
		this._depressed = false;
		this._scrolled = 0;
		this._contentSize = 0;
		this._viewableSize = 0;
		/** Distance, in content pixels, of one arrow click. */
		this.nudgeDistance = 20;
		this.onBarMoved = new Event();

		const [first, second] = (this._buttons = [new ScrollBarButton(this), new ScrollBarButton(this)]);
		first.direction = horizontal ? Pos.Left : Pos.Top;
		second.direction = horizontal ? Pos.Right : Pos.Bottom;
		first.onPress.add(() => this.nudge(-1));
		second.onPress.add(() => this.nudge(1));
		this._bar = new ScrollBarBar(this);
		this._bar.horizontal = horizontal;
		this._bar.onDragged.add(this.#barDragged, this);
		this.setBounds(0, 0, 15, 15);
	}

	get isHorizontal() { return this._horizontal; }
	get bar() { return this._bar; }
	get buttonSize() { return this._horizontal ? this._h : this._w; }
	/** Length of the bar along its axis, and of the thumb, and the thumb's position. */
	get #length() { return this._horizontal ? this._w : this._h; }
	get barSize() { return this._horizontal ? this._bar.width : this._bar.height; }
	set barSize(v) { if (this._horizontal) this._bar.width = v; else this._bar.height = v; }
	get barPos() { return this._horizontal ? this._bar.x : this._bar.y; }

	get contentSize() { return this._contentSize; }
	set contentSize(size) {
		if (this._contentSize !== size) this.invalidate();
		this._contentSize = size;
	}
	get viewableContentSize() { return this._viewableSize; }
	set viewableContentSize(size) {
		if (this._viewableSize !== size) this.invalidate();
		this._viewableSize = size;
	}

	/** Fraction scrolled by one nudge: a line normally, a page while the track is held. */
	get nudgeAmount() {
		if (!(this._contentSize > 0)) return 0;
		return (this._depressed ? this._viewableSize : this.nudgeDistance) / this._contentSize;
	}

	render(skin) { skin.drawScrollBar(this, this._horizontal, this._depressed && this.isHovered); }

	layout(_skin) {
		const [first, second] = this._buttons, bar = this._bar, size = this.buttonSize;
		if (this._horizontal) {
			first.width = second.width = this._h;
			first.dock = Pos.Left;
			second.dock = Pos.Right;
			bar.height = size;
			bar.padding = [size, 0, size, 0];
		} else {
			first.height = second.height = this._w;
			first.dock = Pos.Top;
			second.dock = Pos.Bottom;
			bar.width = size;
			bar.padding = [0, size, 0, size];
		}
		const ratio = this._contentSize > 0 ? this._viewableSize / this._contentSize : 1;
		const barSize = Math.max(ratio * (this.#length - size), size * 0.5);
		this.barSize = barSize;
		bar.hidden = this.#length - size * 2 <= barSize;
		if (this._hidden) this.setScrolledAmount(0, true);
		if (!bar.isDepressed) this.setScrolledAmount(this._scrolled, true);
	}

	nudge(direction) {
		if (!this.disabled) this.setScrolledAmount(this._scrolled + direction * this.nudgeAmount, true);
	}
	scrollToStart() { this.setScrolledAmount(0, true); }
	scrollToEnd() { this.setScrolledAmount(1, true); }

	onCaptureLost() {
		this._depressed = false;
		this.redraw();
	}

	onMouseMoved() {
		if (this._depressed) this.redraw();
	}

	// Clicking the track pages towards the click.
	onMouseClickLeft(x, y, down) {
		if (this.disabled) return;
		if (down) {
			this._depressed = true;
			State.mouseFocus = this;
		} else {
			if (!this._depressed) return;
			if (this.containsCanvasPoint(x, y)) {
				const p = this.canvasPosToLocal(x, y), at = this._horizontal ? p.x : p.y;
				if (at < this.barPos) this.nudge(-1);
				else if (at > this.barPos + this.barSize) this.nudge(1);
			}
			this._depressed = false;
			if (State.mouseFocus === this) State.mouseFocus = null;
		}
		this.redraw();
	}

	get scrolledAmount() { return this._scrolled; }

	/**
	 * @param amount 0..1
	 * @param forceUpdate also move the thumb to match
	 * @returns false only when nothing was done
	 */
	setScrolledAmount(amount, forceUpdate) {
		amount = Number.isFinite(amount) ? clamp(amount, 0, 1) : 0;
		const changed = this._scrolled !== amount;
		if (!changed && !forceUpdate) return false;
		this._scrolled = amount;
		if (forceUpdate) {
			const size = this.buttonSize;
			const at = size + amount * (this.#length - this.barSize - size * 2);
			if (this._horizontal) this._bar.moveTo(at, this._bar.y); else this._bar.moveTo(this._bar.x, at);
		}
		if (changed) {
			this.invalidate();
			this.onBarMoved.call(this);
		}
		return true;
	}

	#barDragged() {
		if (!this._bar.isDepressed) return this.invalidateParent();
		const size = this.buttonSize, travel = this.#length - this.barSize - size * 2;
		this.setScrolledAmount(travel > 0 ? (this.barPos - size) / travel : 0, false);
	}
}

export class VerticalScrollBar extends BaseScrollBar {
	constructor(parent, name) { super(parent, name, false); }
	scrollToTop() { this.scrollToStart(); }
	scrollToBottom() { this.scrollToEnd(); }
	nudgeUp() { this.nudge(-1); }
	nudgeDown() { this.nudge(1); }
}

export class HorizontalScrollBar extends BaseScrollBar {
	constructor(parent, name) { super(parent, name, true); }
	scrollToLeft() { this.scrollToStart(); }
	scrollToRight() { this.scrollToEnd(); }
	nudgeLeft() { this.nudge(-1); }
	nudgeRight() { this.nudge(1); }
}
