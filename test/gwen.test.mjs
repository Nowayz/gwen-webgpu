// Headless tests: the library runs against the base (null) Renderer, no browser required.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/index.js';

const { Pos, Key, State, Input, Platform } = G;
let canvas, now;

beforeEach(() => {
	now = 100;
	Platform.now = () => now;
	Platform.clipboard = '';
	State.hoveredControl = State.keyboardFocus = State.mouseFocus = null;
	Input.reset();
	G.Anim.running.clear();
	canvas = new G.Canvas(new G.SimpleSkin(new G.Renderer()));
	canvas.setSize(800, 600);
});

const frame = (seconds = 0.016) => { now += seconds; canvas.doThink(); if (canvas.needsRedraw) canvas.renderCanvas(); };
const settle = () => { for (let i = 0; i < 6; i++) frame(); };
const centre = c => { const p = c.localPosToCanvas(0, 0); return [p.x + (c.width >> 1), p.y + (c.height >> 1)]; };
const moveTo = (x, y) => canvas.inputMouseMoved(x, y, 0, 0);
const click = (c, button = 0) => { moveTo(...centre(c)); canvas.inputMouseButton(button, true); canvas.inputMouseButton(button, false); now += 1; };
const drag = (c, dx, dy) => {
	const [x, y] = centre(c);
	moveTo(x, y); canvas.inputMouseButton(0, true);
	for (let i = 1; i <= 4; i++) moveTo(x + (dx * i) / 4, y + (dy * i) / 4);
	canvas.inputMouseButton(0, false);
};
const key = k => { canvas.inputKey(k, true); canvas.inputKey(k, false); };
const type = text => { for (const ch of text) canvas.inputCharacter(ch); };

test('docking carves the parent rectangle in child order, Fill takes the rest', () => {
	const p = new G.Base(canvas);
	p.setBounds(0, 0, 400, 300);
	p.padding = [10, 10, 10, 10];
	const top = new G.Base(p).set({ dock: Pos.Top, height: 30 });
	const left = new G.Base(p).set({ dock: Pos.Left, width: 50, margin: [2, 2, 2, 2] });
	const right = new G.Base(p).set({ dock: Pos.Right, width: 40 });
	const bottom = new G.Base(p).set({ dock: Pos.Bottom, height: 20 });
	const fill = new G.Base(p).set({ dock: Pos.Fill });
	settle();
	assert.deepEqual(top.bounds, new G.Rect(10, 10, 380, 30));
	assert.deepEqual(left.bounds, new G.Rect(12, 42, 50, 246));
	assert.deepEqual(right.bounds, new G.Rect(350, 40, 40, 250));
	assert.deepEqual(bottom.bounds, new G.Rect(64, 270, 286, 20));
	assert.deepEqual(fill.bounds, new G.Rect(64, 40, 286, 230));
	assert.deepEqual(p.innerBounds, new G.Rect(64, 40, 286, 230));
});

test('layout only runs when asked for, and an idle canvas is not redrawn', () => {
	const b = new G.Button(canvas).set({ text: 'x', dock: Pos.Top });
	settle();
	frame();
	assert.equal(canvas.layoutPasses, 0);
	assert.equal(canvas.needsRedraw, false);
	b.height = 40;
	assert.equal(canvas.needsRedraw, true);
	canvas.doThink();
	assert.ok(canvas.layoutPasses >= 1);
});

test('controls added to a control with an inner panel land in it; coordinates include its offset', () => {
	const w = new G.WindowControl(canvas);
	w.setBounds(100, 50, 300, 200);
	const b = new G.Button(w);
	b.setPos(10, 10);
	settle();
	assert.equal(b.parent, w);
	assert.equal(b._actualParent, w.innerPanel);
	assert.deepEqual(w.getChildren(), [b]);
	const p = b.localPosToCanvas(0, 0), inner = w.innerPanel;
	assert.deepEqual([p.x, p.y], [100 + inner.x + 10, 50 + inner.y + 10]);
	assert.deepEqual(b.canvasPosToLocal(p.x + 3, p.y + 4), new G.Point(3, 4));
	assert.equal(canvas.getControlAt(p.x + 1, p.y + 1), b);
});

test('events: owner binding, data, removal and automatic unlinking on dispose', () => {
	const b = new G.Button(canvas), other = new G.Base(canvas);
	const calls = [];
	b.onPress.add(function (control, info) { calls.push([this, control, info.data]); }, other, 42);
	b.press();
	assert.deepEqual(calls, [[other, b, 42]]);
	other.dispose();
	b.press();
	assert.equal(calls.length, 1);
	assert.equal(b.onPress.hasListeners, false);
});

test('button: click needs press and release over the button; toggle and disabled states', () => {
	const b = new G.Button(canvas).set({ text: 'Go' });
	b.setBounds(10, 10, 100, 20);
	const log = [];
	b.onPress.add(() => log.push('press'));
	b.onDown.add(() => log.push('down'));
	b.onUp.add(() => log.push('up'));
	click(b);
	assert.deepEqual(log, ['down', 'press', 'up']);
	log.length = 0;
	moveTo(...centre(b)); canvas.inputMouseButton(0, true); moveTo(400, 400); canvas.inputMouseButton(0, false);
	assert.deepEqual(log, ['down', 'up'], 'released outside: no press');
	b.isToggle = true;
	click(b);
	assert.equal(b.toggleState, true);
	b.disabled = true;
	log.length = 0;
	click(b);
	assert.deepEqual(log, []);
});

test('double click is reported once', () => {
	const b = new G.Button(canvas);
	let doubles = 0;
	b.onDoubleClick.add(() => doubles++);
	moveTo(20, 10);
	canvas.inputMouseButton(0, true); canvas.inputMouseButton(0, false);
	now += 0.1;
	canvas.inputMouseButton(0, true); canvas.inputMouseButton(0, false);
	assert.equal(doubles, 1);
});

test('check box, radio group', () => {
	const c = new G.CheckBoxWithLabel(canvas).set({ text: 'opt' });
	const seen = [];
	c.checkbox.onCheckChanged.add(() => seen.push(c.checked));
	click(c.label); click(c.checkbox);
	assert.deepEqual(seen, [true, false]);
	const rc = new G.RadioButtonController(canvas);
	rc.setBounds(0, 100, 200, 100);
	const [a, b] = [rc.addOption('A', 'a'), rc.addOption('B', 'b')];
	settle();
	click(a.radioButton); click(b.radioButton); click(b.radioButton);
	assert.deepEqual([a.checked, b.checked, rc.selectedName], [false, true, 'b']);
});

test('text box editing, selection, clipboard and numeric filtering', () => {
	const t = new G.TextBox(canvas);
	t.setBounds(10, 10, 200, 20);
	const changes = [];
	t.onTextChanged.add(() => changes.push(t.text));
	settle();
	click(t);
	assert.equal(t.hasFocus, true);
	type('hello');
	key(Key.Left); key(Key.Left); key(Key.Backspace);
	assert.equal(t.text, 'helo');
	assert.equal(t.cursorPos, 2);
	canvas.inputKey(Key.Shift, true); key(Key.End); canvas.inputKey(Key.Shift, false);
	assert.equal(t.selection, 'lo');
	canvas.inputKey(Key.Control, true); type('c'); canvas.inputKey(Key.Control, false);
	assert.equal(Platform.clipboard, 'lo');
	key(Key.Delete);
	assert.equal(t.text, 'he');
	canvas.inputKey(Key.Control, true); type('v'); type('v'); type('a'); canvas.inputKey(Key.Control, false);
	assert.equal(t.text, 'helolo');
	assert.equal(t.selection, 'helolo');
	type('Z');
	assert.equal(t.text, 'Z');
	assert.equal(changes.at(-1), 'Z');

	const n = new G.TextBoxNumeric(canvas);
	n.setBounds(10, 40, 100, 20);
	settle();
	click(n); n.onSelectAll(); type('-1x2.5.');
	assert.equal(n.text, '-12.5');
	assert.equal(n.floatValue, -12.5);
});

test('held keys repeat after a delay', () => {
	const t = new G.TextBox(canvas).set({ text: 'abcdefghij' });
	settle(); click(t); key(Key.End);
	canvas.inputKey(Key.Left, true);
	assert.equal(t.cursorPos, 9);
	for (let i = 0; i < 10; i++) frame(0.02);
	assert.equal(t.cursorPos, 9, 'still within the repeat delay');
	for (let i = 0; i < 10; i++) frame(0.04);
	canvas.inputKey(Key.Left, false);
	assert.ok(t.cursorPos < 5, `repeated (${t.cursorPos})`);
});

test('tab cycles through tabable controls in layout order', () => {
	const boxes = [0, 1, 2].map(i => { const t = new G.TextBox(canvas); t.setBounds(10, 10 + i * 30, 100, 20); return t; });
	settle(); click(boxes[0]); frame();
	for (const expected of [1, 2, 0]) {
		key(Key.Tab); frame();
		assert.equal(State.keyboardFocus, boxes[expected]);
	}
});

test('word wrap splits on spaces, honours newlines, and lines add up to the text', () => {
	const l = new G.Label(canvas).set({ wrap: true });
	l.setBounds(0, 0, 100, 200);   // null renderer: 12px font => 4.8px per character => 20 characters per line
	l.text = 'alpha beta gamma delta epsilon\nzeta averyveryverylongwordthatmustbebrokensomewhere';
	settle();
	const lines = l._text._lines.map(t => t.text);
	assert.equal(lines.join(''), l.text);
	assert.ok(lines.length >= 4);
	assert.ok(lines.every(s => s.length <= 21), JSON.stringify(lines));
	assert.ok(lines.find(s => s.endsWith('\n')).endsWith('epsilon\n'));
	assert.equal(l._text.height, lines.length * 12);
	// caret geometry maps indices onto lines
	const at = l._text.getCharacterPosition(lines[0].length);
	assert.deepEqual([at.x, at.y], [0, 12]);
	assert.equal(l._text.getClosestCharacter(0, 13), lines[0].length);
});

test('multiline text box: return inserts a line, up/down keep the column', () => {
	const t = new G.TextBoxMultiline(canvas);
	t.setBounds(0, 0, 200, 100);
	settle(); click(t);
	type('first'); key(Key.Return); type('second line');
	assert.equal(t.text, 'first\nsecond line');
	key(Key.Home); key(Key.Right); key(Key.Right); key(Key.Up);
	assert.equal(t.cursorPos, 2);
	key(Key.Down);
	assert.equal(t.cursorPos, 8);
	key(Key.End);
	assert.equal(t.cursorPos, t.text.length);
});

test('password box keeps the real text and never copies it', () => {
	const p = new G.PasswordTextBox(canvas).set({ text: 'hunter2' });
	assert.equal(p.text, 'hunter2');
	assert.equal(p._text.text, '*******');
	p.onSelectAll(); p.onCopy();
	assert.equal(Platform.clipboard, '');
});

test('numeric up/down clamps and syncs text', () => {
	const n = new G.NumericUpDown(canvas);
	const seen = [];
	n.onChanged.add(() => seen.push(n.value));
	n.max = 3;
	n.value = 2;
	n.onKeyUp(true); n.onKeyUp(true); n.onKeyDown(true);
	assert.deepEqual(seen, [2, 3, 2]);
	n.text = '99';
	assert.equal(n.value, 3);
	assert.equal(n.text, '3');
});

test('slider: value mapping, notches, dragging and keys', () => {
	const s = new G.HorizontalSlider(canvas);
	s.setBounds(10, 10, 215, 20);
	s.setRange(0, 100);
	const seen = [];
	s.onValueChanged.add(() => seen.push(Math.round(s.value)));
	settle();
	s.value = 50;
	settle();
	assert.equal(s._bar.x, 100);
	drag(s._bar, 50, 0);
	assert.equal(Math.round(s.value), 75);
	s.clampToNotches = true; s.notchCount = 4;
	s.value = 60;
	assert.equal(s.value, 50);
	s.onKeyRight(true);
	assert.equal(s.value, 75, 'an arrow key moves one notch');
	s.onKeyHome(true);
	assert.equal(s.value, 0);
	assert.ok(seen.includes(75));
	// Without notches a key press is a hundredth of the range, whatever the range is.
	const unit = new G.HorizontalSlider(canvas);
	unit.setBounds(10, 40, 215, 20);
	settle();
	unit.value = 0.5;
	unit.onKeyRight(true);
	assert.ok(Math.abs(unit.value - 0.51) < 1e-9, `0..1 slider stepped to ${unit.value}`);
	unit.onKeyPageDown(true);
	assert.ok(Math.abs(unit.value - 0.41) < 1e-9);
});

test('scroll control shows bars only when content overflows and scrolls with the wheel', () => {
	const sc = new G.ScrollControl(canvas);
	sc.setBounds(0, 0, 100, 100);
	const content = new G.Button(sc);
	content.setBounds(0, 0, 80, 80);
	settle();
	assert.deepEqual([sc.verticalScrollBar.hidden, sc.horizontalScrollBar.hidden], [true, true]);
	content.setSize(80, 400);
	settle();
	assert.deepEqual([sc.verticalScrollBar.hidden, sc.horizontalScrollBar.hidden], [false, true]);
	moveTo(40, 40);
	assert.equal(canvas.inputMouseWheel(-120), true);
	settle();
	assert.ok(sc.innerPanel.y < 0);
	sc.scrollToBottom(); settle();
	assert.equal(sc.innerPanel.y, 100 - sc.innerPanel.height);
	frame();
	assert.equal(canvas.layoutPasses, 0, 'scroll bars settle');
});

test('list box selection, wildcard select, removal and keyboard', () => {
	const lb = new G.ListBox(canvas);
	lb.setBounds(0, 0, 120, 100);
	const rows = ['Blue', 'Black', 'Red', 'Green'].map(t => lb.addItem(t, t.toLowerCase()));
	settle();
	lb.selectByString('Bl*');
	assert.deepEqual(lb.selectedRows.map(r => r.getText()), ['Blue', 'Black']);
	click(lb.controlForRow(rows[2]));
	assert.equal(lb.selectedRowName, 'red');
	lb.onKeyDown(true);
	assert.equal(lb.selectedRow, rows[3]);
	lb.removeItem(rows[3]); settle();
	assert.equal(lb.selectedRow, null);
	assert.equal(lb.table.rowCount, 3);
	assert.equal(rows[3].disposed, true);
	lb.clear(); settle();
	assert.equal(lb.table.rowCount, 0);
});

test('menus: strip, submenu, checkable items, accelerators, click-away', () => {
	const strip = new G.MenuStrip(canvas);
	const picked = [];
	const file = strip.addItem('File');
	file.menu.addItem('Open', '', 'Ctrl + O').setAction(i => picked.push(i.text));
	const check = file.menu.addItem('Check');
	check.checkable = true;
	const sub = file.menu.addItem('More');
	sub.menu.addItem('Deep').setAction(i => picked.push(i.text));
	const elsewhere = new G.Button(canvas); elsewhere.setBounds(600, 400, 50, 20);
	settle();
	click(file); settle();
	assert.equal(file.isMenuOpen, true);
	moveTo(...centre(sub)); settle();
	assert.equal(sub.isMenuOpen, true, 'hover opens submenu');
	click(sub.menu.items[0]); settle();
	assert.deepEqual(picked, ['Deep']);
	assert.equal(strip.isMenuOpen, false);
	click(file); settle(); click(check); settle();
	assert.equal(check.checked, true);
	click(file); settle(); click(elsewhere); settle();
	assert.equal(file.isMenuOpen, false, 'clicking elsewhere closes menus');
	canvas.inputKey(Key.Control, true); type('o'); canvas.inputKey(Key.Control, false);
	assert.deepEqual(picked, ['Deep', 'Open']);
});

test('combo box selection by click, by name and by key', () => {
	const c = new G.ComboBox(canvas);
	c.setBounds(10, 10, 120, 20);
	const items = ['One', 'Two', 'Three'].map((t, i) => c.addItem(t, `n${i}`));
	let changes = 0;
	c.onSelection.add(() => changes++);
	settle();
	assert.equal(c.text, 'One');
	click(c); settle();
	assert.equal(c.isMenuOpen, true);
	click(items[2]); settle();
	assert.deepEqual([c.text, c.value, c.isMenuOpen, changes], ['Three', 'n2', false, 1]);
	c.selectItemByName('n1');
	c.onKeyUp(true);
	assert.deepEqual([c.text, changes], ['One', 3]);
});

test('window: drag, clamp to parent, resize with minimum size, z-order, modal and close', () => {
	const a = new G.WindowControl(canvas).set({ title: 'A' });
	a.setBounds(100, 100, 200, 150);
	const b = new G.WindowControl(canvas).set({ title: 'B' });
	b.setBounds(150, 120, 200, 150);
	settle();
	assert.equal(b.isOnTop, true);
	drag(a._titleBar, -500, 30); settle();
	assert.deepEqual([a.x, a.y, a.isOnTop], [0, 130, true], 'clamped to the canvas and raised');
	drag(a.getResizer(3), -500, -500); settle();
	assert.deepEqual([a.width, a.height], [100, 40], 'minimum size');
	let closed = 0;
	a.onWindowClosed.add(() => closed++);
	a.makeModal();
	settle();
	assert.ok(a.parent instanceof G.Modal);
	click(b._closeButton);
	assert.equal(b.hidden, false, 'modal blocks input to other windows');
	a.deleteOnClose = true;
	a.closeButtonPressed(); settle();
	assert.deepEqual([closed, a.disposed, canvas.children.some(c => c instanceof G.Modal)], [1, true, false]);
});

test('tab control: pages, selection, removal picks another tab', () => {
	const tabs = new G.TabControl(canvas);
	tabs.setBounds(0, 0, 300, 200);
	const [a, b, c] = ['A', 'B', 'C'].map(t => tabs.addPage(t));
	settle();
	assert.deepEqual([tabs.currentButton, a.page.hidden, b.page.hidden], [a, false, true]);
	click(b); settle();
	assert.deepEqual([tabs.currentButton, a.page.hidden, b.page.hidden, b.isActive], [b, true, false, true]);
	tabs.removePage(b); settle();
	assert.deepEqual([tabs.tabCount, tabs.currentButton, a.page.hidden], [2, a, false]);
	const other = new G.TabControl(canvas);
	other.addPage(c);
	assert.deepEqual([tabs.tabCount, other.tabCount, c.tabControl, other.currentButton], [1, 1, other, c]);
});

test('tree: nested nodes, open/close sizing, single and multi selection', () => {
	const tree = new G.TreeControl(canvas);
	tree.setBounds(0, 0, 200, 200);
	const a = tree.addNode('a'), b = tree.addNode('b');
	const a1 = a.addNode('a1');
	a1.addNode('a1x');
	settle();
	const closed = a.height;
	a.open(); settle();
	assert.ok(a.height > closed);
	a.expandAll(); settle();
	click(a1.button); click(b.button);
	assert.deepEqual([a1.selected, b.selected], [false, true]);
	tree.allowMultiSelect = true;
	canvas.inputKey(Key.Control, true); click(a1.button); canvas.inputKey(Key.Control, false);
	assert.deepEqual([a1.selected, b.selected], [true, true]);
	tree.clear(); settle();
	assert.equal(tree.childNodes.length, 0);
});

test('properties: rows report changes; property tree groups', () => {
	const props = new G.Properties(canvas);
	props.setBounds(0, 0, 200, 200);
	const log = [];
	const name = props.add('Name', 'x');
	name.onChange.add((row, info) => log.push([row.label.text, info.string]));
	const on = props.add('On', new G.PropertyCheckbox(props), '1');
	on.onChange.add((row, info) => log.push([row.label.text, info.string]));
	settle();
	name.property.textBox.text = 'y';
	click(on.property._checkbox);
	assert.deepEqual(log, [['Name', 'y'], ['On', '0']]);
	assert.equal(props.find('Name'), name);
	assert.equal(name.label.width, props.splitWidth);
	const tree = new G.PropertyTree(canvas);
	tree.add('Group').add('Inner', 'v');
	assert.equal(tree.find('Group').find('Inner').value, 'v');
});

test('collapsible list: one selection across categories, collapsing shrinks', () => {
	const list = new G.CollapsibleList(canvas);
	list.setBounds(0, 0, 150, 300);
	const c1 = list.add('One'), c2 = list.add('Two');
	const a = c1.add('a'); c1.add('b');
	const z = c2.add('z');
	settle();
	click(a); click(z);
	assert.deepEqual([a.toggleState, z.toggleState, list.selected], [false, true, z]);
	const open = c1.height;
	c1.collapsed = true; settle();
	assert.ok(c1.height < open);
	assert.equal(c2.y, c1.y + c1.height + c1.margin.bottom + c2.margin.top);
});

test('cross splitter and fixed splitters lay their panels out', () => {
	const cs = new G.CrossSplitter(canvas);
	cs.setBounds(0, 0, 205, 105);
	const panels = [0, 1, 2, 3].map(i => { const p = new G.Base(canvas); cs.setPanel(i, p); return p; });
	settle();
	assert.deepEqual(panels[0].bounds, new G.Rect(0, 0, 100, 50));
	assert.deepEqual(panels[3].bounds, new G.Rect(105, 55, 100, 50));
	cs.zoom(2); settle();
	assert.deepEqual([panels[2].bounds, panels[0].hidden], [new G.Rect(0, 0, 205, 105), true]);
	const sv = new G.SplitterVertical(canvas);
	sv.setBounds(300, 0, 100, 206);
	sv.setScaling(true, 50); settle();
	assert.deepEqual([sv.getPanel(0).height, sv.getPanel(1).height], [156, 44]);
});

test('colour: HSV round trip, picker channels, HSV picker', () => {
	const c = new G.Color(200, 100, 50);
	const { h, s, v } = c.toHSV();
	assert.deepEqual(G.Color.fromHSV(h, s, v), c);
	const p = new G.ColorPicker(canvas);
	let n = 0;
	p.onColorChanged.add(() => n++);
	settle();
	p._channels.Green.slider.value = 200;
	assert.deepEqual([p.color.g, p._channels.Green.box.text, n], [200, '200', 1]);
	p._channels.Red.box.text = '7';
	assert.deepEqual([p.color.r, p._channels.Red.slider.value, n], [7, 7, 2]);
	const hsv = new G.HSVColorPicker(canvas);
	hsv.setColor(new G.Color(0, 0, 255));
	assert.deepEqual([hsv.color.r, hsv.color.g, hsv.color.b], [0, 0, 255]);
	assert.equal(hsv._boxes.Blue.text, '255');
});

test('drag and drop: package, accepting ancestor, drop moves the control', () => {
	class Bin extends G.Base {
		dropCanAccept(pkg) { return pkg.name === 'thing'; }
	}
	const bin = new Bin(canvas); bin.setBounds(300, 0, 200, 200);
	const inside = new G.Base(bin); inside.setBounds(0, 0, 200, 200);
	const item = new G.Button(canvas); item.setBounds(10, 10, 60, 20);
	item.dragSetPackage(true, 'thing');
	settle();
	const [x, y] = centre(item);
	moveTo(x, y); canvas.inputMouseButton(0, true);
	moveTo(x + 2, y); assert.equal(G.DragAndDrop.currentPackage, null, 'below the drag threshold');
	moveTo(x + 20, y); assert.equal(G.DragAndDrop.sourceControl, item);
	moveTo(400, 100);
	assert.equal(G.DragAndDrop.hoveredControl, bin, 'the nearest accepting ancestor');
	canvas.inputMouseButton(0, false);
	assert.deepEqual([item.parent, G.DragAndDrop.currentPackage], [bin, null]);
});

test('animations, page control and deferred deletion', () => {
	const pc = new G.PageControl(canvas);
	pc.setBounds(0, 0, 300, 200);
	pc.pageCount = 3;
	settle();
	pc.nextPage();
	for (let i = 0; i < 30; i++) frame(0.02);
	assert.deepEqual([pc.pageNumber, pc.currentPage.x, pc.getPage(0).hidden, pc.currentPage.dock], [1, 0, true, Pos.Fill]);
	const doomed = new G.Button(canvas);
	G.Anim.add(doomed, new G.AnimRemove(0.1));
	frame(0.05); assert.equal(doomed.disposed, false);
	frame(0.1); frame();
	assert.equal(doomed.disposed, true);
	assert.equal(canvas.children.includes(doomed), false);
});

test('disposing a control clears focus, hover and its subtree', () => {
	const w = new G.WindowControl(canvas);
	w.setBounds(0, 0, 300, 200);
	const t = new G.TextBox(w);
	settle(); click(t);
	assert.equal(State.keyboardFocus, t);
	w.dispose();
	assert.deepEqual([State.keyboardFocus, State.hoveredControl, t.disposed, G.Anim.running.has(t)], [null, null, true, false]);
});

test('tooltips, named children and control lists', () => {
	const b = new G.Button(canvas, 'target');
	b.setToolTip('hint');
	settle(); moveTo(...centre(b));
	assert.equal(G.ToolTip.owner, b);
	assert.equal(b.toolTip.text, 'hint');
	moveTo(700, 500);
	assert.equal(G.ToolTip.active, false);
	new G.Button(new G.Base(canvas), 'target');
	const list = canvas.getNamedChildren('target');
	assert.equal(list.length, 2);
	list.hide();
	assert.equal(b.hidden, true);
});

test('control factory clones and the designer format round-trips', () => {
	const root = new G.Base(canvas);
	const button = G.ControlFactory.create('Button', root);
	const f = G.ControlFactory.find('Button');
	f.setControlValue(button, 'Text', 'Line\\nTwo');
	f.setControlValue(button, 'Position', '30 40');
	f.setControlValue(button, 'Dock', 'Bottom');
	f.setControlValue(button, 'HorizontalAlign', 'Right');
	assert.deepEqual([button.text, button.x, button.y, button.dock, !!(button.alignment & Pos.Right)], ['Line\nTwo', 30, 40, Pos.Bottom, true]);
	const pages = G.ControlFactory.create('PageControl', root);
	G.ControlFactory.find('PageControl').setControlValue(pages, 'NumPages', '2');
	const inner = G.ControlFactory.create('Rectangle', root);
	G.ControlFactory.find('PageControl').addChild(pages, inner, 1);
	G.ControlFactory.find('Rectangle').setControlValue(inner, 'Color', '1 2 3 4');

	const json = G.DesignerFormat.export(root);
	const copy = new G.Base(canvas);
	G.DesignerFormat.import(copy, json);
	const [b2, p2] = G.getExportableChildren(copy).list;
	assert.deepEqual([b2.constructor, b2.text, b2.x, b2.dock], [G.Button, 'Line\nTwo', 30, Pos.Bottom]);
	const r2 = G.getExportableChildren(p2).list[0];
	assert.deepEqual([r2.parent, r2.color.rgba], [p2.getPage(1), new G.Color(1, 2, 3, 4).rgba]);
	assert.equal(G.DesignerFormat.export(copy), json);
});
