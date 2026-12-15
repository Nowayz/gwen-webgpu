import { Key, Point, acceleratorKey } from '../core/types.js';
import { Hooks, Platform, State } from '../core/State.js';
import { Anim, AnimCallback } from '../core/Anim.js';
import { DragAndDrop } from './DragAndDrop.js';
import { ToolTip } from './ToolTip.js';

/** Seconds within which a second click counts as a double click. */
export const DOUBLE_CLICK_SPEED = 0.5;
const MAX_MOUSE_BUTTONS = 5;
const KEY_REPEAT_RATE = 0.03;
const KEY_REPEAT_DELAY = 0.3;
const TOUCH_SLOP = 8;
const LONG_PRESS = 0.5;
/** How far apart, in pixels, the two clicks of a double click may land: a hand is not a tripod, a finger less so. */
const DOUBLE_CLICK_SLOP = { mouse: 4, pen: 8, touch: 24 };
/** @type {Set<number>} */
const MODIFIER_KEYS = new Set([Key.Shift, Key.Control, Key.Alt]);

/** Accelerator names of the keys that arrive through inputKey(). */
const KEY_NAMES = {
	[Key.Return]: 'ENTER', [Key.Backspace]: 'BACKSPACE', [Key.Delete]: 'DELETE', [Key.Left]: 'LEFT', [Key.Right]: 'RIGHT',
	[Key.Tab]: 'TAB', [Key.Space]: 'SPACE', [Key.Home]: 'HOME', [Key.End]: 'END', [Key.Up]: 'UP', [Key.Down]: 'DOWN',
	[Key.Escape]: 'ESCAPE', [Key.PageUp]: 'PAGEUP', [Key.PageDown]: 'PAGEDOWN', [Key.Insert]: 'INSERT',
};
for (let i = 1; i <= 12; i++) KEY_NAMES[Key.F1 + i - 1] = `F${i}`;

/** Scroll momentum after a flick, decaying exponentially. */
class Inertia extends AnimCallback {
	constructor(scroller, vx, vy) {
		super(dt => {
			if (dt <= 0) return true;
			const decay = Math.exp(-dt * 4);
			vx *= decay;
			vy *= decay;
			if (Math.hypot(vx, vy) < 20) return false;
			return scroller.scrollBy(vx * dt, vy * dt);
		});
	}
}

/**
 * Routes raw input to controls (Gwen::Input): hover tracking, focus, double
 * clicks, key repeat, accelerators, and touch gestures (drag to scroll with
 * momentum, long press for the context menu). Hosts feed it through
 * Canvas.input*().
 */
export const Input = {
	mousePosition: new Point(),
	/** "mouse", "touch" or "pen": the kind of pointer that produced the last button event. */
	pointerType: 'mouse',

	/**
	 * Repeat held keys. A host that passes on the system's own key repeat (DomHost does,
	 * which keeps the user's repeat rate and delay) turns this off.
	 */
	generateKeyRepeat: true,

	_keyState: new Array(Key.Count).fill(false),
	_nextRepeat: new Array(Key.Count).fill(0),
	/** The control each held key was pressed on. */
	_keyTargets: new Array(Key.Count).fill(null),
	_leftDown: false,
	_rightDown: false,
	_lastClickTime: new Array(MAX_MOUSE_BUTTONS).fill(-1),
	_lastClickX: -1,
	_lastClickY: -1,
	_altTap: false,
	_touch: null,

	isKeyDown(key) { return this._keyState[key]; },
	get isShiftDown() { return this._keyState[Key.Shift]; },
	get isControlDown() { return this._keyState[Key.Control]; },
	get isAltDown() { return this._keyState[Key.Alt]; },
	get isLeftMouseDown() { return this._leftDown; },
	get isRightMouseDown() { return this._rightDown; },

	/** Builds the canonical accelerator for `key` with the modifiers currently held. */
	acceleratorFor(key) {
		let s = '';
		if (this.isControlDown) s += 'CTRL+';
		if (this.isAltDown) s += 'ALT+';
		if (this.isShiftDown) s += 'SHIFT+';
		return acceleratorKey(s + key);
	},

	_updateHovered(canvas) {
		// A control that captured the mouse stays hovered wherever the cursor goes,
		// without hit-testing the tree or churning leave/enter/redraw events mid-drag.
		const captured = State.mouseFocus;
		if (captured && captured.canvas === canvas) {
			if (State.hoveredControl !== captured) State.hoveredControl = captured;
			ToolTip.track(canvas, null, this.mousePosition.x, this.mousePosition.y);
			return;
		}
		const hovered = canvas.getControlAt(this.mousePosition.x, this.mousePosition.y);
		if (hovered !== State.hoveredControl) {
			const old = State.hoveredControl;
			State.hoveredControl = null;
			old?.onMouseLeave();
			State.hoveredControl = hovered;
			hovered?.onMouseEnter();
		}
		ToolTip.track(canvas, hovered, this.mousePosition.x, this.mousePosition.y);
	},

	/**
	 * Gives keyboard focus to the nearest ancestor that accepts it, keeping the
	 * focus where it is if it already lies inside that ancestor. Returns false if
	 * no ancestor accepts focus.
	 */
	_findKeyboardFocus(control) {
		for (; control; control = control.parent) {
			if (!control.keyboardInputEnabled) continue;
			if (!control.contains(State.keyboardFocus)) control.focus();
			return true;
		}
		return false;
	},

	/** Releases the mouse capture without a button release (the captor gets onCaptureLost). */
	cancelCapture() {
		const captor = State.mouseFocus;
		State.mouseFocus = null;
		this._leftDown = this._rightDown = false;
		captor?.onCaptureLost();
		captor?.redraw();
	},

	onCanvasThink(canvas) {
		if (State.mouseFocus && !State.mouseFocus.visible) this.cancelCapture();
		const focus = State.keyboardFocus;
		// The focused control went away under the keyboard: hidden, disabled, deleted, or it never
		// took keys in the first place (one that is tabable does, whatever keyboardInputEnabled says).
		if (focus && (focus.disposed || !focus.visible || focus.disabled || (!focus.keyboardInputEnabled && !focus.tabable))) {
			State.keyboardFocus = null;
			if (!focus.disposed) {
				// It is told, as when the focus moves on: a text field commits what was typed.
				focus.onLostKeyboardFocus();
				focus.redraw();
			}
			canvas._layoutWanted = true;
			return;
		}
		const now = Platform.now();
		const touch = this._touch;
		if (touch?.mode === 'press' && touch.canvas === canvas && now - touch.t0 >= LONG_PRESS) {
			// Long press: the touch becomes a right click.
			touch.mode = 'long';
			this.cancelCapture();
			this.onMouseClicked(canvas, 1, true, 'mouse');
			this.onMouseClicked(canvas, 1, false, 'mouse');
		}
		if (!focus || focus.canvas !== canvas || !this.generateKeyRepeat) return;
		for (let key = 0; key < Key.Count; key++) {
			if (!this._keyState[key] || MODIFIER_KEYS.has(key)) continue;
			if (this._keyTargets[key] === focus && now > this._nextRepeat[key]) {
				this._nextRepeat[key] = now + KEY_REPEAT_RATE;
				if (focus.keyRepeats(key)) focus.onKeyPress(key);
			}
		}
	},

	/** @returns true if the move was consumed by a touch scroll gesture */
	onMouseMoved(canvas, x, y) {
		this.mousePosition.set(x, y);
		this._updateHovered(canvas);
		const touch = this._touch;
		if (!touch || touch.canvas !== canvas) return false;

		const now = Platform.now();
		if (touch.mode === 'press' && Math.hypot(x - touch.x0, y - touch.y0) > TOUCH_SLOP) {
			const dx = x - touch.x0, dy = y - touch.y0;
			let scroller = null;
			if (!State.mouseFocus?.capturesTouchDrag && !DragAndDrop.currentPackage) {
				for (let c = touch.target; c; c = c.parent) {
					if (c.canScrollBy?.(-dx, -dy)) { scroller = c; break; }
				}
			}
			if (scroller) {
				touch.mode = 'pan';
				touch.scroller = scroller;
				this.cancelCapture();
				DragAndDrop.cancel();
			} else {
				touch.mode = 'drag';
			}
		}
		if (touch.mode !== 'pan') return false;

		const dt = Math.max(now - touch.lastT, 1e-3);
		const mx = touch.lastX - x, my = touch.lastY - y;
		touch.scroller.scrollBy(mx, my);
		// Smoothed velocity in pixels per second, for the flick at the end.
		touch.vx = touch.vx * 0.6 + (mx / dt) * 0.4;
		touch.vy = touch.vy * 0.6 + (my / dt) * 0.4;
		touch.lastX = x;
		touch.lastY = y;
		touch.lastT = now;
		return true;
	},

	/**
	 * @param button 0 left, 1 right, 2 middle
	 * @param pointerType "mouse", "touch" or "pen"
	 */
	onMouseClicked(canvas, button, down, pointerType = 'mouse') {
		const { x, y } = this.mousePosition;
		this.pointerType = pointerType;
		this._altTap = false;

		if (pointerType === 'touch' && button === 0) {
			if (down) {
				const target = State.hoveredControl;
				this._touch = { canvas, target, mode: 'press', x0: x, y0: y, t0: Platform.now(), lastX: x, lastY: y, lastT: Platform.now(), vx: 0, vy: 0, scroller: null };
				// Touching a scrolling list stops its momentum.
				for (let c = target; c; c = c.parent) Anim.stop(c, Inertia);
			} else {
				const touch = this._touch;
				this._touch = null;
				if (touch?.mode === 'pan') {
					if (Platform.now() - touch.lastT < 0.1) Anim.add(touch.scroller, new Inertia(touch.scroller, touch.vx, touch.vy));
					return true;
				}
				if (touch?.mode === 'long') return true;
			}
		}

		// Clicking anywhere that is not part of a menu closes open menus.
		if (down && !State.hoveredControl?.isMenuComponent) canvas.closeMenus();

		if (button === 0) this._leftDown = down; else if (button === 1) this._rightDown = down;
		const hovered = State.hoveredControl;
		// Always conclude an active or pending drag on left release, even over empty canvas or outside the window.
		if (!down && button === 0 && (DragAndDrop.currentPackage || DragAndDrop._lastPressed)) {
			if (DragAndDrop.onMouseButton(hovered, x, y, false)) {
				this._updateHovered(canvas);
				return true;
			}
		}
		if (!hovered || hovered === canvas || hovered.canvas !== canvas || !hovered.visible) {
			if (down && button === 0) State.keyboardFocus?.blur();
			return false;
		}
		if (button >= MAX_MOUSE_BUTTONS) return false;
		if (hovered.disabled) {
			// A disabled control swallows the click: it takes neither the focus nor the press
			// (though a window it sits in still comes to the front).
			if (State.mouseFocus === hovered) this.cancelCapture();
			if (down) hovered.touch();
			return true;
		}

		const now = Platform.now(), slop = DOUBLE_CLICK_SLOP[pointerType] ?? DOUBLE_CLICK_SLOP.mouse;
		const isDoubleClick = down && Math.abs(this._lastClickX - x) <= slop && Math.abs(this._lastClickY - y) <= slop &&
			now - this._lastClickTime[button] < DOUBLE_CLICK_SPEED;
		if (down && !isDoubleClick) {
			this._lastClickTime[button] = now;
			this._lastClickX = x;
			this._lastClickY = y;
		} else if (isDoubleClick) {
			this._lastClickTime[button] = -1;
		}

		if (down && !this._findKeyboardFocus(hovered)) State.keyboardFocus?.blur();
		hovered.updateCursor();
		if (down) {
			hovered.touch();
			if (Hooks.call('onControlClicked', hovered, x, y, button)) return true;
		}

		if (button === 0) {
			if (DragAndDrop.onMouseButton(hovered, x, y, down)) {
				if (!down && !State.mouseFocus) this._updateHovered(canvas);
				return true;
			}
			if (isDoubleClick) hovered.onMouseDoubleClickLeft(x, y); else hovered.onMouseClickLeft(x, y, down);
			if (!down && !State.mouseFocus) this._updateHovered(canvas);
			return true;
		}
		if (button === 1) {
			if (isDoubleClick) hovered.onMouseDoubleClickRight(x, y); else hovered.onMouseClickRight(x, y, down);
			if (!down && !State.mouseFocus) this._updateHovered(canvas);
			return true;
		}
		return false;
	},

	/** @param accel a canonical accelerator, see acceleratorKey() */
	handleAccelerator(canvas, accel) {
		const focus = State.keyboardFocus?.canvas === canvas ? State.keyboardFocus : null;
		if (focus?.handleAccelerator(accel) || State.mouseFocus?.handleAccelerator(accel)) return true;
		// A modal window keeps shortcuts to itself, as it keeps the mouse and Tab: a
		// Ctrl+S meant for the dialog must not save the document behind it.
		return !!(canvas.modalControl ?? canvas).handleAccelerator(accel);
	},

	/** @param repeat the host's own key repeat for a key that is still held */
	onKeyEvent(canvas, key, down, repeat = false) {
		let target = State.keyboardFocus;
		if (target && (target.canvas !== canvas || !target.visible || target.disabled)) target = null;
		// Without a focused control, keys go to the canvas (Escape, F10, accelerators).
		target ??= canvas;

		if (down) {
			if (key === Key.Alt) this._altTap = true;
			else if (!MODIFIER_KEYS.has(key)) this._altTap = false;
			if (this._keyState[key]) {
				// Still held. Repeats go where the press went, and only for keys that repeat.
				if (!repeat || MODIFIER_KEYS.has(key) || this._keyTargets[key] !== target || !target.keyRepeats(key)) return false;
				return !!target.onKeyPress(key);
			}
			this._keyState[key] = true;
			this._nextRepeat[key] = Platform.now() + KEY_REPEAT_DELAY;
			this._keyTargets[key] = target;
			if (MODIFIER_KEYS.has(key)) return false;
			if (target.onKeyPress(key)) return true;
			const name = KEY_NAMES[key];
			return name ? this.handleAccelerator(canvas, this.acceleratorFor(name)) : false;
		}

		if (!this._keyState[key]) return false;
		this._keyState[key] = false;
		const pressedOn = this._keyTargets[key];
		this._keyTargets[key] = null;
		if (key === Key.Alt && this._altTap) {
			// Alt pressed and released on its own activates the menu bar.
			this._altTap = false;
			return canvas.activateMenuBar();
		}
		// A release belongs to the control that got the press. If the focus moved in between
		// (the press opened a dialog, say), the newly focused control never sees this key:
		// it would take the release for a whole keystroke.
		if (MODIFIER_KEYS.has(key) || pressedOn !== target) return false;
		return target.onKeyRelease(key);
	},

	/**
	 * Forgets all held keys, buttons and gestures, e.g. when the page loses focus.
	 * Pass `canvas` when only one host canvas blurred so another canvas's active capture is untouched.
	 */
	reset(canvas = null) {
		if (!canvas || State.mouseFocus?.canvas === canvas) this.cancelCapture();
		const dragOwner = DragAndDrop.sourceControl ?? DragAndDrop._lastPressed;
		if (!canvas || dragOwner?.canvas === canvas) DragAndDrop.cancel();
		if (canvas && State.mouseFocus && State.mouseFocus.canvas !== canvas) return;
		this._keyState.fill(false);
		this._keyTargets.fill(null);
		this._leftDown = this._rightDown = false;
		this._altTap = false;
		this._touch = null;
	},
};
