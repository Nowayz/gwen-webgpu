import { CursorType, Pos } from '../core/types.js';
import { Event } from '../core/Event.js';
import { Anim, AnimCallback, AnimValue, Ease } from '../core/Anim.js';
import { Platform, State } from '../core/State.js';
import { Base } from './Base.js';
import { Label } from './Label.js';

const WIDTH = 300;
const GAP = 8;

/**
 * A short notification that slides in at a corner of the canvas and goes away
 * by itself (or when clicked). Create them with Toast.show().
 *
 *     Toast.show(canvas, 'Saved scene.json');
 *     Toast.show(canvas, 'Shader failed to compile', { kind: 'error', title: 'Error', duration: 0 });
 */
export class Toast extends Base {
	/**
	 * @param {import('./Canvas.js').Canvas} canvas
	 * @param {string} message
	 * @param {{ kind?: 'info'|'success'|'warning'|'error', title?: string, duration?: number,
	 *           action?: { text: string, fn: () => void }, corner?: 'top-right'|'bottom-right'|'top-left'|'bottom-left' }} [options]
	 *   duration in seconds; 0 keeps the toast until it is clicked
	 */
	static show(canvas, message, options = {}) {
		return new Toast(ToastStack.for(canvas, options.corner), message, options);
	}

	constructor(stack, message, { kind = 'info', title = '', duration = 4, action = null } = {}) {
		super(stack);
		this.kind = kind;
		this.onClose = new Event();
		this.mouseInputEnabled = true;
		this.cursor = CursorType.Finger;
		this.set({ padding: [14, 8, 10, 8] });
		this.width = WIDTH;
		this._closing = false;
		this._depressed = false;

		if (title) {
			const t = (this._title = new Label(this));
			t.dock = Pos.Top;
			t.text = title;
			t.setFont(this.skin.defaultFont.facename, this.skin.defaultFont.size, true);
			t.fitHeight = true;
			t.margin = [0, 0, 0, 3];
		}
		const text = (this._message = new Label(this));
		text.dock = Pos.Top;
		text.wrap = true;
		text.fitHeight = true;
		text.text = message;
		if (action) {
			const a = (this._action = new Label(this));
			a.dock = Pos.Top;
			a.margin = [0, 6, 0, 0];
			a.text = action.text;
			a.fitHeight = true;
			a.mouseInputEnabled = true;
			a.cursor = CursorType.Finger;
			a.onMouseClickLeft = (_x, _y, down) => {
				if (!down) return;
				action.fn();
				this.close();
			};
		}
		this.updateColours();
		this.opacity = 0;
		this.fadeIn(0.18);
		if (duration > 0) {
			const until = Platform.now() + duration;
			Anim.add(this, new AnimCallback(() => {
				// Hovering holds the toast.
				if (this.contains(State.hoveredControl)) return true;
				if (Platform.now() < until) return true;
				this.close();
				return false;
			}));
		}
	}

	updateColours() {
		const k = this.skin.colors.toast;
		for (const l of [this._title, this._message]) if (l) l.textColor = k.text;
		if (this._action) this._action.textColor = k[this.kind] ?? k.info;
	}

	render(skin) { skin.drawToast(this, this.kind); }

	layout(skin) {
		super.layout(skin);
		// Fit the height to the wrapped text.
		let h = this._padding.top + this._padding.bottom;
		for (const child of this.children) if (!child.hidden) h += child.height + child.margin.top + child.margin.bottom;
		if (h !== this._h) {
			this.height = h;
			this._parent?.invalidate();
		}
	}

	onCaptureLost() {
		this._depressed = false;
	}

	onMouseClickLeft(x, y, down) {
		if (down) {
			this._depressed = true;
			State.mouseFocus = this;
		} else {
			if (!this._depressed) return;
			const armed = this.containsCanvasPoint(x, y);
			this._depressed = false;
			if (State.mouseFocus === this) State.mouseFocus = null;
			if (armed) this.close();
		}
	}

	close() {
		if (this._closing) return;
		this._closing = true;
		this.mouseInputEnabled = false;
		this.fadeOut(0.2, { remove: true });
		this.onClose.call(this);
		this._parent?.invalidate();
	}

	get closing() { return this._closing; }
}

/** The column of toasts at one corner of a canvas. */
class ToastStack extends Base {
	static for(canvas, corner = 'top-right') {
		const existing = canvas.children.find(c => c instanceof ToastStack && c.corner === corner);
		if (existing) {
			existing.bringToFront();
			return existing;
		}
		return new ToastStack(canvas, corner);
	}

	constructor(canvas, corner) {
		super(canvas);
		this.corner = corner;
		this.mouseInputEnabled = false;
		this._offsets = new Map();
	}

	// Only the toasts themselves catch the pointer; the gaps between them do not.
	getControlAt(x, y, onlyIfMouseEnabled = true) {
		const hit = super.getControlAt(x, y, onlyIfMouseEnabled);
		return hit === this ? null : hit;
	}

	layout(_skin) {
		const canvas = this._parent, top = this.corner.startsWith('top'), right = this.corner.endsWith('right');
		// No wider than the canvas has room for: the message wraps to the width it gets.
		const width = Math.max(1, Math.min(WIDTH, canvas.width - 24));
		this.setBounds(right ? canvas.width - width - 12 : 12, 0, width, canvas.height);
		// Newest nearest the corner; the others slide out of its way.
		let y = top ? 12 : canvas.height - 12;
		const toasts = this.children.filter(c => c instanceof Toast).reverse();
		for (const t of toasts) {
			if (t.width !== width) t.width = width;
			const target = top ? y : y - t.height;
			if (!this._offsets.has(t)) t.setPos(0, top ? target - 10 : target + 10);
			if (this._offsets.get(t) !== target) {
				this._offsets.set(t, target);
				Anim.stop(t, AnimValue);
				Anim.add(t, new AnimValue(t, v => t.setPos(0, v), t.y, target, 0.18, 0, Ease.outCubic));
			}
			if (!t.closing) y = top ? y + t.height + GAP : y - t.height - GAP;
		}
		for (const t of this._offsets.keys()) if (t.disposed) this._offsets.delete(t);
	}
}
