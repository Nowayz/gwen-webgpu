import { CursorType, Pos, clamp } from '../core/types.js';
import { Event } from '../core/Event.js';
import { State } from '../core/State.js';
import { Anim, AnimValue, Ease } from '../core/Anim.js';
import { evaluateExpression } from '../core/Utility.js';
import { Input } from '../input/Input.js';
import { Base } from './Base.js';
import { Button } from './Button.js';
import { Menu } from './Menu.js';
import { TextBox } from './TextBox.js';

/** Steps a value by `step`, scaled by the modifier keys: Shift ×10, Ctrl (or Cmd) ×0.1. */
function modifiedStep(step) {
	if (Input.isShiftDown) return step * 10;
	if (Input.isControlDown) return step * 0.1;
	return step;
}

/** Number of decimals that shows `step` exactly (0.25 → 2). */
function decimalsFor(step) {
	if (!Number.isFinite(step) || step <= 0) return 2;
	const s = String(step);
	const e = s.indexOf('e-');
	if (e >= 0) return Number(s.slice(e + 2));
	const dot = s.indexOf('.');
	return dot < 0 ? 0 : s.length - dot - 1;
}

// ----------------------------------------------------------------------------------------------

/**
 * An on/off switch with a label, animated between its states. Space or a
 * click flips it.
 */
export class ToggleSwitch extends Button {
	constructor(parent, name) {
		super(parent, name);
		this._t = 0;
		this.onChange = new Event();
		this.isToggle = true;
		this.tabable = true;
		this.keyboardInputEnabled = true;
		this.alignment = Pos.Left | Pos.CenterV;
		this.setSize(120, 20);
		this.onToggle.add(() => {
			Anim.stop(this, AnimValue);
			Anim.add(this, new AnimValue(this, v => { this._t = v; this.redraw(); }, this._t, this._toggleState ? 1 : 0, 0.14, 0, Ease.outCubic));
			this.onChange.call(this, { checked: this._toggleState });
		});
	}

	get checked() { return this._toggleState; }
	set checked(b) { this.toggleState = b; }
	/** Sets the state without the animation or the event. */
	setChecked(b) {
		this._toggleState = !!b;
		this._t = b ? 1 : 0;
		this.redraw();
	}

	get value() { return this.checked; }
	set value(b) { this.checked = b; }

	updateColours() {
		this.textColor = this.disabled ? this.skin.colors.button.disabled : null;
	}

	layout(skin) {
		const h = Math.min(this._h, 18);
		this.set({ textPadding: [Math.round(h * 1.8) + 6, 0, 0, 0] });
		super.layout(skin);
	}

	render(skin) { skin.drawToggleSwitch(this, this._t, this.isHovered, this.disabled); }
	renderFocus(skin) {
		if (State.keyboardFocus !== this) return;
		const h = Math.min(this._h, 18);
		skin.drawKeyboardHighlight(this, -2, Math.round((this._h - h) / 2) - 2, Math.round(h * 1.8) + 4, h + 4, 0);
	}
}

// ----------------------------------------------------------------------------------------------

/**
 * A number field for real numbers. Drag across it to change the value
 * (Shift for coarse, Ctrl for fine steps), click to type — arithmetic such
 * as "2*pi" or "1/3" is accepted — or use the wheel, the arrow keys or the
 * small buttons.
 */
export class SpinBox extends TextBox {
	constructor(parent, name) {
		super(parent, name);
		this._value = 0;
		this.min = -Infinity;
		this.max = Infinity;
		/** Clamp typed values to [min, max]. Set false to let typed input exceed slider/scrub bounds. */
		this.clampInput = true;
		/** Change per arrow press, wheel notch or button click. */
		this.step = 0.1;
		/** Change per pixel dragged; null derives it from step. */
		this.dragStep = null;
		/** Decimals shown; null derives them from step. */
		this.precision = null;
		this._unit = '';
		/** Show up/down buttons. */
		this._buttons = null;
		this.onChange = new Event();
		/** Fires when an edit is complete: Return, focus loss, end of a drag. */
		this.onFinishChange = new Event();
		this.setSize(80, 20);
		/** @type {number} */
		this.cursor = CursorType.SizeWE;
		this._scrub = null;
		this._shownValid = false;
		this._shownVal = NaN;
		this._shownPrec = null;
		this._shownStep = 0;
		this._shownUnit = '';
		// A click must not focus the field at once: pressing starts a possible drag, and only a
		// release without dragging focuses it for typing. While focused, clicks stay inside it.
		this.keyboardInputEnabled = false;
		this.#show();
	}

	get value() { return this._value; }
	set value(v) { this.setValue(v); }

	/**
	 * @param v the new value (clamped to min/max unless `unclamped` is true)
	 * @param fire send onChange
	 * @param unclamped bypass [min, max] clamping (for manual typed input)
	 * @param typed true when originating from manual text entry
	 */
	setValue(v, fire = true, unclamped = false, typed = false) {
		v = Number(v);
		if (!Number.isFinite(v)) return;
		if (!unclamped) v = clamp(v, this.min, this.max);
		if (v === this._value) return this.#show();
		this._value = v;
		this.#show();
		if (fire) this.onChange.call(this, { value: v, typed });
	}

	/** Text after the number, e.g. "°" or " px". */
	get unit() { return this._unit; }
	set unit(u) {
		this._unit = String(u ?? '');
		this.#show();
	}

	setRange(min, max) {
		this.min = min;
		this.max = max;
		this.setValue(this._value);
	}

	/** Adds small up/down buttons on the right. */
	set showButtons(b) {
		if (!b) {
			this._buttons?.dispose();
			this._buttons = null;
			this._spinUp = null;
			this.set({ padding: [this._padding.left, this._padding.top, 4, this._padding.bottom] });
			return;
		}
		if (this._buttons) return;
		const column = (this._buttons = new Base(this));
		const make = (up, dock) => {
			const button = new SpinButton(column, up);
			button.dock = dock;
			button.onPress.add(() => this.#nudge(up ? 1 : -1, true));
			return button;
		};
		this._spinUp = make(true, Pos.Top);
		make(false, Pos.Fill);
		this.set({ padding: [this._padding.left, this._padding.top, 16, this._padding.bottom] });
	}
	get showButtons() { return !!this._buttons; }

	layout(skin) {
		if (this._buttons) {
			// Placed in the right padding, flush inside the border and outside the text area.
			const h = Math.max(2, this._h - 4);
			this._buttons.setBounds(this._w - 15, 2, 13, h);
			if (this._spinUp) this._spinUp.height = Math.floor(h / 2);
		}
		super.layout(skin);
	}

	format(v) {
		const p = this.precision ?? decimalsFor(this.step);
		return v.toFixed(p) + this._unit;
	}

	/** The value as edited: no unit, no padding zeros beyond the precision. */
	#plain() { return String(Number(this._value.toFixed(this.precision ?? decimalsFor(this.step)))); }

	#show() {
		if (this.hasFocus) return;
		if (this._shownValid && this._value === this._shownVal && this.precision === this._shownPrec
			&& this.step === this._shownStep && this._unit === this._shownUnit) return;
		this._shownValid = true;
		this._shownVal = this._value;
		this._shownPrec = this.precision;
		this._shownStep = this.step;
		this._shownUnit = this._unit;
		this.setText(this.format(this._value), false);
	}

	/** Parses typed text; falls back to the current value. */
	#commit() {
		const raw = this.text.endsWith(this.unit) && this.unit ? this.text.slice(0, -this.unit.length) : this.text;
		const v = evaluateExpression(raw);
		if (Number.isFinite(v)) this.setValue(v, true, !this.clampInput, true);
		if (this.hasFocus) this.setText(this.#plain(), false);
		else this.#show();
		this.onFinishChange.call(this, { value: this._value });
	}

	#nudge(dir, finish = false) {
		this.setValue(this._value + dir * modifiedStep(this.step));
		if (this.hasFocus) this.setText(this.#plain(), false);
		if (finish) this.onFinishChange.call(this, { value: this._value });
		return true;
	}

	onKeyUp(down) { return down ? this.#nudge(1) : true; }
	onKeyDown(down) { return down ? this.#nudge(-1) : true; }
	onKeyPageUp(down) { return down ? this.#nudge(10) : true; }
	onKeyPageDown(down) { return down ? this.#nudge(-10) : true; }
	onKeyReturn(down) {
		if (!down) {
			this.#commit();
			this.selectAll();
		}
		return true;
	}
	onKeyEscape(down) {
		if (!this.hasFocus) return false;
		if (down) {
			this.#show();
			this.blur();
		}
		return true;
	}
	onLostKeyboardFocus() {
		this._shownValid = false;
		this.#commit();
		this.keyboardInputEnabled = false;
		this.cursor = CursorType.SizeWE;
		super.onLostKeyboardFocus?.();
	}
	onKeyboardFocus() {
		super.onKeyboardFocus?.();
		this._shownValid = false;
		this.keyboardInputEnabled = true;
		this.cursor = CursorType.Beam;
		this.updateCursor();
		this.setText(this.#plain(), false);
	}
	selectAll() { this.onSelectAll(); }

	onMouseWheeled(delta, deltaX) {
		if (!this.hasFocus) return super.onMouseWheeled(delta, deltaX);
		this.#nudge(Math.sign(delta));
		return true;
	}

	get capturesTouchDrag() { return !!this._scrub; }

	onMouseClickLeft(x, y, down) {
		if (this.hasFocus && !this._scrub) return super.onMouseClickLeft(x, y, down);
		if (down) {
			this._scrub = { x, start: this._value, moved: false, carry: 0 };
			State.mouseFocus = this;
			return;
		}
		const scrub = this._scrub;
		this._scrub = null;
		if (State.mouseFocus === this) State.mouseFocus = null;
		if (!scrub) return;
		if (scrub.moved) {
			this.onFinishChange.call(this, { value: this._value });
		} else {
			this.focus();
			this.selectAll();
		}
	}

	onMouseDoubleClickLeft(x, y) {
		// Two quick clicks on an unfocused field are a click that starts editing.
		if (!this.hasFocus) return this.onMouseClickLeft(x, y, true);
		return super.onMouseDoubleClickLeft(x, y);
	}

	onMouseMoved(x, y) {
		const scrub = this._scrub;
		if (!scrub) return super.onMouseMoved(x, y);
		const dx = x - scrub.x;
		if (!scrub.moved && Math.abs(dx) < 3) return;
		scrub.moved = true;
		const perPixel = this.dragStep ?? this.step;
		const range = this.max - this.min;
		// With a finite range, crossing ~200 px covers it; otherwise one step per pixel.
		const base = this.dragStep == null && Number.isFinite(range) && range > 0 ? Math.max(perPixel, range / 200) : perPixel;
		let v = scrub.start + dx * modifiedStep(base);
		const step = this.step > 0 ? this.step * (Input.isControlDown ? 0.1 : 1) : 0;
		if (step) v = Math.round(v / step) * step;
		this.setValue(v);
	}

	onCaptureLost() {
		this._scrub = null;
		super.onCaptureLost();
	}

}

class SpinButton extends Button {
	constructor(parent, up) {
		super(parent);
		this.up = up;
	}
	render(skin) { skin.drawNumericUpDownButton(this, this.isArmed, this.up); }
}

// ----------------------------------------------------------------------------------------------

/**
 * A rotary control. Drag up/down (or sideways) to turn it, use the wheel or
 * arrow keys, double-click to reset to `defaultValue`.
 */
export class Knob extends Base {
	constructor(parent, name) {
		super(parent, name);
		this._value = 0;
		this.min = 0;
		this.max = 1;
		/** Values snap to multiples of this (0 for none). */
		this.step = 0;
		/** Value restored by double-click. */
		this.defaultValue = 0;
		/** Pixels of drag for the full range. */
		this.dragRange = 200;
		this.onChange = new Event();
		this.onFinishChange = new Event();
		this.mouseInputEnabled = true;
		this.keyboardInputEnabled = true;
		this.tabable = true;
		this.cursor = CursorType.SizeNS;
		this._drag = null;
		this.setSize(40, 40);
	}

	get value() { return this._value; }
	set value(v) { this.setValue(v); }

	get fraction() { return this.max > this.min ? (this._value - this.min) / (this.max - this.min) : 0; }

	setValue(v, fire = true) {
		v = Number(v);
		if (!Number.isFinite(v)) return;
		if (this.step > 0) v = this.min + Math.round((v - this.min) / this.step) * this.step;
		v = clamp(v, Math.min(this.min, this.max), Math.max(this.min, this.max));
		if (v === this._value) return;
		this._value = v;
		this.redraw();
		if (fire) this.onChange.call(this, { value: v });
	}

	render(skin) { skin.drawKnob(this, this.fraction, this.isHovered, !!this._drag, this.disabled); }

	get capturesTouchDrag() { return !!this._drag; }

	onMouseClickLeft(x, y, down) {
		if (this.disabled) return;
		if (down) {
			this._drag = { x, y, start: this.fraction };
			State.mouseFocus = this;
		} else {
			if (!this._drag) return;
			this._drag = null;
			if (State.mouseFocus === this) State.mouseFocus = null;
			this.onFinishChange.call(this, { value: this._value });
		}
		this.redraw();
	}

	onMouseMoved(x, y) {
		const d = this._drag;
		if (!d) return;
		// Up and right both increase.
		const delta = (x - d.x - (y - d.y)) / (this.dragRange * (Input.isShiftDown ? 10 : 1));
		this.setValue(this.min + clamp(d.start + delta, 0, 1) * (this.max - this.min));
	}

	onCaptureLost() {
		this._drag = null;
		this.redraw();
	}

	onMouseDoubleClickLeft() { this.setValue(this.defaultValue); }

	#nudge(dir) {
		const step = this.step > 0 ? this.step : (this.max - this.min) / 100;
		this.setValue(this._value + dir * modifiedStep(step));
		return true;
	}
	onMouseWheeled(delta) { return this.#nudge(Math.sign(delta)); }
	onKeyUp(down) { return down ? this.#nudge(1) : true; }
	onKeyRight(down) { return down ? this.#nudge(1) : true; }
	onKeyDown(down) { return down ? this.#nudge(-1) : true; }
	onKeyLeft(down) { return down ? this.#nudge(-1) : true; }
	onKeyHome(down) { if (down) this.setValue(this.min); return true; }
	onKeyEnd(down) { if (down) this.setValue(this.max); return true; }
}

// ----------------------------------------------------------------------------------------------

class SplitArrow extends Button {
	get isMenuComponent() { return this._parent?.isMenuOpen || super.isMenuComponent; }
	render(skin) {
		const split = this._parent;
		const down = this.isArmed || split.isMenuOpen;
		const hovered = this.isHovered && !this.disabled;
		skin.drawButton(this, down, hovered, this.disabled);
		const col = this.disabled ? skin.colors.button.disabled : down ? skin.colors.button.down : hovered ? skin.colors.button.hover : skin.colors.button.normal;
		if (skin.metrics?.classic && typeof skin.drawComboDownArrow === 'function') {
			skin.drawComboDownArrow(this, hovered, down, split.isMenuOpen, this.disabled, col);
		} else {
			skin.drawChevron(this._w / 2, this._h / 2, 7, 'down', col, 1.25);
		}
	}
}

/**
 * A button with a drop-down part: the main part runs the default action, the
 * arrow opens a menu of alternatives (Alt+Down does too).
 */
export class SplitButton extends Base {
	constructor(parent, name) {
		super(parent, name);
		this.keyboardInputEnabled = false;
		this._main = new Button(this);
		this._main._joinSide = 'right';
		this._main.dock = Pos.Fill;
		this._main.tabable = true;
		this._main.keyboardInputEnabled = true;
		this._arrow = new SplitArrow(this);
		this._arrow._joinSide = 'left';
		this._arrow.dock = Pos.Right;
		this._arrow.width = 18;
		this._arrow.margin = [-1, 0, 0, 0];
		this._arrow.onPress.add(() => this.openMenu());
		this._menu = null;
		/** Fires when the main part is pressed. */
		this.onPress = this._main.onPress;
		this._main.onKeyDown = down => {
			if (down && Input.isAltDown) this.openMenu(true);
			return Input.isAltDown;
		};
		this.setSize(120, 20);
	}

	get text() { return this._main.text; }
	set text(t) { this._main.text = t; }
	get button() { return this._main; }

	/** The drop-down menu, created on first use; add items to it. */
	get menu() {
		if (!this._menu) {
			this._menu = new Menu(this.canvas);
			this._menu.hidden = true;
			this._menu.iconMarginDisabled = true;
			this._menu.onMenuClosed.add(() => this._arrow.redraw());
		}
		return this._menu;
	}

	get isMenuOpen() { return !!this._menu && !this._menu.hidden; }

	openMenu(fromKeyboard = false) {
		const menu = this.menu, canvas = this.canvas;
		if (this.isMenuOpen) return canvas.closeMenus();
		canvas.closeMenus();
		const p = this.localPosToCanvas(0, 0);
		menu.width = Math.max(menu.width, this._w);
		menu.open(p.x, p.y + this._h + 1, fromKeyboard);
		menu.placeAt(p.x, p.y + this._h + 1, { flipY: p.y - 1 });
		this._arrow.redraw();
	}

	onDispose() {
		this._menu?.delayedDelete();
	}
}

