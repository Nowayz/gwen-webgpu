import { CursorType, Pos } from '../core/types.js';
import { Event } from '../core/Event.js';
import { State } from '../core/State.js';
import { Base } from './Base.js';

/** An invisible handle that moves a target control while dragged (Gwen::ControlsInternal::Dragger). */
export class Dragger extends Base {
	constructor(parent, name) {
		super(parent, name);
		this._depressed = false;
		this._holdX = 0;
		this._holdY = 0;
		/** The control that follows the drag. */
		this.target = null;
		/** Set to false to only receive onDragged without moving the target. */
		this.doMove = true;
		this.onDragged = new Event();
		this.onDragStart = new Event();
		this.onDoubleClickLeft = new Event();
	}

	get isDepressed() { return this._depressed; }
	/** Dragging a handle with a finger moves the handle instead of scrolling what contains it. */
	get capturesTouchDrag() { return this._depressed; }
	onCaptureLost() {
		this._depressed = false;
		this.redraw();
	}

	onMouseClickLeft(x, y, down) {
		if (down) {
			this._depressed = true;
			if (this.target) {
				const p = this.target.canvasPosToLocal(x, y);
				this._holdX = p.x;
				this._holdY = p.y;
			}
			State.mouseFocus = this;
			this.onDragStart.call(this);
		} else {
			if (!this._depressed) return;
			this._depressed = false;
			if (State.mouseFocus === this) State.mouseFocus = null;
		}
		this.redraw();
	}

	onMouseMoved(x, y, deltaX, deltaY) {
		if (!this._depressed) return;
		const target = this.target;
		if (this.doMove && target) {
			const parent = target._actualParent;
			const p = parent ? parent.canvasPosToLocal(x - this._holdX, y - this._holdY) : { x: x - this._holdX, y: y - this._holdY };
			target.moveTo(p.x, p.y);
		}
		this.onDragged.call(this, { point: { x: deltaX, y: deltaY } });
	}

	onMouseDoubleClickLeft(_x, _y) { this.onDoubleClickLeft.call(this); }
}

/** The draggable bar between split panels. */
export class SplitterBar extends Dragger {
	constructor(parent, name) {
		super(parent, name);
		this.target = this;
		this.restrictToParent = true;
	}
	layout(_skin) { this.moveTo(this._x, this._y); }
}

/** An edge or corner handle that resizes its target (Gwen::ControlsInternal::Resizer). */
export class Resizer extends Dragger {
	constructor(parent, name) {
		super(parent, name);
		this._dir = Pos.Left;
		this.onResize = new Event();
		this.setSize(6, 6);
	}

	get resizeDir() { return this._dir; }
	set resizeDir(dir) {
		this._dir = dir;
		const L = dir & Pos.Left, R = dir & Pos.Right, T = dir & Pos.Top, B = dir & Pos.Bottom;
		if ((L && T) || (R && B)) this.cursor = CursorType.SizeNWSE;
		else if ((R && T) || (L && B)) this.cursor = CursorType.SizeNESW;
		else if (L || R) this.cursor = CursorType.SizeWE;
		else if (T || B) this.cursor = CursorType.SizeNS;
	}

	onMouseMoved(x, y) {
		const target = this.target;
		if (!target || !this._depressed) return;
		const min = target.minimumSize;
		const cursor = target.canvasPosToLocal(x, y);
		let { x: bx, y: by, w: bw, h: bh } = target.bounds;
		// How far the cursor moved from where the handle was grabbed.
		const dx = this._holdX - cursor.x, dy = this._holdY - cursor.y;

		if (this._dir & Pos.Left) {
			const w = Math.max(bw + dx, min.x);
			bx -= w - bw;
			bw = w;
		}
		if (this._dir & Pos.Top) {
			const h = Math.max(bh + dy, min.y);
			by -= h - bh;
			bh = h;
		}
		if (this._dir & Pos.Right) {
			const w = Math.max(cursor.x + (bw - this._holdX), min.x);
			this._holdX += w - bw;
			bw = w;
		}
		if (this._dir & Pos.Bottom) {
			const h = Math.max(cursor.y + (bh - this._holdY), min.y);
			this._holdY += h - bh;
			bh = h;
		}
		target.setBounds(bx, by, bw, bh);
		this.onResize.call(this);
	}
}
