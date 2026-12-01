// Headless benchmarks of the controls against the null renderer: what layout, binding, sorting and
// the like cost in JavaScript, with nothing drawn.
//
// Run: node tools/bench/headless.mjs                 prints a table, writes tools/out/bench-headless.json
//      node tools/bench/headless.mjs --src=PATH      measures another checkout's src/index.js
//      node tools/bench/headless.mjs --out=FILE --only=grid,tree
// Compare two result files with tools/bench/compare.mjs.
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const arg = name => process.argv.find(a => a.startsWith(`--${name}=`))?.split('=').slice(1).join('=');
const src = resolve(arg('src') ?? resolve(here, '../../src/index.js'));
const out = resolve(arg('out') ?? resolve(here, '../out/bench-headless.json'));
const only = arg('only')?.split(',');
const G = await import(pathToFileURL(src).href);
const { Pos, Key } = G;

const results = {};
const record = (name, value, unit = 'ms') => {
	results[name] = { value: +value.toPrecision(4), unit };
	console.log(`  ${name.padEnd(62)} ${String(+value.toPrecision(3)).padStart(9)} ${unit}`);
};
const canvases = [];
const makeCanvas = (w = 1000, h = 800) => {
	const canvas = new G.Canvas(new G.FlatSkin(new G.Renderer(), 'dark'));
	canvas.setSize(w, h);
	canvases.push(canvas);
	return canvas;
};
const frame = canvas => { canvas.doThink(); if (canvas.needsRedraw) canvas.renderCanvas(); };
const settle = canvas => { for (let i = 0; i < 6; i++) frame(canvas); };
const time = f => { const t = performance.now(); f(); return performance.now() - t; };
/** Median of n runs. */
const median = (n, f) => { const ts = []; for (let i = 0; i < n; i++) ts.push(time(() => f(i))); ts.sort((a, b) => a - b); return ts[n >> 1]; };
const heapMB = () => { globalThis.gc?.(); return process.memoryUsage().heapUsed / 1048576; };
const count = c => { let n = 1; for (const k of c.children) n += count(k); return n; };
const section = (name, f) => {
	if (only && !only.includes(name)) return;
	console.log(name);
	f();
	// Nothing of one section is left running in the next (animations are global: a panel that polls would tax every later frame).
	for (const canvas of canvases.splice(0)) canvas.dispose();
	G.Anim.think?.();
};

section('list', () => {
	for (const n of [1e6, 1e8, 1e10]) {
		const canvas = makeCanvas(), list = new G.VirtualList(canvas);
		list.setBounds(0, 0, 400, 600);
		list.onCreateRow = l => new G.Label(l);
		list.onBindRow = (row, i) => { row.text = 'row ' + i; };
		list.rowCount = n; settle(canvas);
		canvas.inputMouseMoved(200, 300, 0, 0);
		record(`list ${n.toExponential(0)} rows: scroll frame`, median(200, () => { canvas.inputMouseWheel(-120); frame(canvas); }));
		list.scrollToBottom(); settle(canvas);
		const last = list.visibleRange[1];
		record(`list ${n.toExponential(0)} rows: last row reachable`, last === n - 1 ? 1 : 0, 'yes=1');
	}
});

section('grid', () => {
	const N = 1e6, types = ['Texture', 'Mesh', 'Material', 'Shader', 'Audio'];
	const row = i => ({ name: `asset_${(i * 2654435761 % 4294967296).toString(36)}.${types[i % 5].toLowerCase()}`, type: types[i % 5], size: (i * 7919) % 5000000 });
	const rows = Array.from({ length: N }, (_, i) => row(i));
	const canvas = makeCanvas(), grid = new G.DataGrid(canvas);
	grid.setBounds(0, 0, 700, 600);
	grid.columns = [{ title: 'Name', key: 'name' }, { title: 'Type', key: 'type', width: 90 }, { title: 'Size', key: 'size', width: 90, align: 'right', format: v => (v / 1024).toFixed(1) + ' KB' }];
	if ('filterBudget' in grid) grid.filterBudget = Infinity;      // measure the whole filter, not one slice of it
	const h0 = heapMB();
	record('grid 1M rows: set rows + first layout', time(() => { grid.rows = rows; settle(canvas); }));
	record('grid 1M rows: memory the grid adds', heapMB() - h0, 'MB');
	canvas.inputMouseMoved(300, 300, 0, 0);
	record('grid 1M rows: scroll frame', median(200, () => { canvas.inputMouseWheel(-120); frame(canvas); }));
	record('grid 1M rows: append a row, unsorted', median(5, i => { grid.addRow(row(N + i)); settle(canvas); }));
	record('grid 1M rows: sort by a number column', time(() => { grid.sortBy('size'); settle(canvas); }));
	record('grid 1M rows: append a row while sorted', median(5, i => { grid.addRow(row(N + 10 + i)); settle(canvas); }));
	record('grid 1M rows: flip the sort direction', time(() => { grid.sortBy('size', -1); settle(canvas); }));
	record('grid 1M rows: sort by a text column', time(() => { grid.sortBy('name'); settle(canvas); }));
	record('grid 1M rows: type-ahead key with no match', time(() => { grid.focus(); canvas.inputCharacter('~'); settle(canvas); }));
	grid.sortBy('name', 0); settle(canvas);
	record('grid 1M rows: text filter, first keystroke', time(() => { grid.filter = 's'; settle(canvas); }));
	record('grid 1M rows: text filter, next keystroke (narrowing)', time(() => { grid.filter = 'sh'; settle(canvas); }));
	record('grid 1M rows: text filter "shader"', time(() => { grid.filter = 'shader'; settle(canvas); }));
	record('grid 1M rows: rows shown by "shader"', grid.rowCount, 'rows');
	grid.filter = null; settle(canvas);
	if ('filtering' in grid) {
		// the same filter the way a user gets it: a slice per frame
		grid.filterBudget = 6;
		let worst = 0, frames = 0;
		const total = time(() => { grid.filter = 'sh'; do { worst = Math.max(worst, time(() => frame(canvas))); frames++; } while (grid.filtering && frames < 100000); });
		record('grid 1M rows: text filter in slices, longest frame', worst);
		record('grid 1M rows: text filter in slices, until done', total);
		grid.filterBudget = Infinity;
		grid.filter = null; settle(canvas);
	}

	// a model instead of row objects
	if (typeof grid.setModel === 'function') {
		const c2 = makeCanvas(), g2 = new G.DataGrid(c2);
		g2.setBounds(0, 0, 700, 600);
		g2.columns = [{ title: 'Index', get: i => i }, { title: 'Square', get: i => i * i }];
		const h1 = heapMB();
		record('grid model 100M rows: set + first layout', time(() => { g2.setModel({ count: 1e8 }); settle(c2); }));
		record('grid model 100M rows: memory', heapMB() - h1, 'MB');
		c2.inputMouseMoved(300, 300, 0, 0);
		record('grid model 100M rows: scroll frame', median(200, () => { c2.inputMouseWheel(-120); frame(c2); }));
	}
});

section('tree', () => {
	const groups = 1000, per = 1000, G0 = Array.from({ length: groups }, (_, i) => i);
	const kids = G0.map(g => Array.from({ length: per }, (_, i) => groups + g * per + i));
	const model = { children: n => (n === -1 ? G0 : n < groups ? kids[n] : null), hasChildren: n => n < groups, text: n => (n < groups ? `group ${n}` : `item ${n}`) };
	const canvas = makeCanvas(), tree = new G.TreeView(canvas);
	tree.setBounds(0, 0, 400, 600);
	tree.setModel(-1, model); settle(canvas);
	const h0 = heapMB();
	record('tree 1M nodes: expand all', time(() => { tree.expandAll(); settle(canvas); }));
	record('tree 1M nodes: memory of the flat list', heapMB() - h0, 'MB');
	canvas.inputMouseMoved(200, 300, 0, 0);
	record('tree 1M nodes: scroll frame', median(200, () => { canvas.inputMouseWheel(-120); frame(canvas); }));
	record('tree 1M nodes: collapse one group', median(5, i => { tree.collapse(5 + i); settle(canvas); }));
	record('tree 1M nodes: expand one group', median(5, i => { tree.expand(5 + i); settle(canvas); }));
});

section('console', () => {
	const canvas = makeCanvas(), log = new G.Console(canvas);
	log.setBounds(0, 0, 700, 400);
	log.maxEntries = 2e6; settle(canvas);
	const N = 1e6;
	record('console: log 1M lines, per line', time(() => { for (let i = 0; i < N; i++) log.log(`line ${i}: probe ${i % 97} updated in ${(i % 13) + 1} ms`, i % 50 === 0 ? 'warn' : 'info'); }) / N * 1000, 'µs');
	settle(canvas);
	record('console 1M lines: text filter', time(() => { log.filterText = 'probe 42'; settle(canvas); }));
});

section('core', () => {
	for (const n of [1000, 10000]) {
		const canvas = makeCanvas(2000, 2000), scroll = new G.ScrollControl(canvas);
		scroll.dock = Pos.Fill;
		const labels = [];
		for (let i = 0; i < n; i++) { const l = new G.Label(scroll); l.text = 'label ' + i; l.setBounds((i % 20) * 90, Math.floor(i / 20) * 18, 86, 16); labels.push(l); }
		settle(canvas);
		record(`${n} labels in a scroll area: one text changes`, median(50, i => { labels[i].text = 'changed ' + i; frame(canvas); }));
		record(`${n} labels in a scroll area: one repaint`, median(50, i => { labels[i].redraw(); frame(canvas); }));
		record(`${n} labels in a scroll area: mouse move`, median(50, i => { canvas.inputMouseMoved(100 + i * 7, 100 + i * 5, 0, 0); frame(canvas); }));
		canvas.inputMouseMoved(300, 300, 0, 0);
		record(`${n} labels in a scroll area: scroll frame`, median(50, () => { canvas.inputMouseWheel(-120); frame(canvas); }));
	}
	{
		const canvas = makeCanvas(), menu = new G.Menu(canvas);
		record('menu: add 4,000 items', time(() => { for (let i = 0; i < 4000; i++) menu.addItem('item ' + i); }));
	}
	{
		const canvas = makeCanvas(), tree = new G.TreeControl(canvas);
		tree.setBounds(0, 0, 400, 600);
		record('tree control (a control per node): build 10,000 nodes', time(() => { for (let g = 0; g < 100; g++) { const n = tree.addNode('group ' + g); for (let i = 0; i < 100; i++) n.addNode('item ' + i); } settle(canvas); }));
		for (const n of tree.childNodes) n.open();
		settle(canvas);
		canvas.inputMouseMoved(200, 300, 0, 0);
		record('tree control, 10,000 nodes open: scroll frame', median(40, () => { canvas.inputMouseWheel(-120); frame(canvas); }));
	}
	{
		const canvas = makeCanvas(), params = {}, n = 2000;
		for (let i = 0; i < n; i++) params['value' + i] = i / n;
		const panel = new G.TweakPanel(canvas, { title: 'Many' });
		panel.maxHeight = 600;
		for (let i = 0; i < n; i++) panel.add(params, 'value' + i, 0, 1).listen();
		settle(canvas);
		record('tweak panel, 2,000 listening sliders: idle frame', median(60, () => frame(canvas)));
		record('tweak panel, 2,000 listening sliders: a value changes', median(60, i => { params['value' + (i % n)] = Math.random(); frame(canvas); }));
		canvas.inputMouseMoved(100, 300, 0, 0);
		record('tweak panel, 2,000 listening sliders: scroll frame', median(60, () => { canvas.inputMouseWheel(-120); frame(canvas); }));
	}
	{
		const canvas = makeCanvas(), host = new G.Base(canvas), N = 50000;
		host.hidden = true;
		const h0 = heapMB(), keep = [];
		for (let i = 0; i < N; i++) keep.push(new G.Base(host));
		record('memory per plain control', (heapMB() - h0) * 1048576 / N, 'bytes');
		const h1 = heapMB();
		for (let i = 0; i < N / 5; i++) keep.push(new G.Button(host));
		record('memory per button', (heapMB() - h1) * 1048576 / (N / 5), 'bytes');
	}
});

section('text', () => {
	for (const lines of [10000, 100000, 1000000]) {
		const text = Array.from({ length: lines }, (_, i) => `line ${i}: the quick brown fox jumps over the lazy dog`).join('\n');
		if (lines <= 10000) {
			const canvas = makeCanvas(), box = new G.TextBoxMultiline(canvas);
			box.setBounds(0, 0, 600, 400);
			box.setText(text); settle(canvas); box.focus();
			record(`multi-line text box, ${lines} lines: a keystroke`, median(5, () => { canvas.inputCharacter('x'); frame(canvas); }));
		}
		if (G.CodeEditor) {
			const canvas = makeCanvas(), editor = new G.CodeEditor(canvas);
			editor.setBounds(0, 0, 600, 400);
			record(`code editor, ${lines} lines: load`, time(() => { editor.text = text; settle(canvas); }));
			editor.focus();
			editor.setCaret?.(lines >> 1, 4);
			record(`code editor, ${lines} lines: a keystroke`, median(20, () => { canvas.inputCharacter('x'); frame(canvas); }));
			record(`code editor, ${lines} lines: Enter (a line inserted)`, median(20, () => { canvas.inputKey(Key.Return, true); canvas.inputKey(Key.Return, false); frame(canvas); }));
			canvas.inputMouseMoved(300, 200, 0, 0);
			record(`code editor, ${lines} lines: scroll frame`, median(100, () => { canvas.inputMouseWheel(-120); frame(canvas); }));
		}
	}
});

section('new', () => {
	if (G.VariableList) {
		const canvas = makeCanvas(), list = new G.VariableList(canvas);
		list.setBounds(0, 0, 400, 600);
		list.onCreateRow = l => new G.Base(l);
		list.onMeasureRow = i => 16 + (i * 7919 % 5) * 12;
		list.rowCount = 1e6; settle(canvas);
		canvas.inputMouseMoved(200, 300, 0, 0);
		record('variable-height list 1M rows: scroll frame', median(200, () => { canvas.inputMouseWheel(-120); frame(canvas); }));
		record('variable-height list 1M rows: jump to the middle', median(20, i => { list.scrollToIndex(400000 + i * 9973); settle(canvas); }));
	}
	if (G.Timeline) {
		const canvas = makeCanvas(1600, 900), tl = new G.Timeline(canvas);
		tl.setBounds(0, 0, 1600, 600);
		const N = 2e6, start = new Float64Array(N), end = new Float64Array(N), depth = new Uint8Array(N);
		// a call tree: frames of 16 ms, each split three levels deep
		let k = 0;
		for (let f = 0; k < N; f++) {
			const t0 = f * 16;
			start[k] = t0; end[k] = t0 + 15; depth[k++] = 0;
			for (let a = 0; a < 5 && k < N; a++) {
				const s = t0 + a * 3; start[k] = s; end[k] = s + 2.8; depth[k++] = 1;
				for (let b = 0; b < 4 && k < N; b++) { const s2 = s + b * 0.7; start[k] = s2; end[k] = s2 + 0.6; depth[k++] = 2; }
			}
		}
		record('timeline: add 2M spans', time(() => { tl.addTrack('CPU', { start, end, depth, name: i => 'span ' + (i % 50) }); settle(canvas); }));
		record('timeline 2M spans: draw, zoomed out', median(30, () => { tl.redraw(); frame(canvas); }));
		tl.zoomTo?.(1000, 1200);
		record('timeline 2M spans: draw, zoomed in', median(30, () => { tl.redraw(); frame(canvas); }));
		canvas.inputMouseMoved(800, 200, 0, 0);
		record('timeline 2M spans: zoom step (wheel)', median(30, i => { canvas.inputMouseWheel(i % 2 ? 120 : -120); frame(canvas); }));
	}
	if (G.DropDown) {
		const canvas = makeCanvas(), box = new G.DropDown(canvas);
		box.setBounds(10, 10, 200, 22);
		record('drop-down: set 1M items', time(() => { box.setItems(1e6, i => 'choice ' + i); settle(canvas); }));
		record('drop-down 1M items: open', time(() => { box.open(); settle(canvas); }));
		record('drop-down 1M items: type a filter character', time(() => { canvas.inputCharacter('7'); settle(canvas); }));
	}
	if (G.BufferView) {
		const canvas = makeCanvas(), view = new G.BufferView(canvas);
		view.setBounds(0, 0, 700, 600);
		const data = new Uint8Array(256 * 1048576);
		record('buffer view: show 256 MB', time(() => { view.data = data; settle(canvas); }));
		canvas.inputMouseMoved(300, 300, 0, 0);
		record('buffer view 256 MB: scroll frame', median(200, () => { canvas.inputMouseWheel(-120); frame(canvas); }));
	}
	if (G.TreeGrid) {
		const canvas = makeCanvas(), grid = new G.TreeGrid(canvas);
		grid.setBounds(0, 0, 700, 600);
		const groups = 1000, per = 1000, G0 = Array.from({ length: groups }, (_, i) => i);
		const kids = G0.map(g => Array.from({ length: per }, (_, i) => groups + g * per + i));
		grid.columns = [{ title: 'Name', get: n => (n < groups ? `group ${n}` : `item ${n}`) }, { title: 'Value', get: n => n * 3, width: 100, align: 'right' }];
		grid.setModel(-1, { children: n => (n === -1 ? G0 : n < groups ? kids[n] : null), hasChildren: n => n < groups });
		record('tree grid 1M nodes: expand all', time(() => { grid.expandAll(); settle(canvas); }));
		canvas.inputMouseMoved(200, 300, 0, 0);
		record('tree grid 1M nodes: scroll frame', median(200, () => { canvas.inputMouseWheel(-120); frame(canvas); }));
	}
});

mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify({ src, date: new Date().toISOString(), node: process.version, results }, null, '\t'));
console.log(`\nwrote ${out}`);
