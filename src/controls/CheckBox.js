import { Pos } from '../core/types.js';
import { Event } from '../core/Event.js';
import { State } from '../core/State.js';
import { Base } from './Base.js';
import { Button, LabelClickable } from './Button.js';

export class CheckBox extends Button {
	constructor(parent, name) {
		super(parent, name);
		this._checked = false;
		this.onChecked = new Event();
		this.onUnChecked = new Event();
		this.onCheckChanged = new Event();
		this.setSize(15, 15);
	}

	render(skin) { skin.drawCheckBox(this, this._checked, this.isArmed); }

	/** Radio buttons cannot be unchecked by pressing them again. */
	get allowUncheck() { return true; }

	press() {
		if (this.disabled || (this._checked && !this.allowUncheck)) return;
		this.toggle();
	}

	toggle() { this.checked = !this._checked; }

	get checked() { return this._checked; }
	set checked(b) {
		b = !!b;
		if (this._checked === b) return;
		this._checked = b;
		(b ? this.onChecked : this.onUnChecked).call(this);
		this.onCheckChanged.call(this);
		this.redraw();
	}

	get value() { return this._checked ? '1' : '0'; }
	/** @param {any} v true, 1, "1", "true" or "yes" check the box */
	set value(v) { this.checked = v === true || v === 1 || /^(1|true|yes)$/i.test(String(v)); }
}

/** A check box (or radio button) with a clickable caption docked beside it. */
class LabeledToggle extends Base {
	constructor(parent, name, ToggleClass) {
		super(parent, name);
		this.setSize(200, 19);
		this._toggle = new ToggleClass(this);
		this._toggle.dock = Pos.Left;
		this._toggle.margin = [0, 2, 2, 2];
		this._label = new LabelClickable(this);
		this._label.dock = Pos.Fill;
		this._label.onPress.add(() => this._toggle.press());
	}

	get label() { return this._label; }
	get text() { return this._label.text; }
	set text(t) { this._label.text = t; }
	get checked() { return this._toggle.checked; }
	set checked(b) { this._toggle.checked = b; }
	get value() { return this._toggle.value; }
	set value(v) { this._toggle.value = v; }
}

export class CheckBoxWithLabel extends LabeledToggle {
	constructor(parent, name) {
		super(parent, name, CheckBox);
		this._keyHeld = false;
	}
	get checkbox() { return this._toggle; }
	get onCheckChanged() { return this._toggle.onCheckChanged; }
	get onChecked() { return this._toggle.onChecked; }
	get onUnChecked() { return this._toggle.onUnChecked; }
	onKeySpace(down) {
		const held = this._keyHeld;
		this._keyHeld = down;
		if (!down && held && !this.disabled) this._toggle.toggle();
		return true;
	}
	onLostKeyboardFocus() {
		this._keyHeld = false;
		super.onLostKeyboardFocus();
	}
}

export class RadioButton extends CheckBox {
	render(skin) { skin.drawRadioButton(this, this._checked, this.isArmed); }
	get allowUncheck() { return false; }
}

export class LabeledRadioButton extends LabeledToggle {
	constructor(parent, name) {
		super(parent, name, RadioButton);
		this._label.text = 'Radio Button';
	}
	get radioButton() { return this._toggle; }
	select() { this._toggle.checked = true; }
	onKeySpace(down) {
		if (down && !this.disabled) this._toggle.checked = true;
		return true;
	}
	renderFocus(skin) {
		if (State.keyboardFocus !== this || !this._tabable) return;
		skin.drawKeyboardHighlight(this, 0, 0, this._w, this._h, 0);
	}
}

/** A group of mutually exclusive radio buttons (Gwen::Controls::RadioButtonController). */
export class RadioButtonController extends Base {
	constructor(parent, name) {
		super(parent, name);
		this._selected = null;
		this.onSelectionChange = new Event();
	}

	/** The selected LabeledRadioButton, or null. */
	get selected() { return this._selected; }
	get selectedName() { return this._selected?.name ?? ''; }
	get selectedLabel() { return this._selected?.label.text ?? ''; }

	/** @returns {LabeledRadioButton} */
	addOption(text, optionName = '') {
		const option = new LabeledRadioButton(this, optionName);
		option.label.text = text;
		option.radioButton.onChecked.add(this.#radioChecked, this);
		option.dock = Pos.Top;
		option.margin = [0, 1, 0, 1];
		this.invalidate();
		return option;
	}

	#radioChecked(radio) {
		for (const child of this.children) {
			if (!(child instanceof LabeledRadioButton)) continue;
			if (child.radioButton === radio) this._selected = child;
			else child.radioButton.checked = false;
		}
		this.onSelectionChange.call(this);
	}
}
