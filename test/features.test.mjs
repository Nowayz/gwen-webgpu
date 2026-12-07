// Headless tests of the features added on top of GWEN: run with `node --test test/*.test.mjs`.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/index.js';

const { Pos, Key, State, Input, Platform, Color } = G;
let canvas, now;

beforeEach(() => {
	now = 100;
	Platform.now = () => now;
	Platform.clipboard = '';
	State.hoveredControl = State.keyboardFocus = State.mouseFocus = null;
	Input.reset();
	G.Anim.running.clear();
	canvas = new G.Canvas(new G.SimpleSkin(new G.Renderer()));
	canvas.setSize(1000, 800);
});

const frame = (seconds = 0.016) => { now += seconds; canvas.doThink(); if (canvas.needsRedraw) canvas.renderCanvas(); };
const settle = () => { for (let i = 0; i < 8; i++) frame(); };
const centre = c => { const p = c.localPosToCanvas(0, 0); return [p.x + (c.width >> 1), p.y + (c.height >> 1)]; };
const press = (k, mods = []) => {
	for (const m of mods) canvas.inputKey(m, true);
	canvas.inputKey(k, true);
	now += 0.01;
	canvas.inputKey(k, false);
	for (const m of mods) canvas.inputKey(m, false);
	settle();
};
const type = text => { for (const ch of text) { canvas.inputCharacter(ch); now += 0.05; } };
const ctrl = ch => { canvas.inputKey(Key.Control, true); canvas.inputCharacter(ch); canvas.inputKey(Key.Control, false); };
const drag = (x, y, dx, dy, pointer = 'mouse') => {
	canvas.inputMouseMoved(x, y, 0, 0);
	canvas.inputMouseButton(0, true, pointer);
	for (let i = 1; i <= 5; i++) { now += 0.016; canvas.inputMouseMoved(x + (dx * i) / 5, y + (dy * i) / 5, 0, 0); }
	canvas.inputMouseButton(0, false, pointer);
};

test('colours parse from CSS-like strings, arrays and three.js-style objects', () => {
	assert.equal(Color.from('#abc').toHex(true), '#aabbccff');
	assert.equal(Color.from('#11223344').toHex(true), '#11223344');
	assert.equal(Color.from('rgba(10,20,30,0.5)').toHex(true), '#0a141e7f');
	assert.equal(Color.from([1, 2, 3]).toHex(), '#010203');
	assert.equal(Color.from({ r: 1, g: 0.5, b: 0 }).toHex(), '#ff7f00');
	assert.equal(Color.from('nonsense', null), null);
});

test('number fields evaluate arithmetic safely', () => {
	const f = G.Utility.evaluateExpression;
	assert.equal(f('1+2*3'), 7);
	assert.equal(f('2^3^2'), 512);
	assert.equal(f('-(4)/2'), -2);
	assert.equal(f('sin(pi/2)'), 1);
	assert.equal(f('max(1, 5, 3)'), 5);
	assert.ok(Number.isNaN(f('alert(1)')));
	assert.ok(Number.isNaN(f('12 px')));
});

test('scroll controls: exact wheel steps, horizontal wheel, ensureVisible, touch pan with momentum', () => {
	const sc = new G.ScrollControl(canvas);
	sc.setBounds(10, 10, 200, 150);
	const items = [];
	for (let i = 0; i < 20; i++) items.push(new G.Button(sc).set({ text: `b${i}`, x: i * 30, y: i * 25, width: 100, height: 20 }));
	settle();
	assert.deepEqual(sc.scrollRange, [485, 360]);
	canvas.inputMouseMoved(50, 50, 0, 0);
	assert.ok(canvas.inputMouseWheel(-120, 0));
	assert.equal(sc.scrollY, 60);
	assert.ok(canvas.inputMouseWheel(0, -120));
	assert.equal(sc.scrollX, 60);
	items[19].scrollIntoView();
	assert.deepEqual([sc.scrollX, sc.scrollY], [485, 360]);

	sc.scrollX = sc.scrollY = 0;
	settle();
	drag(100, 100, 0, -50, 'touch');
	assert.equal(sc.scrollY, 50, 'the content follows the finger');
	assert.ok(items.every(b => !b.isDepressed), 'the press under the finger was cancelled');
	const y = sc.scrollY;
	for (let i = 0; i < 30; i++) frame();
	assert.ok(sc.scrollY > y + 20, 'the flick keeps scrolling');
});

test('text box: undo groups words, redo, word movement and deletion, double and triple click', () => {
	const tb = new G.TextBox(canvas);
	tb.setBounds(10, 10, 300, 20);
	settle();
	tb.focus();
	type('hello world foo');
	ctrl('Z');
	assert.equal(tb.text, 'hello world ');
	ctrl('Z');
	assert.equal(tb.text, 'hello ');
	ctrl('Y');
	assert.equal(tb.text, 'hello world ');
	tb.text = 'hello world foo';
	assert.equal(tb.canUndo, false, 'setting the text starts a new history');
	tb.moveCaretToEnd();
	press(Key.Left, [Key.Control]);
	assert.equal(tb.cursorPos, 12);
	press(Key.Left, [Key.Control]);
	assert.equal(tb.cursorPos, 6);
	press(Key.Right, [Key.Control]);
	assert.equal(tb.cursorPos, 12);
	tb.moveCaretToEnd();
	press(Key.Backspace, [Key.Control]);
	assert.equal(tb.text, 'hello world ');
	tb.onSelectAll();
	type('X');
	assert.equal(tb.text, 'X');
	ctrl('Z');
	assert.equal(tb.text, 'hello world ', 'typing over a selection is one step');

	tb.text = 'abc def';
	settle();
	const p = tb._text.localPosToCanvas(tb._text.getCharacterPosition(5).x, 2);
	canvas.inputMouseMoved(p.x, p.y + 4, 0, 0);
	canvas.inputMouseButton(0, true); canvas.inputMouseButton(0, false); now += 0.1;
	canvas.inputMouseButton(0, true); canvas.inputMouseButton(0, false);
	assert.equal(tb.selection, 'def');
	now += 0.1;
	canvas.inputMouseButton(0, true); canvas.inputMouseButton(0, false);
	assert.equal(tb.selection, 'abc def');
});

test('menus from the keyboard: Alt, arrows, submenus, Escape levels, focus returns', () => {
	const tb = new G.TextBox(canvas);
	tb.setBounds(300, 300, 100, 20);
	const strip = new G.MenuStrip(canvas);
	const file = strip.addItem('File'), edit = strip.addItem('Edit');
	const log = [];
	file.menu.addItem('New').setAction(() => log.push('new'));
	const recent = file.menu.addItem('Recent');
	recent.menu.addItem('a.txt').setAction(() => log.push('a'));
	edit.menu.addItem('Undo').setAction(() => log.push('undo'));
	settle();
	tb.focus();
	press(Key.Alt);
	assert.equal(State.keyboardFocus, strip);
	assert.equal(strip.highlighted, file);
	press(Key.Down);
	assert.ok(file.isMenuOpen);
	assert.equal(State.keyboardFocus, file.menu);
	press(Key.Down);
	press(Key.Right);
	assert.ok(recent.isMenuOpen);
	assert.equal(recent.menu.highlighted.text, 'a.txt');
	press(Key.Left);
	assert.ok(!recent.isMenuOpen);
	assert.equal(State.keyboardFocus, file.menu);
	press(Key.Right);
	press(Key.Right);
	assert.ok(edit.isMenuOpen && !file.isMenuOpen, 'right from a leaf moves to the next menu');
	press(Key.Return);
	assert.deepEqual(log, ['undo']);
	assert.equal(State.keyboardFocus, tb, 'choosing gives the keyboard back');
	press(Key.F10);
	press(Key.Return);
	press(Key.Escape);
	assert.equal(State.keyboardFocus, strip, 'Escape from a menu returns to the bar');
	press(Key.Escape);
	assert.equal(State.keyboardFocus, tb);
});

test('combo box: type to select, Alt+Down/F4 open, Escape returns focus', () => {
	const combo = new G.ComboBox(canvas);
	combo.setBounds(10, 100, 100, 20);
	for (const n of ['Apple', 'Banana', 'Blueberry', 'Cherry']) combo.addItem(n, n);
	settle();
	combo.focus();
	canvas.inputCharacter('b');
	assert.equal(combo.value, 'Banana');
	canvas.inputCharacter('b');
	assert.equal(combo.value, 'Blueberry', 'repeating a letter cycles');
	now += 2;
	canvas.inputCharacter('c');
	assert.equal(combo.value, 'Cherry');
	press(Key.F4);
	assert.ok(combo.isMenuOpen);
	assert.equal(combo._menu.highlighted.text, 'Cherry');
	press(Key.Up);
	press(Key.Return);
	assert.equal(combo.value, 'Blueberry');
	assert.equal(State.keyboardFocus, combo);
	press(Key.Down, [Key.Alt]);
	assert.ok(combo.isMenuOpen);
	press(Key.Escape);
	assert.ok(!combo.isMenuOpen);
	assert.equal(State.keyboardFocus, combo);
});

test('modal windows keep Tab inside and close on Escape', () => {
	const outside = new G.TextBox(canvas);
	outside.setBounds(0, 0, 100, 20);
	const win = new G.WindowControl(canvas);
	win.setBounds(100, 100, 200, 150);
	const a = new G.TextBox(win).set({ dock: Pos.Top });
	new G.TextBox(win).set({ dock: Pos.Top });
	win.makeModal(true);
	settle();
	a.focus();
	for (let i = 0; i < 4; i++) press(Key.Tab);
	assert.ok(win.contains(State.keyboardFocus));
	press(Key.Escape);
	assert.ok(win.hidden);
});

test('data grid: 200k rows, sorting, filtering, selection, header resizing', () => {
	const grid = new G.DataGrid(canvas);
	grid.setBounds(0, 0, 400, 300);
	grid.multiSelect = true;
	grid.columns = [{ title: 'Id', key: 'id', width: 60 }, { title: 'Name', key: 'name' }, { title: 'Size', key: 'size', width: 80, format: v => v.toFixed(1) }];
	const rows = [];
	for (let i = 0; i < 200000; i++) rows.push({ id: i, name: `item ${(i * 7919) % 200000}`, size: (i * 31 % 1000) / 10 });
	grid.rows = rows;
	settle();
	assert.equal(grid.rowCount, 200000);
	assert.ok(grid._body._pool.length < 30, 'only visible rows exist as controls');
	grid.sortBy('name', -1);
	assert.equal(grid.view[0].name, 'item 199999', 'natural order: 199999 after 99999');
	grid.sortBy('size', 1);
	assert.ok(grid.view[0].size <= grid.view[1].size);
	grid.filter = 'item 19';
	assert.equal(grid.rowCount, 11111);
	grid.filter = null;
	settle();
	grid.focus();
	press(Key.Down);
	press(Key.Down, [Key.Shift]);
	press(Key.Down, [Key.Shift]);
	assert.equal(grid.selectedRows.length, 3);
	press(Key.End);
	assert.ok(grid.controlForRow(grid.view.at(-1)), 'End scrolls the last row into view');
	const header = grid._header.children[1];
	const p = header.localPosToCanvas(header.width - 2, 5), before = grid.columns[1].w;
	drag(p.x, p.y, 120, 0);
	settle();
	assert.equal(grid.columns[1].w, before + 120);
	const id = grid._header.children[0];
	canvas.inputMouseMoved(...centre(id), 0, 0);
	canvas.inputMouseButton(0, true); canvas.inputMouseButton(0, false);
	settle();
	assert.deepEqual([grid.sortColumn.title, grid.sortDirection], ['Id', 1]);
});

test('list box keeps the GWEN API on top of the grid', () => {
	const lb = new G.ListBox(canvas);
	lb.setBounds(0, 0, 200, 100);
	lb.columnCount = 2;
	const row = lb.addItem('Fresh Kippers', 'kippers');
	row.setCellText(1, 'Aldi');
	const combo = new G.ComboBox(canvas);
	row.setCellContents(1, combo, true);
	settle();
	assert.equal(lb.table.rowCount, 1);
	assert.equal(row.getText(1), 'Aldi');
	assert.equal(combo.parent.parent, lb.controlForRow(row), 'cell controls ride on the row control');
	row.doSelect();
	assert.equal(lb.selectedRowName, 'kippers');
	lb.removeItem(row);
	assert.ok(row.disposed && combo.disposed);
});

test('tree view: huge trees, keyboard expansion, models over plain objects', () => {
	const tv = new G.TreeView(canvas);
	tv.setBounds(0, 0, 300, 300);
	let n = 0;
	const build = (node, depth) => { for (let i = 0; i < 10; i++) { const c = node.add(`node ${n++}`); if (depth < 4) build(c, depth + 1); } };
	build(tv.root, 0);
	settle();
	assert.equal(tv.rowCount, 10);
	tv.expandAll();
	settle();
	assert.equal(tv.rowCount, 111110);
	assert.ok(tv._pool.length < 30);
	tv.collapseAll();
	settle();
	tv.focus();
	press(Key.Down);
	press(Key.Right);
	assert.equal(tv.rowCount, 20, 'Right opens');
	press(Key.Right);
	assert.equal(tv.selectedNode.text, tv.root.children[0].children[0].text, 'Right again steps into the node');
	press(Key.Left);
	assert.equal(tv.selectedNode, tv.root.children[0], 'Left steps out');
	const scene = { name: 'Scene', children: [{ name: 'Camera', children: [] }, { name: 'Group', children: [{ name: 'Mesh', children: [] }] }] };
	tv.setModel(scene, { children: o => o.children, text: o => o.name });
	settle();
	tv.select(scene.children[1].children[0]);
	assert.deepEqual(tv.entries.map(e => e.node.name), ['Camera', 'Group', 'Mesh']);
});

test('console: levels, filtering, collapsed repeats, trimming, copying', () => {
	const con = new G.Console(canvas);
	con.setBounds(0, 0, 400, 300);
	con.maxEntries = 1000;
	settle();
	for (let i = 0; i < 3000; i++) con.log(`message ${i % 100}`, ['info', 'warn', 'error', 'debug'][i % 4]);
	settle();
	assert.ok(con.entries.length <= 1000 + 64);
	con.log('same');
	con.log('same');
	assert.equal(con.entries.at(-1).count, 2);
	con.filterText = 'message 42';
	assert.ok(con.visibleEntries.every(e => e.text === 'message 42'));
	con.setLevelVisible('error', false);
	assert.equal(con.visibleEntries.length, 0);
	con.setLevelVisible('error', true);
	con.filterText = '';
	con.selectAll();
	con.copySelection();
	assert.ok(Platform.clipboard.split('\n').length > 100);
});

test('spin box: drag to scrub, click to type an expression, units and steps', () => {
	const sb = new G.SpinBox(canvas);
	sb.setBounds(400, 10, 80, 20);
	sb.step = 0.5;
	sb.unit = ' m';
	settle();
	assert.equal(sb.text, '0.0 m');
	const [x, y] = centre(sb);
	drag(x, y, 20, 0);
	settle();
	assert.equal(sb.value, 10);
	assert.ok(!sb.hasFocus, 'a drag does not start editing');
	canvas.inputMouseMoved(x, y, 0, 0);
	canvas.inputMouseButton(0, true); canvas.inputMouseButton(0, false);
	settle();
	assert.ok(sb.hasFocus, 'a click does');
	sb.onSelectAll();
	type('2*pi');
	press(Key.Return);
	assert.ok(Math.abs(sb.value - 2 * Math.PI) < 1e-9);
	press(Key.Up);
	assert.ok(Math.abs(sb.value - (2 * Math.PI + 0.5)) < 1e-9);
});

test('toggle switch, knob, calendar, date picker, split button', async () => {
	const ts = new G.ToggleSwitch(canvas);
	ts.setBounds(10, 10, 120, 20);
	settle();
	canvas.inputMouseMoved(...centre(ts), 0, 0);
	canvas.inputMouseButton(0, true); canvas.inputMouseButton(0, false);
	for (let i = 0; i < 20; i++) frame();
	assert.ok(ts.checked);
	assert.equal(ts._t, 1, 'the knob animated across');

	const kn = new G.Knob(canvas);
	kn.setBounds(200, 10, 40, 40);
	kn.max = 10;
	settle();
	const [kx, ky] = centre(kn);
	drag(kx, ky, 0, -100);
	assert.equal(kn.value, 5, 'dragging up half the drag range turns half way');

	const cal = new G.Calendar(canvas);
	cal.setPos(400, 80);
	cal.value = new Date(2026, 10, 25);
	settle();
	cal.focus();
	press(Key.Right);
	press(Key.Down);
	press(Key.PageDown);
	assert.equal(cal.value.toDateString(), new Date(2027, 0, 3).toDateString());

	const dp = new G.DatePicker(canvas);
	dp.setBounds(400, 400, 130, 20);
	dp.value = new Date(2026, 1, 28);
	settle();
	dp.toggleCalendar();
	settle();
	assert.ok(dp.isOpen);
	press(Key.Right);
	press(Key.Return);
	assert.equal(dp.text, '2026-03-01');
	assert.ok(!dp.isOpen);
	assert.equal(State.keyboardFocus, dp);

	const sp = new G.SplitButton(canvas);
	sp.setBounds(600, 320, 120, 20);
	const picked = [];
	sp.menu.addItem('Other').setAction(() => picked.push('other'));
	sp.onPress.add(() => picked.push('main'));
	settle();
	sp.button.press();
	sp.openMenu(true);
	settle();
	press(Key.Return);
	assert.deepEqual(picked, ['main', 'other']);
});

test('dialogs resolve promises; toasts stack and expire', async () => {
	const prompt = G.Dialogs.prompt(canvas, 'Name?', 'Bob');
	settle();
	type('Alice');
	press(Key.Return);
	assert.equal(await prompt, 'Alice');
	const confirm = G.Dialogs.confirm(canvas, 'Sure?');
	settle();
	press(Key.Escape);
	assert.equal(await confirm, false);
	G.Toast.show(canvas, 'First', { duration: 1 });
	G.Toast.show(canvas, 'Second, a longer message that wraps onto a second line of the toast', { duration: 1, title: 'Note' });
	settle();
	const stack = canvas.children.find(c => c.corner);
	assert.equal(stack.children.length, 2);
	const [older, newer] = stack.children;
	assert.ok(newer.y < older.y, 'the newest toast is nearest the corner');
	for (let i = 0; i < 100; i++) frame(0.02);
	assert.equal(stack.children.length, 0);
});

test('curve and gradient editors interpolate and edit', () => {
	const curve = new G.CurveEditor(canvas);
	curve.setBounds(0, 0, 200, 140);
	curve.points = [{ x: 0, y: 0 }, { x: 0.3, y: 0.9 }, { x: 1, y: 1 }];
	const samples = curve.sample(64);
	assert.ok(samples.every((v, i) => i === 0 || v >= samples[i - 1] - 1e-9), 'monotone data gives a monotone curve');
	assert.ok(Math.max(...samples) <= 1 + 1e-9, 'no overshoot');
	settle();
	curve.focus();
	curve.onMouseDoubleClickLeft(...centre(curve));
	assert.equal(curve.points.length, 4);
	const grad = new G.GradientEditor(canvas);
	grad.stops = [{ t: 0, color: '#ff0000' }, { t: 1, color: '#0000ff80' }];
	assert.equal(grad.evaluate(0.5).toHex(true), '#7f007fbf');
	assert.equal(grad.toArray(4).length, 16);
});

test('tweak panel binds properties of every kind, saves, loads and resets', () => {
	const params = { exposure: 1, count: 3, enabled: true, name: 'hi', mode: 'b', tint: '#ff8800', fog: { r: 1, g: 0.5, b: 0, a: 0.5 }, pos: { x: 1, y: 2, z: 3 }, run() { this.count = 0; } };
	const panel = new G.TweakPanel(canvas, { title: 'Test' });
	const exposure = panel.add(params, 'exposure', 0, 4);
	const count = panel.add(params, 'count').step(1);
	panel.add(params, 'enabled');
	panel.add(params, 'name');
	panel.add(params, 'mode', ['a', 'b', 'c']);
	panel.add(params, 'tint');
	panel.addColor(params, 'fog');
	panel.addFolder('Transform').add(params, 'pos');
	panel.add(params, 'run');
	const changes = [];
	panel.onChange.add((_p, e) => changes.push(e.property));
	settle();
	assert.deepEqual(panel.controllers.map(c => c.kind), ['number', 'number', 'boolean', 'string', 'option', 'color', 'color', 'function', 'vector']);
	const slider = exposure._slider, p = slider.localPosToCanvas(0, slider.height / 2);
	canvas.inputMouseMoved(p.x + slider.width * 0.25, p.y, 0, 0);
	canvas.inputMouseButton(0, true); canvas.inputMouseButton(0, false);
	assert.equal(params.exposure, 1);
	params.count = 7;
	count.listen();
	settle();
	assert.equal(count._box.text, '7');
	const saved = panel.save();
	params.exposure = 0;
	params.pos.x = 9;
	panel.load(saved);
	assert.deepEqual([params.exposure, params.pos.x], [1, 1]);
	panel.reset();
	assert.deepEqual(params.fog, { r: 1, g: 0.5, b: 0, a: 0.5 }, 'reset restores colours exactly');
	assert.ok(changes.includes('exposure'));
});

test('build() creates controls from descriptions; Layout saves and restores docks and windows', () => {
	const refs = {};
	let pressed = 0;
	const win = G.build(canvas, {
		type: 'WindowControl', title: 'Export', bounds: [40, 40, 320, 220], name: 'export',
		children: [
			{ type: 'TextBox', name: 'file', dock: 'Top', text: 'scene.glb', textColor: '#ff0000' },
			{ type: 'ComboBox', name: 'fmt', dock: 'Top', items: ['glTF', 'OBJ'] },
			{ type: 'HorizontalSlider', name: 'q', dock: 'Top', setRange: [0, 10], value: 5 },
			{ type: 'TabControl', dock: 'Fill', children: [{ tab: 'One', children: [{ type: 'Button', name: 'inner', dock: 'Top' }] }] },
			{ type: 'Button', name: 'ok', text: 'Export', dock: 'Bottom', on: { press: () => pressed++ } },
		],
	}, refs);
	settle();
	assert.deepEqual([refs.file.text, refs.file.textColor.toHex(), refs.fmt.value, refs.q.value, win.title], ['scene.glb', '#ff0000', 'glTF', 5, 'Export']);
	refs.ok.press();
	assert.equal(pressed, 1);
	assert.ok(refs.inner.visible);

	const dock = new G.DockBase(canvas);
	dock.dock = Pos.Fill;
	for (const [name, side] of [['A', 'leftDock'], ['B', 'leftDock'], ['C', 'bottomDock']]) {
		const page = new G.Base(canvas);
		page.name = `page${name}`;
		dock[side].tabControl.addPage(name, page);
	}
	dock.leftDock.width = 180;
	settle();
	const state = JSON.parse(JSON.stringify(G.Layout.save(canvas, dock)));
	dock.bottomDock.tabControl.addPage(dock.leftDock.tabControl.getTab(1));
	dock.leftDock.width = 300;
	win.setPos(500, 500);
	settle();
	G.Layout.restore(canvas, state, dock);
	settle();
	assert.deepEqual(dock.leftDock.tabControl.tabStrip.buttons.map(b => b.text), ['A', 'B']);
	assert.deepEqual(dock.bottomDock.tabControl.tabStrip.buttons.map(b => b.text), ['C']);
	assert.deepEqual([dock.leftDock.width, win.x, win.y], [180, 40, 40]);
});

test('inspector shows the tree and edits properties through the factory', () => {
	const tb = new G.TextBox(canvas).set({ text: 'scene.glb' });
	tb.setBounds(10, 10, 100, 20);
	const inspector = G.Inspector.attach(canvas, { visible: true });
	settle();
	inspector.select(tb);
	settle();
	assert.equal(inspector.tree.selectedNode, tb);
	const row = inspector.props.find('TextBox properties').find('Text');
	row.value = 'other.glb';
	assert.equal(tb.text, 'other.glb');
	assert.ok(!inspector.tree.entries.some(e => e.node === inspector.window), 'the inspector hides itself from the tree');
});

test('themes are data: applying one restyles, and canvases re-measure and redraw', () => {
	const skin = new G.FlatSkin(new G.Renderer(), 'light');
	canvas.setSkin(skin, true);
	const label = new G.Label(canvas).set({ text: 'Hi' });
	settle();
	const before = label.textColor.toHex();
	skin.applyTheme(G.FlatThemes.dark);
	assert.notEqual(label.textColor.toHex(), before, 'text colours follow the theme');
	canvas.doThink();
	assert.ok(canvas.layoutPasses > 0 && canvas.needsRedraw, 'the canvas noticed the new revision');
	const theme = JSON.parse(JSON.stringify(skin.theme()));
	assert.equal(theme.palette.accent, G.FlatThemes.dark.palette.accent);
	skin.applyTheme({ palette: { accent: '#00ff00' } });
	assert.equal(skin.colors.accent.toHex(), '#00ff00');
});

test('tooltips wait before showing', () => {
	const b = new G.Button(canvas).set({ text: 'x' });
	b.setBounds(10, 10, 50, 20);
	b.setToolTip('tip');
	settle();
	canvas.inputMouseMoved(...centre(b), 0, 0);
	assert.ok(!G.ToolTip.active);
	now += 0.6;
	assert.ok(G.ToolTip.active);
});

test('a long touch press opens what a right click would', () => {
	const b = new G.Button(canvas).set({ text: 'x' });
	b.setBounds(10, 10, 80, 30);
	let right = 0;
	b.onRightPress.add(() => right++);
	settle();
	canvas.inputMouseMoved(...centre(b), 0, 0);
	canvas.inputMouseButton(0, true, 'touch');
	for (let i = 0; i < 40; i++) frame(0.02);
	canvas.inputMouseButton(0, false, 'touch');
	assert.equal(right, 1);
	assert.ok(!b.isDepressed);
});

test('tweak panel contents span the full width, and make room for the scroll bar only while it shows', () => {
	const params = { a: 1, b: true };
	const panel = new G.TweakPanel(canvas, { title: 'Scene', maxHeight: 200 });
	panel.setPos(10, 10);
	panel.add(params, 'a', 0, 4);
	const folder = panel.addFolder('More');
	for (let i = 0; i < 12; i++) folder.add(params, 'b').name(`flag ${i}`);
	folder.close();
	settle();
	const scroll = panel._scroll;
	assert.ok(scroll._vbar.hidden);
	assert.equal(panel.root.width, scroll.width, 'no gap on the right without a scroll bar');
	assert.equal(panel.root._header.width, scroll.width);
	folder.open();
	settle();
	assert.ok(!scroll._vbar.hidden, 'too tall: the scroll bar shows');
	assert.equal(panel.root.width, scroll.width - scroll._vbar.width);
	folder.close();
	settle();
	assert.equal(panel.root.width, scroll.width, 'and the contents widen again when it goes');
});

test('menu text stays in one column when an icon finishes loading after the item was added', () => {
	const r = canvas.skin.renderer, pending = [];
	r.loadTexture = name => { const t = new G.Texture(name); pending.push(t); return t; };
	const menu = new G.Menu(canvas);
	const withIcon = menu.addItem('New', 'new.png'), plain = menu.addItem('Save');
	for (const t of pending) { t.width = t.height = 16; t.loaded = true; t.onLoad.call(t); }
	settle();
	assert.equal(withIcon.textPadding.left, plain.textPadding.left);
	// An icon wider than the gutter still pushes its own text clear.
	const wide = menu.addItem('Wide', 'wide.png');
	const t = pending.at(-1);
	t.width = 40; t.height = 16; t.loaded = true; t.onLoad.call(t);
	settle();
	assert.ok(wide.textPadding.left >= 40);
});

test('the colour editor keeps its cursors whole at the ends of their range', () => {
	const editor = new G.ColorEditor(canvas);
	editor.setPos(100, 100);
	const r = canvas.skin.renderer, shapes = [];
	const circle = r.drawCircle.bind(r), rounded = r.drawRoundedRect.bind(r);
	r.drawCircle = (cx, cy, rad, ...rest) => { shapes.push([cx - rad, cy - rad, cx + rad, cy + rad, r.offsetX]); return circle(cx, cy, rad, ...rest); };
	r.drawRoundedRect = (x, y, w, h, ...rest) => { shapes.push([x, y, x + w, y + h, r.offsetX]); return rounded(x, y, w, h, ...rest); };
	for (const colour of ['#ffffff', '#ff0000', '#000000', '#ff00ff00']) {
		shapes.length = 0;
		editor.setColor(colour);
		canvas.renderCanvas();
		const mine = shapes.filter(s => s[4] === 100);
		assert.ok(mine.length >= 3);
		for (const [x0, y0, x1, y1] of mine) {
			assert.ok(x0 >= 0 && y0 >= 0 && x1 <= editor.width && y1 <= editor.height, `${colour}: ${[x0, y0, x1, y1]}`);
		}
	}
});

test('open menus close when the canvas is resized or rescaled', () => {
	const combo = new G.ComboBox(canvas);
	combo.setBounds(50, 50, 200, 20);
	combo.addItem('One');
	combo.addItem('Two');
	settle();
	combo.openList();
	assert.ok(combo.isMenuOpen);
	canvas.setSize(900, 700);
	assert.ok(!combo.isMenuOpen);
	combo.openList();
	canvas.scale = 1.5;
	assert.ok(!combo.isMenuOpen);
});

// ------------------------------------------------------------------------------------------------
// Second review pass

const clickAt = (x, y, button = 0, pointer = 'mouse') => {
	canvas.inputMouseMoved(x, y, 0, 0);
	canvas.inputMouseButton(button, true, pointer);
	now += 0.02;
	canvas.inputMouseButton(button, false, pointer);
	settle();
};
const click = c => clickAt(...centre(c));
const tap = key => { canvas.inputKey(key, true); now += 0.01; canvas.inputKey(key, false); };

test('scroll bars go when the content shrinks to fit, in both directions at once', () => {
	const sc = new G.ScrollControl(canvas);
	sc.setBounds(10, 10, 100, 100);
	sc.innerPanel.margin = 0;
	const content = new G.Base(sc);
	content.setBounds(0, 0, 200, 200);
	settle();
	assert.deepEqual([sc.verticalScrollBar.hidden, sc.horizontalScrollBar.hidden], [false, false]);
	// Fits the view, but would not fit beside either bar: the bars must not keep each other alive.
	content.setSize(95, 95);
	settle();
	assert.deepEqual([sc.verticalScrollBar.hidden, sc.horizontalScrollBar.hidden], [true, true]);
	content.setSize(95, 300);
	settle();
	assert.deepEqual([sc.verticalScrollBar.hidden, sc.horizontalScrollBar.hidden], [false, false], 'the vertical bar leaves 85 px for 95');
	content.setSize(80, 300);
	settle();
	assert.deepEqual([sc.verticalScrollBar.hidden, sc.horizontalScrollBar.hidden], [false, true]);
});

test('the scroll position is kept in pixels when the content or the view changes size', () => {
	const list = new G.ListBox(canvas);
	list.setBounds(10, 10, 200, 200);
	for (let i = 0; i < 100; i++) list.addItem(`Row ${i}`);
	settle();
	const body = list.children.find(c => c.scrollRange);
	body.scrollY = 500;
	settle();
	const top = body.visibleRange[0];
	for (let i = 0; i < 100; i++) list.addItem(`More ${i}`);
	settle();
	assert.equal(Math.round(body.scrollY), 500, 'rows added below do not move the view');
	assert.equal(body.visibleRange[0], top);
	list.setSize(200, 320);
	settle();
	assert.equal(Math.round(body.scrollY), 500, 'nor does resizing the list');

	// scrollToBottom() pins the end until the user scrolls away from it.
	const sc = new G.ScrollControl(canvas);
	sc.setBounds(300, 10, 100, 100);
	sc.innerPanel.margin = 0;
	const content = new G.Base(sc);
	content.setBounds(0, 0, 50, 400);
	settle();
	sc.scrollToBottom();
	content.setSize(50, 900);
	settle();
	assert.equal(Math.round(sc.scrollY), sc.scrollRange[1], 'still at the end after the content grew');
	sc.scrollY = 200;
	settle();
	content.setSize(50, 1500);
	settle();
	assert.equal(Math.round(sc.scrollY), 200, 'unpinned by scrolling');
});

test('a disabled control takes no input, and neither does anything inside it', () => {
	const box = new G.TextBox(canvas);
	box.setBounds(10, 10, 200, 22);
	box.text = 'abc';
	box.disabled = true;
	settle();
	click(box);
	type('7');
	assert.equal(box.text, 'abc');
	assert.notEqual(State.keyboardFocus, box);
	box.focus();
	assert.notEqual(State.keyboardFocus, box, 'cannot be focused from code either');

	const panel = new G.Base(canvas);
	panel.setBounds(10, 50, 300, 100);
	const button = new G.Button(panel);
	button.setBounds(10, 10, 100, 22);
	let pressed = 0, shortcut = 0;
	button.onPress.add(() => pressed++);
	button.addAccelerator('Ctrl + B', () => shortcut++);
	const field = new G.TextBox(panel);
	field.setBounds(10, 40, 100, 22);
	settle();
	click(field);
	assert.equal(State.keyboardFocus, field);
	panel.disabled = true;
	assert.equal(State.keyboardFocus, null, 'the focus leaves what is disabled');
	assert.ok(button.disabled && field.disabled, 'reads as disabled through its parent');
	click(button);
	canvas.inputKey(Key.Control, true); canvas.inputCharacter('B'); canvas.inputKey(Key.Control, false);
	assert.deepEqual([pressed, shortcut], [0, 0]);
	assert.equal(canvas.tabOrder.includes(field), false);
	panel.disabled = false;
	click(button);
	canvas.inputKey(Key.Control, true); canvas.inputCharacter('B'); canvas.inputKey(Key.Control, false);
	assert.deepEqual([pressed, shortcut], [1, 1]);

	// The wheel over a disabled row still scrolls the list it is in.
	const sc = new G.ScrollControl(canvas);
	sc.setBounds(400, 10, 100, 100);
	const tall = new G.Button(sc);
	tall.setBounds(0, 0, 60, 400);
	tall.disabled = true;
	settle();
	canvas.inputMouseMoved(430, 40, 0, 0);
	assert.equal(canvas.inputMouseWheel(-120), true);
});

test('Tab moves through sliders and check boxes instead of losing the focus on them', () => {
	const a = new G.TextBox(canvas); a.setBounds(10, 10, 100, 22);
	const slider = new G.HorizontalSlider(canvas); slider.setBounds(10, 40, 100, 22);
	const check = new G.CheckBox(canvas); check.setBounds(10, 70, 15, 15); check.tabable = true;
	const b = new G.TextBox(canvas); b.setBounds(10, 100, 100, 22);
	settle();
	a.focus();
	const seen = [];
	for (let i = 0; i < 4; i++) { tap(Key.Tab); settle(); seen.push(State.keyboardFocus); }
	assert.deepEqual(seen, [slider, check, b, a]);
	click(slider);
	assert.equal(State.keyboardFocus, slider, 'clicking a slider gives it the keyboard');
});

test('a key release goes only to the control the key was pressed on', () => {
	const opener = new G.Button(canvas);
	opener.setBounds(10, 10, 100, 22);
	opener.keyboardInputEnabled = true;
	const field = new G.TextBox(canvas);
	field.setBounds(10, 40, 100, 22);
	let entered = 0;
	field.onReturnPressed.add(() => entered++);
	// Return goes down on the button, whose handler moves the focus to the text field...
	opener.onKeyReturn = down => { if (down) field.focus(); return true; };
	opener.focus();
	canvas.inputKey(Key.Return, true);
	assert.equal(State.keyboardFocus, field);
	// ...which must not take the release for a Return of its own.
	canvas.inputKey(Key.Return, false);
	assert.equal(entered, 0);
	tap(Key.Return);
	assert.equal(entered, 1);
});

test('Space presses a button once, when released, however long it is held', () => {
	const button = new G.Button(canvas);
	button.setBounds(10, 10, 100, 22);
	button.keyboardInputEnabled = true;
	let pressed = 0;
	button.onPress.add(() => pressed++);
	button.focus();
	canvas.inputKey(Key.Space, true);
	for (let i = 0; i < 60; i++) frame(0.05);
	assert.equal(pressed, 0, 'not on the way down, nor by key repeat');
	canvas.inputKey(Key.Space, false);
	assert.equal(pressed, 1);
	// The host's own repeat is no different.
	canvas.inputKey(Key.Space, true);
	for (let i = 0; i < 5; i++) canvas.inputKey(Key.Space, true, true);
	canvas.inputKey(Key.Space, false);
	assert.equal(pressed, 2);
	// Arrow keys do repeat, from the host as from the built-in timer.
	const box = new G.TextBox(canvas);
	box.setBounds(10, 40, 200, 22);
	box.text = '0123456789';
	box.focus();
	box.select(10);
	canvas.inputKey(Key.Left, true);
	for (let i = 0; i < 3; i++) canvas.inputKey(Key.Left, true, true);
	canvas.inputKey(Key.Left, false);
	assert.equal(box.cursorPos, 6);
});

test('a modal window keeps shortcuts and the menu bar behind it out of reach', () => {
	const strip = new G.MenuStrip(canvas);
	const file = strip.addItem('File');
	let saved = 0, inside = 0;
	file.menu.addItem('Save', '', 'Ctrl + S').setAction(() => saved++);
	settle();
	const ctrlS = () => { canvas.inputKey(Key.Control, true); canvas.inputCharacter('S'); canvas.inputKey(Key.Control, false); settle(); };
	ctrlS();
	assert.equal(saved, 1);
	const win = new G.WindowControl(canvas);
	win.setBounds(100, 100, 200, 120);
	win.addAccelerator('Ctrl + S', () => inside++);
	win.makeModal();
	settle();
	ctrlS();
	assert.deepEqual([saved, inside], [1, 1], 'the dialog got the shortcut, not the menu behind it');
	tap(Key.F10);
	assert.notEqual(State.keyboardFocus, strip);
	win.closeButtonPressed();
	settle();
	ctrlS();
	assert.equal(saved, 2);
});

test('Alt used in a shortcut does not also open the menu bar', () => {
	const strip = new G.MenuStrip(canvas);
	strip.addItem('File').menu.addItem('New');
	let fired = 0;
	canvas.addAccelerator('Alt + F', () => fired++);
	settle();
	canvas.inputKey(Key.Alt, true); canvas.inputCharacter('F'); canvas.inputKey(Key.Alt, false);
	assert.equal(fired, 1);
	assert.notEqual(State.keyboardFocus, strip);
	tap(Key.Alt);
	assert.equal(State.keyboardFocus, strip, 'Alt on its own still does');
});

test('shortcuts of a bare key fire, except while the key is being typed as text', () => {
	let frames = 0, help = 0;
	canvas.addAccelerator('F', () => frames++);
	canvas.addAccelerator('?', () => help++);
	const box = new G.TextBox(canvas);
	box.setBounds(10, 10, 100, 22);
	settle();
	canvas.inputCharacter('f');
	canvas.inputKey(Key.Shift, true); canvas.inputCharacter('?'); canvas.inputKey(Key.Shift, false);
	assert.deepEqual([frames, help], [1, 1]);
	box.focus();
	canvas.inputCharacter('f');
	assert.equal(frames, 1);
	assert.equal(box.text, 'f');
});

test('a double click may land a few pixels from the first click', () => {
	const button = new G.Button(canvas);
	button.setBounds(10, 10, 100, 40);
	let doubles = 0;
	button.onDoubleClick.add(() => doubles++);
	settle();
	const twice = (dx, pointer) => {
		canvas.inputMouseMoved(30, 30, 0, 0);
		canvas.inputMouseButton(0, true, pointer); canvas.inputMouseButton(0, false, pointer);
		now += 0.1;
		canvas.inputMouseMoved(30 + dx, 30, 0, 0);
		canvas.inputMouseButton(0, true, pointer); canvas.inputMouseButton(0, false, pointer);
		now += 1;
	};
	twice(3, 'mouse');
	assert.equal(doubles, 1);
	twice(15, 'mouse');
	assert.equal(doubles, 1, 'too far apart for a mouse');
	twice(15, 'touch');
	assert.equal(doubles, 2, 'but not for a finger');
});

test('a button released over nothing does not leave the mouse button down', () => {
	// A plain panel: unlike a Button it does not capture the mouse while pressed.
	const panel = new G.Base(canvas);
	panel.setBounds(10, 10, 100, 22);
	settle();
	canvas.inputMouseMoved(20, 20, 0, 0);
	canvas.inputMouseButton(1, true);
	assert.equal(Input.isRightMouseDown, true);
	canvas.inputMouseMoved(500, 500, 0, 0);
	canvas.inputMouseButton(1, false);
	assert.equal(Input.isRightMouseDown, false);
});

test('changes to hidden controls cost no frames until they show', () => {
	const page = new G.Base(canvas);
	page.setBounds(0, 0, 400, 300);
	const plot = new G.Plot(page);
	plot.setBounds(10, 10, 200, 80);
	const label = new G.Label(page);
	label.setBounds(10, 100, 200, 20);
	settle();
	page.hide();
	settle();
	assert.equal(canvas.needsRedraw, false);
	for (let i = 0; i < 10; i++) {
		plot.push(i);
		label.text = `sample ${i}`;
		now += 0.016;
		canvas.doThink();
		assert.equal(canvas.needsRedraw, false, 'nothing to draw');
		assert.equal(canvas.layoutPasses, 0, 'nothing to lay out');
	}
	page.show();
	assert.equal(canvas.needsRedraw, true);
	settle();
	assert.ok(label.textWidth > 20, 'the label was measured once it showed');
	// Hiding something visible does take a frame.
	plot.hide();
	assert.equal(canvas.needsRedraw, true);
});

test('a tooltip covers what is inside its control, and goes when the pointer leaves', () => {
	const row = new G.Base(canvas);
	row.setBounds(10, 10, 200, 30);
	row.toolTip = 'A row';
	const inner = new G.Base(row);
	inner.setBounds(5, 5, 100, 20);
	const deep = new G.Button(inner);
	deep.setBounds(2, 2, 50, 16);
	const other = new G.Button(canvas);
	other.setBounds(10, 100, 100, 22);
	settle();
	canvas.inputMouseMoved(20, 20, 0, 0);
	assert.equal(G.ToolTip.owner, row, 'found two levels up');
	now += 1;
	assert.equal(G.ToolTip.active, true);
	canvas.inputMouseMoved(180, 20, 0, 0);
	assert.equal(G.ToolTip.owner, row);
	assert.equal(G.ToolTip.active, true, 'moving from the child onto the row does not restart it');
	canvas.inputMouseMoved(50, 110, 0, 0);
	assert.equal(G.ToolTip.owner, null, 'not left showing over another control');

	// A label lets the mouse through to what is under it, and can still have a tooltip.
	const panel = new G.Base(canvas);
	panel.setBounds(300, 10, 200, 60);
	const label = new G.Label(panel);
	label.text = 'Rows';
	label.setBounds(10, 10, 100, 20);
	label.toolTip = 'How many rows are shown';
	settle();
	canvas.inputMouseMoved(320, 28, 0, 0);
	assert.equal(State.hoveredControl, panel, 'the panel has the mouse');
	assert.equal(G.ToolTip.owner, label);
	canvas.inputMouseMoved(480, 60, 0, 0);
	assert.equal(G.ToolTip.owner, null);
});

test('text that is disabled is drawn in the disabled colour', () => {
	const panel = new G.Base(canvas);
	panel.setBounds(10, 10, 200, 100);
	const label = new G.Label(panel);
	label.text = 'Exposure';
	const box = new G.TextBox(panel);
	box.setBounds(0, 30, 100, 22);
	settle();
	assert.deepEqual([label._text.dimmed, box._text.dimmed], [false, false]);
	panel.disabled = true;
	assert.deepEqual([label._text.dimmed, box._text.dimmed], [true, true]);
	panel.disabled = false;
	assert.deepEqual([label._text.dimmed, box._text.dimmed], [false, false]);
});

test('a control faded out and shown again is opaque', () => {
	const panel = new G.Base(canvas);
	panel.setBounds(10, 10, 100, 100);
	panel.fadeOut(0.1);
	for (let i = 0; i < 20; i++) frame();
	assert.equal(panel.hidden, true);
	panel.show();
	assert.equal(panel.opacity, 1);
});

test('number boxes do not rewrite what is being typed', () => {
	const n = new G.NumericUpDown(canvas);
	n.setBounds(10, 10, 100, 22);
	n.min = -20; n.max = 100;
	n.value = 5;
	settle();
	n.focus();
	n.onSelectAll();
	type('-');
	assert.equal(n.text, '-', 'the minus sign stays while the number is still to come');
	type('7');
	assert.equal(n.text, '-7');
	assert.equal(n.value, -7);
	n.min = 10;
	n.onSelectAll();
	type('2');
	assert.equal(n.text, '2', 'below the minimum, but "25" may be on its way');
	type('5');
	assert.equal(n.value, 25);
	n.onSelectAll();
	type('3');
	n.blur();
	assert.equal(n.text, '10', 'put right when editing ends');
	assert.equal(n.value, 10);

	const t = new G.TextBoxNumeric(canvas);
	t.setBounds(10, 40, 100, 22);
	t.text = '1.5';
	t.focus();
	t.onSelectAll();
	type('-.25');
	assert.equal(t.text, '-.25', 'typing over a selection that held the point and sign');
	type('.');
	assert.equal(t.text, '-.25', 'still only one point');
});

test('the caret moves over emoji and accents as single characters', () => {
	const box = new G.TextBox(canvas);
	box.setBounds(10, 10, 300, 22);
	const thumb = '\u{1F44D}\u{1F3FD}', accented = 'é';
	box.text = `a${thumb}${accented}`;
	settle();
	box.focus();
	box.select(box.text.length);
	tap(Key.Left);
	assert.equal(box.cursorPos, 1 + thumb.length, 'before the letter and its accent');
	tap(Key.Left);
	assert.equal(box.cursorPos, 1, 'before the whole emoji');
	tap(Key.Right);
	assert.equal(box.cursorPos, 1 + thumb.length);
	tap(Key.Backspace);
	assert.equal(box.text, `a${accented}`, 'Backspace takes the emoji whole');
	tap(Key.Delete);
	assert.equal(box.text, 'a');
});

test('menus stay on the canvas, and are as tall as the items that show', () => {
	const menu = new G.Menu(canvas);
	const items = ['One', 'Two', 'Three', 'Four'].map(t => menu.addItem(t));
	menu.open(990, 790);
	settle();
	assert.ok(menu.x + menu.width <= canvas.width && menu.y + menu.height <= canvas.height, `at ${menu.x},${menu.y}`);
	const full = menu.height;
	assert.equal(full, items.reduce((h, i) => h + i.height, 0));
	items[1].hidden = true;
	settle();
	assert.equal(menu.height, full - items[1].height, 'a hidden item leaves no gap');

	// A submenu with no room on the right opens on the left of its parent.
	const parent = new G.Menu(canvas);
	const more = parent.addItem('More');
	more.menu.addItem('Inner item with a long caption');
	parent.open(canvas.width - parent.width - 2, 100);
	settle();
	more.openMenu();
	settle();
	assert.ok(more.menu.x + more.menu.width <= parent.x + 2, `submenu at ${more.menu.x}, parent at ${parent.x}`);
	canvas.closeMenus();

	// A drop-down near the bottom opens upwards, the first time too.
	const combo = new G.ComboBox(canvas);
	combo.setBounds(10, canvas.height - 30, 150, 20);
	for (let i = 0; i < 8; i++) combo.addItem(`Option ${i}`);
	settle();
	combo.openList();
	settle();
	const list = canvas.children.find(c => c.isMenu && !c.hidden);
	assert.equal(list.y + list.height, combo.localPosToCanvas(0, 0).y, 'ends at the top of the box');
	assert.ok(list.y >= 0 && list.height >= 8 * 18);
});

test('a window comes back inside when its parent shrinks', () => {
	const win = new G.WindowControl(canvas);
	win.setBounds(700, 600, 200, 120);
	settle();
	canvas.setSize(500, 400);
	settle();
	assert.ok(win.x + win.width <= 500 && win.y + win.height <= 400, `at ${win.x},${win.y}`);
});

test('a message box that is removed unanswered resolves as cancelled', async () => {
	const answer = G.Dialogs.confirm(canvas, 'Discard?');
	settle();
	canvas.disposeChildren();
	assert.equal(await answer, false);
});

test('a keyboard focus that is hidden is told that it lost the keyboard', () => {
	const page = new G.Base(canvas);
	page.setBounds(0, 0, 300, 200);
	const box = new G.TextBox(page);
	box.setBounds(10, 10, 100, 22);
	let lost = 0;
	box.onLostKeyboardFocus = () => lost++;
	settle();
	box.focus();
	page.hide();
	settle();
	assert.equal(State.keyboardFocus, null);
	assert.equal(lost, 1);
});

test('a listening tweak controller repaints only when its value changes', () => {
	const params = { gain: 2, tint: '#336699' };
	const panel = new G.TweakPanel(canvas, { title: 'T' });
	panel.setPos(10, 10);
	panel.add(params, 'gain', 0, 10).listen();
	panel.addColor(params, 'tint').listen();
	settle();
	for (let i = 0; i < 10; i++) frame();
	let drawn = 0;
	for (let i = 0; i < 10; i++) { now += 0.016; canvas.doThink(); if (canvas.needsRedraw) { drawn++; canvas.renderCanvas(); } }
	assert.equal(drawn, 0);
	params.gain = 3;
	now += 0.016; canvas.doThink();
	assert.equal(canvas.needsRedraw, true);
});

test('a grid header pressed and released elsewhere does not sort', () => {
	const grid = new G.DataGrid(canvas);
	grid.setBounds(10, 10, 300, 200);
	grid.columns = [{ title: 'Name', key: 'name', width: 100 }, { title: 'Size', key: 'size', width: 100 }];
	grid.rows = [{ name: 'b', size: 2 }, { name: 'a', size: 1 }];
	settle();
	const header = grid._header.children[0], [x, y] = centre(header);
	canvas.inputMouseMoved(x, y, 0, 0);
	canvas.inputMouseButton(0, true);
	canvas.inputMouseMoved(x, y + 150, 0, 0);
	canvas.inputMouseButton(0, false);
	assert.equal(grid.sortColumn, null);
	clickAt(x, y);
	assert.equal(grid.sortColumn, grid.columns[0]);
});

test('typed arithmetic follows the usual precedence of signs and powers', () => {
	const e = G.Utility.evaluateExpression;
	assert.equal(e('-2^2'), -4);
	assert.equal(e('2^-1'), 0.5);
	assert.equal(e('2^3^2'), 512);
	assert.equal(e('2*-3'), -6);
	assert.equal(e('1 - -1'), 2);
});

// ---------------------------------------------------------------------------------------------
// Nothing cut off: layout that wraps, shortens or scrolls instead of running out of its control.

/** Every visible descendant of `root` lies inside `root` (scrolled content aside). */
const outside = root => {
	const out = [];
	const visit = (c, x, y) => {
		for (const child of c.children) {
			if (child.hidden) continue;
			const cx = x + child.x, cy = y + child.y;
			if (child.width > 0 && child.height > 0 && !(child instanceof G.Text) &&
				(cx < -1 || cy < -1 || cx + child.width > root.width + 1 || cy + child.height > root.height + 1)) out.push(child);
			if (!(c instanceof G.ScrollControl && child === c.innerPanel)) visit(child, cx, cy);
		}
	};
	visit(root, 0, 0);
	return out;
};

test('a flow layout wraps what does not fit onto the next row', () => {
	const flow = new G.LayoutFlow(canvas);
	flow.setBounds(0, 0, 200, 10);
	const items = [60, 60, 60, 60, 60].map(w => { const c = new G.Base(flow); c.setSize(w, 20); return c; });
	settle();
	assert.equal(flow.rowCount, 2, '3 × 60 + 2 gaps fit in 200; the other two wrap');
	assert.deepEqual(items.map(c => [c.x, c.y]), [[0, 0], [64, 0], [128, 0], [0, 24], [64, 24]]);
	assert.equal(flow.height, 44, 'as tall as its rows');
	flow.width = 400;
	settle();
	assert.equal(flow.rowCount, 1);
	assert.equal(flow.height, 20);
	flow.width = 50;
	settle();
	assert.equal(flow.rowCount, 5, 'one per row when nothing shares a row');
	assert.equal(items[0].width, 60, 'a child with a width of its own keeps it');
});

test('a flow layout stretches, keeps pairs together and aligns rows', () => {
	const flow = new G.LayoutFlow(canvas);
	flow.setBounds(0, 0, 300, 10);
	const make = (w, props = {}) => { const c = Object.assign(new G.Base(flow), props); c.setSize(w, 20); return c; };
	const status = make(10, { flowStretch: true, flowBasis: 100 });
	const a = make(50), b = make(50);
	settle();
	assert.equal(flow.rowCount, 1);
	assert.equal(status.width, 300 - 50 - 50 - 8, 'the stretching child takes what is left');
	assert.equal(b.right, 300);

	flow.width = 180;
	settle();
	assert.equal(flow.rowCount, 2, 'basis 100 + 50 + 50 does not fit in 180');
	assert.equal(status.width, 180 - 50 - 4);
	assert.deepEqual([b.x, b.y], [0, 24]);

	// A caption and its field are never separated.
	a.flowKeepWithNext = true;
	flow.invalidate();
	settle();
	assert.deepEqual([a.y, b.y], [24, 24], 'both moved to the second row together');
	assert.equal(status.width, 180, 'and the first row is left to the stretching child');

	// Rows without a stretching child can end at the right.
	a.flowKeepWithNext = false;
	flow.align = Pos.Right;
	flow.width = 140;
	flow.invalidate();
	settle();
	assert.equal(flow.rowCount, 2);
	assert.equal(b.right, 140, 'right-aligned');
	assert.equal(status.width, 140, 'capped to the row when alone and too wide');

	// A full row for one child, whatever its width was.
	a.flowFullRow = true;
	flow.invalidate();
	settle();
	assert.deepEqual([a.x, a.width], [0, 140]);
	assert.equal(flow.rowCount, 3);
});

test('a flow layout skips hidden and docked children, and centres short ones in their row', () => {
	const flow = new G.LayoutFlow(canvas);
	flow.setBounds(0, 0, 300, 10);
	flow.padding = [5, 5, 5, 5];
	const tall = new G.Base(flow); tall.setSize(40, 30);
	const short = new G.Base(flow); short.setSize(40, 10);
	const gone = new G.Base(flow); gone.setSize(400, 99); gone.hidden = true;
	settle();
	assert.deepEqual([tall.x, tall.y, short.x, short.y], [5, 5, 49, 15]);
	assert.equal(flow.height, 40, 'row of 30 and padding of 5 above and below');
	flow.rowAlign = Pos.Top;
	flow.invalidate();
	settle();
	assert.equal(short.y, 5);
	flow.rowAlign = Pos.Bottom;
	flow.invalidate();
	settle();
	assert.equal(short.y, 25);
});

test('a label can end in an ellipsis instead of being cut off', () => {
	const label = new G.Label(canvas);
	label.text = 'A fairly long caption for a narrow place';
	label.sizeToContents();
	const full = label.width;
	settle();
	assert.equal(label.truncated, false, 'off unless asked for');
	label.ellipsis = true;
	settle();
	assert.equal(label.truncated, false, 'and nothing to shorten while the text fits');
	label.width = Math.round(full / 2);
	settle();
	assert.equal(label.truncated, true);

	// What is drawn fits the label and ends in the ellipsis.
	const drawn = [];
	const r = canvas.skin.renderer, renderText = r.renderText;
	r.renderText = (font, x, y, text) => { drawn.push(text); };
	label.redraw();
	canvas.renderCanvas();
	r.renderText = renderText;
	const shown = drawn.find(t => t.endsWith('…'));
	assert.ok(shown, `drew ${JSON.stringify(drawn)}`);
	assert.ok(shown.length < label.text.length);
	assert.ok(r.measureText(label.font ?? canvas.skin.defaultFont, shown).x <= label.width);
	assert.equal(label.text, 'A fairly long caption for a narrow place', 'the text itself is untouched');

	// Centred text that is shortened starts at the left edge, so its beginning shows.
	label.alignment = Pos.Center;
	settle();
	assert.equal(label._text.x, 0);
	label.width = full + 20;
	settle();
	assert.equal(label.truncated, false);
	assert.equal(label._text.x, 10, 'and is centred again once it fits');
});

test('a status bar longer than its window ends in an ellipsis', () => {
	const bar = new G.StatusBar(canvas);
	bar.text = 'A status line that goes on for rather longer than the bar it is shown in';
	settle();
	assert.equal(bar.truncated, false);
	canvas.setSize(120, 100);
	settle();
	assert.equal(bar.truncated, true);

	// A control embedded at the right end takes room from the text, not the other way round.
	canvas.setSize(1000, 100);
	bar.text = 'Rebuilding the probe volume';
	const button = new G.Button(canvas);
	button.width = 80;
	bar.addControl(button, true);
	settle();
	assert.equal(bar.truncated, false);
	const full = bar.textWidth;
	canvas.setSize(full + 60, 100);
	settle();
	assert.equal(bar.truncated, true, 'the text would fit the bar, but not beside the button');
	assert.ok(button.x > bar._text.x && button.right <= bar.width, 'and the button is whole');
});

test('scrolled content can be given the width of the view, and wrap in it', () => {
	const scroll = new G.ScrollControl(canvas);
	scroll.setBounds(0, 0, 300, 100);
	scroll.setScroll(false, true);
	scroll.fitWidth = true;
	scroll.innerPanel.margin = 0;
	const flow = new G.LayoutFlow(scroll);
	for (let i = 0; i < 12; i++) new G.Base(flow).setSize(90, 30);
	settle();
	assert.ok(!scroll._vbar.hidden, '12 blocks of 90 × 30 need more than 100 of height');
	assert.equal(flow.width, 300 - scroll._vbar.width, 'the content is as wide as the view beside the bar');
	assert.equal(flow.rowCount, 4, 'three to a row');
	assert.deepEqual(outside(flow), []);
	scroll.width = 150;
	settle();
	assert.equal(flow.width, 150 - scroll._vbar.width);
	assert.equal(flow.rowCount, 12);
	scroll.setSize(800, 300);
	settle();
	assert.ok(scroll._vbar.hidden, 'two rows fit');
	assert.equal(flow.width, 800);
});

test('scrolled content that is docked does not hold the scroll area at its largest size', () => {
	const scroll = new G.ScrollControl(canvas);
	scroll.innerPanel.margin = 0;
	scroll.setBounds(0, 0, 400, 300);
	const head = new G.Base(scroll).set({ dock: Pos.Top });
	head.height = 20;
	const fill = new G.Base(scroll).set({ dock: Pos.Fill });
	const box = new G.Base(scroll);
	box.setBounds(10, 30, 50, 50);
	settle();
	scroll.setSize(200, 150);
	settle();
	assert.ok(scroll._hbar.hidden && scroll._vbar.hidden, 'the placed child still fits: no bars');
	assert.deepEqual([head.width, fill.width, fill.height], [200, 200, 130], 'docked children follow the view');
	box.width = 500;
	settle();
	assert.ok(!scroll._hbar.hidden);
	assert.equal(head.width, 510, 'docked children span the scrolled width');
	box.width = 50;
	settle();
	assert.ok(scroll._hbar.hidden, 'and come back when the wide child does');
	assert.equal(head.width, 200);
});

test('a slider with a margin reaches both ends', () => {
	const s = new G.HorizontalSlider(canvas);
	s.setBounds(20, 20, 200, 20);
	s.margin = [12, 0, 12, 0];
	settle();
	s.value = 1;
	settle();
	assert.equal(s._bar.right, 200);
	canvas.inputMouseMoved(120, 30, 0, 0);
	canvas.inputMouseButton(0, true);
	canvas.inputMouseMoved(-300, 30, 0, 0);
	canvas.inputMouseButton(0, false);
	assert.equal(s.value, 0, 'dragged past the left end');
	assert.equal(s._bar.x, 0);
	canvas.inputMouseMoved(120, 30, 0, 0);
	canvas.inputMouseButton(0, true);
	canvas.inputMouseMoved(900, 30, 0, 0);
	canvas.inputMouseButton(0, false);
	assert.equal(s.value, 1, 'and past the right end');
});

test('the bars of a cross splitter span it whatever margin it has', () => {
	const splitter = new G.CrossSplitter(canvas);
	splitter.dock = Pos.Fill;
	splitter.margin = [0, 0, 0, 25];
	settle();
	const h = splitter._hSplitter, v = splitter._vSplitter;
	assert.deepEqual([h.y, h.height], [0, splitter.height]);
	assert.deepEqual([v.x, v.width], [0, splitter.width]);
});

test('what layout() places against the inner bounds follows a resize at once', () => {
	const combo = new G.ComboBox(canvas);
	combo.setBounds(10, 10, 100, 20);
	settle();
	assert.equal(combo._arrow.right, 96);
	// One pass, as when the size is settled by the last pass of a frame.
	combo.width = 240;
	canvas.doThink();
	assert.equal(combo._arrow.right, 236, 'the arrow is at the new right edge, not where the old width put it');

	// The same with docked children taking room: the inner bounds are what docking will leave.
	const host = new G.Base(canvas);
	host.setBounds(0, 100, 200, 100);
	const side = new G.Base(host).set({ dock: Pos.Left });
	side.width = 40;
	const seen = [];
	host.layout = function () { seen.push([this.innerBounds.x, this.innerBounds.w]); };
	settle();
	host.width = 300;
	canvas.doThink();
	assert.deepEqual(seen.at(-1), [40, 260]);
});

test('the texture viewer wraps its tool bars in a narrow view', () => {
	const texture = { width: 512, height: 512, format: 'rgba16float', mipLevelCount: 10, depthOrArrayLayers: 1, createView() { return {}; } };
	const view = new G.TextureView(canvas);
	view.texture = texture;
	view.setBounds(10, 10, 900, 400);
	settle();
	assert.equal(view._toolbar.rowCount, 1, 'one row while there is room');
	assert.equal(view._bottom.rowCount, 1);
	assert.deepEqual(outside(view), []);
	const tall = view._area.height;

	for (const width of [320, 240, 180, 130]) {
		view.width = width;
		settle();
		assert.deepEqual(outside(view).map(c => c.constructor.name), [], `everything inside at ${width}`);
		for (const bar of [view._toolbar, view._bottom]) {
			for (const c of bar.children) assert.ok(c.hidden || (c.x >= 0 && c.right <= bar.width + 1), `${c.constructor.name} inside its bar at ${width}`);
		}
	}
	assert.ok(view._toolbar.rowCount > 1 && view._bottom.rowCount > 1);
	assert.ok(view._area.height < tall, 'the image gives up the height the extra rows take');
	// A caption stays on the row of the field it names.
	const captions = view._captions;
	for (const caption of captions) {
		const field = view._toolbar.children[view._toolbar.children.indexOf(caption) + 1];
		assert.equal(caption.y + caption.height / 2, field.y + field.height / 2, `${caption.text} beside its field`);
	}

	view.width = 900;
	settle();
	assert.equal(view._toolbar.rowCount, 1, 'and back to one row');
	assert.equal(view._area.height, tall);
});

test('the texture viewer reports the zoom it shows after a resize', () => {
	const texture = { width: 512, height: 512, format: 'rgba8unorm', mipLevelCount: 1, depthOrArrayLayers: 1, createView() { return {}; } };
	const view = new G.TextureView(canvas);
	view.texture = texture;
	view.setBounds(0, 0, 320, 320);
	settle();
	const percent = () => Number(/(\d+)%/.exec(view._status.text)[1]);
	const shown = () => Math.round((view._area.imageRect[2] / 512) * 100);
	assert.equal(percent(), shown());
	const before = percent();
	view.setSize(700, 700);
	settle();
	assert.ok(percent() > before, 'fitted to a larger view');
	assert.equal(percent(), shown());
	assert.equal(view._status.truncated, false);
	view.setSize(120, 300);
	settle();
	assert.equal(percent(), shown());
});

test('the console wraps its filter bar in a narrow console', () => {
	const log = new G.Console(canvas);
	log.setBounds(0, 0, 600, 200);
	log.error('one');
	log.warn('two');
	settle();
	assert.equal(log._toolbar.rowCount, 1);
	const buttons = log._toolbar.children.filter(c => c instanceof G.Button);
	assert.deepEqual(buttons.map(b => b.text), ['Errors 1', 'Warnings 1', 'Info', 'Debug', 'Clear'], 'in reading order, which is also the Tab order');
	assert.ok(log.searchBox.width > 110, 'the filter box takes the room that is left');
	const listTop = log._list.y;
	for (const width of [300, 200, 120]) {
		log.width = width;
		settle();
		assert.deepEqual(outside(log).map(c => c.constructor.name), [], `everything inside at ${width}`);
	}
	assert.ok(log._toolbar.rowCount > 1);
	assert.ok(log._list.y > listTop, 'the list starts below the extra rows');
});

test('toasts are no wider than the canvas', () => {
	canvas.setSize(260, 400);
	const toast = G.Toast.show(canvas, 'A message long enough to need wrapping in a toast this narrow.', { duration: 0 });
	settle();
	const stack = toast.parent;
	assert.ok(stack.x >= 0 && stack.right <= 260, `stack at ${stack.x}..${stack.right}`);
	assert.equal(toast.width, 260 - 24);
	const narrow = toast.height;
	canvas.setSize(1000, 400);
	settle();
	assert.equal(toast.width, 300);
	assert.ok(toast.height < narrow, 'fewer lines at full width');
});

test('a progress bar too small for its percentage shows none', () => {
	const bar = new G.ProgressBar(canvas);
	bar.setBounds(0, 0, 200, 20);
	bar.value = 0.4;
	settle();
	assert.equal(bar._text.hidden, false);
	bar.setSize(12, 200);
	settle();
	assert.equal(bar._text.hidden, true, 'rather than a cut-off number');
	bar.setSize(200, 20);
	settle();
	assert.equal(bar._text.hidden, false);
});

test('tabs along the bottom scroll when they do not fit, and the layout settles', () => {
	const tabs = new G.TabControl(canvas);
	tabs.setBounds(0, 0, 90, 120);
	tabs.setTabStripPosition(Pos.Bottom);
	for (const name of ['First tab', 'Second tab', 'Third tab']) tabs.addPage(name);
	settle();
	const [left, right] = tabs._scroll;
	assert.ok(!left.hidden && !right.hidden, 'the arrows show');
	const strip = tabs.tabStrip;
	assert.ok(left.y >= strip.y && left.bottom <= strip.bottom, 'on the strip, at the bottom');
	assert.equal(tabs.children.at(-1), right, 'above the tabs');
	assert.equal(canvas._layoutWanted, false, 'and asking for no further layout');
	const order = tabs.children.slice();
	settle();
	assert.deepEqual(tabs.children, order);
	tabs.width = 400;
	settle();
	assert.ok(left.hidden && right.hidden);
});

test('a tweak label too long for its column ends in an ellipsis and tells the rest in a tooltip', () => {
	const params = { v: 1 };
	const panel = new G.TweakPanel(canvas, { title: 'Panel' });
	panel.width = 180;
	const c = panel.add(params, 'v', 0, 1).name('directionalLightShadowBias');
	settle();
	assert.equal(c._label.truncated, true);
	assert.equal(c._label.toolTip?.text, 'directionalLightShadowBias');
	c.name('bias');
	settle();
	assert.equal(c._label.truncated, false);
	assert.equal(c._label.toolTip?.text ?? null, null, 'no tooltip once the name fits');
	panel.width = 60;
	settle();
	assert.deepEqual(outside(panel).map(k => k.constructor.name), []);
});

test('a tweak panel in a container that fits its content is as tall as it needs', () => {
	const flow = new G.LayoutFlow(canvas);
	flow.setBounds(0, 0, 600, 10);
	const params = { a: 1, b: 2, c: 3, d: true };
	const panel = new G.TweakPanel(flow, { title: 'Panel' });
	for (const key of Object.keys(params)) panel.add(params, key);
	settle();
	assert.ok(panel._scroll._vbar.hidden, 'not squeezed into the height the flow happened to have');
	assert.equal(flow.height, panel.height);
});

test('a menu strip follows the width of its window', () => {
	const strip = new G.MenuStrip(canvas);
	strip.dock = Pos.Top;
	for (const name of ['File', 'Edit', 'View']) strip.addItem(name);
	settle();
	assert.equal(strip.innerPanel.width, 1000);
	canvas.setSize(300, 800);
	settle();
	assert.equal(strip.innerPanel.width, 300);
	canvas.setSize(1400, 800);
	settle();
	assert.equal(strip.innerPanel.width, 1400);
});

test('the root of a tree has no caption, and says so quietly', () => {
	const tree = new G.TreeControl(canvas);
	assert.equal(tree.text, '');
	tree.text = 'ignored';
	assert.equal(tree.text, '');
	assert.equal(tree.addNode('Child').text, 'Child');
});

test('secondary text is readable on every skin', () => {
	// GWEN's "bright" label colour is white in the textured skin (for its dark panels), which
	// vanishes on a window; captions and status lines use the skin's dim text instead.
	const label = new G.Label(canvas);
	label.text = 'caption';
	label.makeColorDim();
	assert.equal(label.textColor.toHex(), canvas.skin.colors.textDim.toHex());
	const dark = new G.FlatSkin(new G.Renderer(), 'dark');
	canvas.setSkin(dark);
	settle();
	assert.equal(label.textColor.toHex(), dark.colors.textDim.toHex(), 'and follows a change of skin');

	const view = new G.TextureView(canvas);
	const calendar = new G.Calendar(canvas);
	settle();
	for (const l of [view._status, ...view._captions, ...calendar._weekdays]) assert.equal(l.textColor.toHex(), dark.colors.textDim.toHex());
});

// ---------------------------------------------------------------------------------------------
// large data

test('data grid: text sorts in natural order whatever the data looks like', () => {
	const grid = new G.DataGrid(canvas);
	grid.setBounds(0, 0, 300, 200);
	grid.columns = [{ title: 'Name', key: 'name' }, { title: 'N', key: 'n', width: 60 }];
	const names = ['file 10', 'file 9', 'File 2', 'a1234567890', 'a:', 'a99999999999', 'a12345678901', 'a01', 'a1', 'ab', 'a', '', 'Zebra', 'éclair', 'eclair 2', 'file 9'];
	grid.rows = names.map((name, i) => ({ name, n: i % 4, id: i }));
	grid.sortBy('name');
	const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
	const sorted = grid.view.map(r => r.name);
	for (let i = 1; i < sorted.length; i++) {
		// Signs are ordered by character code, not by the collator: only letters and digits are compared with it.
		if (/[^\p{L}\p{N} ]/u.test(sorted[i - 1] + sorted[i])) continue;
		assert.ok(collator.compare(sorted[i - 1], sorted[i]) <= 0, `${sorted[i - 1]} before ${sorted[i]}`);
	}
	assert.ok(sorted.indexOf('a1234567890') < sorted.indexOf('a12345678901') && sorted.indexOf('a12345678901') < sorted.indexOf('a99999999999'), 'longer numbers after shorter');
	assert.ok(sorted.indexOf('a99999999999') < sorted.indexOf('a:'), 'a number before a sign that comes after the digits');
	// Rows with the same key keep their order, in both directions.
	const nine = grid.view.filter(r => r.name === 'file 9').map(r => r.id);
	assert.deepEqual(nine, [1, 15]);
	grid.sortBy('name', -1);
	assert.deepEqual(grid.view.filter(r => r.name === 'file 9').map(r => r.id), [1, 15]);
	const down = grid.view.map(r => r.name);
	for (let i = 1; i < down.length; i++) {
		if (/[^\p{L}\p{N} ]/u.test(down[i - 1] + down[i])) continue;
		assert.ok(collator.compare(down[i - 1], down[i]) >= 0, `descending: ${down[i - 1]} before ${down[i]}`);
	}
	assert.ok(down.indexOf('a01') < down.indexOf('a1'), 'equal keys keep their order when the direction turns');
	// Numbers, with ties and both directions.
	grid.sortBy('n');
	assert.deepEqual(grid.view.map(r => r.id), [0, 4, 8, 12, 1, 5, 9, 13, 2, 6, 10, 14, 3, 7, 11, 15]);
	grid.sortBy('n', -1);
	assert.deepEqual(grid.view.map(r => r.id), [3, 7, 11, 15, 2, 6, 10, 14, 1, 5, 9, 13, 0, 4, 8, 12]);
	// A column with numbers and text in it: numbers first.
	grid.rows = [{ name: 'b' }, { name: 3 }, { name: 'a' }, { name: 1 }, { name: null }];
	grid.sortBy('name');
	assert.deepEqual(grid.view.map(r => r.name), [1, 3, null, 'a', 'b']);
	grid.dispose();
});

test('data grid: a sort against the plain comparison, on random columns', () => {
	const grid = new G.DataGrid(canvas);
	grid.setBounds(0, 0, 300, 200);
	grid.columns = [{ title: 'Text', key: 't' }, { title: 'Number', key: 'n' }];
	let seed = 11;
	const rnd = n => (seed = (seed * 1103515245 + 12345) >>> 0) % n;
	for (let round = 0; round < 40; round++) {
		const n = 1 + rnd(300), letters = 1 + rnd(3);
		const rows = Array.from({ length: n }, (_, id) => ({ id, t: Array.from({ length: rnd(6) }, () => 'abc'[rnd(letters)]).join(''), n: [rnd(5), -rnd(5) / 3, 1e300, -0, NaN, Infinity, -Infinity][rnd(7)] }));
		grid.rows = rows;
		for (const dir of [1, -1]) {
			grid.sortBy('t', dir);
			assert.deepEqual(grid.view.map(r => r.id), [...rows].sort((a, b) => (a.t < b.t ? -dir : a.t > b.t ? dir : a.id - b.id)).map(r => r.id), `text, round ${round}`);
			grid.sortBy('n', dir);
			const key = v => (v !== v ? Infinity : v);
			assert.deepEqual(grid.view.map(r => r.id), [...rows].sort((a, b) => (key(a.n) - key(b.n) || 0) * dir || a.id - b.id).map(r => r.id), `numbers, round ${round}`);
		}
	}
	grid.dispose();
});

test('data grid: rows added while sorted and filtered go where they belong', () => {
	const grid = new G.DataGrid(canvas);
	grid.setBounds(0, 0, 300, 200);
	grid.columns = [{ title: 'Name', key: 'name' }, { title: 'Size', key: 'size', width: 60 }];
	grid.rows = Array.from({ length: 500 }, (_, i) => ({ name: `row ${i}`, size: (i * 37) % 101 }));
	settle();
	const check = what => {
		const view = grid.view, expect = grid.rows.filter(r => !grid.filter || `${r.name} ${r.size}`.includes(grid.filter));
		assert.equal(view.length, expect.length, `${what}: count`);
		if (grid.sortDirection) for (let i = 1; i < view.length; i++) assert.ok((view[i - 1].size - view[i].size) * grid.sortDirection <= 0, `${what}: order at ${i}`);
		else assert.deepEqual(view, expect, `${what}: as they come`);
		assert.equal(grid._body.rowCount, view.length);
	};
	grid.addRow({ name: 'row new', size: 50 });
	check('unsorted');
	assert.equal(grid.view.at(-1).name, 'row new');
	grid.sortBy('size');
	settle();
	grid.select(grid.getRow(300));
	const selected = grid.selectedRow, cursorBefore = grid._cursor;
	for (let i = 0; i < 300; i++) grid.addRow({ name: `late ${i}`, size: (i * 13) % 120 - 5 });
	settle();
	check('sorted');
	assert.equal(grid.getRow(grid._cursor), selected, 'the cursor stays on its row');
	assert.ok(grid._cursor > cursorBefore);
	const same = grid.view.filter(r => r.size === 50).map(r => r.name);
	assert.ok(same.indexOf('row new') > same.indexOf('row 4'), 'after the rows with the same key that were there');
	grid.sortBy('size', -1);
	for (let i = 0; i < 50; i++) grid.addRow({ name: `desc ${i}`, size: i * 3 });
	check('descending');
	grid.filter = 'late';
	check('filtered');
	grid.addRow({ name: 'late one more', size: 7 });
	grid.addRow({ name: 'not shown', size: 7 });
	check('filtered, added');
	assert.equal(grid.rowCount, 301);
	grid.filter = 'late 1';
	check('narrowed');
	grid.filter = null;
	grid.sortBy('size', 0);
	check('back to plain');
	// Many added one by one stay cheap: the view is not rebuilt.
	const t = performance.now();
	grid.sortBy('size');
	for (let i = 0; i < 20000; i++) grid.addRow({ name: 'x', size: i % 977 });
	check('20,000 more');
	assert.ok(performance.now() - t < 3000);
	grid.dispose();
});

test('data grid: a model stands for rows that are not objects', () => {
	const grid = new G.DataGrid(canvas);
	grid.setBounds(0, 0, 400, 300);
	grid.multiSelect = true;
	grid.columns = [{ title: 'Row', key: 'i', width: 120 }, { title: 'Square', key: 'sq' }, { title: 'Twice', get: row => row * 2 }];
	let asked = 0;
	grid.setModel({ count: 3e9, value: (row, column) => { asked++; return column.key === 'sq' ? row * row : row; } });
	settle();
	assert.equal(grid.rowCount, 3e9);
	assert.equal(grid.rows, null);
	assert.ok(asked < 400, `only the cells in view are asked for (${asked})`);
	assert.equal(grid.cellText(grid.getRow(12), 1), '144');
	assert.equal(grid.cellText(12, 2), '24');
	grid.scrollToBottom();
	settle();
	assert.equal(grid._body.visibleRange[1], 3e9 - 1, 'the last of three thousand million rows can be reached');
	assert.equal(grid.controlForRow(3e9 - 1)?.item, 3e9 - 1);
	grid.focus();
	press(Key.Home);
	press(Key.Down);
	press(Key.Down, [Key.Shift]);
	assert.deepEqual(grid.selectedRows, [1, 2]);
	assert.throws(() => grid.addRow({}), /model/);
	// Sorted and filtered by the grid, over row numbers.
	const values = Float64Array.from({ length: 5000 }, (_, i) => (i * 7919) % 5000);
	grid.setModel({ count: values.length, value: (row, column) => (column.key === 'sq' ? values[row] : row) });
	grid.sortBy('sq');
	assert.deepEqual([grid.getRow(0), grid.getRow(1), values[grid.getRow(4999)]], [0, values.indexOf(1), 4999]);
	grid.filter = row => values[row] < 10;
	assert.equal(grid.rowCount, 10);
	assert.deepEqual(grid.view.map(r => values[r]), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
	grid.filter = null;
	grid.sortBy('sq', 0);
	// Or by the model itself.
	const calls = [];
	const model = { count: 100, value: row => row, sort: (column, dir) => calls.push(['sort', column?.key ?? null, dir]), filter: f => { calls.push(['filter', f]); model.count = f ? 7 : 100; } };
	grid.setModel(model);
	grid.sortBy('i', -1);
	grid.filter = 'x';
	assert.deepEqual(calls, [['sort', 'i', -1], ['filter', 'x']]);
	assert.equal(grid.rowCount, 7);
	assert.deepEqual(grid.view, [0, 1, 2, 3, 4, 5, 6], 'the model has put its rows in order: the grid shows them as they come');
	grid.dispose();
});

test('data grid: a filter over many rows is worked through a slice per frame', () => {
	const grid = new G.DataGrid(canvas);
	grid.setBounds(0, 0, 400, 300);
	grid.columns = [{ title: 'Name', key: 'name' }];
	grid.rows = Array.from({ length: 300000 }, (_, i) => ({ name: `item ${i}` }));
	grid.asyncFilterRows = 1000;
	grid.filterBudget = 0.5;
	settle();
	let done = 0;
	grid.onFilterDone.add((_g, { count }) => { done = count; });
	grid.filter = 'item 2999';
	frame();
	assert.ok(grid.filtering, 'still going after one frame');
	const shown = grid._body.rowCount;
	assert.ok(shown < 111, 'what has been found so far shows');
	let frames = 0;
	while (grid.filtering && frames++ < 100000) frame();
	assert.ok(frames > 2, `it took several frames (${frames})`);
	assert.equal(done, 111);
	assert.equal(grid.rowCount, 111);
	assert.deepEqual(grid.view.slice(0, 3).map(r => r.name), ['item 2999', 'item 29990', 'item 29991']);
	// Asking for the view finishes a filter there and then.
	grid.filter = 'item 1234';
	assert.equal(grid.rowCount, 111);
	assert.ok(!grid.filtering);
	// A longer text starts from what the shorter one matched.
	let looked = 0;
	grid.columns = [{ title: 'Name', get: row => { looked++; return row.name; } }];
	grid.filter = 'item 77';
	assert.equal(grid.rowCount, 1111);
	looked = 0;
	grid.filter = 'item 777';
	assert.equal(grid.rowCount, 111);
	assert.ok(looked >= 1111 && looked <= 1111 + 200, `only the rows that matched before are looked at (${looked})`);
	// A text that is not a longer form of the last one goes through all of them again.
	looked = 0;
	grid.filter = 'item 88';
	assert.equal(grid.rowCount, 1111);
	assert.ok(looked >= 300000);
	// A new filter replaces one that is running; sorted, the old view stays until the new one is whole.
	grid.filter = null;
	grid.sortBy(0, -1);
	settle();
	grid.filter = 'item 5';
	frame();
	assert.ok(grid.filtering);
	assert.equal(grid._body.rowCount, 300000, 'sorted: the view waits for the whole result');
	grid.filter = 'item 6';
	while (grid.filtering) frame();
	assert.equal(grid._body.rowCount, 11111);
	assert.equal(grid.view[0].name, 'item 69999');
	grid.dispose();
});

test('data grid: only the columns in view are drawn, and cell text is worked out once per row', () => {
	const grid = new G.DataGrid(canvas);
	grid.setBounds(0, 0, 400, 300);
	const formatted = new Map();
	grid.columns = Array.from({ length: 500 }, (_, c) => ({ title: `C${c}`, width: 80, get: row => row * 1000 + c, format: v => { formatted.set(v, (formatted.get(v) ?? 0) + 1); return String(v); } }));
	grid.setModel({ count: 1000 });
	settle();
	const columns = new Set([...formatted.keys()].map(v => v % 1000));
	assert.ok(columns.size <= 6, `columns asked for: ${[...columns].join()}`);
	assert.ok([...formatted.values()].every(n => n === 1), 'each cell formatted once');
	// Drawing again, with nothing changed, asks for nothing.
	const before = formatted.size;
	grid.redraw();
	for (const row of grid._body.visibleRows) row.redraw();
	settle();
	assert.equal(formatted.size, before);
	assert.ok([...formatted.values()].every(n => n === 1));
	// Scrolling sideways brings other columns in.
	grid._body.scrollX = 80 * 300;
	settle();
	assert.ok([...formatted.keys()].some(v => v % 1000 === 301));
	assert.ok(![...formatted.keys()].some(v => v % 1000 === 150));
	// A row that changed is asked for again.
	formatted.clear();
	grid.refreshRow(grid._body.visibleRows[0].item);
	settle();
	assert.ok(formatted.size > 0 && formatted.size <= 7);
	grid.dispose();
});

test('tree view: opening and closing nodes changes the rows as a full rebuild would', () => {
	let seed = 5;
	const rnd = n => (seed = (seed * 1103515245 + 12345) >>> 0) % n;
	for (const withParent of [true, false]) {
		// A random tree of plain objects.
		const all = [], root = { name: 'root', kids: [], up: null };
		const grow = (node, depth) => {
			const n = depth > 5 ? 0 : rnd(5);
			for (let i = 0; i < n; i++) {
				const kid = { name: `${node.name}/${i}`, kids: [], up: node };
				node.kids.push(kid);
				all.push(kid);
				grow(kid, depth + 1);
			}
		};
		while (all.length < 300) grow(root, 0);
		const tv = new G.TreeView(canvas);
		tv.setBounds(0, 0, 300, 200);
		const model = { children: o => o.kids, text: o => o.name };
		if (withParent) model.parent = o => o.up;
		tv.setModel(root, model);
		settle();
		const expect = () => {
			const out = [];
			const visit = (node, depth) => {
				out.push(`${depth} ${node.name} ${node.kids.length > 0 && tv.isExpanded(node) ? 'open' : node.kids.length ? 'closed' : 'leaf'}`);
				if (node.kids.length && tv.isExpanded(node)) for (const k of node.kids) visit(k, depth + 1);
			};
			for (const k of root.kids) visit(k, 0);
			return out;
		};
		const rows = () => tv.entries.map(e => `${e.depth} ${e.node.name} ${e.expanded ? 'open' : e.hasChildren ? 'closed' : 'leaf'}`);
		for (let step = 0; step < 400; step++) {
			const node = all[rnd(all.length)], what = rnd(20);
			const cursorNode = tv.nodeAt(tv._cursor);
			if (what < 9) tv.expand(node);
			else if (what < 16) tv.collapse(node);
			else if (what < 18) tv.reveal(node);
			else if (what === 18) tv.select(node);
			else if (rnd(8) === 0) tv.expandAll(); else if (rnd(8) === 0) tv.collapseAll();
			if (step % 7 === 0) settle();
			assert.deepEqual(rows(), expect(), `parents ${withParent}, step ${step}`);
			assert.equal(tv.rowCount, tv._nodes.length);
			if (what < 16 && cursorNode && tv.indexOf(cursorNode) >= 0) assert.equal(tv.nodeAt(tv._cursor), cursorNode, 'the cursor stays on its node');
		}
		tv.dispose();
	}
});

test('tree view: closing a node moves the cursor in it to that node, and rows rebind', () => {
	const tv = new G.TreeView(canvas);
	tv.setBounds(0, 0, 300, 200);
	const a = tv.root.add('a'), b = tv.root.add('b');
	for (let i = 0; i < 5; i++) a.add(`a${i}`);
	a.children[1].add('deep');
	settle();
	tv.expand(a);
	settle();
	const shown = () => tv.visibleRows.sort((x, y) => x.index - y.index).map(r => r.entry.node.text);
	assert.deepEqual(shown(), ['a', 'a0', 'a1', 'a2', 'a3', 'a4', 'b']);
	tv.select(a.children[3]);
	assert.equal(tv._cursor, 4);
	tv.collapse(a);
	settle();
	assert.equal(tv._cursor, 0, 'on the node that closed');
	assert.deepEqual(shown(), ['a', 'b']);
	// The same object under two parents is not opened in one place only.
	const shared = { name: 'shared', kids: [{ name: 'leaf', kids: [] }] };
	const top = { name: 'top', kids: [{ name: 'x', kids: [shared] }, { name: 'y', kids: [shared] }] };
	tv.setModel(top, { children: o => o.kids, text: o => o.name });
	tv.expandAll();
	settle();
	assert.deepEqual(tv.entries.map(e => e.node.name), ['x', 'shared', 'leaf', 'y', 'shared', 'leaf']);
	tv.collapse(shared);
	assert.deepEqual(tv.entries.map(e => e.node.name), ['x', 'shared', 'y', 'shared']);
	// A chain deeper than the call stack.
	let deep = { name: 'd0', kids: [] };
	const chain = deep;
	for (let i = 1; i < 30000; i++) { const next = { name: `d${i}`, kids: [] }; deep.kids.push(next); deep = next; }
	tv.setModel({ name: 'r', kids: [chain] }, { children: o => o.kids, text: o => o.name });
	tv.expandAll();
	assert.equal(tv.rowCount, 30000);
	assert.equal(tv.entryAt(29999).depth, 29999);
	tv.dispose();
});

// ---------------------------------------------------------------------------------------------
// new controls

test('variable list: rows of different heights, measured as they show', () => {
	const list = new G.VariableList(canvas);
	list.setBounds(0, 0, 300, 200);
	const height = i => 10 + (i * 7919 % 7) * 9;
	let measured = 0;
	list.onCreateRow = l => new G.Base(l);
	list.onMeasureRow = i => { measured++; return height(i); };
	list.rowCount = 100000;
	settle();
	assert.ok(measured > 3 && measured < 60, `only what shows is measured (${measured})`);
	const rows = () => list.visibleRows.map(r => [list.indexOf(r), r.y - 0, r.height]).sort((a, b) => a[0] - b[0]);
	const check = what => {
		const shown = rows(), origin = list.contentOrigin[1], scroll = list.scrollY;
		assert.ok(shown.length > 0, what);
		for (const [i, , h] of shown) assert.equal(h, height(i), `${what}: height of row ${i}`);
		for (let k = 1; k < shown.length; k++) {
			assert.equal(shown[k][0], shown[k - 1][0] + 1, `${what}: consecutive`);
			assert.equal(shown[k][1], shown[k - 1][1] + shown[k - 1][2], `${what}: no gap or overlap at row ${shown[k][0]}`);
		}
		assert.ok(shown[0][1] + origin <= scroll + 0.5 && shown.at(-1)[1] + shown.at(-1)[2] + origin >= scroll + list.viewSize[1] - 0.5, `${what}: the view is covered`);
	};
	check('at the top');
	// Scrolling by the wheel in both directions keeps rows where they were, relative to the movement.
	canvas.inputMouseMoved(100, 100, 0, 0);
	list.scrollToIndex(50000);
	settle();
	check('jumped to the middle');
	assert.ok(list.rowFor(50000), 'the row jumped to shows');
	for (const dir of [1, -1, -1, 1, -1]) {
		for (let k = 0; k < 12; k++) {
			const mark = list.visibleRows.map(r => [list.indexOf(r), r.y + list.contentOrigin[1] - list.scrollY]).sort((a, b) => a[0] - b[0])[2];
			const before = list.scrollY;
			canvas.inputMouseWheel(dir * 120);
			settle();
			check(`wheel ${dir} #${k}`);
			const row = list.rowFor(mark[0]);
			if (!row) continue;
			// A row that stays in view moves by what the view scrolled and by nothing else.
			const now = row.y + list.contentOrigin[1] - list.scrollY, wheel = now - mark[1];
			assert.ok(Math.abs(wheel - dir * 2 * list._vbar.nudgeDistance) < 1.5, `row ${mark[0]} moved ${wheel} for a wheel step (scroll ${before} -> ${list.scrollY})`);
		}
	}
	// The ends.
	list.scrollToBottom();
	settle();
	check('at the bottom');
	const last = rows().at(-1);
	assert.equal(last[0], 99999);
	assert.equal(Math.round(last[1] + last[2] + list.contentOrigin[1]), Math.round(list.scrollY + list.viewSize[1]), 'the last row ends at the bottom of the view');
	list.scrollToIndex(0);
	settle();
	assert.equal(list.scrollY, 0);
	// Positions add up to the heights, measured or not.
	let total = 0;
	for (let i = 0; i < 3000; i++) { assert.equal(list._rowTop(i), total, `top of ${i}`); assert.equal(list._rowAt(total), i); total += list._rowSize(i); }
	// A row that shows whole is not scrolled to; one below goes to the bottom edge.
	const at = list.scrollY;
	list.scrollToIndex(1);
	assert.equal(list.scrollY, at);
	list.scrollToIndex(40);
	settle();
	const forty = list.rowFor(40);
	assert.equal(Math.round(forty.y + forty.height + list.contentOrigin[1] - list.scrollY), Math.round(list.viewSize[1]));
	// Another width: other heights, the same row on top.
	const topBefore = rows()[0][0];
	list.onMeasureRow = (i, w) => (w < 250 ? 2 : 1) * height(i);
	list.setSize(200, 200);
	settle();
	assert.equal(rows()[0][0], topBefore);
	assert.equal(rows()[1][2], 2 * height(topBefore + 1));
	// One row changes; rows appended keep what was measured.
	const tall = rows()[1][0];
	const old = list.onMeasureRow;
	list.onMeasureRow = (i, w) => (i === tall ? 77 : old(i, w));
	list.invalidateRow(tall);
	settle();
	assert.equal(list.rowFor(tall).height, 77);
	measured = 0;
	list.setRowCount(100500, true);
	settle();
	assert.equal(list.rowFor(tall).height, 77);
	list.rowCount = 20;
	settle();
	assert.equal(rows().at(-1)[0], 19);
	list.dispose();
});

test('variable list: a hundred million rows cost what has been looked at', () => {
	const list = new G.VariableList(canvas);
	list.setBounds(0, 0, 300, 200);
	list.onCreateRow = l => new G.Base(l);
	list.onMeasureRow = i => 12 + (i % 5) * 10;
	list.rowCount = 1e8;
	settle();
	list.scrollToIndex(77777777);
	settle();
	assert.ok(list.rowFor(77777777));
	list.scrollToBottom();
	settle();
	assert.ok(list.rowFor(1e8 - 1), 'the last row can be reached');
	assert.ok(list._blocks.size <= 6, `blocks of heights kept: ${list._blocks.size}`);
	list.dispose();
});

test('fuzzy score: abbreviations match, better placements score higher', () => {
	const { fuzzyScore } = G;
	assert.equal(fuzzyScore('xyz', 'git commit'), -Infinity);
	assert.equal(fuzzyScore('tig', 'git'), -Infinity, 'in order only');
	assert.equal(fuzzyScore('', 'anything'), 0);
	assert.ok(fuzzyScore('GC', 'git commit') > -Infinity, 'case is ignored');
	const better = (q, a, b) => assert.ok(fuzzyScore(q, a) > fuzzyScore(q, b), `"${q}": "${a}" before "${b}"`);
	better('gc', 'git commit', 'magic');                         // word starts
	better('tw', 'View: Toggle Wireframe', 'Network: show two');   // both at word starts
	better('save', 'File: Save', 'File: Save All Versions');       // the shorter of two equal matches
	better('fb', 'FooBar', 'foobar');                              // a capital inside a word
	better('file', 'file', 'f-i-l-e');                             // together rather than apart
	better('ab', 'xx ab', 'xa xxxxb');                             // at the start of a word rather than inside two
	better('fsa', 'File: Save All', 'File: Save');                 // three initials rather than two and a letter
	// The best placement, not the first: the "s" of "save" rather than the one in "es".
	assert.ok(fuzzyScore('sa', 'files: save') > fuzzyScore('sa', 'files: xave a'));
});

test('drop-down: a virtualised list that narrows as you type', () => {
	const pick = new G.DropDown(canvas);
	pick.setBounds(20, 20, 180, 22);
	pick.placeholder = 'Choose';
	let made = 0;
	pick.setItems(1e6, i => { made++; return `choice ${i}`; });
	settle();
	assert.equal(pick.text, 'Choose');
	assert.ok(made < 5, 'no item is made until it shows');
	const chosen = [];
	pick.onSelection.add((_c, e) => chosen.push([e.index, e.text]));
	canvas.inputMouseMoved(...centre(pick), 0, 0);
	canvas.inputMouseButton(0, true); canvas.inputMouseButton(0, false);
	settle();
	assert.ok(pick.isOpen);
	const popup = pick._popup, list = popup.list;
	assert.ok(popup.box.hasFocus, 'the box has the keyboard');
	assert.ok(list._body._pool.length <= 14 && made < 100, `only the rows that show exist (${list._body._pool.length} rows, ${made} texts)`);
	assert.equal(popup.height, 4 + 4 + 22 + 4 + 12 * list.rowHeight + 2);
	for (const c of '77777') canvas.inputCharacter(c);
	let frames = 0;
	while (list.filtering && frames++ < 100000) frame();
	settle();
	assert.equal(list.rowCount, 19, '77777, then 177777 … 977777 and 777770 … 777779, with 777777 in both');
	assert.deepEqual(list.selectedRows, [77777], 'the first match is the one Return takes');
	press(Key.Down);
	press(Key.Down);
	press(Key.Return);
	settle();
	assert.ok(!pick.isOpen);
	assert.deepEqual(chosen, [[277777, 'choice 277777']]);
	assert.equal(pick.text, 'choice 277777');
	assert.ok(pick.hasFocus, 'the keyboard goes back to the control');
	// Closed: arrows step, a letter opens the list with it.
	press(Key.Down);
	assert.deepEqual(chosen.at(-1), [277778, 'choice 277778']);
	canvas.inputCharacter('9');
	settle();
	assert.ok(pick.isOpen);
	assert.equal(popup.box.text, '9');
	press(Key.Escape);
	settle();
	assert.ok(!pick.isOpen);
	assert.equal(pick.selectedIndex, 277778);
	// Few matches: the popup is as tall as they are. A click chooses.
	pick.items = ['Albania', 'Algeria', 'Andorra', 'Angola', 'Argentina', 'Armenia'];
	assert.equal(pick.selectedIndex, -1);
	pick.open();
	settle();
	assert.equal(popup.height, 4 + 4 + 22 + 4 + 6 * list.rowHeight + 2);
	for (const c of 'an') canvas.inputCharacter(c);
	settle();
	assert.deepEqual(list.view.map(i => pick.items[i]), ['Albania', 'Andorra', 'Angola']);
	assert.equal(popup.height, 4 + 4 + 22 + 4 + 3 * list.rowHeight + 2);
	const row = list.controlForRow(3);
	canvas.inputMouseMoved(...centre(row), 0, 0);
	canvas.inputMouseButton(0, true); canvas.inputMouseButton(0, false);
	settle();
	assert.ok(!pick.isOpen);
	assert.equal(pick.selectedItem, 'Angola');
	// Opening again starts at the current choice, with an empty box.
	pick.open();
	settle();
	assert.equal(popup.box.text, '');
	assert.equal(list.rowCount, 6);
	assert.deepEqual(list.selectedRows, [3]);
	canvas.inputMouseMoved(900, 700, 0, 0);
	canvas.inputMouseButton(0, true); canvas.inputMouseButton(0, false);
	settle();
	assert.ok(!pick.isOpen, 'a click elsewhere closes it');
	pick.dispose();
	assert.ok(popup.disposed);
});

test('command palette: finds a command by a few letters and runs it', () => {
	const palette = new G.CommandPalette(canvas);
	const ran = [];
	palette.commands = [
		{ title: 'File: Save', shortcut: 'Ctrl+S', run: () => ran.push('save') },
		{ title: 'File: Save All', run: () => ran.push('save all') },
		{ title: 'View: Toggle Wireframe', shortcut: 'W', run: () => ran.push('wire') },
		{ title: 'View: Reset Camera', run: () => ran.push('camera') },
		{ title: 'Disabled', enabled: false, run: () => ran.push('never') },
	];
	palette.add('Help: About', () => ran.push('about'));
	palette.open();
	settle();
	assert.ok(palette.isOpen && palette.box.hasFocus);
	assert.deepEqual(palette.list.view.map(c => c.title), ['File: Save', 'File: Save All', 'View: Toggle Wireframe', 'View: Reset Camera', 'Help: About']);
	assert.ok(Math.abs(palette.x + palette.width / 2 - canvas.width / 2) <= 1, 'in the middle');
	for (const c of 'tw') canvas.inputCharacter(c);
	settle();
	assert.equal(palette.list.view[0].title, 'View: Toggle Wireframe');
	assert.equal(palette.list.cellText(palette.list.view[0], 1), 'W');
	press(Key.Return);
	settle();
	assert.deepEqual(ran, ['wire']);
	assert.ok(!palette.isOpen);
	// What ran last comes first when nothing is typed.
	let fired = null;
	palette.onRun.add((_p, { command }) => { fired = command.title; });
	palette.open();
	settle();
	assert.equal(palette.list.view[0].title, 'View: Toggle Wireframe');
	for (const c of 'fsa') canvas.inputCharacter(c);
	settle();
	assert.deepEqual(palette.list.view.map(c => c.title), ['File: Save All', 'File: Save']);
	press(Key.Down);
	press(Key.Return);
	assert.deepEqual(ran, ['wire', 'save']);
	assert.equal(fired, 'File: Save');
	palette.open();
	for (const c of 'zzz') canvas.inputCharacter(c);
	settle();
	assert.equal(palette.list.rowCount, 0);
	press(Key.Return);
	assert.ok(palette.isOpen, 'nothing to run: it stays');
	press(Key.Escape);
	assert.ok(!palette.isOpen);
	// Many commands.
	palette.commands = Array.from({ length: 50000 }, (_, i) => ({ title: `Module ${i % 500}: Action Number ${i}` }));
	const t = performance.now();
	assert.equal(palette.match('m7an9')[0].title, 'Module 7: Action Number 9007');
	assert.ok(performance.now() - t < 1500);
	palette.dispose();
});

test('tree grid: a tree with columns that resize and sort', () => {
	const grid = new G.TreeGrid(canvas);
	grid.setBounds(0, 0, 500, 300);
	const node = (name, ms, calls = []) => ({ name, ms, calls });
	const profile = node('root', 0, [
		node('render', 9.5, [node('shadows', 2.1), node('opaque', 5.4, [node('draw', 5)]), node('post', 1.5)]),
		node('update', 3.2, [node('physics', 2), node('animation', 1.1)]),
		node('audio', 0.4),
	]);
	const formatted = [];
	grid.columns = [{ title: 'Name', key: 'name' }, { title: 'ms', key: 'ms', width: 80, align: 'right', format: v => { formatted.push(v); return v.toFixed(1); } }];
	grid.setModel(profile, { children: n => n.calls });
	settle();
	const names = () => Array.from({ length: grid.rowCount }, (_, i) => `${'  '.repeat(grid.entryAt(i).depth)}${grid.nodeAt(i).name}`);
	assert.deepEqual(names(), ['render', 'update', 'audio']);
	assert.deepEqual([grid.columns[0].w, grid.columns[1].w], [grid.tree.viewSize[0] - 80, 80]);
	assert.deepEqual(formatted.sort(), [0.4, 3.2, 9.5], 'each cell in view formatted once');
	grid.expand(profile.calls[0]);
	settle();
	assert.deepEqual(names(), ['render', '  shadows', '  opaque', '  post', 'update', 'audio']);
	// Sorting orders the children of every node.
	const header = grid._header.children[1];
	canvas.inputMouseMoved(...centre(header), 0, 0);
	canvas.inputMouseButton(0, true); canvas.inputMouseButton(0, false);
	settle();
	assert.deepEqual([grid.sortColumn.title, grid.sortDirection], ['ms', 1]);
	assert.deepEqual(names(), ['audio', 'update', 'render', '  post', '  shadows', '  opaque']);
	canvas.inputMouseButton(0, true); canvas.inputMouseButton(0, false);
	settle();
	assert.deepEqual(names(), ['render', '  opaque', '  shadows', '  post', 'update', 'audio']);
	grid.expandAll();
	settle();
	assert.deepEqual(names(), ['render', '  opaque', '    draw', '  shadows', '  post', 'update', '  physics', '  animation', 'audio']);
	grid.sortBy('name');
	assert.deepEqual(names(), ['audio', 'render', '  opaque', '    draw', '  post', '  shadows', 'update', '  animation', '  physics']);
	grid.sortBy(0, 0);
	assert.deepEqual(names()[0], 'render');
	// The keyboard works as in a tree; events come from the grid.
	const seen = [];
	grid.onSelect.add((g, { node }) => seen.push([g === grid, node?.name]));
	grid.onCollapse.add((_g, { node }) => seen.push(['collapse', node.name]));
	grid.focus();
	press(Key.Home);
	press(Key.Left);
	settle();
	assert.deepEqual(seen, [[true, 'render'], ['collapse', 'render']]);
	assert.equal(grid.selectedNode, profile.calls[0]);
	assert.equal(grid.rowCount, 5);
	// Dragging a header edge resizes; the first column's text starts after the indent.
	const edge = grid._header.children[0], p = edge.localPosToCanvas(edge.width - 2, 5), before = grid.columns[1].w;
	grid.setColumnWidth(0, 200);
	settle();
	const p2 = grid._header.children[0].localPosToCanvas(198, 5);
	drag(p2.x, p2.y, 60, 0);
	settle();
	assert.equal(grid.columns[0].w, 260);
	assert.equal(grid.columns[1].w, before);
	assert.ok(p.x > 0);
	const row = grid.tree.visibleRows.find(r => r.entry.node.name === 'physics');
	assert.equal(row.textX, 4 + 16 + 16 + 3);
	// The default model: nodes with text, other columns from their userData.
	const plain = new G.TreeGrid(canvas);
	plain.setBounds(0, 300, 300, 100);
	plain.columns = [{ title: 'Name' }, { title: 'Size', key: 'size', width: 60 }];
	const folder = plain.root.add('assets', { size: 12 });
	folder.add('mesh.glb', { size: 7 });
	plain.expandAll();
	settle();
	assert.deepEqual([plain.columns[0].text(folder, 0), plain.columns[1].text(folder.children[0], 1)], ['assets', '7']);
	assert.equal(plain.rowCount, 2);
	grid.dispose();
	plain.dispose();
});

test('buffer view: a hex dump of any size, with selection and an inspector', () => {
	const view = new G.BufferView(canvas);
	view.setBounds(0, 0, 700, 300);
	const bytes = new Uint8Array(64 * 1048576);
	for (let i = 0; i < 4096; i++) bytes[i] = i & 255;
	new DataView(bytes.buffer).setFloat32(16, 1.5, true);
	view.data = bytes;
	settle();
	assert.equal(view.rowCount, 4 * 1048576);
	assert.ok(view._list._pool.length < 40, 'only the rows in view exist');
	assert.equal(view.data.buffer, bytes.buffer, 'the data is not copied');
	// The inspector reads the bytes at the cursor as every type.
	view.goTo(16);
	assert.deepEqual(view.selection, [16, 17]);
	assert.equal(view.inspect().f32, 1.5);
	assert.equal(view.inspect(1).u16, 0x0201);
	view.littleEndian = false;
	assert.equal(view.inspect(1).u16, 0x0102);
	view.littleEndian = true;
	assert.deepEqual(Object.keys(view.inspect(bytes.length - 2)), ['u8', 'i8', 'u16', 'i16', 'f16'], 'only the types that fit');
	assert.match(view._inspector.text, /^0x00000010 {3}u8 0 {3}i8 0 .*f32 1\.5/);
	// The keyboard moves by bytes and rows; Shift extends.
	view.focus();
	press(Key.Right);
	press(Key.Down);
	assert.equal(view.caret, 33);
	press(Key.Right, [Key.Shift]);
	press(Key.Down, [Key.Shift]);
	assert.deepEqual(view.selection, [33, 51]);
	assert.equal(view.selectedHex.split(' ').length, 18);
	assert.equal(view.selectedHex.slice(0, 8), '21 22 23');
	press(Key.End);
	assert.equal(view.caret, 63);
	press(Key.Home);
	assert.equal(view.caret, 48);
	press(Key.End, [Key.Control]);
	settle();
	assert.equal(view.caret, bytes.length - 1);
	assert.equal(view._list.visibleRange[1], view.rowCount - 1, 'the end of 64 MB is a key away');
	// Clicking a byte selects it, in the hex column or the ASCII column; dragging selects a range.
	press(Key.Home, [Key.Control]);
	settle();
	const m = view._metrics, row = view._list.rowFor(2), at = (x, y = 5) => { const p = row.localPosToCanvas(x, y); return [p.x, p.y]; };
	canvas.inputMouseMoved(...at(m.hexX + 5 * m.pitch + 2), 0, 0);
	canvas.inputMouseButton(0, true);
	assert.equal(view.caret, 32 + 5);
	canvas.inputMouseMoved(...at(m.hexX + 9 * m.pitch + m.gap + 2, 5 + view._list.rowHeight), 0, 0);
	canvas.inputMouseButton(0, false);
	assert.deepEqual(view.selection, [37, 48 + 10]);
	canvas.inputMouseMoved(...at(m.asciiX + 3 * m.asciiPitch + 1), 0, 0);
	canvas.inputMouseButton(0, true); canvas.inputMouseButton(0, false);
	assert.deepEqual(view.selection, [35, 36]);
	let copied = null;
	const set = G.Platform.setClipboardText;
	G.Platform.setClipboardText = t => { copied = t; };
	view.select(0, 4);
	view.copy();
	G.Platform.setClipboardText = set;
	assert.equal(copied, '00 01 02 03');
	// Drawing asks the renderer for the bytes that show and no others.
	const drawn = [];
	const r = canvas.skin.renderer, renderText = r.renderText;
	r.renderText = (font, x, y, text) => { drawn.push(text); };
	view.refresh();
	settle();
	r.renderText = renderText;
	const offsets = drawn.filter(t => t.length === 8);
	assert.equal(offsets.length, view._list.visibleRange[1] + 1, 'a row per line in view');
	assert.ok(offsets.includes('00000020') && !offsets.includes('00000200') && drawn.length < 40 * 34, `${drawn.length} strings drawn`);
	// Other forms of data.
	view.data = new Float32Array([1, 2, 3]).buffer;
	assert.equal(view.byteLength, 12);
	view.data = new Uint16Array(new ArrayBuffer(64), 8, 4);
	assert.equal(view.byteLength, 8);
	assert.throws(() => { view.data = [1, 2, 3]; }, TypeError);
	view.data = null;
	settle();
	assert.equal(view.rowCount, 0);
	assert.equal(view._inspector.text, 'No data');
	view.dispose();
});

test('buffer view: given fields, the buffer shows as a table', () => {
	const view = new G.BufferView(canvas);
	view.setBounds(0, 0, 700, 300);
	// Three vertices: position (3 × f32), uv (2 × f16), colour (4 × u8), 20 bytes each.
	const buffer = new ArrayBuffer(8 + 3 * 20), dv = new DataView(buffer);
	const half = v => { const f = new Float32Array([v]), u = new Uint32Array(f.buffer)[0]; return v === 0 ? 0 : ((u >> 16) & 0x8000) | ((((u >> 23) & 0xff) - 112) << 10) | ((u >> 13) & 0x3ff); };
	for (let v = 0; v < 3; v++) {
		const o = 8 + v * 20;
		dv.setFloat32(o, v + 0.5, true); dv.setFloat32(o + 4, -v, true); dv.setFloat32(o + 8, 1e-3, true);
		dv.setUint16(o + 12, half(0.25 * v), true); dv.setUint16(o + 14, half(1), true);
		dv.setUint8(o + 16, 255); dv.setUint8(o + 17, 128); dv.setUint8(o + 18, v); dv.setUint8(o + 19, 255);
	}
	view.data = buffer;
	view.offset = 8;
	view.fields = [{ name: 'position', type: 'f32', count: 3 }, { name: 'uv', type: 'f16', count: 2 }, { name: 'color', type: 'u8', count: 4, hex: true }];
	settle();
	assert.equal(view.stride, 20);
	assert.equal(view.rowCount, 3);
	const drawn = [];
	const r = canvas.skin.renderer, renderText = r.renderText;
	r.renderText = (font, x, y, text) => { drawn.push(text); };
	view.refresh();
	view._header.redraw();
	settle();
	r.renderText = renderText;
	for (const text of ['position.x', '.y', '.z', 'uv.x', 'color.x', '.w', '00000008', '0000001c', '0.5', '1.5', '2.5', '-1.0', '0.001', '0.25', '1.0', '0xff', '0x80', '0x02']) assert.ok(drawn.includes(text), `"${text}" is drawn`);
	// A click selects a component; the keyboard steps by components and elements.
	view.goTo(8 + 20 + 4);
	assert.deepEqual(view.selection, [32, 36], 'the y of the second vertex');
	view.focus();
	press(Key.Right);
	assert.deepEqual(view.selection, [36, 40]);
	press(Key.Right);
	assert.deepEqual(view.selection, [40, 42], 'the first half of uv');
	press(Key.Down);
	assert.deepEqual(view.selection, [60, 62]);
	press(Key.Left, [Key.Shift]);
	assert.deepEqual(view.selection, [56, 62]);
	// A stride wider than the fields skips padding; back to hex.
	view.stride = 24;
	assert.equal(view.rowCount, 2);
	view.fields = null;
	settle();
	assert.equal(view.rowCount, Math.ceil(68 / 16));
	assert.throws(() => { view.fields = [{ name: 'x', type: 'vec3' }]; }, /no type/);
	view.dispose();
});

test('timeline: spans in tracks, zoomed and panned; a frame costs pixels, not spans', () => {
	const tl = new G.Timeline(canvas);
	tl.setBounds(0, 0, 900, 300);
	// A call tree: frames of 16 ms, five calls in each, four in each of those.
	const N = 300000, start = new Float64Array(N), end = new Float64Array(N), depth = new Uint8Array(N);
	let k = 0;
	for (let f = 0; k < N; f++) {
		const t0 = f * 16;
		start[k] = t0; end[k] = t0 + 15; depth[k++] = 0;
		for (let a = 0; a < 5 && k < N; a++) {
			const s = t0 + a * 3; start[k] = s; end[k] = s + 2.8; depth[k++] = 1;
			for (let b = 0; b < 4 && k < N; b++) { start[k] = s + b * 0.7; end[k] = s + b * 0.7 + 0.6; depth[k++] = 2; }
		}
	}
	let named = 0;
	const track = tl.addTrack('CPU', { start, end, depth, name: i => { named++; return `fn ${i % 7}`; } });
	tl.addTrack('GPU', { start: [0, 40, 30], end: [10, 90, 35], name: i => ['clear', 'shadows', 'blit'][i] });
	settle();
	assert.equal(track, 0);
	assert.deepEqual(tl.extent, [0, end.reduce((m, v) => Math.max(m, v), 0)]);
	const [a, b] = tl.range;
	assert.ok(a < 0 && b > tl.extent[1], 'everything shows at first, with a margin');
	// Zoomed out, what is drawn is bounded by the width, not by the 300,000 spans.
	const r = canvas.skin.renderer, rect = r.drawFilledRect, text = r.renderText;
	let rects = 0, texts = [];
	r.drawFilledRect = () => { rects++; };
	r.renderText = (_f, _x, _y, s) => { texts.push(s); };
	tl.redraw(); tl._lanes.redraw(); settle();
	assert.ok(rects > 100 && rects < 900 * 3 * 2 + 600, `${rects} rectangles for 300,000 spans`);
	assert.ok(named < 3000, `names asked for: ${named}`);
	// Zoomed in on one frame: its spans, with their names.
	tl.zoomTo(1600, 1616);
	rects = 0; texts = [];
	settle();
	assert.ok(rects > 26 && rects < 120, `${rects} rectangles for one frame`);
	assert.ok(texts.includes('CPU') && texts.includes('GPU') && texts.filter(s => /^fn \d$/.test(s)).length >= 26);
	r.drawFilledRect = rect;
	r.renderText = text;
	// Where things are.
	const lanes = tl._lanes, g = tl.gutter;
	assert.ok(Math.abs(tl.xOf(1608) - (g + (lanes.width - g) / 2)) < 0.01);
	assert.ok(Math.abs(tl.timeAt(tl.xOf(1603.25)) - 1603.25) < 1e-9);
	const cpu = tl._tracks[0], gpu = tl._tracks[1];
	const hit = tl.spanAt(tl.xOf(1603.1), cpu.top + 18 + 5);
	assert.equal(depth[hit.index], 1);
	assert.ok(start[hit.index] <= 1603.1 && end[hit.index] > 1603.1);
	assert.equal(tl.spanAt(tl.xOf(1602.9), cpu.top + 18 + 5), null, 'between two calls');
	assert.equal(tl.spanAt(tl.xOf(1603.1), cpu.top + 3 * 18 + 5), null, 'below the deepest row');
	// A click selects, a double click zooms to the span, Escape clears.
	const seen = [];
	tl.onSpanSelected.add((_t, e) => seen.push([e.track, e.index]));
	const at = (t, y) => { const p = lanes.localPosToCanvas(tl.xOf(t), y); return [p.x, p.y]; };
	canvas.inputMouseMoved(...at(1603.1, cpu.top + 18 + 5), 0, 0);
	canvas.inputMouseButton(0, true); canvas.inputMouseButton(0, false);
	assert.deepEqual(seen, [[0, hit.index]]);
	assert.match(lanes.toolTip?.text ?? '', /^fn \d {2}2\.80 ms$/);
	canvas.inputMouseDoubleClick?.(0);
	tl._doubleClick(...at(1603.1, cpu.top + 18 + 5));
	assert.ok(Math.abs(tl.range[0] - (start[hit.index] - 0.28)) < 1e-9 && Math.abs(tl.range[1] - (end[hit.index] + 0.28)) < 1e-9);
	tl.focus();
	press(Key.Escape);
	assert.deepEqual(seen.at(-1), [-1, -1]);
	// The wheel zooms about the pointer; a drag pans; keys too.
	tl.zoomTo(1000, 2000);
	canvas.inputMouseMoved(...at(1250, cpu.top + 5), 0, 0);
	canvas.inputMouseWheel(120);
	assert.ok(Math.abs(tl.timeAt(lanes.canvasPosToLocal(...at(1250, 0)).x) - 1250) < 1e-6, 'the time under the pointer stays');
	assert.ok(Math.abs(tl.range[1] - tl.range[0] - 1000 / 1.2) < 1e-6);
	tl.zoomTo(1000, 2000);
	const [x, y] = at(1500, cpu.top + 5);
	drag(x, y, -100, 0);
	const moved = 100 / (lanes.width - g) * 1000;
	assert.ok(Math.abs(tl.range[0] - (1000 + moved)) < 1e-6, 'dragging left moves on in time');
	assert.deepEqual(seen.at(-1), [-1, -1], 'a drag is not a click');
	press(Key.Home);
	assert.deepEqual(tl.range, [a, b]);
	// Spans given out of order, and overlapping in one row, are still found.
	assert.deepEqual(gpu.levels[0].index, new Uint32Array([0, 2, 1]));
	tl.zoomTo(0, 100);
	assert.deepEqual(tl.spanAt(tl.xOf(33), gpu.top + 5), { track: 1, index: 2 });
	const odd = new G.Timeline(canvas);
	odd.setBounds(0, 300, 400, 100);
	odd.addTrack('overlap', { start: [0, 1, 2, 50], end: [100, 3, 4, 60] });
	settle();
	assert.deepEqual(odd.spanAt(odd.xOf(30), odd._tracks[0].top + 5), { track: 0, index: 0 }, 'a long span under later short ones');
	odd.removeTrack(0);
	assert.equal(odd.trackCount, 0);
	settle();
	tl.dispose();
	odd.dispose();
});

test('code editor: typing, selection, undo and the keys of an editor', () => {
	const ed = new G.CodeEditor(canvas);
	ed.setBounds(0, 0, 500, 300);
	let changes = 0;
	ed.onTextChanged.add(() => changes++);
	ed.text = 'fn main() {\n\tlet x = 1;\n}';
	settle();
	assert.equal(ed.lineCount, 3);
	ed.focus();
	const type = s => { for (const c of s) canvas.inputCharacter(c); };
	const chord = (k, mods) => press(k, mods);
	// Typing, Return keeps the indent, Tab indents.
	ed.setCaret(1, 11);
	press(Key.Return);
	type('let y = 2;');
	assert.equal(ed.text, 'fn main() {\n\tlet x = 1;\n\tlet y = 2;\n}');
	assert.deepEqual(ed.caret, { line: 2, col: 11 });
	// Undo takes the typed letters back together, then the line break; redo brings them back.
	ed.undo();
	assert.equal(ed.getLine(2), '\tlet y =', 'a word at a time');
	ed.undo(); ed.undo(); ed.undo(); ed.undo();
	assert.equal(ed.text, 'fn main() {\n\tlet x = 1;\n}');
	assert.deepEqual(ed.caret, { line: 1, col: 11 });
	ed.redo(); ed.redo(); ed.redo(); ed.redo(); ed.redo(); ed.redo();
	assert.equal(ed.text, 'fn main() {\n\tlet x = 1;\n\tlet y = 2;\n}');
	// Movement: by character over a line end, by word, Home twice, up and down keeping the column.
	ed.setCaret(1, 0);
	press(Key.Left);
	assert.deepEqual(ed.caret, { line: 0, col: 11 });
	press(Key.Right);
	chord(Key.Right, [Key.Control]);
	assert.deepEqual(ed.caret, { line: 1, col: 1 }, 'to the start of the next word');
	chord(Key.Right, [Key.Control]);
	assert.deepEqual(ed.caret, { line: 1, col: 5 });
	chord(Key.Left, [Key.Control]);
	assert.deepEqual(ed.caret, { line: 1, col: 1 });
	press(Key.End);
	press(Key.Home);
	assert.equal(ed.caret.col, 1, 'Home: to the first character');
	press(Key.Home);
	assert.equal(ed.caret.col, 0, 'and again: to the start');
	ed.setCaret(0, 9);
	press(Key.Down);
	assert.deepEqual(ed.caret, { line: 1, col: 6 }, 'a tab is four columns: column 9 is after "let x"');
	press(Key.Down); press(Key.Down);
	assert.deepEqual(ed.caret, { line: 3, col: 1 });
	press(Key.Up);
	assert.deepEqual(ed.caret, { line: 2, col: 6 }, 'the column is kept through a short line');
	// Selection with Shift; typing replaces it; Backspace and Delete, also by word and across lines.
	ed.setCaret(1, 5);
	chord(Key.Right, [Key.Shift]); chord(Key.Right, [Key.Shift]);
	assert.equal(ed.selectedText, 'x ');
	type('z');
	assert.equal(ed.getLine(1), '\tlet z= 1;');
	press(Key.Backspace);
	chord(Key.Backspace, [Key.Control]);
	assert.equal(ed.getLine(1), '\t= 1;');
	assert.equal(ed.caret.col, 1);
	press(Key.Home);
	press(Key.Backspace);
	assert.equal(ed.text, 'fn main() {\t= 1;\n\tlet y = 2;\n}');
	press(Key.End);
	press(Key.Delete);
	assert.equal(ed.lineCount, 2);
	// Tab on a selection of lines moves them in, Shift+Tab out; select all, cut, paste.
	ed.text = 'a\nb\nc';
	ed.select(0, 0, 1, 1);
	press(Key.Tab);
	assert.equal(ed.text, '\ta\n\tb\nc');
	chord(Key.Tab, [Key.Shift]);
	assert.equal(ed.text, 'a\nb\nc');
	let clip = '';
	const { setClipboardText, getClipboardText } = G.Platform;
	G.Platform.setClipboardText = t => { clip = t; };
	G.Platform.getClipboardText = () => clip;
	ed.selectAll();
	ed.cut();
	assert.equal(ed.text, '');
	assert.equal(clip, 'a\nb\nc');
	ed.paste(); ed.paste();
	assert.equal(ed.text, 'a\nb\nca\nb\nc');
	G.Platform.setClipboardText = setClipboardText;
	G.Platform.getClipboardText = getClipboardText;
	ed.undo();
	assert.equal(ed.text, 'a\nb\nc');
	// The mouse: a click puts the caret, a drag selects, a double click takes the word.
	ed.text = 'alpha beta gamma\nsecond line';
	settle();
	const row = ed.rowFor(0), off = canvas.skin.renderer.textOffsets(ed._metrics.font, 'alpha beta gamma'), gx = ed._metrics.gutter;
	const at = (col, line = 0) => { const p = row.localPosToCanvas(gx + off[col] + 1, 5 + line * ed.rowHeight); return [p.x, p.y]; };
	canvas.inputMouseMoved(...at(7), 0, 0);
	canvas.inputMouseButton(0, true);
	assert.deepEqual(ed.caret, { line: 0, col: 7 });
	canvas.inputMouseMoved(...at(3, 1), 0, 0);
	canvas.inputMouseButton(0, false);
	assert.equal(ed.selectedText, 'eta gamma\nsec');
	ed._mouse(row, ...at(8), true, 2);
	assert.equal(ed.selectedText, 'beta');
	ed.readOnly = true;
	type('x'); press(Key.Backspace); press(Key.Return);
	assert.equal(ed.text, 'alpha beta gamma\nsecond line');
	assert.ok(changes > 10);
	ed.dispose();
});

test('code editor: colours from a tokenizer that carries its state from line to line', () => {
	const { Token: T, Languages, clikeTokenizer } = G;
	const kinds = (line, state = 0, language = 'js') => {
		const { tokens, state: end } = Languages[language](line, state), out = [];
		for (let i = 0; i < tokens.length; i += 2) out.push([line.slice(tokens[i], tokens[i + 2] ?? line.length).trim(), tokens[i + 1]]);
		return [out, end];
	};
	assert.deepEqual(kinds('const x = foo(1.5e-3, "a\\"b"); // done'), [[['const', T.keyword], ['x', T.text], ['=', T.punctuation], ['foo', T.function], ['(', T.punctuation], ['1.5e-3', T.number], [',', T.punctuation], ['"a\\"b"', T.string], [');', T.punctuation], ['// done', T.comment]], 0]);
	assert.deepEqual(kinds('a /* open'), [[['a', T.text], ['/* open', T.comment]], 1]);
	assert.deepEqual(kinds('still */ b', 1), [[['still */', T.comment], ['b', T.text]], 0]);
	assert.deepEqual(kinds('no end', 1), [[['no end', T.comment]], 1]);
	assert.deepEqual(kinds('x = `one', 0)[1], 2, 'a template string runs on');
	assert.deepEqual(kinds('two` + y', 2), [[['two`', T.string], ['+', T.punctuation], ['y', T.text]], 0]);
	assert.deepEqual(kinds('@vertex fn vs(p: vec3f) -> mat4x4<f32>', 0, 'wgsl')[0].filter(k => k[1] !== T.punctuation), [['@vertex', T.meta], ['fn', T.keyword], ['vs', T.function], ['p', T.text], ['vec3f', T.type], ['mat4x4', T.type], ['f32', T.type]]);
	assert.deepEqual(kinds('#define N 4', 0, 'glsl'), [[['#define N 4', T.meta]], 0]);
	assert.deepEqual(kinds('0x1F + 2', 0, 'c')[0], [['0x1F', T.number], ['+', T.punctuation], ['2', T.number]]);
	assert.equal(typeof clikeTokenizer({ keywords: ['x'] }), 'function');
	// In the editor: only the lines in view are tokenized, an edit recolours what it changes.
	const ed = new G.CodeEditor(canvas);
	ed.setBounds(0, 0, 500, 200);
	let calls = [];
	const js = Languages.js;
	ed.tokenizer = (line, state) => { calls.push(line); return js(line, state); };
	ed.text = Array.from({ length: 5000 }, (_, i) => (i === 2 ? '/* a comment' : i === 6 ? 'ends here */ let a = 1;' : `let v${i} = ${i};`)).join('\n');
	settle();
	assert.ok(calls.length < 100, `${calls.length} lines tokenized of 5,000`);
	assert.equal(ed._states[4], 1, 'inside the comment');
	assert.equal(ed._states[6], 0);
	// Closing the comment early changes the state of the lines after it: they are coloured again.
	calls = [];
	ed.setCaret(3, 0);
	ed.focus();
	for (const c of '*/') canvas.inputCharacter(c);
	settle();
	assert.equal(ed._states[4], 0);
	assert.ok(calls.includes('let v5 = 5;') && calls.length < 120, 'the lines in view again, not the file');
	// A plain edit that leaves the state alone recolours one line.
	calls = [];
	ed.setCaret(10, 0);
	canvas.inputCharacter('x');
	settle();
	assert.deepEqual([...new Set(calls)], ['xlet v10 = 10;']);
	// Far ahead: the lines show at once and get their colours when the colouring arrives.
	calls = [];
	ed.setCaret(4990, 0);
	frame();
	assert.ok(ed.rowFor(4990), 'the line shows in the next frame');
	for (let k = 0; k < 500 && ed._valid < 4990; k++) frame();
	assert.ok(ed._valid >= 4990, 'the colouring has caught up');
	// Diagnostics; languages by name.
	ed.markers = [{ line: 4990, col: 4, endCol: 9, message: 'unused variable', severity: 'warning' }];
	settle();
	assert.equal(ed.rowFor(4990).toolTip?.text, 'unused variable');
	canvas.inputCharacter('y');
	settle();
	assert.equal(ed.markers.length, 1, 'an edit inside a line keeps them');
	press(Key.Return);
	assert.equal(ed.markers.length, 0, 'lines moved: they are about text that is elsewhere now');
	ed.language = 'wgsl';
	assert.equal(ed.tokenizer, Languages.wgsl);
	assert.throws(() => { ed.language = 'cobol'; }, /no "cobol"/);
	ed.dispose();
});

test('code editor: a million lines', () => {
	const ed = new G.CodeEditor(canvas);
	ed.setBounds(0, 0, 500, 300);
	ed.language = 'js';
	ed.text = Array.from({ length: 1e6 }, (_, i) => `const line${i} = ${i}; // the quick brown fox`).join('\n');
	settle();
	assert.ok(ed._pool.length < 40);
	ed.focus();
	ed.setCaret(999999, 5);
	settle();
	assert.ok(ed.rowFor(999999), 'the last line shows');
	const t = performance.now();
	for (let i = 0; i < 20; i++) { canvas.inputCharacter('x'); frame(); }
	press(Key.Return);
	frame();
	assert.ok(performance.now() - t < 1500, 'typing at the end of a million lines');
	assert.equal(ed.lineCount, 1e6 + 1);
	assert.equal(ed.getLine(999999), 'const' + 'x'.repeat(20));
	ed.dispose();
});

test('virtual list: a row asked for before the list has a size is shown at the first layout', () => {
	const holder = new G.Base(canvas);
	holder.setBounds(0, 0, 300, 200);
	const list = new G.VirtualList(holder);
	list.dock = Pos.Fill;
	list.onCreateRow = l => new G.Base(l);
	list.rowCount = 1000;
	list.scrollToIndex(500);
	settle();
	const [first, last] = list.visibleRange;
	assert.ok(first <= 500 && last >= 500, `rows ${first} to ${last} show`);
	const view = new G.BufferView(canvas);
	view.setBounds(0, 200, 700, 200);
	view.data = new Uint8Array(65536);
	view.goTo(0x8000);
	settle();
	assert.ok(view._list.rowFor(0x800), 'the row of the caret shows');
	holder.dispose();
	view.dispose();
});

// ---------------------------------------------------------------------------------------------
// what a change costs

test('redraw and layout cost what changed, not what exists', () => {
	const panel = new G.Base(canvas);
	panel.setBounds(0, 0, 600, 400);
	const kids = Array.from({ length: 500 }, (_, i) => { const b = new G.Label(panel).set({ text: `label ${i}` }); b.setBounds((i % 10) * 60, Math.floor(i / 10) * 8, 58, 8); return b; });
	settle();
	// Asking for a redraw touches the control and its ancestors, not its 500 children.
	let touched = 0;
	for (const k of kids) { const before = k._paintStamp; Object.defineProperty(k, '_paintStamp', { get: () => before, set: () => { touched++; }, configurable: true }); }
	panel.redraw();
	assert.equal(touched, 0, 'no child is stamped by a redraw of the parent');
	for (const k of kids) delete k._paintStamp;
	settle();
	// A layout pass visits what was invalidated, and the path down to it.
	let laidOut = 0;
	for (const k of kids) { const layout = k.layout; k.layout = function (skin) { laidOut++; return layout.call(this, skin); }; }
	kids[250].text = 'changed';
	settle();
	assert.ok(laidOut >= 1 && laidOut <= 3, `${laidOut} controls laid out for one changed label`);
	// A full pass gives the same bounds.
	const bounds = () => kids.map(k => [k.x, k.y, k.width, k.height].join());
	const before = bounds();
	State.fullLayout = true;
	panel.invalidate();
	settle();
	State.fullLayout = false;
	assert.deepEqual(bounds(), before);
	panel.dispose();
});

test('dragging a window does not re-layout the canvas, dirty siblings, or churn hover', () => {
	const win = new G.WindowControl(canvas);
	win.setBounds(20, 30, 240, 200);
	const other = new G.WindowControl(canvas);
	other.setBounds(400, 30, 260, 220);
	const grid = new G.DataGrid(other);
	grid.dock = Pos.Fill;
	grid.columns = [{ title: 'A', key: 'a', width: 100 }, { title: 'B', key: 'b', width: 100 }];
	grid.rows = [{ a: '1', b: '2' }, { a: '3', b: '4' }];
	const under = new G.Button(canvas).set({ text: 'under' });
	under.setBounds(200, 80, 120, 40);
	settle();

	let hoverChanges = 0;
	under.onHoverEnter.add(() => hoverChanges++);
	const [tx, ty] = centre(win._titleBar);
	canvas.inputMouseMoved(tx, ty, 0, 0);
	canvas.inputMouseButton(0, true, 'mouse');
	frame();

	const winStamp = win._paintStamp;
	const otherStamp = other._paintStamp;
	for (let i = 1; i <= 5; i++) {
		now += 0.016;
		canvas.inputMouseMoved(tx + i * 40, ty + i * 12, 40, 12);
		canvas.doThink();
		assert.equal(canvas.layoutPasses, 0, 'moving an undocked window triggers no layout pass');
		if (canvas.needsRedraw) canvas.renderCanvas();
	}
	assert.equal(win.x, 220);
	assert.equal(win.y, 90);
	assert.equal(win._paintStamp, winStamp, 'the dragged window is not repainted while moving');
	assert.equal(other._paintStamp, otherStamp, 'a sibling window with a DataGrid is not dirtied');
	assert.equal(hoverChanges, 0, 'controls passed over during a captured drag do not receive hover events');

	// Even when a layout pass does run on the DataGrid, unchanged columns do not dirty its window.
	const gridStamp = other._paintStamp;
	grid.postLayout(canvas.skin);
	assert.equal(other._paintStamp, gridStamp, 'DataGrid.postLayout does not dirty unchanged headers');

	canvas.inputMouseButton(0, false, 'mouse');
	win.dispose();
	other.dispose();
	under.dispose();
});

test('SpinBox and TweakPanel accept typed values beyond slider limits when clampInput is false', () => {
	// Standalone SpinBox with soft bounds: typing bypasses [min, max], scrubbing stays inside.
	const spin = new G.SpinBox(canvas);
	spin.setBounds(10, 10, 100, 22);
	spin.setRange(0, 10);
	spin.clampInput = false;
	spin.setValue(5);
	settle();

	spin.focus();
	spin.selectAll();
	type('25*2');
	press(Key.Return);
	assert.equal(spin.value, 50, 'typed expression above max is accepted');

	spin.selectAll();
	type('-12.5');
	press(Key.Return);
	assert.equal(spin.value, -12.5, 'typed value below min is accepted');
	spin.blur();

	// TweakPanel({ clampInput: false }) + per-controller clampInput(false) for numbers and vectors.
	const params = { gain: 1, limit: 1, vec: { x: 0, y: 0 } };
	const panel = new G.TweakPanel(canvas, { title: 'Soft', width: 260, clampInput: false });
	const cGain = panel.add(params, 'gain', 0, 2, 0.1);
	const cLimit = panel.add(params, 'limit', 0, 2, 0.1).clampInput(true);
	const cVec = panel.addVector(params, 'vec', { min: -1, max: 1, step: 0.1 });
	settle();

	cGain._box.focus();
	cGain._box.selectAll();
	type('7.25');
	press(Key.Return);
	assert.equal(params.gain, 7.25, 'unclamped TweakPanel controller stores typed value beyond slider max');
	assert.equal(cGain._slider.fraction, 1, 'slider fill stays clamped to [0, 1]');

	// Dragging the slider bar still stays inside [min, max].
	const [sx, sy] = centre(cGain._slider);
	canvas.inputMouseMoved(sx, sy, 0, 0);
	canvas.inputMouseButton(0, true, 'mouse');
	canvas.inputMouseButton(0, false, 'mouse');
	assert.ok(params.gain >= 0 && params.gain <= 2, 'dragging the slider returns within [min, max]');

	// Per-controller clampInput(true) override still clamps.
	cLimit._box.focus();
	cLimit._box.selectAll();
	type('9');
	press(Key.Return);
	assert.equal(params.limit, 2, 'per-controller clampInput(true) still clamps to max');

	// Vector component respects panel clampInput: false.
	cVec._boxes[0].focus();
	cVec._boxes[0].selectAll();
	type('15');
	press(Key.Return);
	assert.equal(params.vec.x, 15, 'vector component accepts typed value beyond range');

	spin.dispose();
	panel.dispose();
});

test('scrolling is by position: lists longer than any panel, and a log that follows its end', () => {
	const list = new G.VirtualList(canvas);
	list.setBounds(0, 0, 300, 200);
	list.onCreateRow = l => new G.Base(l);
	list.rowCount = 1e12;
	settle();
	list.scrollToBottom();
	settle();
	assert.equal(list.visibleRange[1], 1e12 - 1, 'the last of a million million rows');
	assert.ok(list.innerPanel.height <= G.ScrollControl.MAX_EXTENT, 'the panel the rows sit in stays a size a renderer can address');
	list.scrollToIndex(123456789012);
	settle();
	const row = list.rowFor(123456789012);
	assert.ok(row && row.y >= 0 && row.y + row.height <= list.innerPanel.height);
	// A console stays at the end while it is there, and stays put once the user has scrolled up.
	const con = new G.Console(canvas);
	con.setBounds(0, 200, 400, 200);
	for (let i = 0; i < 200; i++) con.info(`line ${i}`);
	settle();
	const l = con._list;
	assert.ok(Math.abs(l.scrollY - l.scrollRange[1]) < 1, 'at the end');
	con.info('one more');
	settle();
	assert.ok(Math.abs(l.scrollY - l.scrollRange[1]) < 1, 'still at the end');
	l.scrollY = 100;
	settle();
	con.info('and another');
	settle();
	assert.ok(Math.abs(l.scrollY - 100) < 1, 'scrolled up: new lines do not pull it down');
	list.dispose();
	con.dispose();
});

test('sorting helpers: natural keys, radix sorts and the stable reverse', async () => {
	const { sortKey, sortStrings, radixSortNumbers, reverseStable } = await import('../src/core/Sort.js');
	const natural = ['x10', 'x9', 'X2', 'x02', 'a', 'é', 'e2', 'b', ''].map((s, i) => [sortKey(s), i, s]).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] - b[1])).map(e => e[2]);
	assert.deepEqual(natural, ['', 'a', 'b', 'é', 'e2', 'X2', 'x02', 'x9', 'x10']);
	assert.equal(sortKey(12), 12);
	assert.equal(sortKey(null), '');
	let seed = 3;
	const rnd = n => (seed = (seed * 1103515245 + 12345) >>> 0) % n;
	for (let round = 0; round < 200; round++) {
		const n = rnd(500), iota = () => Uint32Array.from({ length: n }, (_, i) => i);
		const words = Array.from({ length: n }, () => Array.from({ length: rnd(9) }, () => 'ab/_ 1'[rnd(6)]).join(''));
		assert.deepEqual(sortStrings(iota(), words), iota().sort((a, b) => (words[a] < words[b] ? -1 : words[a] > words[b] ? 1 : a - b)), `strings, round ${round}`);
		const numbers = Float64Array.from({ length: n }, () => [rnd(9) - 4, rnd(1000) / 7, -rnd(1000) * 1e9, 1e-310, -0, 0, Infinity, -Infinity, NaN][rnd(9)]);
		const key = v => (v !== v ? Infinity : v);
		for (const descending of [false, true]) {
			const expect = iota().sort((a, b) => (key(numbers[a]) - key(numbers[b]) || 0) * (descending ? -1 : 1) || a - b);
			assert.deepEqual(radixSortNumbers(iota(), numbers, descending), expect, `numbers, round ${round}`);
		}
		const up = sortStrings(iota(), words);
		reverseStable(up, (a, b) => words[a] === words[b]);
		assert.deepEqual(up, iota().sort((a, b) => (words[a] < words[b] ? 1 : words[a] > words[b] ? -1 : a - b)), `reverse, round ${round}`);
	}
});

test('FlatThemes.studioLight and FlatSkin connected tab style render across all strip directions', () => {
	const prevSkin = canvas.skin;
	const r = prevSkin.renderer;
	const skin = new G.FlatSkin(r, 'studioLight');
	assert.equal(skin.metrics.tabStyle, 'connected', 'studioLight enables connected tabs');
	assert.equal(skin.colors.tab.active.normal.toHex(), G.Color.from('#161b33').toHex(), 'active tab text uses dark ink');
	assert.equal(skin.palette.tabInactive.toHex(), G.Color.from('#dfe1e6').toHex(), 'inactive tabs are desaturated gray');

	// JSON round-trip preserves connected tabStyle and custom palette keys.
	const exported = JSON.parse(JSON.stringify(skin.theme()));
	assert.equal(exported.metrics.tabStyle, 'connected');
	const clone = new G.FlatSkin(r, 'light');
	assert.equal(clone.metrics.tabStyle, 'underline');
	clone.applyTheme(exported);
	assert.equal(clone.metrics.tabStyle, 'connected');

	// Switching back to a built-in underline theme resets tabStyle cleanly.
	clone.applyTheme(G.FlatThemes.dark);
	assert.equal(clone.metrics.tabStyle, 'underline');

	canvas.setSkin(skin, true);
	const tc = new G.TabControl(canvas);
	tc.setBounds(20, 20, 320, 180);
	tc.addPage('Controls & Look');
	const t2 = tc.addPage('Debug');
	tc.addPage('Shaders');
	for (const pos of [Pos.Top, Pos.Bottom, Pos.Left, Pos.Right]) {
		tc.setTabStripPosition(pos);
		t2.press();
		settle();
		assert.ok(t2.isActive, `active tab rendered cleanly for dock ${pos}`);
	}

	tc.dispose();
	canvas.setSkin(prevSkin, true);
});

test('OpenSlug bundled default .osf fonts load, resolve, shape, round-trip .slug, and precompute Y-down glyph info', async () => {
	const registry = new G.SlugFontRegistry();
	assert.equal(registry.ready, false);
	await registry.loadDefaults();
	assert.equal(registry.ready, true);

	// Verify both .osf async decode and .slug sync/async decode produce matching glyph tables.
	const { readFileSync } = await import('node:fs');
	const { decodeOsfToSlugBytes } = await import('openslug');
	const osfBytes = readFileSync(new URL('../assets/fonts/mono-regular.osf', import.meta.url));
	assert.throws(() => G.decodeSlugFontBuffer(osfBytes), /decodeSlugFontBufferAsync/);
	const fromOsf = await G.decodeSlugFontBufferAsync(osfBytes);
	const slugBytes = await decodeOsfToSlugBytes(osfBytes);
	const fromSlugSync = G.decodeSlugFontBuffer(slugBytes);
	const fromSlugAsync = await G.decodeSlugFontBufferAsync(slugBytes);
	assert.equal(fromOsf.glyphs.length, fromSlugSync.glyphs.length);
	assert.equal(fromSlugAsync.glyphs.length, fromSlugSync.glyphs.length);

	const sans = registry.resolve(new G.Font('Ubuntu, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif', 12));
	const bold = registry.resolve(new G.Font('Ubuntu, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif', 12, true));
	const serif = registry.resolve(new G.Font('Georgia, serif', 13));
	const mono = registry.resolve(new G.Font('ui-monospace, monospace', 11));
	assert.ok(sans && bold && serif && mono, 'all four default slots resolve');
	assert.equal(registry.resolve(new G.Font('sans-serif', 12)), sans, 'bare sans-serif resolves to Ubuntu sans, not serif');
	assert.notEqual(sans, bold, 'bold resolves to the bold Ubuntu face');
	assert.notEqual(sans, serif, 'serif resolves to IBM Plex Serif');
	assert.notEqual(sans, mono, 'monospace resolves to JetBrains Mono');

	// Skin defaults use Ubuntu.
	assert.equal(canvas.skin.defaultFont.facename, 'Ubuntu');
	assert.equal(new G.FlatSkin(canvas.skin.renderer, 'dark').defaultFont.facename.startsWith('Ubuntu'), true);

	// Scale-independent em-space measurement, kerning, and glyph precomputation.
	const wAV = sans.shape('AV', [], false).advanceEm;
	const wA = sans.shape('A', [], false).advanceEm;
	const wV = sans.shape('V', [], false).advanceEm;
	assert.ok(wAV > 0 && wAV < wA + wV, `AV (${wAV}) should kern tighter than A+V (${wA + wV})`);

	const sample = 'Hello, OpenSlug!';
	const layout = sans.shape(sample, [], true);
	assert.equal(layout.complex, false);
	assert.equal(layout.count, sample.length);
	assert.ok(layout.advanceEm > 6);
	for (let i = 0; i < layout.count; i++) {
		const gid = layout.gids[i];
		if (gid < 0) continue;
		const info = layout.faces[i].glyphInfo(gid);
		if (sample[i] === ' ') { assert.equal(info, null); continue; }
		assert.ok(info && info.nVerts >= 3 && info.tri.length >= 3, `glyph ${i} (${sample[i]}) has valid Y-down triangulation`);
		assert.equal(info.normals.length, info.nVerts * 2);
	}

	// Monospace glyphs share equal advance width.
	assert.equal(mono.shape('i', [], false).advanceEm, mono.shape('W', [], false).advanceEm, 'mono i and W match');

	// Complex text (combining marks / RTL) routes through OpenSlug layoutText measurement.
	const complex = sans.shape('cafe\u0301', [], true);
	assert.equal(complex.complex, true);
	assert.ok(complex.advanceEm > 1.5);

	// Custom registration overrides by lowercased family name.
	registry.register('MyCustomFace', serif.font);
	assert.equal(registry.resolve(new G.Font('MyCustomFace, sans-serif', 14)), registry.wrap(serif.font));
});

test('OpenSlug vector shape cache compiles rounded rects, rings, capsules, arcs, and polylines', () => {
	const cache = new G.SlugShapeCache();
	assert.ok(cache.unitCircle.bandCountX > 0 && cache.unitCircle.bandCountY > 0);

	const rr = cache.roundedRect(120, 32, 6);
	assert.ok(rr.shape.bandCountX > 0 && rr.scale > 0);
	assert.equal(cache.roundedRect(120, 32, 6).shape, rr.shape, 'identical normalized rounded rect is cached');

	const ring = cache.roundedRectRing(120, 32, 6, 1.5);
	assert.ok(ring.shape.bandCountX > 0 && ring.shape.bandCountY > 0);

	const cRing = cache.circleRing(16, 2);
	assert.ok(cRing.bandCountX > 0 && cRing.bandCountY > 0);

	const cap = cache.capsule(40, 2);
	assert.ok(cap.shape.bandCountX > 0 && cap.scale > 0);

	const arcHalf = cache.circularArc(Math.PI, 0.25);
	const arcFull = cache.circularArc(Math.PI * 2, 0.25);
	assert.ok(arcHalf.bandCountX > 0 && arcFull.bandCountX > 0);

	const chevron = cache.shortPolyline([0, 0, 5, 5, 10, 0], 2);
	assert.ok(chevron.shape.bandCountX > 0 && chevron.scale > 0);

	const wave = [];
	for (let i = 0; i < 40; i++) wave.push(i * 4, 20 + Math.sin(i * 0.4) * 15);
	const stroke = cache.longPolyline(wave, 2, 0xff44aaee, null);
	assert.ok(stroke.album.pictures.length > 0 && stroke.album.meshVertices.length > 0 && stroke.album.textures.curveWidth > 0);
	assert.equal(cache.longPolyline(wave, 2, 0xff44aaee, null).entry, stroke.entry, 'long polyline hits LRU cache');

	cache.destroy();
});

test('OpenSlug fast paths: lazy prefix shaping, measureEm cache, and packed ASCII natural sort', async () => {
	const registry = new G.SlugFontRegistry();
	await registry.loadDefaults();
	const sans = registry.resolve(new G.Font('Ubuntu, sans-serif', 12));
	const mono = registry.resolve(new G.Font('ui-monospace, monospace', 11));

	// measureEm matches full shaping across kerned, mono, empty, and non-ASCII inputs.
	for (const s of ['', 'AV', 'Hello, OpenSlug!', 'cafe\u0301', 'λ → ∞']) {
		assert.ok(Math.abs(sans.measureEm(s, []) - sans.shape(s, [], false).advanceEm) < 1e-9, `sans measureEm("${s}")`);
		assert.ok(Math.abs(mono.measureEm(s, []) - mono.shape(s, [], false).advanceEm) < 1e-9, `mono measureEm("${s}")`);
	}

	// Long ASCII lines (>= 512 chars) shape lazily up to maxEm and extend cleanly when scrolled further.
	const longLine = 'AV_0123456789 '.repeat(120); // 1680 chars
	const partial = sans.shapeForDraw(longLine, [], 25);
	assert.equal(partial.primaryFace, sans);
	assert.equal(partial.complete, false);
	assert.ok(partial.count > 0 && partial.count < longLine.length, 'only prefix shaped initially');
	const firstCount = partial.count;
	partial.ensureTo(120);
	assert.ok(partial.count > firstCount && partial.count < longLine.length, 'prefix extends on demand');
	// Full shape() completes the cached entry and lazy getters match full layout.
	const full = sans.shape(longLine, [], true);
	assert.equal(full, partial, 'reuses cached AsciiShape');
	assert.equal(full.complete, true);
	assert.equal(full.count, longLine.length);
	assert.ok(Math.abs(full.advanceEm - sans.measureEm(longLine, [])) < 1e-6);
	assert.equal(full.faces.length, longLine.length);
	assert.equal(full.advEm.length, longLine.length);
	assert.equal(full.index.length, longLine.length);
	assert.equal(full.isSurrogate.length, longLine.length);

	// Packed ASCII natural sort matches sortKey + sortStrings and handles non-ASCII fallback + identity radix sort.
	const {
		sortKey, sortStrings, radixSortNumbers, reverseStable,
		createPackedAscii, appendPackedAscii, unpackAsciiKeys, sortPackedAscii, equalPackedAscii, comparePackedToString,
	} = await import('../src/core/Sort.js');
	const samples = ['x10', 'x9', 'X2', 'x02', 'a', 'b', 'file_100.png', 'file_20.png', 'file_2.png', '', '000', '0'];
	const packed = createPackedAscii(samples.length, 256);
	for (const s of samples) assert.equal(appendPackedAscii(packed, s), true);
	assert.equal(appendPackedAscii(packed, 'café'), false, 'non-ASCII triggers fallback without corrupting count');
	assert.equal(packed.count, samples.length);
	const perm = new Uint32Array(samples.length);
	sortPackedAscii(perm, packed, true);
	const keys = samples.map(s => sortKey(s));
	const expected = Uint32Array.from({ length: samples.length }, (_, i) => i);
	sortStrings(expected, keys);
	assert.deepEqual(perm, expected, 'packed ASCII ascending order matches sortStrings');
	assert.deepEqual(unpackAsciiKeys(packed, samples.length), keys, 'unpacked keys match sortKey exactly');
	reverseStable(perm, (a, b) => equalPackedAscii(packed, a, b));
	reverseStable(expected, (a, b) => keys[a] === keys[b]);
	assert.deepEqual(perm, expected, 'packed ASCII descending stable reverse matches');
	for (let i = 0; i < samples.length; i++) {
		const cmp = comparePackedToString(packed, i, sortKey('file_15.png'));
		const want = keys[i] < sortKey('file_15.png') ? -1 : keys[i] > sortKey('file_15.png') ? 1 : 0;
		assert.equal(Math.sign(cmp), want);
	}
	// Identity-initialized radixSortNumbers handles NaN, ±0, ±Infinity, and all-equal arrays.
	const nums = new Float64Array([NaN, -0, 0, Infinity, -Infinity, 42, -42, 42]);
	for (const desc of [false, true]) {
		const got = new Uint32Array(nums.length);
		radixSortNumbers(got, nums, desc, true);
		const ref = Uint32Array.from({ length: nums.length }, (_, i) => i);
		radixSortNumbers(ref, nums, desc, false);
		assert.deepEqual(got, ref, `radixSortNumbers identity=${desc}`);
	}
	const eq = new Float64Array([7, 7, 7, 7]);
	const eqOut = new Uint32Array(4);
	radixSortNumbers(eqOut, eq, false, true);
	assert.deepEqual(eqOut, new Uint32Array([0, 1, 2, 3]), 'all-equal constant pass preserves identity order');
});

test('DataGrid and DropDown fast filters and packed sort insertion handle ASCII and non-ASCII', () => {
	const grid = new G.DataGrid(canvas);
	grid.setBounds(10, 10, 400, 240);
	grid.columns = [
		{ title: 'Name', key: 'name', width: 160 },
		{ title: 'Code', key: 'code', width: 100 },
		{ title: 'Size', key: 'size', width: 100, format: v => `${v} KB` },
	];
	grid.filterBudget = Infinity;
	grid.rows = [
		{ name: 'shader_10', code: 107, size: 50 },
		{ name: 'shader_2', code: 200, size: 70 },
		{ name: 'shader_1', code: 300, size: 12 },
	];
	settle();
	// Identity narrowing: 's' matches 100% of rows, then narrowing to 'shader_1' skips identity buffer.
	grid.filter = 's'; settle();
	assert.equal(grid.rowCount, 3);
	grid.filter = 'shader_1'; settle();
	assert.equal(grid.rowCount, 2);
	// Case-invariant ASCII filter (no letters): hits both numeric column and formatted column.
	grid.filter = '7'; settle();
	assert.equal(grid.rowCount, 2, 'matches code 107 and formatted "70 KB"');
	grid.filter = null; settle();

	// Sort ASCII column (packed), flip direction, insert ASCII row, then insert non-ASCII row (unpack fallback).
	const names = () => Array.from({ length: grid.rowCount }, (_, i) => grid.getRow(i).name);
	grid.sortBy('name', 1); settle();
	assert.deepEqual(names(), ['shader_1', 'shader_2', 'shader_10']);
	grid.sortBy('name', -1); settle();
	assert.deepEqual(names(), ['shader_10', 'shader_2', 'shader_1']);
	grid.addRow({ name: 'shader_3', code: 400, size: 30 }); settle();
	assert.deepEqual(names(), ['shader_10', 'shader_3', 'shader_2', 'shader_1']);
	grid.addRow({ name: 'shäd_5', code: 500, size: 40 }); settle();
	assert.equal(grid.rowCount, 5);
	assert.equal(grid.getRow(0).name, 'shader_10');

	// DropDown single-source model with digit filter (case-invariant) and letter filter.
	const drop = new G.DropDown(canvas);
	drop.setBounds(10, 260, 180, 22);
	drop.setItems(100, i => `choice ${i}`);
	settle();
	drop.open(); settle();
	canvas.inputCharacter('7'); settle();
	assert.equal(drop._popup.list.rowCount, 19, '0..99 contains 19 numbers with digit 7');
	drop.close();
	grid.dispose();
	drop.dispose();
});

test('gray: a colour as a gray of the same brightness, darker for what was saturated', () => {
	const { grayLevel, grayscalePixels, Color } = G;
	for (let v = 0; v < 256; v++) assert.equal(grayLevel(v, v, v), v, `gray ${v} stays`);
	// Weighed as the eye does: green counts most, blue least, and the three add up to white.
	assert.deepEqual([grayLevel(255, 0, 0), grayLevel(0, 255, 0), grayLevel(0, 0, 255)], [127, 220, 76]);
	assert.ok(grayLevel(255, 255, 0) > grayLevel(0, 0, 255) + 150, 'yellow is far lighter than blue');
	// Brighter colours give lighter grays, along any gradient.
	for (const [r, g, b] of [[1, 0.6, 0.2], [0.2, 0.6, 1], [0.4, 1, 0.4]]) {
		let last = -1;
		for (let i = 0; i <= 255; i++) { const v = grayLevel(Math.round(i * r), Math.round(i * g), Math.round(i * b)); assert.ok(v >= last); last = v; }
		for (const e of [0.3, 0.45, 1]) { last = -1; for (let i = 0; i <= 255; i++) { const v = grayLevel(Math.round(i * r), Math.round(i * g), Math.round(i * b), e); assert.ok(v >= last - 1, 'with emphasis too'); last = v; } }
	}
	// Emphasis darkens by saturation: nothing for grays, most for pure colours.
	assert.equal(grayLevel(200, 200, 200, 0.45), 200);
	assert.equal(grayLevel(0, 0, 255, 0.45), Math.round(76 * 0.55));
	assert.equal(grayLevel(238, 243, 250, 0.45), grayLevel(238, 243, 250), 'a faint tint is left exactly as bright as it was');
	// Shading is made of near-grays: with emphasis or without, every one of them comes out the same.
	for (let v = 30; v < 256; v += 5) for (const [dr, dg, db] of [[0, 0, 0], [-3, 0, 4], [2, 1, -6], [-8, -4, 0]]) {
		const r = Math.max(0, v + dr), g = Math.max(0, v + dg), b = Math.min(255, Math.max(0, v + db));
		if ((Math.max(r, g, b) - Math.min(r, g, b)) / Math.max(r, g, b) <= 0.08) assert.equal(grayLevel(r, g, b, 0.45), grayLevel(r, g, b), `(${r}, ${g}, ${b})`);
	}
	// What the default sheet relies on: white text on its selection blue and its highlight yellow.
	const contrast = (a, b) => { const l = v => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return (l(Math.max(a, b)) + 0.05) / (l(Math.min(a, b)) + 0.05); };
	assert.ok(contrast(255, grayLevel(51, 153, 255, 0.45)) > 4.5 && contrast(255, grayLevel(51, 153, 255)) < 3.5, 'the selection needs the emphasis to carry white text');
	assert.ok(contrast(255, grayLevel(255, 229, 90, 0.45)) > contrast(255, grayLevel(255, 229, 90)) * 1.8);
	const c = new Color(48, 140, 230, 128).toGray();
	assert.deepEqual([c.r === c.g && c.g === c.b, c.a], [true, 128]);
	assert.ok(new Color(48, 140, 230).toGray(0.45).r < c.r);
	// Pixels in place: colour goes, alpha stays, the default emphasis is the skin's.
	const pixels = { data: new Uint8ClampedArray([255, 0, 0, 255, 10, 20, 30, 40, 99, 99, 99, 7, 0, 0, 255, 0]) };
	grayscalePixels(pixels, 0);
	assert.deepEqual([...pixels.data], [127, 127, 127, 255, grayLevel(10, 20, 30), grayLevel(10, 20, 30), grayLevel(10, 20, 30), 40, 99, 99, 99, 7, 76, 76, 76, 0]);
	const again = { data: new Uint8ClampedArray([0, 0, 255, 255]) };
	grayscalePixels(again);
	assert.deepEqual([...again.data], [42, 42, 42, 255]);
});

test('bidirectional text: levels, visual order and where carets stand', async () => {
	const { bidiLevels, visualRuns, caretOffsets, caretStops } = await import('../src/render/Bidi.js');
	const levels = s => [...bidiLevels(s)].join('');
	assert.equal(levels('abc, 12.5%'), '0000000000');
	assert.equal(levels('שלום'), '1111');
	assert.equal(levels('abc שלום def'), '000011110000', 'the spaces around stay with the left-to-right text');
	assert.equal(levels('שלום 123 עולם'), '1111122211111', 'a number inside runs left to right, the spaces with the Hebrew');
	assert.equal(levels('مرحبا 12.5%'), '11111122220', 'after Arabic letters the number with its point is one; the per cent sign is not part of it');
	assert.equal(levels('aאַb'), '0110', 'a mark goes with its letter');
	assert.equal(levels('שלום, עולם!'), '11111111110', 'punctuation between takes the direction, at the end it does not');
	assert.equal(levels('x א-ב 3-4'), '001111222', 'a number after right-to-left text carries on from it, one level up');
	assert.deepEqual(visualRuns(bidiLevels('abc שלום def')), [[0, 4, 0], [4, 8, 1], [8, 12, 0]]);
	assert.deepEqual(visualRuns(bidiLevels('שלום 123 עולם')), [[8, 13, 1], [5, 8, 2], [0, 5, 1]], 'the last word is leftmost, the number between');
	// Carets, with every character ten wide and marks nothing.
	const measure = s => [...s].filter(c => !/[\p{M}\u200d]/u.test(c)).length * 10;
	assert.deepEqual([...caretOffsets('abc', measure)], [0, 10, 20, 30]);
	assert.deepEqual([...caretOffsets('שלום', measure)], [40, 30, 20, 10, 0], 'right to left: the first caret is at the right end');
	assert.deepEqual([...caretOffsets('abc שלום def', measure)], [0, 10, 20, 30, 40, 70, 60, 50, 40, 90, 100, 110, 120]);
	assert.deepEqual([...caretOffsets('שלום 123 עולם', measure)], [130, 120, 110, 100, 90, 80, 60, 70, 80, 40, 30, 20, 10, 0]);
	assert.deepEqual([...caretOffsets('aאַב', measure)], [0, 10, 30, 20, 10], 'no caret between a letter and its mark: that index has the place of the letter\'s start');
	assert.deepEqual([...caretStops('éx👍🏽y')], [1, 0, 1, 1, 0, 0, 0, 1, 1]);
	assert.deepEqual([...caretOffsets('', measure)], [0]);
	// Joining letters are measured as they stand in the word: the piece gets a joiner after it.
	const pieces = [];
	caretOffsets('بباب', s => { pieces.push(s); return measure(s); });
	assert.ok(pieces.includes('بـ') && pieces.includes('ببـ') && pieces.includes('ـ'), 'beh before beh and before alef: measured joined, with a tatweel that is taken off again');
	assert.deepEqual([...caretOffsets('بباب', measure)], [40, 30, 20, 10, 0]);
});

test('linear-light sRGB blending: FlatSkin unfocused selection stays opaque with contrast and OpenSlug backdrop helpers work', async () => {
	const { configureSlugCanvas, resolveSRGBFormat, srgbToLinearColor, OpenSlugBackdrop } = await import('openslug');
	assert.equal(resolveSRGBFormat('bgra8unorm'), 'bgra8unorm-srgb');
	assert.equal(resolveSRGBFormat('rgba8unorm'), 'rgba8unorm-srgb');
	const lin = srgbToLinearColor({ r: 0.5, g: 0.5, b: 0.5, a: 1 });
	assert.ok(lin.r > 0.21 && lin.r < 0.22 && lin.a === 1);
	const prevUsage = globalThis.GPUTextureUsage;
	globalThis.GPUTextureUsage = { COPY_SRC: 1, COPY_DST: 2, TEXTURE_BINDING: 4, RENDER_ATTACHMENT: 16 };
	try {
		const calls = [];
		const cfg = configureSlugCanvas({ configure: c => calls.push(c) }, /** @type {any} */ ({}), { format: 'bgra8unorm', alphaMode: 'premultiplied' });
		assert.equal(cfg.format, 'bgra8unorm-srgb');
		assert.deepEqual(cfg.viewFormats, ['bgra8unorm-srgb']);
		assert.equal(cfg.usage, 17, 'requests RENDER_ATTACHMENT | COPY_SRC for backdrop blending');

		const copies = [];
		const mockDev = /** @type {any} */ ({
			createTexture: d => ({ ...d, width: d.size[0], height: d.size[1], createView: vd => ({ vd }), destroy() {} }),
		});
		const bd = new OpenSlugBackdrop(mockDev);
		const enc = /** @type {any} */ ({ copyTextureToTexture: (s, d, sz) => copies.push({ s, d, sz }) });
		const src = /** @type {any} */ ({ width: 400, height: 300, format: 'bgra8unorm' });
		bd.copyRegion(enc, src, 10, 20, 80, 30, 'bgra8unorm-srgb');
		assert.equal(copies.length, 1);
		assert.deepEqual(copies[0].sz, [80, 30]);
		bd.destroy();
	} finally {
		globalThis.GPUTextureUsage = prevUsage;
	}

	// FlatSkin unfocused selection colour is opaque so it never washes out over white under linear-light blending.
	const relLum = c => {
		const ch = v => { const u = v / 255; return u <= 0.04045 ? u / 12.92 : ((u + 0.055) / 1.055) ** 2.4; };
		return 0.2126 * ch(c.r) + 0.7152 * ch(c.g) + 0.0722 * ch(c.b);
	};
	for (const theme of ['light', 'dark', 'studioLight']) {
		const s = new G.FlatSkin(new G.Renderer(), theme);
		assert.equal(s._rowSelDim.a, 255, `${theme} _rowSelDim is opaque`);
		assert.notEqual(s._rowSelDim.rgba, s.palette.accent.rgba, `${theme} _rowSelDim differs from focused accent`);
		const l1 = relLum(s.palette.accentText), l2 = relLum(s._rowSelDim);
		const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
		assert.ok(ratio > 1.9, `${theme} unfocused selection keeps readable contrast (${ratio.toFixed(2)})`);
	}
});
