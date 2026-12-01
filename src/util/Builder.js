import { Color, Pos } from '../core/types.js';
import { Event } from '../core/Event.js';
import { ControlFactory } from './ControlFactory.js';

const DOCK = { None: Pos.None, Left: Pos.Left, Right: Pos.Right, Top: Pos.Top, Bottom: Pos.Bottom, Fill: Pos.Fill };
const ALIGN = {
	Left: Pos.Left, Right: Pos.Right, Top: Pos.Top, Bottom: Pos.Bottom, Center: Pos.Center,
	CenterH: Pos.CenterH, CenterV: Pos.CenterV, Middle: Pos.CenterV,
};
/** Keys that are instructions to the builder rather than properties. */
const RESERVED = new Set(['type', 'children', 'on', 'items', 'ref', 'tab', 'bounds', 'pos', 'size', 'init']);

/** Types the builder knows by name, besides the ControlFactory's. */
const types = new Map();

/**
 * Makes control classes available to build() by name:
 * `registerTypes(G)` registers every class exported by the library.
 */
export function registerTypes(namespace) {
	for (const [name, value] of Object.entries(namespace)) {
		if (typeof value === 'function' && /^[A-Z]/.test(name)) types.set(name, value);
	}
}

function create(type, parent) {
	if (typeof type === 'function') return new type(parent);
	const Type = types.get(type);
	if (Type) return new Type(parent);
	const control = ControlFactory.create(type, parent);
	if (!control) throw new Error(`build(): unknown control type "${type}" (registerTypes(G) makes every class available)`);
	return control;
}

const flags = (spec, table) =>
	typeof spec === 'number' ? spec : String(spec).split(/[\s|,]+/).filter(Boolean).reduce((m, n) => m | (table[n] ?? 0), 0);

/** Assigns one property, converting common shorthands. */
function assign(control, key, value) {
	if (key === 'dock') return void (control.dock = typeof value === 'string' ? DOCK[value] ?? Pos.None : value);
	if (key === 'alignment') return void (control.alignment = flags(value, ALIGN));
	const current = control[key];
	if (typeof current === 'function') {
		// A method: { setRange: [0, 10] } calls control.setRange(0, 10).
		return void current.apply(control, Array.isArray(value) ? value : [value]);
	}
	if (current instanceof Color || /colou?r$/i.test(key)) {
		if (value !== null && !(value instanceof Color)) value = Color.from(value);
	}
	control[key] = value;
}

/** Subscribes `fn` to an event given by short name: press → onPress, textChanged → onTextChanged. */
function listen(control, name, fn) {
	const key = name.startsWith('on') ? name : `on${name[0].toUpperCase()}${name.slice(1)}`;
	const event = control[key];
	if (!(event instanceof Event)) throw new Error(`build(): ${control.constructor.name} has no event "${key}"`);
	event.add(fn);
}

/**
 * Builds controls from a plain description and returns the root.
 *
 *     const refs = {};
 *     build(canvas, {
 *       type: 'WindowControl', title: 'Export', bounds: [40, 40, 320, 180], name: 'export',
 *       children: [
 *         { type: 'Label', text: 'File name', dock: 'Top' },
 *         { type: 'TextBox', name: 'file', dock: 'Top', text: 'scene.glb' },
 *         { type: 'ComboBox', dock: 'Top', items: ['glTF', 'OBJ'], on: { selection: c => … } },
 *         { type: 'Button', text: 'Export', dock: 'Bottom', on: { press: () => save(refs.file.text) } },
 *       ],
 *     }, refs);
 *
 * Keys of a description:
 *  - type: a class, a ControlFactory name, or a name registered with registerTypes()
 *  - any property of the control (`dock`, `margin`, `text`, `tabable`, …); dock and alignment take
 *    names ("Fill", "Left|CenterV"), colours any colour value; a method name calls it ({ setRange: [0, 1] })
 *  - bounds [x, y, w, h], pos [x, y], size [w, h]
 *  - on: { eventName: handler }, with or without the "on" prefix
 *  - items: entries for list-like controls (ComboBox, ListBox, Menu): strings or { text, name }
 *  - children: nested descriptions; in a TabControl, a child with `tab: 'Caption'` becomes a page
 *  - name: also stores the control in `refs` under that name; ref: a function called with the control
 *  - init: a function called with the control once it is built
 */
export function build(parent, spec, refs = {}) {
	if (Array.isArray(spec)) return spec.map(s => build(parent, s, refs));
	const control = create(spec.type ?? 'Base', parent);
	for (const [key, value] of Object.entries(spec)) {
		if (!RESERVED.has(key)) assign(control, key, value);
	}
	if (spec.bounds) control.setBounds(...spec.bounds);
	if (spec.pos) control.setPos(...spec.pos);
	if (spec.size) control.setSize(...spec.size);
	for (const [name, fn] of Object.entries(spec.on ?? {})) listen(control, name, fn);
	for (const item of spec.items ?? []) {
		if (typeof item === 'string') control.addItem(item, item);
		else control.addItem(item.text, item.name ?? item.text);
	}
	for (const child of spec.children ?? []) {
		if (child.tab !== undefined && typeof control.addPage === 'function') {
			const page = control.addPage(child.tab).page;
			build(page, { ...child, tab: undefined, type: child.type ?? 'Base', dock: child.dock ?? 'Fill' }, refs);
		} else {
			build(control, child, refs);
		}
	}
	if (spec.name) refs[spec.name] = control;
	spec.ref?.(control);
	spec.init?.(control);
	return control;
}
