import { Pos } from '../core/types.js';
import { Event } from '../core/Event.js';
import { Platform } from '../core/State.js';
import { Input } from '../input/Input.js';
import { Base } from './Base.js';
import { Button } from './Button.js';
import { LayoutFlow } from './Misc.js';
import { SearchBox } from './SearchBox.js';
import { VirtualList } from './VirtualList.js';

const LEVELS = ['error', 'warn', 'info', 'debug'];
const LEVEL_BIT = { error: 1, warn: 2, info: 4, debug: 8 };
const LEVEL_TITLES = { error: 'Errors', warn: 'Warnings', info: 'Info', debug: 'Debug' };
/** Height of the controls in the tool bar. */
const BAR_HEIGHT = 21;
/** As wide as its caption needs. */
const fitButton = b => {
	b.sizeToContents();
	b.setSize(b.width + 12, BAR_HEIGHT);
};

/** Level filter toggle button: dims its text when toggled off so active filters stand out in every skin. */
class ConsoleLevelButton extends Button {
	updateColours() {
		if (!this.disabled && !this._toggleState && !this.isArmed && !this.isHovered) {
			this.textColor = this.skin.colors.textDim;
		} else {
			super.updateColours();
		}
	}
}

class ConsoleRow extends Base {
	constructor(list) {
		super(list);
		this._console = list._console;
		this.entry = null;
		this.index = -1;
		this.mouseInputEnabled = true;
	}

	get selected() { return !!this.entry && this._console.isSelected(this.entry); }
	get parentHasFocus() { return this._console._list.hasFocus; }

	render(skin) {
		const entry = this.entry;
		if (!entry) return;
		const c = this._console, r = skin.renderer, k = skin.colors, font = c.font ?? skin.defaultFont;
		const selected = this.selected, h = this._h;
		skin.drawListBoxLine(this, selected, (this.index & 1) === 0);
		const levelColor = k.console[entry.level] ?? k.console.info;
		// A coloured mark at the start of warnings and errors.
		if (entry.level === 'warn' || entry.level === 'error') {
			r.setDrawColor(levelColor);
			r.drawFilledRect(0, 1, 3, h - 2);
		}
		const lineHeight = r.measureText(font, 'Mg').y, y = Math.round((h - lineHeight) / 2);
		let x = 6;
		if (c.showTimestamps) {
			r.setDrawColor(selected ? k.selectionText : k.textDim);
			const stamp = formatTime(entry.time);
			r.renderText(font, x, y, stamp);
			x += r.measureText(font, stamp).x + 8;
		}
		let right = this._w - 4;
		if (entry.count > 1) {
			// Repeats are counted in a badge instead of filling the log.
			const label = String(entry.count), bw = Math.max(lineHeight, r.measureText(font, label).x + 8);
			right -= bw;
			r.drawRoundedRect(right, Math.round((h - lineHeight) / 2), bw, lineHeight, lineHeight / 2, levelColor.withAlpha(60));
			r.setDrawColor(selected ? k.selectionText : k.label.default);
			r.renderText(font, right + Math.round((bw - r.measureText(font, label).x) / 2), y, label);
			right -= 4;
		}
		r.setDrawColor(selected ? k.selectionText : levelColor);
		r.pushClip();
		r.clipTo(x, 0, Math.max(0, right - x), h);
		r.renderText(font, x, y, entry.line);
		r.popClip();
	}

	onMouseClickLeft(_x, _y, down) {
		if (down && this.entry) this._console._click(this.index);
	}
	onMouseDoubleClickLeft() {
		if (this.entry) this._console.onEntryActivated.call(this._console, { entry: this.entry });
	}
}

class ConsoleList extends VirtualList {
	constructor(owner) {
		super(owner);
		this._console = owner;
		this.keyboardInputEnabled = true;
		this.tabable = true;
		this.frame = 1;
		this.setScroll(true, true);
		// The newest lines stay in view until the user scrolls away from them.
		this.followEnd = true;
	}
	createRow() { return new ConsoleRow(this); }
	bindRow(row, index) {
		row.index = index;
		row.entry = this._console._view[index] ?? null;
	}
	render(skin) { skin.drawListBox(this); }

	layout(skin) {
		const c = this._console, font = c.font ?? skin.defaultFont;
		this.rowHeight = Math.ceil(skin.renderer.measureText(font, 'Mg').y) + 4;
		super.layout(skin);
	}

	onKeyUp(down) { return down ? this._console._move(-1) : true; }
	onKeyDown(down) { return down ? this._console._move(1) : true; }
	onKeyPageUp(down) { return down ? this._console._move(-this.pageRows) : true; }
	onKeyPageDown(down) { return down ? this._console._move(this.pageRows) : true; }
	onKeyHome(down) { return down ? this._console._move(-Infinity) : true; }
	onKeyEnd(down) { return down ? this._console._move(Infinity) : true; }
	handleAccelerator(accel) {
		if (this.hasFocus) {
			if (accel === 'CTRL+C') return this._console.copySelection(), true;
			if (accel === 'CTRL+A') return this._console.selectAll(), true;
		}
		return super.handleAccelerator(accel);
	}
}

const pad = (n, w = 2) => String(n).padStart(w, '0');
function formatTime(t) {
	const d = new Date(t);
	return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`;
}

/**
 * A log view: messages with levels (error, warn, info, debug), a search box,
 * level toggles with counts, collapsing of repeated messages, selection and
 * copying, and room for many thousands of lines (older ones are dropped past
 * `maxEntries`). The view follows new messages unless scrolled away.
 *
 *     const log = new Console(parent);
 *     log.info('Loaded scene'); log.warn('Missing texture', 'warn');
 *     const unhook = log.hookConsole(); // mirror the browser console
 */
export class Console extends Base {
	constructor(parent, name) {
		super(parent, name);
		/** Oldest messages are dropped beyond this many. */
		this.maxEntries = 10000;
		/** Merge a message with the previous one when they are the same. */
		this.collapseRepeats = true;
		this.showTimestamps = false;
		this.font = null;
		/** @type {{ text: string, line: string, level: string, time: number, count: number, seq: number }[]} */
		this._entries = [];
		this._view = [];
		this._seq = 0;
		this._levels = new Set(LEVELS);
		this._levelMask = 15;
		this._filterText = '';
		this._filterLower = '';
		this._filterRegex = null;
		this._selection = new Set();
		this._cursor = -1;
		this._anchor = -1;
		this._counts = { error: 0, warn: 0, info: 0, debug: 0 };
		this._shownCounts = { error: 0, warn: 0, info: 0, debug: 0 };
		this.onEntryActivated = new Event();
		this.onEntryAdded = new Event();

		// The filter box and the level buttons share a row while there is room, and wrap
		// onto a second one in a narrow console instead of sliding out of it.
		const bar = (this._toolbar = new LayoutFlow(this));
		bar.dock = Pos.Top;
		bar.gap = bar.rowGap = 3;
		bar.padding = [0, 0, 0, 3];
		const search = (this._search = new SearchBox(bar));
		search.height = BAR_HEIGHT;
		search.flowStretch = true;
		search.flowBasis = 110;
		search.placeholder = 'Filter';
		search.onSearch.add((_s, { query }) => { this.filterText = query; });
		this._levelButtons = {};
		for (const level of LEVELS) {
			const b = (this._levelButtons[level] = new ConsoleLevelButton(bar));
			b.isToggle = true;
			b.toggleState = true;
			b.text = LEVEL_TITLES[level];
			fitButton(b);
			b.onToggle.add(() => this.setLevelVisible(level, b.toggleState));
		}
		const clear = new Button(bar);
		clear.text = 'Clear';
		clear.setSize(50, BAR_HEIGHT);
		clear.onPress.add(() => this.clear());

		this._list = new ConsoleList(this);
		this._list.dock = Pos.Fill;
	}

	get searchBox() { return this._search; }
	get entries() { return this._entries; }
	/** The entries passing the filter. */
	get visibleEntries() { return this._view; }

	// ------------------------------------------------------------------------------------------
	// logging

	/** Adds a message; `level` is 'error', 'warn', 'info' (default) or 'debug'. */
	log(text, level = 'info') {
		if (level !== 'info' && level !== 'warn' && level !== 'error' && level !== 'debug') level = 'info';
		if (typeof text !== 'string') text = String(text ?? '');
		const entries = this._entries;
		const last = entries.length ? entries[entries.length - 1] : undefined;
		this._counts[level]++;
		if (this.collapseRepeats && last && last.text === text && last.level === level) {
			last.count++;
			last.time = Date.now();
			this._list.refreshRow(this._view.length - 1);
			this._list.redraw();
			this.#afterAdd(last, true);
			return last;
		}
		const line = text.indexOf('\n') >= 0 || text.indexOf('\r') >= 0 ? text.replace(/\r?\n/g, ' ⏎ ') : text;
		const entry = { text, line, level, time: Date.now(), count: 1, seq: this._seq++ };
		entries.push(entry);
		const passed = (this._levelMask === 15 && !this._filterText) || this.#passes(entry);
		if (passed) {
			this._view.push(entry);
			this._list.setRowCount(this._view.length, true);
		}
		if (entries.length > this.maxEntries + Math.max(16, this.maxEntries >> 4)) this.#trim();
		this.#afterAdd(entry, passed);
		return entry;
	}
	info(text) { return this.log(text, 'info'); }
	warn(text) { return this.log(text, 'warn'); }
	error(text) { return this.log(text, 'error'); }
	debug(text) { return this.log(text, 'debug'); }

	#afterAdd(entry, listChanged) {
		if (listChanged && !this._list._needsLayout) this._list.invalidate();
		this.#updateCounts();
		if (this.onEntryAdded.hasListeners) this.onEntryAdded.call(this, { entry });
	}

	/** Drops the oldest entries, in batches, once there are too many. */
	#trim() {
		const max = this.maxEntries, entries = this._entries;
		if (entries.length <= max + Math.max(16, max >> 4)) return;
		const drop = entries.length - max, firstKept = entries[drop].seq;
		const counts = this._counts, sel = this._selection;
		for (let i = 0; i < drop; i++) {
			const e = entries[i];
			counts[e.level] -= e.count;
			if (sel.size) sel.delete(e);
		}
		entries.splice(0, drop);
		const view = this._view;
		let gone = -1;
		for (let i = 0; i < view.length; i++) {
			if (view[i].seq >= firstKept) { gone = i; break; }
		}
		const removed = gone < 0 ? view.length : gone;
		if (removed) {
			view.splice(0, removed);
			this._cursor = Math.max(-1, this._cursor - removed);
			this._anchor = Math.max(-1, this._anchor - removed);
			this._list.rowCount = view.length;
			this._list.refresh();
		}
	}

	clear() {
		this._entries = [];
		this._view = [];
		this._selection.clear();
		this._cursor = this._anchor = -1;
		for (const level of LEVELS) this._counts[level] = 0;
		this._list.rowCount = 0;
		this._list.refresh();
		this.#updateCounts();
	}

	/** Copies log calls of a console object (the browser's by default) into this view; returns a function that undoes it. */
	hookConsole(target = globalThis.console) {
		const saved = {};
		const levels = { log: 'info', info: 'info', warn: 'warn', error: 'error', debug: 'debug' };
		for (const [method, level] of Object.entries(levels)) {
			const original = (saved[method] = target[method]);
			target[method] = (...args) => {
				original?.apply(target, args);
				this.log(args.map(a => (typeof a === 'string' ? a : safeString(a))).join(' '), level);
			};
		}
		return () => Object.assign(target, saved);
	}

	#updateCounts() {
		const c = this._counts, s = this._shownCounts;
		const e = c.error > 999 ? 1000 : c.error;
		const w = c.warn > 999 ? 1000 : c.warn;
		const i = c.info > 999 ? 1000 : c.info;
		const d = c.debug > 999 ? 1000 : c.debug;
		if (e === s.error && w === s.warn && i === s.info && d === s.debug) return;
		const btns = this._levelButtons;
		if (e !== s.error) { s.error = e; btns.error.text = e ? (e > 999 ? 'Errors 999+' : `Errors ${e}`) : 'Errors'; fitButton(btns.error); }
		if (w !== s.warn) { s.warn = w; btns.warn.text = w ? (w > 999 ? 'Warnings 999+' : `Warnings ${w}`) : 'Warnings'; fitButton(btns.warn); }
		if (i !== s.info) { s.info = i; btns.info.text = i ? (i > 999 ? 'Info 999+' : `Info ${i}`) : 'Info'; fitButton(btns.info); }
		if (d !== s.debug) { s.debug = d; btns.debug.text = d ? (d > 999 ? 'Debug 999+' : `Debug ${d}`) : 'Debug'; fitButton(btns.debug); }
	}

	// ------------------------------------------------------------------------------------------
	// filtering

	get filterText() { return this._filterText; }
	set filterText(t) {
		t = String(t ?? '').trim();
		if (t === this._filterText) return;
		this._filterText = t;
		this._filterLower = t.toLowerCase();
		this._filterRegex = t && /^[\x20-\x7e]*$/.test(t) ? new RegExp(t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') : null;
		this.#rebuild();
	}

	isLevelVisible(level) { return this._levels.has(level); }
	setLevelVisible(level, visible) {
		if (visible === this._levels.has(level)) return;
		const bit = LEVEL_BIT[level] ?? 0;
		if (visible) { this._levels.add(level); this._levelMask |= bit; }
		else { this._levels.delete(level); this._levelMask &= ~bit; }
		const b = this._levelButtons[level];
		if (b && b.toggleState !== visible) b.toggleState = visible;
		this.#rebuild();
	}

	#passes(e) {
		if (!(this._levelMask & (LEVEL_BIT[e.level] ?? 0))) return false;
		if (!this._filterText) return true;
		return this._filterRegex ? this._filterRegex.test(e.text) : e.text.toLowerCase().includes(this._filterLower);
	}

	#rebuild() {
		const cursor = this._view[this._cursor];
		const entries = this._entries, n = entries.length, mask = this._levelMask;
		const re = this._filterRegex, lower = this._filterLower, hasFilter = this._filterText.length > 0;
		let out;
		if (mask === 15 && !hasFilter) {
			out = entries.slice();
		} else {
			out = [];
			if (mask === 15) {
				if (re) {
					for (let i = 0; i < n; i++) { const e = entries[i]; if (re.test(e.text)) out.push(e); }
				} else {
					for (let i = 0; i < n; i++) { const e = entries[i]; if (e.text.toLowerCase().includes(lower)) out.push(e); }
				}
			} else if (!hasFilter) {
				for (let i = 0; i < n; i++) { const e = entries[i]; if (mask & (LEVEL_BIT[e.level] ?? 0)) out.push(e); }
			} else if (re) {
				for (let i = 0; i < n; i++) { const e = entries[i]; if ((mask & (LEVEL_BIT[e.level] ?? 0)) && re.test(e.text)) out.push(e); }
			} else {
				for (let i = 0; i < n; i++) { const e = entries[i]; if ((mask & (LEVEL_BIT[e.level] ?? 0)) && e.text.toLowerCase().includes(lower)) out.push(e); }
			}
		}
		this._view = out;
		this._cursor = this._anchor = cursor ? out.indexOf(cursor) : -1;
		this._list.rowCount = out.length;
		this._list.refresh();
	}

	// ------------------------------------------------------------------------------------------
	// selection

	isSelected(entry) { return this._selection.has(entry); }
	get selectedEntries() { return this._view.filter(e => this._selection.has(e)); }

	_click(index, fromKeyboard = false) {
		const view = this._view, entry = view[index];
		if (!entry) return;
		if (Input.isShiftDown && this._anchor >= 0) {
			this._selection.clear();
			const [a, b] = this._anchor < index ? [this._anchor, index] : [index, this._anchor];
			for (let k = a; k <= b; k++) this._selection.add(view[k]);
		} else if (Input.isControlDown && !fromKeyboard) {
			if (this._selection.has(entry)) this._selection.delete(entry); else this._selection.add(entry);
			this._anchor = index;
		} else {
			this._selection.clear();
			this._selection.add(entry);
			this._anchor = index;
		}
		this._cursor = index;
		this._list.scrollToIndex(index);
		for (const row of this._list.visibleRows) row.redraw();
	}

	_move(by) {
		const n = this._view.length;
		if (!n) return true;
		const to = this._cursor < 0 ? (by < 0 ? n - 1 : 0) : this._cursor + by;
		this._click(Math.max(0, Math.min(n - 1, to)), true);
		return true;
	}

	selectAll() {
		for (const e of this._view) this._selection.add(e);
		for (const row of this._list.visibleRows) row.redraw();
	}

	/** Copies the selected messages (all shown ones if none are selected) to the clipboard. */
	copySelection() {
		const entries = this._selection.size ? this.selectedEntries : this._view;
		Platform.setClipboardText(entries.map(e => (e.count > 1 ? `${e.text} (×${e.count})` : e.text)).join('\n'));
	}
}

function safeString(v) {
	if (v instanceof Error) return v.stack || String(v);
	try {
		return JSON.stringify(v);
	} catch {
		return String(v);
	}
}
