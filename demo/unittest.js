// The GWEN unit test, rebuilt on the JavaScript port. Every control family has a page.
import * as G from '../src/index.js';

const { Pos, Color, Colors } = G;
const ASSETS = new URL('./assets/', import.meta.url).href;

/**
 * One page of the unit test. The pages place their controls at fixed positions, so a page
 * scrolls when the window (or a large interface scale) leaves it less room than it needs.
 */
class Unit extends G.ScrollControl {
	constructor(parent, app) {
		super(parent);
		this.app = app;
		this.dock = Pos.Fill;
		this.innerPanel.margin = 0;
		this.build();
	}
	print(text) { this.app.print(text); }
	build() {}
}

const units = {};
const unit = (category, name, build) => { (units[category] ??= {})[name] = class extends Unit { build() { build(this, this); } }; };

// ------------------------------------------------------------------------------------------- Basic

unit('Basic', 'Button', (u) => {
	const a = new G.Button(u).set({ text: 'Event Tester' });
	a.setBounds(200, 30, 300, 200);
	a.onPress.add(() => u.print('Button Pressed (using onPress)'));
	a.onDown.add(() => u.print('Button Down (using onDown)'));
	a.onUp.add(() => u.print('Button Up (using onUp)'));
	const b = new G.Button(u).set({ text: 'Unicode: ƀƢǄбп éñ ☃' });
	b.setPos(0, 20);
	b.sizeToContents();
	const c = new G.Button(u).set({ text: 'Image Button' });
	c.setImage(ASSETS + 'test16.png');
	c.setBounds(0, 40, 120, 20);
	const d = new G.Button(u).set({ text: 'Toggle Me', isToggle: true });
	d.setPos(0, 80);
	d.onToggleOn.add(() => u.print('Button Toggled ON'));
	d.onToggleOff.add(() => u.print('Button Toggled Off'));
	new G.Button(u).set({ text: 'Disabled :D', disabled: true }).setPos(0, 110);
	const e = new G.Button(u).set({ text: 'With Tooltip' });
	e.setPos(0, 140);
	e.setToolTip('This is a tooltip!');
	const f = new G.Button(u).set({ text: 'Accelerator: Ctrl + B' });
	f.setBounds(0, 170, 140, 20);
	f.addAccelerator('Ctrl + B');
	f.onPress.add(() => u.print('Accelerated press'));
});

unit('Basic', 'Label', (u) => {
	const add = (text, y, tweak) => {
		const l = new G.Label(u).set({ text });
		tweak?.(l);
		l.sizeToContents();
		l.setPos(10, y);
		return l;
	};
	add('Standard label', 10);
	add('Chinese: 常用國字標準字體表', 30);
	add('Japanese: 生むぎ　生ごめ　生たまご', 50);
	add('Arabic: الآن لحضور المؤتمر', 70);
	add('Wow, coloured text', 110, l => { l.textColor = new Color(0, 0, 255); });
	add('Coloured text is cool', 130, l => { l.textColor = new Color(0, 150, 0); });
	add('Bright / dark / highlight', 150, l => l.makeColorHighlight());
	add('Custom font (Georgia 20)', 180, l => l.setFont('Georgia', 20));
	add('Bold Comic-ish 25', 215, l => l.setFont('Trebuchet MS', 25, true));
	const rich = new G.RichLabel(u);
	rich.setBounds(260, 10, 280, 200);
	rich.addText('RichLabel: ', new Color(200, 0, 0), new G.Font('Arial', 16, true));
	rich.addText('runs of differently coloured text that wrap inside the control. ', new Color(30, 30, 30));
	rich.addText('Blue run. ', new Color(0, 60, 220));
	rich.addLineBreak();
	rich.addText('After an explicit line break.', new Color(0, 130, 0));
});

unit('Basic', 'LabelMultiline', (u) => {
	const text = 'This label wraps: Ethernet is a family of computer networking technologies for local area networks. ' +
		'It was commercially introduced in 1980 and standardised in 1983.\n\nNew paragraphs are honoured too.';
	const l = new G.Label(u).set({ text, wrap: true });
	l.setBounds(10, 10, 250, 200);
	const box = new G.TextBoxMultiline(u).set({ text });
	box.setBounds(280, 10, 260, 200);
	box.onTextChanged.add(() => u.print(`Multiline text is now ${box.text.length} characters`));
});

// ------------------------------------------------------------------------------- Non-Interactive

unit('Non-Interactive', 'ProgressBar', (u) => {
	const bar = (x, y, w, h, value, tweak) => {
		const p = new G.ProgressBar(u);
		p.setBounds(x, y, w, h);
		tweak?.(p);
		p.value = value;
		return p;
	};
	bar(110, 20, 200, 20, 0.27);
	bar(110, 50, 200, 20, 0.66, p => { p.alignment = Pos.Right | Pos.CenterV; });
	bar(110, 80, 200, 20, 0.88, p => { p.alignment = Pos.Left | Pos.CenterV; });
	bar(110, 110, 200, 20, 0.2, p => { p.autoLabel = false; p.text = '40,245 MB'; });
	bar(110, 140, 200, 20, 1, p => { p.autoLabel = false; });
	bar(110, 170, 200, 20, 0, p => { p.autoLabel = false; });
	bar(110, 200, 200, 20, 0.5, p => { p.autoLabel = false; p.cycleSpeed = 0.5; });
	// Upright bars: wide enough for their percentage, or (the thin one) without it.
	[[10, 0.25, 34], [50, 0.4, 34], [90, 0.65, 12]].forEach(([x, v, w]) => bar(x, 20, w, 200, v, p => p.setVertical()));
});

unit('Non-Interactive', 'GroupBox', (u) => {
	const g = new G.GroupBox(u).set({ text: 'Group Box' });
	g.setBounds(10, 10, 220, 120);
	new G.CheckBoxWithLabel(g).set({ text: 'Children live in the inner panel', dock: Pos.Top });
	new G.Button(g).set({ text: 'A docked button', dock: Pos.Bottom });
	const h = new G.GroupBox(u).set({ text: 'Bigger font' });
	h.setFont('Arial', 16, true);
	h.setBounds(250, 10, 200, 120);
});

unit('Non-Interactive', 'ImagePanel', (u) => {
	const a = new G.ImagePanel(u);
	a.setImage(ASSETS + 'gwen.png');
	a.setBounds(10, 10, 100, 100);
	const b = new G.ImagePanel(u);
	b.setImage(ASSETS + 'gwen.png');
	b.setBounds(120, 10, 200, 100);
	const c = new G.ImagePanel(u);
	c.setImage(ASSETS + 'missing-on-purpose.png');
	c.setBounds(330, 10, 60, 60);
	const d = new G.ImagePanel(u);
	d.setImage(ASSETS + 'gwen.png');
	d.setUV(0.25, 0.25, 0.75, 0.75);
	d.setBounds(400, 10, 100, 100);
	new G.Label(u).set({ text: 'natural, stretched, missing (red), cropped by UV' }).setBounds(10, 115, 400, 20);
});

unit('Non-Interactive', 'StatusBar', (u) => {
	const bar = new G.StatusBar(u).set({ text: 'A status bar docked to the bottom of this page' });
	const l = new G.Label(u).set({ text: 'Label added to the right' });
	l.sizeToContents();
	bar.addControl(l, true);
	const tools = new G.ToolBarStrip(u).set({ dock: Pos.Top });
	for (const name of ['New', 'Open', 'Save']) tools.add(name, ASSETS + 'test16.png').onPress.add(() => u.print(`Toolbar: ${name}`));
});

// -------------------------------------------------------------------------------------- Controls

unit('Controls', 'ComboBox', (u) => {
	const a = new G.ComboBox(u);
	a.setBounds(50, 50, 200, 20);
	['Option One', 'Number Two', '3oo', 'Four Legs', 'Five Birds', 'Six Six Six'].forEach((t, i) => a.addItem(t, `opt${i + 1}`));
	a.onSelection.add(() => u.print(`Combo Changed: ${a.selectedItem.text} (${a.selectedItem.name})`));
	const b = new G.ComboBox(u);
	b.setBounds(50, 100, 200, 20);
	b.addItem('Disabled');
	b.disabled = true;
});

unit('Controls', 'TextBox', (u) => {
	const a = new G.TextBox(u).set({ text: 'Type something here' });
	a.setPos(10, 10);
	a.onTextChanged.add(() => u.print(`Textbox Edit: [${a.text}]`));
	a.onReturnPressed.add(() => u.print(`Textbox Submit: [${a.text}]`));
	const b = new G.TextBox(u).set({ text: 'Normal Everyday Label' });
	b.setPos(10, 35);
	const c = new G.TextBox(u).set({ text: 'Select All Text On Focus', selectAllOnFocus: true });
	c.setPos(10, 60);
	const d = new G.TextBox(u).set({ text: 'Different Coloured Text, for some reason', textColor: new Color(255, 0, 255) });
	d.setPos(10, 85);
	const e = new G.TextBoxNumeric(u).set({ text: '2004' });
	e.setPos(10, 110);
	const f = new G.TextBox(u).set({ text: 'Different Font' });
	f.setFont('Impact', 22);
	f.setBounds(10, 135, 200, 32);
	const p = new G.PasswordTextBox(u).set({ text: 'secret' });
	p.setPos(10, 175);
	const g = new G.TextBox(u).set({ text: 'Read only (select and copy me)', editable: false });
	g.setPos(10, 200);
	const picker = new G.FilePicker(u);
	picker.setBounds(230, 10, 220, 20);
	picker.onFileChanged.add(() => u.print(`File picked: ${picker.fileName}`));
	const folder = new G.FolderPicker(u);
	folder.setBounds(230, 35, 220, 20);
	folder.onFolderChanged.add(() => u.print(`Folder picked: ${folder.folder}`));
	const field = new G.TextBox(u);
	field.setSize(220, 20);
	G.FieldLabel.setup(field, 'Field label').setPos(230, 60);
});

unit('Controls', 'ListBox', (u) => {
	const a = new G.ListBox(u);
	a.setBounds(10, 10, 100, 200);
	['First', 'Blue', 'Yellow', 'Orange', 'Brown', 'Black', 'Green', 'Dog', 'Cat Blue', 'Shoes', 'Shirts', 'Chair', 'Last'].forEach(t => a.addItem(t));
	a.selectByString('Bl*', true);
	a.allowMultiSelect = true;
	a.onRowSelected.add(() => u.print(`Listbox Item Selected: ${a.selectedRow?.getText(0)}`));
	const b = new G.ListBox(u);
	b.setBounds(120, 10, 200, 200);
	b.columnCount = 3;
	b.allowMultiSelect = true;
	b.addItem('Baked Beans').setCellText(1, 'Heinz');
	const row = b.addItem('Fresh Kippers');
	row.setCellText(1, 'Aldi');
	row.setCellText(2, '£2.00');
	b.addItem('Fairy Liquid').setCellText(1, 'P&G');
	const c = new G.ListBox(u);
	c.setBounds(330, 10, 180, 200);
	c.columnCount = 2;
	c.setColumnWidth(0, 60);
	for (let i = 0; i < 4; i++) {
		const r = c.addItem(`Row ${i}`);
		const combo = new G.ComboBox(c);
		['A', 'B', 'C'].forEach(t => combo.addItem(t));
		combo.dock = Pos.Fill;
		r.setCellContents(1, combo, true);
	}
});

unit('Controls', 'CrossSplitter', (u) => {
	const splitter = new G.CrossSplitter(u).set({ dock: Pos.Fill });
	splitter.margin = [0, 0, 0, 25];
	['TOP LEFT', 'TOP RIGHT', 'BOTTOM LEFT', 'BOTTOM RIGHT'].forEach((text, i) => {
		const b = new G.Button(splitter).set({ text });
		b.onPress.add(() => (splitter.isZoomed ? splitter.unZoom() : splitter.zoom(i)));
		splitter.setPanel(i, b);
	});
	const bar = new G.StatusBar(u);
	const size = new G.Button(bar).set({ text: 'Bar size 5 / 12', dock: Pos.Left });
	size.width = 110;
	size.onPress.add(() => { splitter.splitterSize = splitter.splitterSize === 5 ? 12 : 5; splitter.invalidate(); });
	const centre = new G.Button(bar).set({ text: 'Centre', dock: Pos.Left });
	centre.onPress.add(() => splitter.centerPanels());
	splitter.onZoomChange.add(() => u.print(splitter.isZoomed ? 'Splitter zoomed' : 'Splitter unzoomed'));
});

unit('Controls', 'Splitters', (u) => {
	const v = new G.SplitterVertical(u);
	v.setBounds(10, 10, 240, 220);
	v.setPanels(new G.Button(u).set({ text: 'Top (fixed 80)', dock: Pos.Fill }), new G.Button(u).set({ text: 'Bottom', dock: Pos.Fill }));
	v.setScaling(false, 80);
	const h = new G.SplitterHorizontal(u);
	h.setBounds(270, 10, 260, 220);
	h.setPanels(new G.Button(u).set({ text: 'Left', dock: Pos.Fill }), new G.Button(u).set({ text: 'Right (fixed 110)', dock: Pos.Fill }));
	h.setScaling(true, 110);
});

unit('Controls', 'RadioButton', (u) => {
	const rc = new G.RadioButtonController(u);
	rc.addOption('Option 1');
	rc.addOption('Option 2');
	rc.addOption('Option 3');
	rc.addOption('الآن لحضور');
	rc.setBounds(30, 30, 200, 200);
	rc.onSelectionChange.add(() => u.print(`RadioButton changed (using 'onSelectionChange'): ${rc.selectedLabel}`));
});

unit('Controls', 'Checkbox', (u) => {
	const a = new G.CheckBox(u);
	a.setPos(10, 10);
	a.onChecked.add(() => u.print('Checkbox Checked (using onChecked)'));
	a.onUnChecked.add(() => u.print('Checkbox Unchecked (using onUnChecked)'));
	a.onCheckChanged.add(() => u.print('Checkbox CheckChanged (using onCheckChanged)'));
	const b = new G.CheckBoxWithLabel(u).set({ text: 'Labeled CheckBox' });
	b.setPos(10, 30);
	b.checkbox.onCheckChanged.add(() => u.print(`Labeled checkbox is now ${b.checked}`));
	const c = new G.CheckBox(u).set({ disabled: true });
	c.setPos(10, 54);
	const d = new G.CheckBox(u).set({ checked: true, disabled: true });
	d.setPos(30, 54);
});

unit('Controls', 'Numeric', (u) => {
	const n = new G.NumericUpDown(u);
	n.setBounds(10, 10, 50, 20);
	n.value = 50;
	n.max = 1000;
	n.min = -1000;
	n.onChanged.add(() => u.print(`Numeric Value changed: ${n.value}`));
});

unit('Controls', 'Slider', (u) => {
	const slider = (Type, x, y, w, h, tweak) => {
		const s = new Type(u);
		s.setBounds(x, y, w, h);
		tweak?.(s);
		s.onValueChanged.add(() => u.print(`Slider Value: ${s.value.toFixed(2)}`));
		return s;
	};
	slider(G.HorizontalSlider, 10, 10, 150, 20, s => { s.setRange(0, 100); s.value = 25; });
	slider(G.HorizontalSlider, 10, 40, 150, 20, s => { s.setRange(0, 100); s.value = 20; s.notchCount = 10; s.clampToNotches = true; });
	slider(G.VerticalSlider, 180, 10, 20, 200, s => { s.setRange(0, 100); s.value = 25; });
	slider(G.VerticalSlider, 220, 10, 20, 200, s => { s.setRange(0, 100); s.value = 20; s.notchCount = 10; s.clampToNotches = true; });
});

unit('Controls', 'MenuStrip', (u) => {
	const strip = new G.MenuStrip(u);
	const pick = item => u.print(`Menu Selected: ${item.text}`);
	const file = strip.addItem('File').menu;
	file.addItem('New', ASSETS + 'test16.png', 'Ctrl + N').setAction(pick);
	file.addItem('Load', ASSETS + 'test16.png', 'Ctrl + L').setAction(pick);
	file.addItem('Save', '', 'Ctrl + S').setAction(pick);
	file.addItem('Save As..', '', 'Ctrl + Shift + S').setAction(pick);
	file.addDivider();
	file.addItem('Quit', '', 'Ctrl + Q').setAction(pick);
	const unicode = strip.addItem('пиратство').menu;
	unicode.addItem('儙 充分').setAction(pick);
	unicode.addItem('الآن').setAction(pick);
	const sub = strip.addItem('Submenu').menu;
	const checkable = sub.addItem('Checkable');
	checkable.checkable = true;
	checkable.checked = true;
	checkable.onCheckChange.add(() => u.print(`Checkable is now ${checkable.checked}`));
	const two = sub.addItem('Two').menu;
	two.addItem('Two.One').setAction(pick);
	two.addItem('Two.Two').setAction(pick);
	const deep = two.addItem('Two.Three').menu;
	for (let i = 1; i <= 4; i++) deep.addItem(`Two.Three.${i}`).setAction(pick);
	sub.addItem('Three').setAction(pick);
	const hint = new G.Label(u).set({ text: 'Right-click anywhere on this page for a context menu.' });
	hint.setBounds(10, 40, 400, 20);
	// The page is a scroll area: its inner panel is the surface that is clicked.
	u.innerPanel.onMouseClickRight = (_x, _y, down) => {
		if (down) return;
		const menu = new G.Menu(u.canvas).set({ deleteOnClose: true });
		for (const t of ['Cut', 'Copy', 'Paste']) menu.addItem(t).setAction(pick);
		menu.open();
	};
});

// ------------------------------------------------------------------------------------ Containers

unit('Containers', 'Window', (u) => {
	let count = 0;
	const open = modal => {
		const w = new G.WindowControl(u.canvas).set({ title: `Window ${++count}`, deleteOnClose: true });
		w.setBounds(200 + (count % 6) * 24, 100 + (count % 6) * 24, 220, 160);
		new G.Button(w).set({ text: 'I live in the window', dock: Pos.Top });
		new G.TextBox(w).set({ text: 'So do I', dock: Pos.Top }).margin = [0, 4, 0, 0];
		w.onWindowClosed.add(() => u.print(`${w.title} closed`));
		if (modal) w.makeModal(true);
	};
	const a = new G.Button(u).set({ text: 'Normal Window' });
	a.setPos(10, 10);
	a.onPress.add(() => open(false));
	const b = new G.Button(u).set({ text: 'Modal Window' });
	b.setPos(120, 10);
	b.onPress.add(() => open(true));
	const c = new G.Button(u).set({ text: 'WindowCanvas' });
	c.setPos(230, 10);
	c.setToolTip('Opens a separate top-level canvas window');
	c.onPress.add(() => u.app.openWindowCanvas());
});

unit('Containers', 'TreeControl', (u) => {
	const make = (x, multi) => {
		const tree = new G.TreeControl(u);
		tree.setBounds(x, 10, 200, 220);
		tree.allowMultiSelect = multi;
		tree.addNode('Node One');
		const two = tree.addNode('Node Two');
		two.addNode('Node Two Inside');
		const inside = two.addNode('Eyes');
		inside.addNode('Brown').addNode('Dark').addNode('Darker');
		inside.addNode('Blue');
		two.addNode('More');
		tree.addNode('Node Three');
		const many = tree.addNode('Many children');
		for (let i = 0; i < 14; i++) many.addNode(`Child ${i}`).onSelect.add(n => u.print(`Node selected: ${n.text}`));
		tree.expandAll();
		return tree;
	};
	make(10, false);
	make(230, true);
});

unit('Containers', 'Properties', (u) => {
	const props = new G.Properties(u);
	props.setBounds(10, 10, 220, 300);
	const changed = (row, info) => u.print(`Property '${row.label.text}' changed to '${info.string}'`);
	props.add('First Name').onChange.add(changed);
	props.add('Middle Name').onChange.add(changed);
	props.add('Last Name', 'Smith').onChange.add(changed);
	props.add('Enabled', new G.PropertyCheckbox(props), '1').onChange.add(changed);
	const combo = new G.PropertyComboBox(props);
	combo.comboBox.addItem('Option One', '1');
	combo.comboBox.addItem('Number Two', '2');
	combo.comboBox.addItem('Three Things', '3');
	props.add('ComboBox', combo, '2').onChange.add(changed);
	props.add('Colour', new G.PropertyColorSelector(props), '255 60 0').onChange.add(changed);
	props.add('File', new G.PropertyFile(props), 'readme.txt').onChange.add(changed);

	const tree = new G.PropertyTree(u);
	tree.setBounds(250, 10, 240, 300);
	const item = tree.add('Item');
	item.add('Name').onChange.add(changed);
	item.add('Kind', 'Weapon').onChange.add(changed);
	const pos = tree.add('Position');
	for (const axis of ['X', 'Y', 'Z']) pos.add(axis, '0').onChange.add(changed);
	tree.expandAll();
});

unit('Containers', 'TabControl', (u) => {
	const tabs = new G.TabControl(u);
	tabs.setBounds(10, 10, 300, 220);
	tabs.allowReorder = true;
	const home = tabs.addPage('Home');
	new G.Label(home.page).set({ text: 'Tabs can be dragged to reorder them.', dock: Pos.Top }).height = 18;
	const strip = new G.RadioButtonController(home.page).set({ dock: Pos.Top });
	strip.height = 90;
	strip.margin = [0, 8, 0, 0];
	[['Top', Pos.Top], ['Bottom', Pos.Bottom], ['Left', Pos.Left], ['Right', Pos.Right]].forEach(([name, pos], i) => {
		const option = strip.addOption(`Tabs on the ${name}`);
		option.radioButton.onChecked.add(() => tabs.setTabStripPosition(pos));
		if (i === 0) option.select();
	});
	for (const name of ['Controls', 'Red', 'Green', 'Blue', 'A much longer tab name']) {
		const b = new G.Button(u).set({ text: `Page of ${name}` });
		tabs.addPage(name, b);
	}
	const dock = new G.DockBase(u);
	dock.setBounds(330, 10, 260, 220);
	// Wide enough for both of its tabs: a strip that is too narrow scrolls instead.
	dock.leftDock.width = 120;
	dock.leftDock.tabControl.addPage('Dock A', new G.Button(u).set({ text: 'A' }));
	dock.leftDock.tabControl.addPage('Dock B', new G.Button(u).set({ text: 'B' }));
	new G.Label(dock).set({ text: 'DockBase centre', dock: Pos.Fill, alignment: Pos.Center });
});

unit('Containers', 'ScrollControl', (u) => {
	const variants = [
		['Twice As Big', 10, 10, c => {}],
		['Same Size', 110, 10, () => {}, 100, 100],
		['Wide', 210, 10, () => {}, 200, 50],
		['Tall', 310, 10, () => {}, 50, 200],
		['No H scroll', 410, 10, c => c.setScroll(false, true)],
		['Small', 10, 135, c => { c.autoHideBars = false; }, 50, 50],
		['Same Size', 110, 135, c => { c.autoHideBars = false; }, 100, 100],
	];
	for (const [text, x, y, tweak, w = 200, h = 200] of variants) {
		const c = new G.ScrollControl(u);
		c.setBounds(x, y, 100, 100);
		tweak(c);
		new G.Button(c).set({ text }).setBounds(0, 0, w, h);
	}
	new G.Label(u).set({ text: 'Bars that stay when the content fits (autoHideBars off):' }).setBounds(10, 115, 400, 16);
});

unit('Containers', 'PageControl', (u) => {
	const pages = new G.PageControl(u);
	pages.setBounds(10, 10, 320, 220);
	pages.pageCount = 4;
	for (let i = 0; i < 4; i++) {
		const b = new G.Button(pages.getPage(i)).set({ text: `This button is on page ${i + 1}`, dock: Pos.Fill });
		b.margin = [20, 20, 20, 20];
	}
	pages.onPageChanged.add((_c, info) => u.print(`PageControl: page ${info.integer + 1}`));
	pages.onFinish.add(() => u.print('PageControl: Finish'));
});

// ---------------------------------------------------------------------------------- Non-Standard

unit('Non-Standard', 'CollapsibleList', (u) => {
	const list = new G.CollapsibleList(u);
	list.setBounds(10, 10, 200, 250);
	for (const [name, entries] of [['Category One', ['Hello', 'Two', 'Three', 'Four']], ['Shopping', ['Special', 'Two Noses', 'Orange ears', 'Beer', 'Three Eyes', 'Special', 'Two Noses']], ['Category One', ['Normal', 'Special']]]) {
		const cat = list.add(name);
		for (const e of entries) cat.add(e);
	}
	list.onSelection.add(() => u.print(`CollapsibleList selection: ${list.selected?.text}`));
});

unit('Non-Standard', 'ColorPicker', (u) => {
	const rgb = new G.ColorPicker(u);
	rgb.setBounds(0, 10, 250, 150);
	rgb.onColorChanged.add(() => u.print(`ColorPicker: ${rgb.color}`));
	const hsv = new G.HSVColorPicker(u);
	hsv.setBounds(260, 10, 250, 150);
	hsv.onColorChanged.add(() => u.print(`HSVColorPicker: ${hsv.color}`));
	const swatch = new G.Rectangle(u);
	swatch.setBounds(260, 170, 250, 20);
	hsv.onColorChanged.add(() => { swatch.color = hsv.color; });
});

unit('Non-Standard', 'Factory & Layout', (u) => {
	const tiles = new G.LayoutTile(u).set({ dock: Pos.Top });
	tiles.height = 70;
	tiles.setTileSize(34, 34);
	for (let i = 0; i < 20; i++) new G.Button(tiles).set({ text: String(i) }).setSize(26, 26);
	const host = new G.Base(u).set({ dock: Pos.Fill });
	const button = G.ControlFactory.create('Button', host);
	button.setPos(10, 10);
	G.ControlFactory.find('Button').setControlValue(button, 'Text', 'Made by ControlFactory');
	button.width = 180;
	const run = new G.Button(host).set({ text: 'Clone + export as JSON' });
	run.setBounds(10, 40, 180, 20);
	run.onPress.add(() => {
		const copy = G.ControlFactory.clone(button);
		copy.setPos(200, 10 + (host.numChildren - 2) * 24);
		u.print(G.DesignerFormat.export(host).replace(/\s+/g, ' ').slice(0, 300) + ' …');
	});
});

// ----------------------------------------------------------------------------------- New controls

/** A labelled row of controls, top to bottom. */
const rows = (u) => {
	let y = 0;
	return (label, control, width = 160, height = 20) => {
		const l = new G.Label(u).set({ text: label });
		l.setBounds(0, y + 3, 150, 16);
		control.setBounds(160, y, width, height);
		y += height + 10;
		return control;
	};
};

unit('New Controls', 'Inputs', (u) => {
	const row = rows(u);
	const sw = row('ToggleSwitch', new G.ToggleSwitch(u).set({ text: 'Shadows' }));
	sw.onChange.add((_s, { checked }) => u.print(`Switch: ${checked ? 'on' : 'off'}`));
	row('ToggleSwitch (disabled)', new G.ToggleSwitch(u).set({ text: 'Locked', disabled: true }));
	const spin = row('SpinBox: drag or type', new G.SpinBox(u).set({ step: 0.01, unit: ' m' }), 110);
	spin.value = 1.5;
	spin.showButtons = true;
	spin.onFinishChange.add((_s, { value }) => u.print(`SpinBox: ${value}`));
	const deg = row('SpinBox: 0–360, 2*pi works', new G.SpinBox(u).set({ step: 1, min: 0, max: 360, unit: '°' }), 110);
	deg.value = 90;
	const knobs = new G.Base(u);
	row('Knobs', knobs, 220, 48);
	for (let i = 0; i < 4; i++) {
		const k = new G.Knob(knobs).set({ min: 0, max: 10, step: i === 3 ? 1 : 0, defaultValue: 5 });
		k.setBounds(i * 54, 0, 44, 44);
		k.value = [2, 5, 7.5, 3][i];
		k.onFinishChange.add((_k, { value }) => u.print(`Knob ${i + 1}: ${value.toFixed(2)}`));
	}
	const split = row('SplitButton', new G.SplitButton(u).set({ text: 'Bake lighting' }), 140);
	split.onPress.add(() => u.print('Bake (default action)'));
	for (const t of ['Bake selected', 'Bake all', 'Clear bake']) split.menu.addItem(t).setAction(() => u.print(t));
	const search = row('SearchBox', new G.SearchBox(u), 200);
	search.onSearch.add((_s, { query }) => u.print(`Search: "${query}"`));
});

unit('New Controls', 'Date Picker', (u) => {
	const row = rows(u);
	const picker = row('DatePicker', new G.DatePicker(u), 140);
	picker.value = new Date();
	picker.onChange.add((_p, { value }) => u.print(`Date: ${value?.toDateString() ?? 'none'}`));
	const cal = new G.Calendar(u);
	row('Calendar', cal, cal.width, cal.height);
	new G.Label(u).set({ text: 'Arrows, Page Up/Down' }).setBounds(0, cal.y + 21, 150, 16);
	cal.onPick.add((_c, { value }) => u.print(`Picked ${value.toDateString()}`));
	cal.minDate = new Date(Date.now() - 86400000 * 40);
});

unit('New Controls', 'Data Grid', (u) => {
	const bar = new G.Base(u).set({ dock: Pos.Top, height: 24, margin: [0, 0, 0, 6] });
	const search = new G.SearchBox(bar).set({ dock: Pos.Left, width: 220, placeholder: 'Filter 100,000 rows' });
	const info = new G.Label(bar).set({ dock: Pos.Fill, alignment: Pos.Left | Pos.CenterV });
	info.textPadding = [10, 0, 0, 0];
	const grid = new G.DataGrid(u).set({ dock: Pos.Fill, multiSelect: true });
	const kinds = ['Texture', 'Mesh', 'Material', 'Shader', 'Audio'], ext = ['png', 'glb', 'mat', 'wgsl', 'ogg'];
	grid.columns = [
		{ title: '#', key: 'id', width: 70, align: 'right' },
		{ title: 'Name', key: 'name' },
		{ title: 'Kind', key: 'kind', width: 90 },
		{ title: 'Size', key: 'size', width: 90, align: 'right', format: v => `${(v / 1024).toFixed(1)} KB` },
		{ title: 'Modified', key: 'time', width: 150, format: v => new Date(v).toISOString().slice(0, 16).replace('T', ' ') },
	];
	const rowsData = [];
	for (let i = 0; i < 100000; i++) {
		const k = (i * 7) % 5;
		rowsData.push({ id: i, name: `asset_${((i * 7919) % 100000).toString(36)}.${ext[k]}`, kind: kinds[k], size: (i * 104729) % 4000000, time: Date.UTC(2026, 0, 1) + i * 61000 });
	}
	grid.rows = rowsData;
	const show = () => { info.text = `${grid.rowCount.toLocaleString()} rows · ${grid.selectedRows.length} selected`; };
	info.toolTip = 'Click a header to sort by it; drag a header edge to resize its column.';
	search.onSearch.add((_s, { query }) => { grid.filter = query; show(); });
	grid.onRowSelected.add(show);
	grid.onRowActivated.add((_g, { row }) => u.print(`Activated ${row.name}`));
	grid.onSort.add((_g, { column, direction }) => u.print(`Sorted by ${column?.title ?? 'none'} ${direction > 0 ? '▲' : direction < 0 ? '▼' : ''}`));
	show();
});

unit('New Controls', 'Tree View', (u) => {
	const tree = new G.TreeView(u).set({ dock: Pos.Left, width: 320, multiSelect: true });
	const info = new G.Label(u).set({ dock: Pos.Fill, wrap: true });
	info.textPadding = [10, 0, 0, 0];
	let count = 0;
	const fill = (node, depth) => {
		for (let i = 0; i < (depth === 0 ? 8 : 6); i++) {
			const child = node.add(`${['Level', 'Group', 'Item', 'Mesh', 'Prim'][depth]} ${i}`);
			count++;
			if (depth < 4) fill(child, depth + 1);
		}
	};
	fill(tree.root, 0);
	tree.root.children[0].expanded = true;
	tree.refresh();
	info.text = `A virtual tree: ${count.toLocaleString()} nodes, rows created only for what is visible.\n\nArrows move and open/close nodes, typing jumps by name, Ctrl/Shift select several. Double-click or Return activates.`;
	tree.onSelect.add((_t, { node }) => node && u.print(`Selected ${node.text}`));
	tree.onActivate.add((_t, { node }) => u.print(`Activated ${node.text}`));
	const all = new G.Button(u).set({ text: 'Expand all' });
	all.setBounds(340, 120, 100, 20);
	all.onPress.add(() => { tree.expandAll(); u.print(`${tree.rowCount.toLocaleString()} rows`); });
	const none = new G.Button(u).set({ text: 'Collapse all' });
	none.setBounds(450, 120, 100, 20);
	none.onPress.add(() => tree.collapseAll());
});

unit('New Controls', 'Dialogs & Toasts', (u) => {
	const canvas = u.canvas;
	const button = (text, y, fn) => {
		const b = new G.Button(u).set({ text });
		b.setBounds(0, y, 200, 22);
		b.onPress.add(fn);
	};
	button('Dialogs.alert', 0, async () => { await G.Dialogs.alert(canvas, 'The lightmap bake finished.'); u.print('alert closed'); });
	button('Dialogs.confirm', 30, async () => u.print(`confirm → ${await G.Dialogs.confirm(canvas, 'Discard unsaved changes?')}`));
	button('Dialogs.prompt', 60, async () => u.print(`prompt → ${JSON.stringify(await G.Dialogs.prompt(canvas, 'Name of the new layer:', 'Layer 1'))}`));
	button('Dialogs.choose', 90, async () => u.print(`choose → ${await G.Dialogs.choose(canvas, 'Overwrite scene.glb?', ['Overwrite', 'Keep both', 'Cancel'], { title: 'File exists' })}`));
	button('Toast: info', 140, () => G.Toast.show(canvas, 'Probe volume rebuilt.'));
	button('Toast: success with title', 170, () => G.Toast.show(canvas, 'Exported 42 meshes to scene.glb.', { kind: 'success', title: 'Export complete' }));
	button('Toast: warning', 200, () => G.Toast.show(canvas, 'Texture "roughness.png" is not a power of two; mipmaps were not generated.', { kind: 'warning' }));
	button('Toast: error, stays until clicked', 230, () => G.Toast.show(canvas, 'Shader failed to compile.', { kind: 'error', title: 'Error', duration: 0, action: { text: 'Show log', fn: () => u.print('Show log clicked') } }));
});

unit('New Controls', 'Graphs', (u) => {
	const plot = new G.Plot(u);
	plot.setBounds(0, 0, 420, 120);
	plot.unit = ' ms';
	plot.addSeries('cpu');
	plot.addSeries('gpu');
	let t = 0;
	G.Anim.add(plot, new G.AnimCallback(() => {
		if (!plot.visible) return true;
		t += 0.05;
		plot.pushAll({ cpu: 4 + Math.sin(t) * 1.5 + Math.random(), gpu: 9 + Math.sin(t * 0.7) * 3 + Math.random() * 2 });
		return true;
	}));
	const hist = new G.Histogram(u);
	hist.setBounds(0, 130, 420, 120);
	const values = [];
	for (let i = 0; i < 20000; i++) values.push(-Math.log(Math.random()) * 2);
	hist.setData(values, { bins: 48, min: 0, max: 12 });
	const log = new G.CheckBoxWithLabel(u).set({ text: 'Logarithmic' });
	log.setBounds(430, 130, 120, 20);
	log.checkbox.onCheckChanged.add(() => { hist.logScale = log.checked; hist.redraw(); });
});

unit('New Controls', 'Curves & Gradients', (u) => {
	const curve = new G.CurveEditor(u);
	curve.setBounds(0, 0, 260, 200);
	curve.points = [{ x: 0, y: 0 }, { x: 0.25, y: 0.55 }, { x: 0.6, y: 0.7 }, { x: 1, y: 1 }];
	const mode = new G.ComboBox(u);
	mode.setBounds(270, 0, 100, 20);
	for (const m of ['smooth', 'linear', 'step']) mode.addItem(m, m);
	mode.onSelection.add(() => { curve.interpolation = mode.value; });
	const help = new G.Label(u).set({ text: 'Drag points · double-click adds or removes · Delete removes the selected point', wrap: true });
	help.setBounds(270, 30, 220, 60);
	curve.onFinishChange.add(() => u.print(`curve(0.5) = ${curve.evaluate(0.5).toFixed(3)}`));
	const grad = new G.GradientEditor(u);
	grad.setBounds(0, 220, 360, 44);
	grad.stops = [{ t: 0, color: '#000004' }, { t: 0.3, color: '#57106e' }, { t: 0.55, color: '#bc3754' }, { t: 0.8, color: '#f98e09' }, { t: 1, color: '#fcffa4' }];
	const help2 = new G.Label(u).set({ text: 'Click the bar to add a stop, drag stops (off the bar removes them), double-click one to change its colour', wrap: true });
	help2.setBounds(0, 270, 360, 40);
	grad.onFinishChange.add(() => u.print(grad.toCSS()));
});

unit('New Controls', 'Colour Editor', (u) => {
	const editor = new G.ColorEditor(u);
	editor.setPos(0, 0);
	editor.setColor(new Color(77, 141, 255, 200), true);
	editor.onFinishChange.add((_e, { color }) => u.print(`Colour ${color.toHex()}`));
	const swatch = new G.Button(u).set({ text: 'Open in a popup' });
	swatch.setBounds(240, 0, 140, 22);
	swatch.onPress.add(() => G.openColorPopup(swatch, editor.color, { onFinishChange: c => { editor.setColor(c); u.print(`Popup ${c.toHex()}`); } }));
});

unit('New Controls', 'Texture View', (u) => {
	const view = new G.TextureView(u).set({ dock: Pos.Fill });
	const renderer = u.skin.renderer;
	if (!renderer.device) {
		view.texture = u.skin.renderer.loadTexture(ASSETS + 'gwen.png');
		return;
	}
	// A float texture with values above 1 and a few mips, to try exposure, channels and levels on.
	const size = 256, levels = 4, d = renderer.device;
	const tex = d.createTexture({ size: [size, size], format: 'rgba16float', mipLevelCount: levels, usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
	const half = (() => {
		const f = new Float32Array(1), i = new Uint32Array(f.buffer);
		return v => {
			f[0] = v;
			const x = i[0], sign = (x >>> 16) & 0x8000, e = ((x >>> 23) & 0xff) - 112, m = x & 0x7fffff;
			return e <= 0 ? sign : e >= 31 ? sign | 0x7c00 : sign | (e << 10) | (m >>> 13);
		};
	})();
	for (let level = 0; level < levels; level++) {
		const s = size >> level, data = new Uint16Array(s * s * 4);
		for (let y = 0; y < s; y++) {
			for (let x = 0; x < s; x++) {
				const u0 = x / s, v0 = y / s, k = (y * s + x) * 4, r = Math.hypot(u0 - 0.5, v0 - 0.5);
				data[k] = half(4 * Math.exp(-r * 8));
				data[k + 1] = half(u0);
				data[k + 2] = half(((x >> (4 - level)) + (y >> (4 - level))) & 1 ? 0.8 : 0.1);
				data[k + 3] = half(1 - r);
			}
		}
		d.queue.writeTexture({ texture: tex, mipLevel: level }, data, { bytesPerRow: s * 8 }, [s, s]);
	}
	view.texture = tex;
	view.setOptions({ exposure: -1 });
});

// ------------------------------------------------------------------------------------------- Tools

// -------------------------------------------------------------------------------------- Large data

/** The same "random" numbers on every run, so that the pages look the same in every screenshot. */
const dice = (seed = 1) => () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) >>> 8) / 16777216;

const SHADER = `// A fullscreen pass that tone-maps the scene.
struct Uniforms {
	exposure: f32,
	whitePoint: f32,
	resolution: vec2f,
}

@group(0) @binding(0) var<uniform> uniforms: Uniforms;
@group(0) @binding(1) var scene: texture_2d<f32>;
@group(0) @binding(2) var sceneSampler: sampler;

@vertex
fn vs(@builtin(vertex_index) index: u32) -> @builtin(position) vec4f {
	/* One triangle that covers the screen:
	   no vertex buffer needed. */
	let uv = vec2f(f32((index << 1u) & 2u), f32(index & 2u));
	return vec4f(uv * 2.0 - 1.0, 0.0, 1.0);
}

fn reinhard(color: vec3f, white: f32) -> vec3f {
	let numerator = color * (1.0 + color / (white * white));
	return numerator / (1.0 + color);
}

@fragment
fn fs(@builtin(position) position: vec4f) -> @location(0) vec4f {
	let uv = position.xy / uniforms.resolution;
	let hdr = textureSample(scene, sceneSampler, uv).rgb * uniforms.exposure;
	let mapped = reinhard(hdr, uniforms.whitePoint);
	return vec4f(pow(mapped, vec3f(1.0 / gamma)), 1.0);
}
`;

unit('Large Data', 'Code Editor', (u) => {
	const editor = new G.CodeEditor(u);
	editor.setBounds(10, 10, 640, 400);
	editor.language = 'wgsl';
	editor.text = SHADER;
	u.shader = SHADER;
	editor.markers = [{ line: 33, col: 26, endCol: 31, message: "unresolved value 'gamma'", severity: 'error' }, { line: 4, col: 1, endCol: 11, message: "'resolution' could be read from textureDimensions()", severity: 'info' }];
	const status = new G.Label(u).set({ text: 'Line 1, column 1' });
	status.setBounds(10, 416, 300, 18);
	editor.onCaretMoved.add((_e, { line, col }) => { status.text = `Line ${line + 1}, column ${col + 1}` + (editor.hasSelection ? `  (${editor.selectedText.length} selected)` : ''); });
	const language = new G.ComboBox(u);
	language.setBounds(520, 414, 130, 22);
	for (const name of ['wgsl', 'glsl', 'js', 'c', 'text']) language.addItem(name, name);
	language.onSelection.add(() => { editor.language = language.selectedItem.name; });
	const big = new G.Button(u).set({ text: 'Load 200,000 lines' });
	big.setBounds(360, 414, 150, 22);
	big.onPress.add(() => {
		const lines = SHADER.split('\n'), out = [];
		for (let i = 0; i < 200000; i++) out.push(lines[i % lines.length]);
		editor.text = out.join('\n');
		u.print(`Code editor: ${editor.lineCount.toLocaleString('en')} lines`);
	});
});

unit('Large Data', 'Tree Grid', (u) => {
	const grid = new G.TreeGrid(u);
	grid.setBounds(10, 10, 640, 400);
	// A profile: frames, the passes of each, the draws of each pass.
	const rnd = dice(7), passes = ['Shadow maps', 'Depth prepass', 'Opaque', 'Sky', 'Transparent', 'Post-processing'], meshes = ['terrain', 'rocks', 'trees', 'water', 'character', 'props', 'decals'];
	const frames = [];
	for (let f = 0; f < 500; f++) {
		const frame = { name: `Frame ${f + 1}`, ms: 0, calls: 0, children: [] };
		for (const pass of passes) {
			const node = { name: pass, ms: 0, calls: 0, children: [] };
			for (let d = 0, n = 4 + Math.floor(rnd() * 20); d < n; d++) {
				const draw = { name: `draw ${meshes[Math.floor(rnd() * meshes.length)]} #${d}`, ms: Math.round(rnd() * rnd() * 90) / 100, calls: 1 + Math.floor(rnd() * 40), children: [] };
				node.ms += draw.ms; node.calls += draw.calls;
				node.children.push(draw);
			}
			frame.ms += node.ms; frame.calls += node.calls;
			frame.children.push(node);
		}
		frames.push(frame);
	}
	grid.columns = [
		{ title: 'Name', key: 'name' },
		{ title: 'GPU ms', key: 'ms', width: 90, align: 'right', format: v => v.toFixed(2) },
		{ title: 'Draw calls', key: 'calls', width: 90, align: 'right' },
	];
	grid.setModel({ children: frames }, { children: n => n.children });
	grid.expand(frames[0]);
	grid.expand(frames[0].children[2]);
	grid.onSelect.add((_g, { node }) => node && u.print(`Tree grid: ${node.name}, ${node.ms.toFixed(2)} ms`));
	const all = new G.Button(u).set({ text: 'Expand all' });
	all.setBounds(10, 416, 110, 22);
	all.onPress.add(() => { grid.expandAll(); u.print(`Tree grid: ${grid.rowCount.toLocaleString('en')} rows`); });
	const none = new G.Button(u).set({ text: 'Collapse all' });
	none.setBounds(126, 416, 110, 22);
	none.onPress.add(() => grid.collapseAll());
	new G.Label(u).set({ text: 'Click a header to sort the children of every node.' }).setBounds(250, 418, 400, 18);
});

unit('Large Data', 'Timeline', (u) => {
	const timeline = new G.Timeline(u);
	timeline.setBounds(10, 10, 640, 300);
	// A second of frames on two threads, and what the GPU did meanwhile.
	const rnd = dice(3), names = ['update', 'physics', 'animation', 'culling', 'render', 'shadows', 'opaque', 'transparent', 'post', 'present', 'audio', 'scripts'];
	const cpu = { start: [], end: [], depth: [], id: [] }, worker = { start: [], end: [], depth: [], id: [] }, gpu = { start: [], end: [], id: [] };
	const add = (t, a, b, d, id) => { t.start.push(a); t.end.push(b); t.depth?.push(d); t.id.push(id); };
	for (let f = 0, t = 0; f < 4000; f++) {
		const length = 12 + rnd() * 8;
		add(cpu, t, t + length * 0.9, 0, 0);
		for (let k = 0, at = t + 0.2; k < 4; k++) {
			const w = length * (0.12 + rnd() * 0.1);
			add(cpu, at, at + w, 1, 1 + ((f + k) % 4));
			for (let j = 0, inner = at + 0.1; j < 3 && rnd() > 0.2; j++) { const iw = w * (0.15 + rnd() * 0.12); add(cpu, inner, inner + iw, 2, 5 + Math.floor(rnd() * 7)); inner += iw + 0.05; }
			at += w + 0.15;
		}
		add(worker, t + 1, t + 1 + length * 0.3, 0, 10);
		add(worker, t + 1.5, t + 1 + length * 0.2, 1, 11);
		add(gpu, t + length * 0.3, t + length * 0.55, 0, 5);
		add(gpu, t + length * 0.56, t + length * 0.9, 0, 6);
		t += length;
	}
	const track = (title, t) => timeline.addTrack(title, { start: Float64Array.from(t.start), end: Float64Array.from(t.end), depth: t.depth && Uint8Array.from(t.depth), name: i => names[t.id[i]] });
	track('Main thread', cpu);
	track('Worker', worker);
	track('GPU', gpu);
	timeline.zoomTo(0, 120);
	const info = new G.Label(u).set({ text: `${(cpu.start.length + worker.start.length + gpu.start.length).toLocaleString('en')} spans. Wheel zooms, drag pans, double click zooms to a span.` });
	info.setBounds(10, 316, 640, 18);
	timeline.onSpanSelected.add((_t, { track: which, index }) => { if (index >= 0) u.print(`Timeline: ${['Main thread', 'Worker', 'GPU'][which]} span ${index}`); });
	const fit = new G.Button(u).set({ text: 'Show all' });
	fit.setBounds(10, 340, 100, 22);
	fit.onPress.add(() => timeline.zoomToFit());
});

unit('Large Data', 'Buffer View', (u) => {
	// Vertices as a renderer packs them: position, normal, uv as halves, colour.
	const count = 50000, stride = 32, buffer = new ArrayBuffer(count * stride), dv = new DataView(buffer), rnd = dice(11);
	const half = v => { const f = new Float32Array([v]), b = new Uint32Array(f.buffer)[0]; return v === 0 ? 0 : ((b >> 16) & 0x8000) | ((((b >> 23) & 0xff) - 112) << 10) | ((b >> 13) & 0x3ff); };
	for (let i = 0; i < count; i++) {
		const o = i * stride, a = i * 0.05, r = 2 + Math.sin(i * 0.013);
		dv.setFloat32(o, Math.cos(a) * r, true); dv.setFloat32(o + 4, i * 0.002, true); dv.setFloat32(o + 8, Math.sin(a) * r, true);
		dv.setFloat32(o + 12, Math.cos(a), true); dv.setFloat32(o + 16, 0, true); dv.setFloat32(o + 20, Math.sin(a), true);
		dv.setUint16(o + 24, half((i % 64) / 64), true); dv.setUint16(o + 26, half(Math.floor(i / 64) % 64 / 64), true);
		dv.setUint8(o + 28, Math.floor(rnd() * 256)); dv.setUint8(o + 29, Math.floor(rnd() * 256)); dv.setUint8(o + 30, Math.floor(rnd() * 256)); dv.setUint8(o + 31, 255);
	}
	const fields = [{ name: 'position', type: 'f32', count: 3 }, { name: 'normal', type: 'f32', count: 3 }, { name: 'uv', type: 'f16', count: 2 }, { name: 'color', type: 'u8', count: 4 }];
	const table = new G.BufferView(u);
	table.setBounds(10, 10, 760, 200);
	table.data = buffer;
	table.fields = fields;
	const hex = new G.BufferView(u);
	hex.setBounds(10, 220, 760, 200);
	hex.data = buffer;
	// The same bytes two ways: selecting in one selects in the other.
	let linking = false;
	const link = (from, to) => from.onSelectionChanged.add((_v, { start, end }) => { if (linking) return; linking = true; to.select(start, end); linking = false; });
	link(table, hex);
	link(hex, table);
	table.select(stride * 2, stride * 2 + 4);
});

unit('Large Data', 'Pickers', (u) => {
	new G.Label(u).set({ text: 'A drop-down with a million options:' }).setBounds(10, 12, 240, 18);
	const big = new G.DropDown(u);
	big.setBounds(250, 10, 220, 22);
	big.placeholder = 'Choose an asset';
	const kinds = ['texture', 'mesh', 'material', 'shader', 'sound'];
	big.setItems(1e6, i => `${kinds[i % 5]}_${i.toString(36).padStart(4, '0')}`);
	big.onSelection.add((_c, { index, text }) => u.print(`Drop-down: ${text} (${index.toLocaleString('en')})`));
	new G.Label(u).set({ text: 'One with a few, from an array:' }).setBounds(10, 44, 240, 18);
	const few = new G.DropDown(u);
	few.setBounds(250, 42, 220, 22);
	few.items = ['Nearest', 'Linear', 'Bilinear', 'Trilinear', 'Anisotropic 2×', 'Anisotropic 4×', 'Anisotropic 8×', 'Anisotropic 16×'];
	few.selectedIndex = 3;
	few.onSelection.add((_c, { text }) => u.print(`Drop-down: ${text}`));
	const palette = new G.CommandPalette(u.canvas);
	const say = text => () => u.print(`Command: ${text}`);
	palette.commands = [
		['File: New Scene', 'Ctrl+N'], ['File: Open…', 'Ctrl+O'], ['File: Save', 'Ctrl+S'], ['File: Save All'], ['File: Export glTF'],
		['Edit: Undo', 'Ctrl+Z'], ['Edit: Redo', 'Ctrl+Y'], ['Edit: Duplicate Selection', 'Ctrl+D'], ['Edit: Delete Selection', 'Del'],
		['View: Toggle Wireframe', 'W'], ['View: Toggle Grid', 'G'], ['View: Reset Camera', 'Home'], ['View: Frame Selection', 'F'], ['View: Toggle Statistics'],
		['Render: Rebuild Shaders', 'F5'], ['Render: Capture Frame', 'F12'], ['Render: Toggle Shadows'], ['Render: Toggle Bloom'], ['Render: Cycle Debug View'],
		['Window: Inspector'], ['Window: Console'], ['Window: Profiler'], ['Help: Keyboard Shortcuts'], ['Help: About'],
	].map(([title, shortcut]) => ({ title, shortcut, run: say(title) }));
	const open = new G.Button(u).set({ text: 'Open the command palette' });
	open.setBounds(10, 84, 220, 26);
	open.onPress.add(() => palette.open());
	new G.Label(u).set({ text: 'or Ctrl+Shift+P. Type a few letters of a command: "tw", "fsa", "rbs".' }).setBounds(240, 89, 460, 18);
	u.addAccelerator('Ctrl + Shift + P', () => palette.open());
});

unit('Large Data', 'Variable List', (u) => {
	// A log where every entry is as tall as it needs: a message, and a stack for the errors.
	const rnd = dice(5), files = ['renderer.js', 'scene.js', 'loader.js', 'material.js', 'pipeline.js'], calls = ['compile', 'createPipeline', 'loadTexture', 'updateBindings', 'draw', 'resolve'];
	const entry = i => {
		const r = dice(i * 7919 + 1), level = r() < 0.12 ? 'error' : r() < 0.3 ? 'warn' : 'info';
		const stack = level === 'error' ? Array.from({ length: 2 + Math.floor(r() * 4) }, () => `    at ${calls[Math.floor(r() * calls.length)]} (${files[Math.floor(r() * files.length)]}:${1 + Math.floor(r() * 900)})`) : [];
		const text = level === 'error' ? `Failed to ${calls[Math.floor(r() * calls.length)]} for object ${i}` : level === 'warn' ? `Texture ${i} is not a power of two; mipmaps were skipped` : `Loaded asset ${i} in ${(r() * 40).toFixed(1)} ms`;
		return { level, text, stack };
	};
	class Row extends G.Base {
		render(skin) {
			const e = this.entry, r = skin.renderer, font = skin.defaultFont;
			if (!e) return;
			if (this.index & 1) { r.setDrawColor(skin.colors.label.default.withAlpha(8)); r.drawFilledRect(0, 0, this.width, this.height); }
			r.setDrawColor(e.level === 'error' ? skin.colors.toast.error : e.level === 'warn' ? skin.colors.toast.warning : skin.colors.toast.info);
			r.drawFilledRect(0, 0, 3, this.height);
			r.setDrawColor(e.level === 'error' ? skin.colors.console.error : e.level === 'warn' ? skin.colors.console.warn : skin.colors.label.default);
			r.renderText(font, 10, 4, e.text);
			r.setDrawColor(skin.colors.textDim);
			e.stack.forEach((line, k) => r.renderText(skin.monoFont, 10, 4 + (k + 1) * 16, line));
		}
	}
	const list = new G.VariableList(u);
	list.setBounds(10, 10, 640, 400);
	list.frame = 1;
	list.onCreateRow = l => new Row(l);
	list.onBindRow = (row, i) => { row.index = i; row.entry = entry(i); row.redraw(); };
	list.onMeasureRow = i => 8 + (1 + entry(i).stack.length) * 16;
	list.rowCount = 2000000;
	void rnd;
	const info = new G.Label(u).set({ text: 'Two million entries of different heights, measured as they come into view.' });
	info.setBounds(10, 416, 500, 18);
	const jump = new G.Button(u).set({ text: 'Go to entry 1,500,000' });
	jump.setBounds(480, 414, 170, 22);
	jump.onPress.add(() => list.scrollToIndex(1500000));
});

unit('Tools', 'Tweak Panel', (u) => {
	const params = {
		exposure: 1.0, bounces: 3, shadows: true, mode: 'DDGI', label: 'Main probe grid',
		sky: '#87b4ffff', ambient: { r: 0.25, g: 0.27, b: 0.32 }, sunDirection: { x: 0.3, y: 0.9, z: -0.2 },
		probeSpacing: [1.5, 1.5, 1.5], rebuild() { u.print('rebuild() called'); }, time: 0,
	};
	const panel = new G.TweakPanel(u, { title: 'Lighting' });
	panel.setPos(0, 0);
	panel.add(params, 'exposure', 0, 4);
	panel.add(params, 'bounces', 0, 8, 1);
	panel.add(params, 'shadows');
	panel.add(params, 'mode', ['DDGI', 'Radiance Cascades', 'Off']);
	panel.add(params, 'label');
	panel.addColor(params, 'sky');
	panel.addColor(params, 'ambient');
	const probes = panel.addFolder('Probes');
	probes.add(params, 'sunDirection', -1, 1, 0.01);
	probes.addVector(params, 'probeSpacing', { min: 0.1, max: 10, step: 0.1 });
	probes.add(params, 'time').listen().disable();
	panel.add(params, 'rebuild').name('Rebuild probes');
	panel.addPlot('frame', () => 1000 / Math.max(1, u.app.fps || 60), { unit: ' ms', max: 33 });
	panel.onFinishChange.add((_p, { property, value }) => u.print(`${String(property)} = ${JSON.stringify(value)}`));
	G.Anim.add(panel, new G.AnimCallback(dt => { params.time += dt; return true; }));
	let saved = null;
	const save = new G.Button(u).set({ text: 'save()' });
	save.setBounds(300, 0, 80, 22);
	save.onPress.add(() => { saved = panel.save(); u.print(JSON.stringify(saved)); });
	const load = new G.Button(u).set({ text: 'load()' });
	load.setBounds(300, 30, 80, 22);
	load.onPress.add(() => saved && panel.load(saved));
	const reset = new G.Button(u).set({ text: 'reset()' });
	reset.setBounds(300, 60, 80, 22);
	reset.onPress.add(() => panel.reset());
});

unit('Tools', 'Themes', (u) => {
	const intro = new G.Label(u).set({ text: 'Flat skin themes are data. Edit the palette (the canvas follows at once), then copy the theme JSON.', wrap: true });
	intro.setBounds(0, 0, 520, 34);
	const pick = new G.ComboBox(u);
	pick.setBounds(0, 40, 140, 20);
	for (const name of Object.keys(G.FlatThemes)) pick.addItem(G.FlatThemes[name].name, name);
	const apply = new G.Button(u).set({ text: 'Use flat skin' });
	apply.setBounds(150, 40, 120, 20);
	const exportButton = new G.Button(u).set({ text: 'Theme JSON → clipboard' });
	exportButton.setBounds(280, 40, 170, 20);
	let panel = null;
	const edit = skin => {
		panel?.dispose();
		panel = new G.TweakPanel(u, { title: 'Palette', maxHeight: 420 });
		panel.setPos(0, 70);
		const palette = Object.fromEntries(Object.entries(skin.palette).map(([k, c]) => [k, c.toHex(true)]));
		for (const key of Object.keys(palette)) panel.addColor(palette, key);
		panel.onChange.add(() => skin.applyTheme({ palette }));
	};
	apply.onPress.add(() => {
		const skin = u.app.useFlatSkin(pick.value || 'light');
		edit(skin);
	});
	pick.onSelection.add(() => {
		const skin = u.app.useFlatSkin(pick.value);
		edit(skin);
	});
	exportButton.onPress.add(() => {
		G.Platform.setClipboardText(JSON.stringify(u.skin.theme(), null, 2));
		G.Toast.show(u.canvas, 'Theme copied to the clipboard.', { kind: 'success' });
	});
});

unit('Tools', 'Builder', (u) => {
	const refs = {};
	G.build(u, {
		type: 'GroupBox', text: 'Export (built from a description)', bounds: [0, 0, 340, 210],
		children: [
			{ type: 'Label', text: 'File name', dock: 'Top', height: 18 },
			{ type: 'TextBox', name: 'file', text: 'scene.glb', dock: 'Top', margin: [0, 0, 0, 6] },
			{ type: 'ComboBox', name: 'format', dock: 'Top', items: ['glTF binary', 'glTF + bin', 'OBJ'], margin: [0, 0, 0, 6] },
			{ type: 'ToggleSwitch', name: 'draco', text: 'Draco compression', dock: 'Top', height: 22, margin: [0, 0, 0, 6] },
			{ type: 'HorizontalSlider', name: 'quality', dock: 'Top', height: 24, setRange: [0, 10], value: 7 },
			{ type: 'Button', text: 'Export', dock: 'Bottom', on: { press: () => u.print(`export ${refs.file.text} as ${refs.format.selectedItem.text}, draco ${refs.draco.checked}, quality ${refs.quality.value.toFixed(1)}`) } },
		],
	}, refs);
});

unit('Tools', 'Layout', (u) => {
	const text = new G.Label(u).set({ text: 'Drag the tabs of the docked panels around (onto the edges of the centre area), resize them, move windows; then restore.', wrap: true });
	text.setBounds(0, 0, 520, 34);
	const save = new G.Button(u).set({ text: 'Save layout' });
	save.setBounds(0, 44, 120, 22);
	const restore = new G.Button(u).set({ text: 'Restore layout' });
	restore.setBounds(130, 44, 120, 22);
	const win = new G.WindowControl(u.canvas).set({ title: 'A window', name: 'layoutWindow' });
	win.setBounds(420, 200, 220, 120);
	win.hide();
	const show = new G.Button(u).set({ text: 'Show a window' });
	show.setBounds(260, 44, 120, 22);
	show.onPress.add(() => win.show());
	let state = null;
	try { state = JSON.parse(localStorage.getItem('gwen-demo-layout')); } catch { /* none */ }
	save.onPress.add(() => {
		state = G.Layout.save(u.canvas, u.app);
		try { localStorage.setItem('gwen-demo-layout', JSON.stringify(state)); } catch { /* private mode */ }
		u.print(JSON.stringify(state));
	});
	restore.onPress.add(() => { if (state) G.Layout.restore(u.canvas, state, u.app); });
});

unit('Tools', 'Inspector', (u) => {
	const text = new G.Label(u).set({ text: 'Ctrl+Shift+I (or the button) shows the inspector: the control tree, editable properties, a picker, and renderer statistics.', wrap: true });
	text.setBounds(0, 0, 520, 34);
	const open = new G.Button(u).set({ text: 'Toggle inspector' });
	open.setBounds(0, 44, 140, 22);
	open.onPress.add(() => u.app.inspector.toggle());
});

unit('Tools', 'Performance', (u) => {
	const renderer = u.skin.renderer;
	const plot = new G.Plot(u);
	plot.setBounds(0, 0, 460, 120);
	plot.unit = ' ms';
	const quads = new G.Plot(u);
	quads.setBounds(0, 130, 460, 100);
	quads.min = 0;
	const info = new G.Label(u).set({ wrap: true });
	info.setBounds(0, 240, 460, 80);
	if (renderer.device && G.GpuTimer.isSupported(renderer.device)) renderer.gpuTimer ??= new G.GpuTimer(renderer.device);
	let last = G.Platform.now();
	G.Anim.add(plot, new G.AnimCallback(() => {
		const now = G.Platform.now(), dt = now - last;
		last = now;
		if (!plot.visible) return true;
		plot.push(dt * 1000, 'frame');
		const s = renderer.stats ?? {};
		if (Number.isFinite(s.gpuMs)) plot.push(s.gpuMs, 'gui gpu');
		quads.pushAll({ drawn: (s.quads ?? 0) - (s.replayed ?? 0), replayed: s.replayed ?? 0 });
		const count = (n, word, plural = word + 's') => `${n ?? 0} ${n === 1 ? word : plural}`;
		info.text = `${count(s.quads, 'quad')} in ${count(s.drawCalls, 'draw call')}, ${count(s.passes, 'pass', 'passes')}; ${count(s.replayed, 'quad')} replayed from the previous frame.` +
			(renderer.gpuTimer ? '' : ' (GPU timing needs the timestamp-query feature.)');
		return true;
	}));
});

/** The application: a dock layout with the test list on the left and an output log below. */
export class UnitTest extends G.DockBase {
	constructor(canvas, hooks = {}) {
		super(canvas);
		this.hooks = hooks;
		this.dock = Pos.Fill;
		this.pages = {};

		const list = new G.CollapsibleList(this);
		this.leftDock.tabControl.addPage('CollapsibleList', list);
		this.leftDock.width = 150;

		this.output = new G.Console(this.bottomDock);
		this.output.name = 'Output';
		this.bottomDock.tabControl.addPage('Output', this.output);
		this.bottomDock.height = 200;
		this.inspector = G.Inspector.attach(canvas);
		this.fps = 0;

		this.statusBar = new G.StatusBar(this);
		const centre = new G.Base(this).set({ dock: Pos.Fill });
		centre.padding = [4, 4, 4, 4];

		for (const [category, entries] of Object.entries(units)) {
			const cat = list.add(category);
			for (const [name, UnitClass] of Object.entries(entries)) {
				const page = (this.pages[name] = new UnitClass(centre, this));
				page.hide();
				const button = cat.add(name);
				button.name = name;
				button.onPress.add(() => this.show(name));
			}
		}
		this.statusBar.sendToBack();
		this.list = list;
		this.print('Unit Test Started.');
		this.select('MenuStrip');
		// Frame counter and renderer statistics for the status bar, every half second.
		// The first reading waits for half a second of frames: before the first frame there
		// are no statistics, and a rate from a single frame means nothing.
		let frames = 0, since = G.Platform.now(), next = since + 0.5;
		this.statusBar.text = 'GWEN WebGPU';
		G.Anim.add(this, new G.AnimCallback(() => {
			frames++;
			const now = G.Platform.now();
			if (now < next) return true;
			const stats = this.skin.renderer.stats;
			this.fps = Math.round(frames / (now - since));
			this.statusBar.text = `GWEN WebGPU – ${this.fps} frames/s` +
				(stats ? ` · ${stats.quads} quads (${stats.replayed} replayed) in ${stats.drawCalls} draw call${stats.drawCalls === 1 ? '' : 's'}` : '');
			since = now;
			next = now + 0.5;
			frames = 0;
			return true;
		}));
	}

	/** Switches the whole canvas to a FlatSkin theme (one skin per theme, kept). */
	useFlatSkin(theme) {
		const skin = (this.flatSkins ??= {})[theme] ??= this.hooks.prepareSkin?.(new G.FlatSkin(this.skin.renderer, theme)) ?? new G.FlatSkin(this.skin.renderer, theme);
		this.hooks.setSkin?.(skin);
		return skin;
	}

	/** Shows a page by name, as clicking its entry would. */
	select(name) { this.list.getNamedChildren(name).doAction(); }

	show(name) {
		this.current?.hide();
		this.current = this.pages[name];
		this.current.show();
		this.currentName = name;
	}

	print(text) {
		const entry = this.output.info(text);
		this.hooks.onPrint?.(text);
		return entry;
	}

	openWindowCanvas() { this.hooks.openWindowCanvas?.(); }

}
