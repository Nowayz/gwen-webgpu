import { Color, Font, Margin, Pos } from '../core/types.js';
import { Base } from '../controls/Base.js';
import { Label } from '../controls/Label.js';
import { Button, LabelClickable } from '../controls/Button.js';
import { CheckBox, CheckBoxWithLabel } from '../controls/CheckBox.js';
import { TextBox, TextBoxMultiline } from '../controls/TextBox.js';
import { MenuStrip } from '../controls/Menu.js';
import { ListBox } from '../controls/ListBox.js';
import { ComboBox } from '../controls/ComboBox.js';
import { ImagePanel } from '../controls/ImagePanel.js';
import { HorizontalSlider } from '../controls/Slider.js';
import { SplitterVertical } from '../controls/Splitters.js';
import { FilePicker, FolderPicker, PageControl, ProgressBar, Rectangle } from '../controls/Misc.js';

/**
 * Reflection over controls for editors and serialisation (Gwen::ControlFactory).
 *
 * A factory knows how to create one kind of control and which of its
 * properties can be read and written as strings. Factories chain to a base
 * factory, so a Button also exposes Label and Base properties.
 */

/** Key under which a control created by a factory remembers that factory in `userData`. */
export const FACTORY_KEY = 'ControlFactory';
const PAGE_KEY = 'ParentPage';

const ints = (str, count) => {
	const n = String(str).trim().split(/\s+/).map(v => Number.parseInt(v, 10));
	return n.length === count && n.every(Number.isFinite) ? n : null;
};

/** One string-typed property of a control. */
export class FactoryProperty {
	/**
	 * @param {string} name
	 * @param {string} description
	 * @param {{ get: (c: any) => string, set: (c: any, v: string) => void,
	 *           options?: string[], nums?: string[],
	 *           numGet?: (c: any, i: number) => number, numSet?: (c: any, i: number, v: number) => void }} def
	 */
	constructor(name, description, def) {
		this.name = name;
		this.description = description;
		this.getValue = def.get;
		this.setValue = def.set;
		/** The allowed values, for enumerated properties. */
		this.options = def.options ?? [];
		/** Names of the numeric components, for properties such as "x y". */
		this.numNames = def.nums ?? [];
		this.numGet = def.numGet ?? (() => 0);
		this.numSet = def.numSet ?? (() => {});
	}
	get numCount() { return this.numNames.length; }
	numSetByName(control, name, value) {
		const i = this.numNames.indexOf(name);
		if (i >= 0) this.numSet(control, i, value);
	}
}

const bool = (name, description, get, set) =>
	new FactoryProperty(name, description, { get: c => (get(c) ? 'true' : 'false'), set: (c, v) => set(c, v === 'true'), options: ['false', 'true'] });

/** Builds a property made of several integers ("10 20"), addressable one component at a time. */
const vector = (name, description, nums, read, write) => new FactoryProperty(name, description, {
	nums,
	get: c => read(c).join(' '),
	set: (c, v) => { const n = ints(v, nums.length); if (n) write(c, n); },
	numGet: (c, i) => read(c)[i],
	numSet: (c, i, v) => { const n = read(c); n[i] = v; write(c, n); },
});

export class ControlFactoryBase {
	/**
	 * @param {string} name type name; also what ImportExport writes as "Type"
	 * @param {string} baseName name of the factory whose properties are inherited
	 * @param {(parent: Base) => Base|null} create
	 * @param {FactoryProperty[]} [properties]
	 */
	constructor(name, baseName, create, properties = []) {
		this.name = name;
		this.baseName = baseName;
		this.createInstance = create;
		this.properties = properties;
	}

	get baseFactory() { return this.baseName ? ControlFactory.find(this.baseName) : null; }

	/** Own properties followed by inherited ones. */
	get allProperties() { return [...this.properties, ...(this.baseFactory?.allProperties ?? [])]; }

	getProperty(name) { return this.properties.find(p => p.name === name) ?? this.baseFactory?.getProperty(name) ?? null; }
	setControlValue(control, name, value) { this.getProperty(name)?.setValue(control, value); }

	/** Parents `child` to `control`; `where` is a drop Point or a page number. */
	addChild(control, child, _where = 0) { child.setParent(control); }
	/** Lets a container react to a click on one of its own parts in an editor. */
	childTouched(_control, _child) { return false; }

	setParentPage(control, page) { control.userData.set(PAGE_KEY, page); }
	getParentPage(control) { return control.userData.get(PAGE_KEY) ?? 0; }
}

const align = (name, flags) => {
	const mask = Object.values(flags).reduce((a, b) => a | b, 0), names = Object.keys(flags);
	return new FactoryProperty(name, name, {
		options: names,
		get: c => names.find(n => c.alignment & flags[n]) ?? names[0],
		set: (c, v) => { if (v in flags) c.alignment = (c.alignment & ~mask) | flags[v]; },
	});
};
const refont = (c, change) => {
	const f = c.font, next = { facename: f.facename, size: f.size, bold: f.bold, ...change };
	if (next.facename !== f.facename || next.size !== f.size || next.bold !== f.bold) c.font = new Font(next.facename, next.size, next.bold);
};
const DOCKS = { None: Pos.None, Left: Pos.Left, Right: Pos.Right, Top: Pos.Top, Bottom: Pos.Bottom, Fill: Pos.Fill };

class PageControlFactory extends ControlFactoryBase {
	childTouched(control, child) {
		if (child !== control.nextButton && child !== control.backButton) return false;
		child.doAction();
		return true;
	}
	addChild(control, child, where = 0) {
		let page = typeof where === 'number' ? where : control.pageNumber;
		if (!control.getPage(page)) page = 0;
		this.setParentPage(child, page);
		child.setParent(control.getPage(page));
	}
}

class SplitterFactory extends ControlFactoryBase {
	/** @param {any} control @param {Base} child @param {any} [where] */
	addChild(control, child, where = 0) {
		if (typeof where === 'number') return child.setParent(control);
		if (where.y < control.splitterPos) control.setPanels(child, null); else control.setPanels(null, child);
	}
}

const sized = (Type, w, h, init) => parent => {
	const c = new Type(parent);
	c.setSize(w, h);
	init?.(c);
	return c;
};

export const ControlFactory = {
	/** @type {ControlFactoryBase[]} */
	list: [],

	register(factory) {
		this.list = this.list.filter(f => f.name !== factory.name);
		this.list.push(factory);
		return factory;
	},
	find(name) { return this.list.find(f => f.name === name) ?? null; },

	/** Creates a control through its factory and tags it so that it can be exported. */
	create(name, parent) {
		const factory = this.find(name), control = factory?.createInstance(parent);
		control?.userData.set(FACTORY_KEY, factory);
		return control ?? null;
	},

	/** Creates a sibling of `source` with the same property values. */
	clone(source, factory = source.userData.get(FACTORY_KEY)) {
		const control = factory.createInstance(source.parent);
		for (const prop of factory.allProperties) prop.setValue(control, prop.getValue(source));
		control.userData.set(FACTORY_KEY, factory);
		return control;
	},
};

const F = (name, baseName, create, properties = []) => ControlFactory.register(new ControlFactoryBase(name, baseName, create, properties));

F('Base', '', sized(Base, 100, 100), [
	new FactoryProperty('ControlName', "The control's name", { get: c => c.name, set: (c, v) => { c.name = v; } }),
	new FactoryProperty('Dock', 'How the control is to be docked', {
		options: Object.keys(DOCKS),
		get: c => Object.keys(DOCKS).find(k => DOCKS[k] === c.dock) ?? 'None',
		set: (c, v) => { if (v in DOCKS) c.dock = DOCKS[v]; },
	}),
	vector('Position', 'Sets the position of the control', ['x', 'y'], c => [c.x, c.y], (c, [x, y]) => c.setPos(x, y)),
	vector('Size', 'The width and height of the control', ['w', 'h'], c => [c.width, c.height], (c, [w, h]) => c.setSize(w, h)),
	vector('Margin', 'Sets the margin of a docked control', ['left', 'top', 'right', 'bottom'],
		c => [c.margin.left, c.margin.top, c.margin.right, c.margin.bottom], (c, n) => { c.margin = new Margin(...n); }),
]);

F('Label', 'Base', sized(Label, 100, 20, c => { c.text = 'New Label'; }), [
	new FactoryProperty('Text', 'The text, or label of the control', {
		get: c => c.text.replace(/\n/g, '\\n').replace(/\t/g, '\\t'),
		set: (c, v) => { c.text = v.replace(/\\n/g, '\n').replace(/\\t/g, '\t'); },
	}),
	new FactoryProperty('Font', 'The font name', { get: c => c.font.facename, set: (c, v) => { if (v) refont(c, { facename: v }); } }),
	new FactoryProperty('FontSize', 'The font size', {
		get: c => String(Math.trunc(c.font.size)),
		set: (c, v) => { const n = Number.parseInt(v, 10); if (Number.isFinite(n)) refont(c, { size: n }); },
	}),
	bool('FontBold', 'The font bold', c => c.font.bold, (c, b) => refont(c, { bold: b })),
	bool('Wrap', 'Wrap the text', c => c.wrap, (c, b) => { c.wrap = b; }),
	align('VerticalAlign', { Top: Pos.Top, Center: Pos.CenterV, Bottom: Pos.Bottom }),
	align('HorizontalAlign', { Left: Pos.Left, Center: Pos.CenterH, Right: Pos.Right }),
	vector('TextColor', 'The colour of the text', ['r', 'g', 'b', 'a'],
		c => { const k = c.textColor; return [k.r, k.g, k.b, k.a]; }, (c, n) => { c.textColor = new Color(...n); }),
]);

F('LabelClickable', 'Label', sized(LabelClickable, 100, 20, c => { c.text = 'LabelClickable'; }));
F('Button', 'Label', sized(Button, 100, 20, c => { c.text = 'New Button'; }));
F('TextBox', 'Label', sized(TextBox, 100, 20, c => { c.text = ''; }));
F('TextBoxMultiline', 'TextBox', sized(TextBoxMultiline, 100, 50, c => { c.text = ''; }));
F('CheckBox', 'Base', parent => new CheckBox(parent));
F('CheckBoxWithLabel', 'Base', parent => new CheckBoxWithLabel(parent), [
	new FactoryProperty('CheckboxText', 'The text, or label of the control', { get: c => c.label.text, set: (c, v) => { c.label.text = v; } }),
]);
F('MenuStrip', 'Base', parent => new MenuStrip(parent));
F('ListBox', 'Base', sized(ListBox, 100, 100));
F('ComboBox', 'Base', sized(ComboBox, 100, 20));
F('ImagePanel', 'Base', sized(ImagePanel, 100, 20), [
	new FactoryProperty('ImageName', 'The URL of the image', { get: c => c.image, set: (c, v) => c.setImage(v) }),
	bool('Stretch', 'Stretch the image over the control', c => c.stretch, (c, b) => { c.stretch = b; }),
]);
F('FilePicker', 'Base', sized(FilePicker, 100, 20), [
	new FactoryProperty('FileType', 'In the format "PNG file | *.png"', { get: c => c.fileType, set: (c, v) => { c.fileType = v; } }),
]);
F('FolderPicker', 'Base', sized(FolderPicker, 100, 20));
F('Rectangle', 'Base', sized(Rectangle, 100, 100), [
	vector('Color', "Rectangle's background colour", ['r', 'g', 'b', 'a'],
		c => { const k = c.color; return [k.r, k.g, k.b, k.a]; }, (c, n) => { c.color = new Color(...n); }),
]);
F('ProgressBar', 'Base', sized(ProgressBar, 200, 20), [
	new FactoryProperty('CycleSpeed', 'Fractions per second the bar cycles at', {
		get: c => String(c.cycleSpeed),
		set: (c, v) => { const n = Number.parseFloat(v); if (Number.isFinite(n)) c.cycleSpeed = n; },
	}),
]);
const sliderRange = (name, description, read, write) => new FactoryProperty(name, description, {
	get: c => String(read(c)),
	set: (c, v) => { const n = Number.parseFloat(v); if (Number.isFinite(n) && n !== read(c)) write(c, n); },
});
F('HorizontalSlider', 'Base', sized(HorizontalSlider, 100, 20, c => c.setRange(0, 1)), [
	sliderRange('Min', 'The minimum value', c => c.min, (c, n) => c.setRange(n, c.max)),
	sliderRange('Max', 'The maximum value', c => c.max, (c, n) => c.setRange(c.min, n)),
]);
ControlFactory.register(new PageControlFactory('PageControl', 'Base', sized(PageControl, 300, 300, c => { c.pageCount = 1; }), [
	new FactoryProperty('NumPages', 'The number of pages we have', {
		get: c => String(c.pageCount),
		set: (c, v) => { const n = Number.parseInt(v, 10); if (Number.isFinite(n)) c.pageCount = n; },
	}),
	new FactoryProperty('FinishName', 'The name of the finish button', { get: c => c.finishButton.name, set: (c, v) => { c.finishButton.name = v; } }),
]));
ControlFactory.register(new SplitterFactory('VerticalSplitter', 'Base', sized(SplitterVertical, 200, 200)));
// The designer's document root: it is described and exported, never instantiated.
F('DesignerCanvas', 'Base', () => null);
