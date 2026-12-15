import { Color, Pos, clamp } from '../core/types.js';
import { Event } from '../core/Event.js';
import { Anim, AnimCallback } from '../core/Anim.js';
import { State } from '../core/State.js';
import { Input } from '../input/Input.js';
import { Base } from './Base.js';
import { Button } from './Button.js';
import { CheckBox } from './CheckBox.js';
import { ComboBox } from './ComboBox.js';
import { Label } from './Label.js';
import { ScrollControl } from './ScrollControl.js';
import { TextBox } from './TextBox.js';
import { SpinBox } from './Inputs.js';
import { openColorPopup } from './ColorEditor.js';
import { Plot } from './Graphs.js';

const ROW = 24;

/** Decimals that represent `step` (0.01 → 2). */
const decimals = step => {
	const s = String(step), e = s.indexOf('e-');
	if (e >= 0) return Number(s.slice(e + 2));
	const dot = s.indexOf('.');
	return dot < 0 ? 0 : s.length - dot - 1;
};

/** A step that suits a range, as lil-gui guesses it. */
const guessStep = (min, max) => {
	const range = max - min;
	if (!(range > 0) || !Number.isFinite(range)) return 0.1;
	return 10 ** Math.floor(Math.log10(range / 100));
};

// ----------------------------------------------------------------------------------------------

/** The bar of a number with a range: drag or click to set, like lil-gui's slider. */
class ValueSlider extends Base {
	constructor(parent, controller) {
		super(parent);
		this._c = controller;
		this._drag = false;
		this.mouseInputEnabled = true;
		this.keyboardInputEnabled = true;
		this.tabable = true;
	}
	get fraction() {
		const c = this._c;
		return c._max > c._min ? clamp((c.getValue() - c._min) / (c._max - c._min), 0, 1) : 0;
	}
	render(skin) { skin.drawValueBar(this, this.fraction, this.isHovered, this.hasFocus || this._drag, this.disabled); }
	renderFocus() {}
	get capturesTouchDrag() { return this._drag; }
	#set(x) {
		const c = this._c, p = this.canvasPosToLocal(x, 0);
		c._fromEditor(c._min + clamp(p.x / Math.max(1, this._w), 0, 1) * (c._max - c._min));
	}
	onMouseClickLeft(x, _y, down) {
		if (this.disabled) return;
		if (down) {
			this._drag = true;
			State.mouseFocus = this;
			this.#set(x);
		} else {
			if (!this._drag) return;
			this._drag = false;
			if (State.mouseFocus === this) State.mouseFocus = null;
			this._c._finish();
		}
		this.redraw();
	}
	onMouseMoved(x) { if (this._drag) this.#set(x); }
	onCaptureLost() {
		this._drag = false;
		this.redraw();
	}
	#nudge(dir) {
		const c = this._c, step = c._step * (Input.isShiftDown ? 10 : 1);
		c._fromEditor(c.getValue() + dir * step);
		c._finish();
		return true;
	}
	onKeyLeft(down) { return down ? this.#nudge(-1) : true; }
	onKeyRight(down) { return down ? this.#nudge(1) : true; }
	onKeyUp(down) { return down ? this.#nudge(1) : true; }
	onKeyDown(down) { return down ? this.#nudge(-1) : true; }
	onMouseWheeled(delta, deltaX) {
		if (!this.hasFocus) return super.onMouseWheeled(delta, deltaX);
		return this.#nudge(Math.sign(delta));
	}
}

class Swatch extends Button {
	constructor(parent, controller) {
		super(parent);
		this._c = controller;
	}
	get isMenuComponent() { return !!this._c._popup?.isOpen || super.isMenuComponent; }
	render(skin) {
		const color = this._c._color();
		skin.drawColorDisplay(this, color);
	}
}

// ----------------------------------------------------------------------------------------------

/**
 * Edits one property of an object; made by TweakFolder.add(). The methods
 * return the controller, so calls chain: `.name('Exposure').step(0.1).onChange(fn)`.
 */
export class Controller {
	constructor(folder, object, property, kind) {
		this.folder = folder;
		this.object = object;
		this.property = property;
		this.kind = kind;
		this._name = String(property);
		this._listen = false;
		this._onChange = [];
		this._onFinishChange = [];
		this._initial = this.#copy(this.getValue());
		this._min = -Infinity;
		this._max = Infinity;
		this._step = 0.1;
		this._disabled = false;

		const row = (this.row = new Base(folder._content));
		row.dock = Pos.Top;
		row.height = ROW;
		row.padding = [6, 2, 6, 2];
		const label = (this._label = new Label(row));
		label.dock = Pos.Left;
		label.alignment = Pos.Left | Pos.CenterV;
		label.text = this._name;
		label.margin = [0, 0, 6, 0];
		// A name too long for its column ends in "…", and shows whole as a tooltip.
		label.ellipsis = true;
		this.editor = new Base(row);
		this.editor.dock = Pos.Fill;
	}

	#copy(v) {
		if (Array.isArray(v)) return v.slice();
		if (v && typeof v === 'object') return typeof v.clone === 'function' ? v.clone() : { ...v };
		return v;
	}

	/** Changes the label. */
	name(text) {
		this._name = String(text);
		this._label.text = this._name;
		this._label.toolTip = null;
		this.folder._resize();
		return this;
	}

	/** Called with the new value on every change. */
	onChange(fn) {
		this._onChange.push(fn);
		return this;
	}
	/** Called when a change is complete (drag released, Return pressed, focus left). */
	onFinishChange(fn) {
		this._onFinishChange.push(fn);
		return this;
	}

	/** Polls the property every frame and shows changes made elsewhere. */
	listen(b = true) {
		b = !!b;
		if (this._listen === b) return this;
		this._listen = b;
		this.folder._root?._setListening?.(this, b);
		return this;
	}

	disable(b = true) {
		this._disabled = b;
		this.row.walk(c => { if (c !== this.row) c.disabled = b; });
		this._label.disabled = b;
		return this;
	}
	enable(b = true) { return this.disable(!b); }

	show(b = true) {
		this.row.hidden = !b;
		this.folder._resize();
		return this;
	}
	hide() { return this.show(false); }

	min(v) { this._min = v; this._rangeChanged(); return this; }
	max(v) { this._max = v; this._rangeChanged(); return this; }
	step(v) { this._step = v; this._rangeChanged(); return this; }
	/** Clamp manually typed input to [min, max] (false lets typed values exceed slider bounds). */
	clampInput(_b = true) { return this; }
	_rangeChanged() {}

	getValue() { return this.object[this.property]; }

	/** Sets the property (as if edited) and fires the change handlers. */
	setValue(v) {
		this._write(v);
		this.updateDisplay();
		this._changed();
		this._finish();
		return this;
	}

	/** Writes the property; controllers that keep a format convert here. */
	_write(v) { this.object[this.property] = v; }

	/** @internal A value from the editor. */
	_fromEditor(v) {
		this._write(v);
		this.updateDisplay();
		this._changed();
	}

	_changed() {
		const v = this.getValue();
		for (const fn of this._onChange) fn.call(this, v);
		this.folder._root._emit('change', this, v);
	}
	_finish() {
		const v = this.getValue();
		for (const fn of this._onFinishChange) fn.call(this, v);
		this.folder._root._emit('finish', this, v);
	}

	/** Shows the property's current value. */
	updateDisplay() { return this; }

	/** @internal Sizes the editors to `width`, the space beside the label. */
	_layout(_width) {}

	/** Puts the initial value back. */
	reset() {
		this.load(this.#copy(this._initial));
		this._finish();
		return this;
	}

	/** A copy of the value fit for saving. */
	save() { return this.#copy(this.getValue()); }
	load(v) { return this.setValue(v); }

	destroy() {
		this.listen(false);
		this.folder._controllers.splice(this.folder._controllers.indexOf(this), 1);
		this.row.dispose();
		this.folder._resize();
	}
}

class NumberController extends Controller {
	constructor(folder, object, property, min, max, step) {
		super(folder, object, property, 'number');
		this._min = min ?? -Infinity;
		this._max = max ?? Infinity;
		this._step = step ?? (Number.isFinite(this._min) && Number.isFinite(this._max) ? guessStep(this._min, this._max) : 0.1);
		this._clampInput = folder._root?.clampInput ?? true;
		const box = (this._box = new SpinBox(this.editor));
		box.clampInput = this._clampInput;
		box.onChange.add((_b, { value, typed }) => this._fromEditor(value, !!typed));
		box.onFinishChange.add(() => this._finish());
		this._rangeChanged();
	}
	clampInput(b = true) {
		this._clampInput = !!b;
		this._box.clampInput = this._clampInput;
		return this;
	}
	_rangeChanged() {
		const ranged = Number.isFinite(this._min) && Number.isFinite(this._max);
		if (ranged && !this._slider) {
			this._slider = new ValueSlider(this.editor, this);
			this._slider.dock = Pos.Fill;
			this._slider.margin = [0, 0, 4, 0];
		}
		if (this._slider) this._slider.hidden = !ranged;
		const box = this._box;
		box.dock = ranged ? Pos.Right : Pos.Fill;
		box.width = 56;
		box.min = this._min;
		box.max = this._max;
		box.clampInput = this._clampInput;
		box.step = this._step;
		box.precision = decimals(this._step);
		this._shown = NaN;
		this.updateDisplay();
	}
	_fromEditor(v, typed = false) {
		this._write(v, typed);
		this.updateDisplay();
		this._changed();
	}
	_write(v, typed = false) {
		v = Number(v);
		if (!Number.isFinite(v)) return;
		if (typed && !this._clampInput) {
			v = Number(v.toFixed(12));
			this.object[this.property] = v;
			return;
		}
		if (this._step > 0 && Number.isFinite(this._min)) v = this._min + Math.round((v - this._min) / this._step) * this._step;
		else if (this._step > 0) v = Math.round(v / this._step) * this._step;
		v = Number(clamp(v, this._min, this._max).toFixed(Math.min(12, decimals(this._step) + 2)));
		this.object[this.property] = v;
	}
	updateDisplay() {
		const v = this.getValue();
		if (v === this._shown && !this._box.hasFocus) return this;
		this._box.setValue(v, false, !this._clampInput);
		// A listening controller is asked every frame: only a new value is worth a repaint.
		if (this._slider && v !== this._shown) this._slider.redraw();
		this._shown = v;
		return this;
	}
}

class BooleanController extends Controller {
	constructor(folder, object, property) {
		super(folder, object, property, 'boolean');
		const box = (this._box = new CheckBox(this.editor));
		box.dock = Pos.Left;
		box.margin = [0, 2, 0, 2];
		box.width = 16;
		box.tabable = true;
		box.onCheckChanged.add(() => {
			if (box.checked === !!this.getValue()) return;
			this._fromEditor(box.checked);
			this._finish();
		});
		this.updateDisplay();
	}
	updateDisplay() {
		const v = !!this.getValue();
		if (this._box.checked !== v) this._box.checked = v;
		return this;
	}
}

class StringController extends Controller {
	constructor(folder, object, property) {
		super(folder, object, property, 'string');
		const box = (this._box = new TextBox(this.editor));
		box.dock = Pos.Fill;
		box.text = String(this.getValue() ?? '');
		box.onTextChanged.add(() => {
			if (box.text !== this.getValue()) this._fromEditor(box.text);
		});
		box.onReturnPressed.add(() => this._finish());
		box.onLostKeyboardFocus = () => this._finish();
	}
	updateDisplay() {
		if (!this._box.hasFocus) this._box.setText(String(this.getValue() ?? ''), false);
		return this;
	}
}

class OptionController extends Controller {
	constructor(folder, object, property, options) {
		super(folder, object, property, 'option');
		this._box = new ComboBox(this.editor);
		this._box.dock = Pos.Fill;
		this._box.onSelection.add(() => {
			const entry = this._entries[Number(this._box.value)];
			if (entry && entry[1] !== this.getValue()) {
				this._fromEditor(entry[1]);
				this._finish();
			}
		});
		this.options(options);
	}
	/** Replaces the choices: an array of values, or an object of label → value. */
	options(options) {
		this._entries = Array.isArray(options) ? options.map(v => [String(v), v]) : Object.entries(options);
		this._box.clearItems();
		this._entries.forEach(([label], i) => this._box.addItem(label, String(i)));
		this.updateDisplay();
		return this;
	}
	updateDisplay() {
		const i = this._entries.findIndex(e => e[1] === this.getValue());
		if (i >= 0 && this._box.value !== String(i)) this._box.selectItemByName(String(i), false);
		return this;
	}
}

class FunctionController extends Controller {
	constructor(folder, object, property) {
		super(folder, object, property, 'function');
		this._label.hidden = true;
		const b = (this._button = new Button(this.editor));
		b.dock = Pos.Fill;
		b.text = this._name;
		b.tabable = true;
		b.keyboardInputEnabled = true;
		b.onPress.add(() => {
			this.getValue().call(this.object);
			this._changed();
			this._finish();
		});
	}
	name(text) {
		super.name(text);
		this._button.text = this._name;
		return this;
	}
}

/**
 * Colours keep the format they were given in: '#rrggbb' or '#rrggbbaa'
 * strings, 0xrrggbb numbers, three.js Colors (through getHex/setHex, which
 * handle its colour management), { r, g, b[, a] } objects and [r, g, b[, a]]
 * arrays with components in 0..1 (or 0..255 with rgbScale 255).
 */
class ColorController extends Controller {
	constructor(folder, object, property, { rgbScale = 1, alpha = null } = {}) {
		super(folder, object, property, 'color');
		this._scale = rgbScale;
		this._popup = null;
		const v = this.getValue();
		this._alpha = alpha ?? ((typeof v === 'string' && /^#?[0-9a-f]{8}$/i.test(v.trim())) || (Array.isArray(v) && v.length > 3) || (v && typeof v === 'object' && 'a' in v));
		const swatch = (this._swatch = new Swatch(this.editor, this));
		swatch.dock = Pos.Left;
		swatch.width = 36;
		swatch.margin = [0, 1, 6, 1];
		swatch.tabable = true;
		swatch.keyboardInputEnabled = true;
		swatch.onPress.add(() => this.#open());
		const hex = (this._hex = new TextBox(this.editor));
		hex.dock = Pos.Fill;
		hex.onReturnPressed.add(() => this.#typed());
		hex.onLostKeyboardFocus = () => this.#typed();
		this.updateDisplay();
	}

	/** The value as a Color. */
	_color() {
		const v = this.getValue(), k = 255 / this._scale;
		if (typeof v === 'number') return new Color((v >> 16) & 255, (v >> 8) & 255, v & 255);
		// "ff8800" is a hex colour without its "#"; anything else ("rgb(…)") is read as written.
		if (typeof v === 'string') return Color.from(/^[0-9a-f]{3,8}$/i.test(v.trim()) ? `#${v.trim()}` : v);
		if (v && typeof v.getHex === 'function') {
			const n = v.getHex();
			return new Color((n >> 16) & 255, (n >> 8) & 255, n & 255);
		}
		if (Array.isArray(v)) return new Color(v[0] * k, v[1] * k, v[2] * k, v.length > 3 ? v[3] * k : 255);
		if (v && typeof v === 'object') return new Color(v.r * k, v.g * k, v.b * k, 'a' in v ? v.a * k : 255);
		return Color.from(v);
	}

	_write(c) {
		c = Color.from(c);
		const v = this.getValue(), k = this._scale / 255;
		if (typeof v === 'number') this.object[this.property] = (c.r << 16) | (c.g << 8) | c.b;
		else if (typeof v === 'string') this.object[this.property] = c.toHex(this._alpha);
		else if (v && typeof v.setHex === 'function') v.setHex((c.r << 16) | (c.g << 8) | c.b);
		else if (Array.isArray(v)) {
			v[0] = c.r * k; v[1] = c.g * k; v[2] = c.b * k;
			if (v.length > 3) v[3] = c.a * k;
		} else if (v && typeof v === 'object') {
			v.r = c.r * k; v.g = c.g * k; v.b = c.b * k;
			if ('a' in v) v.a = c.a * k;
		}
	}

	#open() {
		if (this._popup?.isOpen) {
			this._swatch.canvas?.closeMenus();
			return;
		}
		const editor = openColorPopup(this._swatch, this._color(), {
			alpha: this._alpha,
			onChange: c => this._fromEditor(c),
			onFinishChange: () => this._finish(),
		});
		const popup = /** @type {import('./Popup.js').Popup} */ (editor.parent);
		this._popup = popup;
		popup.onClose.add(() => { if (this._popup === popup) this._popup = null; });
	}

	#typed() {
		const text = this._hex.text.trim();
		const c = Color.from(text.startsWith('#') ? text : `#${text}`, null);
		if (c) {
			this._fromEditor(c);
			this._finish();
		}
		this.updateDisplay();
	}

	updateDisplay() {
		const color = this._color();
		if (!this._hex.hasFocus) this._hex.setText(color.toHex(this._alpha), false);
		if (color.rgba !== this._shown) this._swatch.redraw();
		this._shown = color.rgba;
		return this;
	}

	save() {
		const v = this.getValue();
		return v && typeof v.getHex === 'function' ? v.getHex() : super.save();
	}
	load(v) {
		const cur = this.getValue();
		if (cur && typeof cur.setHex === 'function' && typeof v === 'number') {
			cur.setHex(v);
			this.updateDisplay();
			this._changed();
			return this;
		}
		if (Array.isArray(cur) && Array.isArray(v)) {
			cur.splice(0, cur.length, ...v);
			this.updateDisplay();
			this._changed();
			return this;
		}
		if (cur && typeof cur === 'object' && v && typeof v === 'object') {
			Object.assign(cur, v);
			this.updateDisplay();
			this._changed();
			return this;
		}
		return super.load(v);
	}
}

const AXES = ['x', 'y', 'z', 'w'];

/** Two to four numbers: { x, y[, z[, w]] } objects (three.js vectors) or arrays. */
class VectorController extends Controller {
	constructor(folder, object, property, { min = -Infinity, max = Infinity, step = 0.01 } = {}) {
		super(folder, object, property, 'vector');
		const v = this.getValue();
		this._keys = Array.isArray(v) ? v.map((_, i) => i) : AXES.filter(a => typeof v[a] === 'number');
		this._min = min;
		this._max = max;
		this._step = step;
		this._clampInput = folder._root?.clampInput ?? true;
		this._boxes = this._keys.map(key => {
			const box = new SpinBox(this.editor);
			box.dock = Pos.Left;
			box.margin = [0, 0, 3, 0];
			box.clampInput = this._clampInput;
			box.onChange.add((_b, { value }) => {
				this.getValue()[key] = value;
				this._changed();
			});
			box.onFinishChange.add(() => this._finish());
			return box;
		});
		this._rangeChanged();
	}
	clampInput(b = true) {
		this._clampInput = !!b;
		for (const box of this._boxes ?? []) box.clampInput = this._clampInput;
		return this;
	}
	_rangeChanged() {
		for (const box of this._boxes ?? []) {
			box.min = this._min;
			box.max = this._max;
			box.clampInput = this._clampInput;
			box.step = this._step;
			box.precision = decimals(this._step);
		}
		this.updateDisplay();
	}
	updateDisplay() {
		const v = this.getValue();
		this._boxes?.forEach((box, i) => box.setValue(v[this._keys[i]], false, !this._clampInput));
		return this;
	}
	_layout(width) {
		const n = this._boxes.length, w = Math.floor((width - 3 * (n - 1)) / n);
		this._boxes.forEach((box, i) => {
			box.width = i === n - 1 ? width - (w + 3) * (n - 1) : w;
			box.margin = [0, 0, i === n - 1 ? 0 : 3, 0];
		});
	}
	load(values) {
		const v = this.getValue();
		this._keys.forEach((key, i) => { v[key] = Array.isArray(values) ? values[i] : values[key]; });
		this.updateDisplay();
		this._changed();
		this._finish();
		return this;
	}
	save() {
		const v = this.getValue();
		return Array.isArray(v) ? v.slice() : Object.fromEntries(this._keys.map(k => [k, v[k]]));
	}
}

/** A live graph of a value, sampled every frame (see TweakFolder.addPlot). */
class PlotController extends Controller {
	constructor(folder, label, getter, { min = 0, max = null, unit = '', height = 60 } = {}) {
		super(folder, { value: 0 }, 'value', 'plot');
		this._label.hidden = true;
		this.row.height = height + 4;
		this._getter = getter;
		const plot = (this.plot = new Plot(this.editor));
		plot.dock = Pos.Fill;
		plot.min = min;
		plot.max = max;
		plot.unit = unit;
		plot.addSeries(label);
		this._series = label;
		this.listen(true);
	}
	updateDisplay() {
		const v = Number(this._getter());
		if (Number.isFinite(v)) this.plot.push(v, this._series);
		return this;
	}
	save() { return undefined; }
}

// ----------------------------------------------------------------------------------------------

class FolderHeader extends Base {
	constructor(folder, title) {
		super(folder);
		this._folder = folder;
		this._depressed = false;
		this.dock = Pos.Top;
		this.height = ROW;
		this.mouseInputEnabled = true;
		this.keyboardInputEnabled = true;
		this.tabable = true;
		this._label = new Label(this);
		this._label.dock = Pos.Fill;
		this._label.alignment = Pos.Left | Pos.CenterV;
		this._label.textPadding = [22, 0, 0, 0];
		this._label.text = title;
		this._label.setFont(this.skin.defaultFont.facename, this.skin.defaultFont.size, true);
	}
	render(skin) {
		const r = skin.renderer, k = skin.colors;
		r.setDrawColor(this.isHovered ? k.surfaceHover : k.surface);
		r.drawFilledRect(0, 0, this._w, this._h);
		r.setDrawColor(k.border.withAlpha(80));
		r.drawFilledRect(0, this._h - 1, this._w, 1);
		skin.drawChevron(12, this._h / 2, 7, this._folder.isOpen ? 'down' : 'right', k.textDim, 1.4);
	}
	onMouseMoved() {
		if (this._depressed) this.redraw();
	}
	onCaptureLost() {
		this._depressed = false;
		this.redraw();
	}
	onMouseClickLeft(x, y, down) {
		if (down) {
			this._depressed = true;
			State.mouseFocus = this;
			this.redraw();
		} else {
			if (!this._depressed) return;
			const armed = this.containsCanvasPoint(x, y);
			this._depressed = false;
			if (State.mouseFocus === this) State.mouseFocus = null;
			this.redraw();
			if (armed) this._folder.toggle();
		}
	}
	onKeySpace(down) { if (down) this._folder.toggle(); return true; }
	onKeyReturn(down) { return this.onKeySpace(down); }
	onKeyLeft(down) { if (down) this._folder.close(); return true; }
	onKeyRight(down) { if (down) this._folder.open(); return true; }
}

/**
 * A titled, collapsible group of controllers. TweakPanel is the root folder.
 */
export class TweakFolder extends Base {
	constructor(parent, title, root = null) {
		super(parent);
		this._root = root ?? this;
		this._title = title;
		this._open = true;
		/** @type {Controller[]} */
		this._controllers = [];
		/** @type {TweakFolder[]} */
		this._folders = [];
		this.dock = Pos.Top;
		this._header = new FolderHeader(this, title);
		this._content = new Base(this);
		this._content.dock = Pos.Top;
		this._content.padding = [root ? 8 : 0, 0, 0, 0];
	}

	get title() { return this._title; }
	get isOpen() { return this._open; }
	get controllers() { return this._controllers; }
	get folders() { return this._folders; }

	open(b = true) {
		if (this._open === b) return this;
		this._open = b;
		this._content.hidden = !b;
		this._header.redraw();
		this._resize();
		return this;
	}
	close() { return this.open(false); }
	toggle() { return this.open(!this._open); }

	/**
	 * Adds a controller for `object[property]`, chosen by the value's type:
	 *  - number → a number field; with `min` and `max` also a slider
	 *  - boolean → a check box
	 *  - string → a text field (a colour field if it looks like "#rrggbb")
	 *  - function → a button
	 *  - { x, y, z } object or short number array → a vector editor
	 * Pass an array or an object as the third argument for a drop-down of options.
	 */
	add(object, property, a, b, c) {
		const v = object[property];
		let ctrl;
		if (Array.isArray(a) || (a && typeof a === 'object')) ctrl = new OptionController(this, object, property, a);
		else if (typeof v === 'number') ctrl = new NumberController(this, object, property, a, b, c);
		else if (typeof v === 'boolean') ctrl = new BooleanController(this, object, property);
		else if (typeof v === 'function') ctrl = new FunctionController(this, object, property);
		else if (typeof v === 'string' && /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(v.trim())) ctrl = new ColorController(this, object, property);
		else if (typeof v === 'string') ctrl = new StringController(this, object, property);
		else if (v && typeof v === 'object' && (v.isColor || typeof v.getHex === 'function')) ctrl = new ColorController(this, object, property);
		else if (isVector(v)) ctrl = new VectorController(this, object, property, { min: a, max: b, step: c ?? 0.01 });
		else throw new TypeError(`TweakPanel.add(): cannot edit ${String(property)} (${typeof v})`);
		return this.#added(ctrl);
	}

	/**
	 * Adds a colour editor. The value may be '#rrggbb[aa]', 0xrrggbb, a three.js
	 * Color, { r, g, b[, a] } or [r, g, b[, a]] (components 0..1, or 0..255 with rgbScale 255).
	 */
	addColor(object, property, rgbScale = 1, { alpha = null } = {}) {
		return this.#added(new ColorController(this, object, property, { rgbScale, alpha }));
	}

	/**
	 * Adds a vector editor for { x, y[, z[, w]] } or an array of numbers.
	 * @param {object} object
	 * @param {string|number} property
	 * @param {{ min?: number, max?: number, step?: number }} [range]
	 */
	addVector(object, property, { min, max, step } = {}) {
		return this.#added(new VectorController(this, object, property, { min, max, step }));
	}

	/** Adds a live graph of `getter()`, sampled every frame. */
	addPlot(label, getter, options = {}) {
		return this.#added(new PlotController(this, label, getter, options));
	}

	/** Adds a nested folder. */
	addFolder(title) {
		const folder = new TweakFolder(this._content, title, this._root);
		this._folders.push(folder);
		this._resize();
		return folder;
	}

	#added(ctrl) {
		this._controllers.push(ctrl);
		this._resize();
		return ctrl;
	}

	/** Every controller in this folder and the folders inside it. */
	controllersRecursive() {
		return [...this._controllers, ...this._folders.flatMap(f => f.controllersRecursive())];
	}

	/** Values of all controllers, by property name, with nested folders by title (lil-gui's format). */
	save() {
		const controllers = {};
		for (const c of this._controllers) {
			const v = c.save();
			if (v !== undefined && c.kind !== 'function') controllers[c._name] = v;
		}
		const folders = {};
		for (const f of this._folders) folders[f._title] = f.save();
		return { controllers, folders };
	}

	/** Restores values saved by save(). */
	load(state) {
		for (const c of this._controllers) {
			if (state?.controllers && c._name in state.controllers) c.load(state.controllers[c._name]);
		}
		for (const f of this._folders) if (state?.folders?.[f._title]) f.load(state.folders[f._title]);
		return this;
	}

	/** Puts every value back to what it was when its controller was added. */
	reset() {
		for (const c of this.controllersRecursive()) if (c.kind !== 'function' && c.kind !== 'plot') c.reset();
		return this;
	}

	/** @internal Folder heights follow their contents. */
	_resize() {
		this.invalidate();
		this._root?.invalidate();
	}

	layout(skin) {
		// Labels take a fixed share of the width; editors the rest.
		const labelWidth = Math.round(this._w * this._root.labelRatio);
		for (const c of this._controllers) {
			c._label.width = labelWidth - 6;
			const pad = c.row.padding;
			c._layout(Math.max(0, this._w - this._content.padding.left - pad.left - pad.right - (c._label.hidden ? 0 : labelWidth)));
		}
		super.layout(skin);
	}

	postLayout(skin) {
		super.postLayout?.(skin);
		// A name shortened to fit its column is told in full by a tooltip. Decided here, once
		// the labels have measured their text: in layout() a renamed one still has its old width.
		for (const c of this._controllers) {
			const cut = !c._label.hidden && c._label.truncated;
			if (cut !== !!c._label.toolTip) c._label.toolTip = cut ? c._name : null;
		}
		const content = this._content;
		let h = 0;
		for (const child of content.children) if (!child.hidden) h += child.height + child.margin.top + child.margin.bottom;
		if (content.height !== h) content.height = h;
		const total = this._header.height + (this._open ? h : 0);
		if (this._h !== total) {
			this.height = total;
			this.invalidateParent();
		}
	}
}

function isVector(v) {
	if (Array.isArray(v)) return v.length >= 2 && v.length <= 4 && v.every(n => typeof n === 'number');
	return !!v && typeof v === 'object' && typeof v.x === 'number' && typeof v.y === 'number';
}

/**
 * A panel of controls bound to object properties, in the spirit of dat.gui /
 * lil-gui, for tuning parameters while an application runs.
 *
 *     const panel = new TweakPanel(canvas, { title: 'Lighting' });
 *     panel.add(params, 'exposure', 0, 4);          // slider
 *     panel.add(params, 'shadows');                 // check box
 *     panel.add(params, 'mode', ['ddgi', 'rc']);    // drop-down
 *     panel.addColor(params, 'sky');                // colour with alpha if the value has it
 *     panel.add(light, 'position');                 // vector
 *     panel.addPlot('GPU ms', () => timer.ms);      // live graph
 *     const f = panel.addFolder('Probes'); f.add(params, 'spacing', 0.1, 5).listen();
 *
 * Events: onChange (any value, while editing) and onFinishChange, both with
 * `{ controller, object, property, value }`.
 */
export class TweakPanel extends Base {
	/**
	 * @param {Base} parent
	 * @param {{ title?: string, width?: number, labelRatio?: number, maxHeight?: number, clampInput?: boolean }} [options]
	 */
	constructor(parent, { title = 'Controls', width = 280, labelRatio = 0.4, maxHeight = Infinity, clampInput = true } = {}) {
		super(parent);
		/** Share of the width given to labels. */
		this.labelRatio = labelRatio;
		/** The panel grows with its contents up to this height (and its parent's). */
		this.maxHeight = maxHeight;
		/** Clamp manually typed numeric input to the slider's [min, max]. */
		this.clampInput = clampInput;
		this.onChange = new Event();
		this.onFinishChange = new Event();
		this.set({ padding: [1, 1, 1, 1] });
		this.width = width;

		this._scroll = new ScrollControl(this);
		this._scroll.dock = Pos.Fill;
		this._scroll.setScroll(false, true);
		this._scroll.autoHideBars = true;
		this.root = new TweakFolder(this._scroll, title, null);
		this.root._root = this;
		// Placed by hand: a docked child would stop the scroll control from scrolling.
		this.root.dock = Pos.None;

		/** @type {Set<Controller>} */
		this._listening = new Set();
		this._poll = null;
	}

	/** @internal Registers/unregisters a listening controller and starts polling lazily. */
	_setListening(controller, active) {
		if (active) {
			this._listening.add(controller);
			if (!this._poll) {
				this._poll = Anim.add(this, new AnimCallback(() => {
					if (this.disposed || !this._listening.size) { this._poll = null; return false; }
					if (!this.visible) return true;
					for (const c of this._listening) c.updateDisplay();
					return true;
				}));
			}
		} else {
			this._listening.delete(controller);
		}
	}

	get title() { return this.root.title; }

	// The root folder's API, on the panel.
	/** See TweakFolder.add(). */
	add(object, property, a, b, c) { return this.root.add(object, property, a, b, c); }
	addColor(object, property, rgbScale = 1, options = {}) { return this.root.addColor(object, property, rgbScale, options); }
	addVector(object, property, range = {}) { return this.root.addVector(object, property, range); }
	addPlot(label, getter, options = {}) { return this.root.addPlot(label, getter, options); }
	addFolder(title) { return this.root.addFolder(title); }
	open(b = true) { this.root.open(b); return this; }
	close() { return this.open(false); }
	save() { return this.root.save(); }
	load(state) { this.root.load(state); return this; }
	reset() { this.root.reset(); return this; }
	get controllers() { return this.root.controllersRecursive(); }

	/** @internal */
	_emit(type, controller, value) {
		const info = { controller, object: controller.object, property: controller.property, value };
		(type === 'change' ? this.onChange : this.onFinishChange).call(this, info);
	}

	render(skin) { skin.drawGenericPanel(this); }

	layout(skin) {
		super.layout(skin);
		this.root.setBounds(0, 0, Math.max(1, this._scroll.viewSize[0]), this.root.height);
	}

	postLayout(_skin) {
		// The scroll bar's visibility is only settled now: the contents take the full width
		// whenever the bar is hidden (and give way to it when it shows).
		const width = Math.max(1, this._scroll.viewSize[0]);
		if (this.root.width !== width) this.root.width = width;
		// As tall as the contents, within limits: its own, and the room its parent has (unless
		// the parent takes its height from what is in it, as a LayoutFlow does).
		const parent = this._parent, room = parent && !parent.fitHeight ? parent.height - this._y : Infinity;
		const limit = Math.min(this.maxHeight, room);
		const want = Math.min(limit, this.root.height + this._padding.top + this._padding.bottom);
		if ((this.dock === Pos.None || this.dock === Pos.Top || this.dock === Pos.Bottom) && Number.isFinite(want) && Math.abs(want - this._h) > 0.5) this.height = want;
	}
}
