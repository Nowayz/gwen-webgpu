// Headless fuzzer: drives the whole unit-test application with random input and checks that
// nothing throws, that focus, hover and capture never point at deleted controls, and that the
// canvas settles (no layout, no redraw) once the input stops.
//
//     node tools/fuzz.mjs [seed] [runs] [steps per run] [page name] [--verify-layout]
//
// Each run picks a page of the demo; a problem is reported with its seed, which replays it.
//
// --verify-layout also checks, after every step, that laying out only what was invalidated
// (what the library does) left every control where laying out everything would have put it.
import * as G from '../src/index.js';
import { UnitTest } from '../demo/unittest.js';
const { Key, State, Input, Platform } = G;

function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const args = process.argv.slice(2).filter(a => !a.startsWith('--'));
const verifyLayout = process.argv.includes('--verify-layout');
const seed0 = Number(args[0] ?? 1), runs = Number(args[1] ?? 60), steps = Number(args[2] ?? 300);
const only = args[3];
const problems = new Map();
const seen = { hovered: new Set(), focused: new Set(), prints: 0, pages: new Set() };
const note = (kind, detail) => { const k = `${kind}: ${detail}`; problems.set(k, (problems.get(k) ?? 0) + 1); };

for (let run = 0; run < runs; run++) {
	const seed = seed0 + run, rand = rng(seed), ri = n => Math.floor(rand() * n);
	let now = 100;
	Platform.now = () => now;
	Platform.clipboard = 'clip';
	State.hoveredControl = State.keyboardFocus = State.mouseFocus = null;
	Input.reset();
	G.Anim.running.clear();
	G.DragAndDrop.currentPackage = null; G.DragAndDrop.sourceControl = null; G.DragAndDrop.hoveredControl = null;
	const canvas = new G.Canvas(new G.SimpleSkin(new G.Renderer()));
	canvas.setSize(1000, 700);
	let app;
	try { app = new UnitTest(canvas, { setSkin: s => canvas.setSkin(s, true), onPrint: () => seen.prints++ }); } catch (e) { note('build', e.stack.split('\n').slice(0, 3).join(' | ')); continue; }
	const names = Object.keys(app.pages).filter(n => !only || n === only);
	const page = names[ri(names.length)];
	const log = [];
	seen.pages.add(page);
	const frame = (dt = 0.016) => { now += dt; canvas.doThink(); if (canvas.needsRedraw) canvas.renderCanvas(); };
	const guard = (label, fn) => { log.push(label); try { fn(); } catch (e) { note(`throw[${page}]`, `${e.message} @ ${(e.stack.split('\n')[1] ?? '').trim()} after ${log.slice(-4).join(' > ')} (seed ${seed})`); } };
	guard('select', () => { app.select(page); for (let i = 0; i < 6; i++) frame(); });
	const keys = [Key.Tab, Key.Return, Key.Space, Key.Left, Key.Right, Key.Up, Key.Down, Key.Home, Key.End, Key.Delete, Key.Backspace, Key.Escape, Key.PageUp, Key.PageDown, Key.F10];
	let down = [false, false];
	for (let s = 0; s < steps; s++) {
		const r = rand();
		// Mostly stay inside the page area so that the page under test gets the input.
		const px = () => (rand() < 0.85 ? 155 + ri(840) : ri(1000)), py = () => (rand() < 0.85 ? 5 + ri(480) : ri(700));
		if (r < 0.30) guard('move', () => canvas.inputMouseMoved(px(), py(), 0, 0));
		else if (r < 0.50) { const b = rand() < 0.85 ? 0 : 1; guard(`click${b}`, () => { canvas.inputMouseMoved(px(), py()); canvas.inputMouseButton(b, true); now += 0.02; canvas.inputMouseButton(b, false); }); }
		else if (r < 0.56) guard('dbl', () => { canvas.inputMouseMoved(px(), py()); for (let i = 0; i < 2; i++) { canvas.inputMouseButton(0, true); canvas.inputMouseButton(0, false); now += 0.05; } });
		else if (r < 0.66) guard('drag', () => { canvas.inputMouseMoved(px(), py()); canvas.inputMouseButton(0, true); for (let i = 0; i < 4; i++) { now += 0.016; canvas.inputMouseMoved(px(), py()); if (rand() < 0.3) frame(); } canvas.inputMouseButton(0, false); });
		else if (r < 0.72) guard('wheel', () => canvas.inputMouseWheel((ri(7) - 3) * 120, rand() < 0.2 ? (ri(5) - 2) * 120 : 0));
		else if (r < 0.86) { const k = keys[ri(keys.length)], mods = [rand() < 0.15 ? Key.Shift : 0, rand() < 0.1 ? Key.Control : 0].filter(Boolean); guard(`key${k}${mods.length ? '+' + mods : ''}`, () => { for (const m of mods) canvas.inputKey(m, true); canvas.inputKey(k, true); now += 0.01; canvas.inputKey(k, false); for (const m of mods) canvas.inputKey(m, false); }); }
		else if (r < 0.94) { const chars = 'aZ9 .-+*/()e#,;é😀'; const ch = [...chars][ri([...chars].length)]; guard(`char${ch}`, () => canvas.inputCharacter(ch)); }
		else if (r < 0.96) guard('accel', () => { canvas.inputKey(Key.Control, true); canvas.inputCharacter('ACVXZY'[ri(6)]); canvas.inputKey(Key.Control, false); });
		else if (r < 0.975) guard('touch', () => { canvas.inputMouseMoved(px(), py()); canvas.inputMouseButton(0, true, 'touch'); for (let i = 0; i < 5; i++) { now += 0.016; canvas.inputMouseMoved(px(), py()); frame(); } if (rand() < 0.3) { now += 0.6; frame(); } canvas.inputMouseButton(0, false, 'touch'); canvas.inputMouseMoved(-1, -1); });
		else if (r < 0.985) guard('resize', () => canvas.setSize(300 + ri(900), 200 + ri(600)));
		else if (r < 0.992) guard('scale', () => { canvas.scale = [1, 1.25, 1.5, 2][ri(4)]; });
		else guard('wait', () => { now += 0.7; });
		guard('frame', () => frame());
		if (rand() < 0.1) guard('frames', () => { for (let i = 0; i < 4; i++) frame(); });
		if (rand() < 0.2) await new Promise(r => setImmediate(r));
		if (verifyLayout && !canvas._layoutWanted) guard('verify', () => {
			const before = new Map();
			const bounds = c => `${c.x},${c.y} ${c.width}×${c.height}`;
			const visit = (c, f) => { if (c.hidden) return; f(c); for (const k of c.children) visit(k, f); };
			visit(canvas, c => before.set(c, bounds(c)));
			State.fullLayout = true;
			canvas._layoutWanted = true;
			try { canvas.doLayout(); } finally { State.fullLayout = false; }
			let reported = 0;
			visit(canvas, c => {
				const was = before.get(c);
				if (was !== undefined && was !== bounds(c) && reported++ < 2) {
					const path = [];
					for (let p = c; p && path.length < 4; p = p.parent) path.unshift(p.typeName);
					note(`layout-differs[${page}]`, `${path.join(' > ')}: ${was} should be ${bounds(c)}, after ${log.slice(-3).join(' > ')} (seed ${seed})`);
				}
			});
		});
		// Invariants.
		if (State.hoveredControl) seen.hovered.add(State.hoveredControl.typeName);
		if (State.keyboardFocus) seen.focused.add(State.keyboardFocus.typeName);
		const f = State.keyboardFocus;
		if (f?.disposed) note(`focus-disposed[${page}]`, `${f.typeName} after ${log.slice(-3).join(' > ')} (seed ${seed})`);
		if (State.mouseFocus?.disposed) note(`capture-disposed[${page}]`, `${State.mouseFocus.typeName} (seed ${seed})`);
		if (State.hoveredControl?.disposed) note(`hover-disposed[${page}]`, `${State.hoveredControl.typeName} (seed ${seed})`);
	}
	// Settle and check that layout converges and the canvas goes idle.
	guard('settle', () => {
		canvas.inputMouseMoved(-1, -1);
		for (let i = 0; i < 30; i++) frame(0.2);
		let busy = 0, passes = 0;
		G.Anim.running.clear();
		for (let i = 0; i < 5; i++) { frame(); passes += canvas.layoutPasses; if (canvas.needsRedraw) busy++; }
		if (passes) note(`layout-not-settling[${page}]`, `${passes} passes in 5 idle frames (seed ${seed})`);
		if (busy) note(`not-idle[${page}]`, `${busy} of 5 idle frames redrawn (seed ${seed})`);
		canvas.walk(c => { if (![c.x, c.y, c.width, c.height].every(Number.isFinite)) note(`nan-bounds[${page}]`, c.typeName); });
	});
	await new Promise(r => setImmediate(r));
	app.print = () => {};
	canvas.dispose();
	await new Promise(r => setImmediate(r));
}
const sorted = [...problems].sort((a, b) => b[1] - a[1]);
for (const [k, n] of sorted.slice(0, 60)) console.log(`${String(n).padStart(4)}× ${k}`);
console.log(`${sorted.length} distinct problems in ${runs} runs of ${steps} steps (${seen.pages.size} pages; ${seen.hovered.size} kinds of control hovered, ${seen.focused.size} focused)`);
process.exit(sorted.length ? 1 : 0);
