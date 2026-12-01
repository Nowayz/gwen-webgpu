/** A de-duplicated list of controls that can be manipulated as a group (Gwen::ControlList). */
export class ControlList {
	constructor(controls = []) {
		this.list = [];
		this.add(controls);
	}

	/** @param control a control, an array of controls or another ControlList */
	add(control) {
		if (control instanceof ControlList) control = control.list;
		if (Array.isArray(control)) {
			for (const c of control) this.add(c);
		} else if (control && !this.list.includes(control)) {
			this.list.push(control);
		}
		return this;
	}
	remove(control) { this.list = this.list.filter(c => c !== control); return this; }
	contains(control) { return this.list.includes(control); }
	clear() { this.list = []; }
	get length() { return this.list.length; }
	[Symbol.iterator]() { return this.list[Symbol.iterator](); }

	enable() { for (const c of this.list) c.disabled = false; }
	disable() { for (const c of this.list) c.disabled = true; }
	show() { for (const c of this.list) c.show(); }
	hide() { for (const c of this.list) c.hide(); }
	moveBy(dx, dy) { for (const c of this.list) c.moveBy(dx, dy); }
	doAction() { for (const c of this.list) c.doAction(); }
	setAction(fn, owner, data) { for (const c of this.list) c.setAction(fn, owner, data); }

	/** Value of the first control in the list. */
	get value() { return this.list.length ? this.list[0].value : ''; }
	set value(v) { for (const c of this.list) c.value = v; }
}
