import { Pos } from '../core/types.js';
import { DockBase } from '../controls/Tab.js';
import { WindowControl } from '../controls/Window.js';

const SIDES = { left: Pos.Left, right: Pos.Right, top: Pos.Top, bottom: Pos.Bottom };

/** How a tab is recognised between sessions: its page's name, else its caption. */
const tabKey = button => button.page?.name || button.text;

/** A window's key: its name, else its title. */
const windowKey = win => win.name || win.title;

function collectTabs(dock, out = new Map()) {
	const tabs = dock.tabControl;
	if (tabs) for (const b of tabs.tabStrip.buttons) out.set(tabKey(b), b);
	for (const child of dock._docks.values()) collectTabs(child, out);
	return out;
}

function saveDock(dock) {
	const state = {};
	const tabs = dock.tabControl;
	if (tabs) {
		const buttons = tabs.tabStrip.buttons;
		state.tabs = buttons.map(tabKey);
		state.active = Math.max(0, buttons.indexOf(tabs.currentButton));
		state.size = dock.dock === Pos.Left || dock.dock === Pos.Right ? dock.width : dock.height;
	}
	state.hidden = dock.hidden;
	const children = {};
	for (const [name, pos] of Object.entries(SIDES)) {
		const child = dock._docks.get(pos);
		if (child) children[name] = saveDock(child);
	}
	if (Object.keys(children).length) state.children = children;
	return state;
}

function restoreDock(dock, state, tabs) {
	if (state.tabs && dock.tabControl) {
		const control = dock.tabControl;
		for (const key of state.tabs) {
			const button = tabs.get(key);
			if (button && button.tabControl !== control) control.addPage(button);
		}
		// Order as saved.
		state.tabs.forEach(key => tabs.get(key)?.bringToFront());
		const active = tabs.get(state.tabs[state.active]);
		if (active) control.onTabPressed(active);
		if (state.size > 0) {
			if (dock.dock === Pos.Left || dock.dock === Pos.Right) dock.width = state.size; else dock.height = state.size;
		}
		control.invalidate();
	}
	for (const [name, child] of Object.entries(state.children ?? {})) restoreDock(dock.getChildDock(SIDES[name]), child, tabs);
	dock.hidden = !!state.hidden && dock.isEmpty;
}

function windowsOf(canvas) {
	const out = [];
	canvas.walk(c => {
		if (c instanceof WindowControl) out.push(c);
	});
	return out;
}

/**
 * Saves and restores an arrangement: which tab sits in which dock, dock
 * sizes, the active tabs, and the position, size and visibility of windows.
 * The state is plain JSON, ready for localStorage.
 *
 *     localStorage.layout = JSON.stringify(Layout.save(canvas, dockBase));
 *     Layout.restore(canvas, JSON.parse(localStorage.layout), dockBase);
 *
 * Tabs are matched by their page's name (else the caption) and windows by
 * name (else title), so give them stable names.
 */
export const Layout = {
	/** @param {DockBase} [dock] the root dock, if the GUI uses docking */
	save(canvas, dock = null) {
		const windows = {};
		for (const win of windowsOf(canvas)) {
			const key = windowKey(win);
			if (key) windows[key] = { x: win.x, y: win.y, w: win.width, h: win.height, hidden: win.hidden };
		}
		return { version: 1, dock: dock ? saveDock(dock) : null, windows };
	},

	restore(canvas, state, dock = null) {
		if (!state || state.version !== 1) return false;
		if (dock instanceof DockBase && state.dock) restoreDock(dock, state.dock, collectTabs(dock));
		const byKey = new Map(windowsOf(canvas).map(w => [windowKey(w), w]));
		for (const [key, s] of Object.entries(state.windows ?? {})) {
			const win = byKey.get(key);
			if (!win) continue;
			// Keep windows reachable when the canvas got smaller.
			const x = Math.max(0, Math.min(s.x, canvas.width - 40)), y = Math.max(0, Math.min(s.y, canvas.height - 24));
			win.setBounds(x, y, s.w, s.h);
			win.hidden = !!s.hidden;
		}
		canvas.invalidate();
		canvas.redrawAll();
		return true;
	},
};
