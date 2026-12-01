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
const LEVEL_TITLES = { error: 'Errors', warn: 'Warnings', info: 'Info', debug: 'Debug' };
/** Height of the controls in the tool bar. */
const BAR_HEIGHT = 21;
/** As wide as its caption needs. */
const fitButton = b => {
	b.sizeToContents();
	b.setSize(b.width + 12, BAR_HEIGHT);
};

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
			r.renderText(font, right + (bw - r.measureText(font, label).x) / 2, y, label);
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
		// Keep showing the newest lines while the user has not scrolled away from them.
		if (c._follow) {
			this.scrollY = this.scrollRange[1];
			super.layout(skin);
		}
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
		this._filterText = '';
		this._selection = new Set();
		this._cursor = -1;
		this._anchor = -1;
		this._follow = true;
		this._counts = { error: 0, warn: 0, info: 0, debug: 0 };
		this._countsShown = '';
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
			const b = (this._levelButtons[level] = new Button(bar));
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
		if (!LEVELS.includes(level)) level = 'info';
		text = String(text ?? '');
		// Follow new messages only while the newest ones are in view.
		const list = this._list;
		this._follow = list.scrollY >= list.scrollRange[1] - 1;
		const last = this._entries.at(-1);
		this._counts[level]++;
		if (this.collapseRepeats && last && last.text === text && last.level === level) {
			last.count++;
			last.time = Date.now();
			this._list.refreshRow(this._view.length - 1);
			this._list.redraw();
			this.#afterAdd(last);
			return last;
		}
		const entry = { text, line: text.replace(/\r?\n/g, ' ⏎ '), level, time: Date.now(), count: 1, seq: this._seq++ };
		this._entries.push(entry);
		if (this.#passes(entry)) {
			this._view.push(entry);
			this._list.rowCount = this._view.length;
		}
		this.#trim();
		this.#afterAdd(entry);
		return entry;
	}
	info(text) { return this.log(text, 'info'); }
	warn(text) { return this.log(text, 'warn'); }
	error(text) { return this.log(text, 'error'); }
	debug(text) { return this.log(text, 'debug'); }

	#afterAdd(entry) {
		this._list.invalidate();
		this.#updateCounts();
		this.onEntryAdded.call(this, { entry });
	}

	/** Drops the oldest entries, in batches, once there are too many. */
	#trim() {
		const max = this.maxEntries, entries = this._entries;
		if (entries.length <= max + Math.max(16, max >> 4)) return;
		const drop = entries.length - max, firstKept = entries[drop].seq;
		for (const e of entries.slice(0, drop)) {
			this._counts[e.level] -= e.count;
			this._selection.delete(e);
		}
		entries.splice(0, drop);
		const gone = this._view.findIndex(e => e.seq >= firstKept);
		const removed = gone < 0 ? this._view.length : gone;
		if (removed) {
			this._view.splice(0, removed);
			this._cursor = Math.max(-1, this._cursor - removed);
			this._anchor = Math.max(-1, this._anchor - removed);
			this._list.rowCount = this._view.length;
			this._list.refresh();
		}
	}

	clear() {
		this._entries = [];
		this._view = [];
		this._selection.clear();
		this._cursor = this._anchor = -1;
		for (const level of LEVELS) this._counts[level] = 0;
		this._follow = true;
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
		const key = LEVELS.map(l => this._counts[l]).join(',');
		if (key === this._countsShown) return;
		this._countsShown = key;
		for (const level of LEVELS) {
			const b = this._levelButtons[level], n = this._counts[level];
			const text = n ? `${LEVEL_TITLES[level]} ${n > 999 ? '999+' : n}` : LEVEL_TITLES[level];
			if (b.text !== text) {
				b.text = text;
				fitButton(b);
			}
		}
	}

	// ------------------------------------------------------------------------------------------
	// filtering

	get filterText() { return this._filterText; }
	set filterText(t) {
		t = String(t ?? '').trim();
		if (t === this._filterText) return;
		this._filterText = t;
		this.#rebuild();
	}

	isLevelVisible(level) { return this._levels.has(level); }
	setLevelVisible(level, visible) {
		if (visible === this._levels.has(level)) return;
		if (visible) this._levels.add(level); else this._levels.delete(level);
		const b = this._levelButtons[level];
		if (b && b.toggleState !== visible) b.toggleState = visible;
		this.#rebuild();
	}

	#passes(e) {
		if (!this._levels.has(e.level)) return false;
		return !this._filterText || e.text.toLowerCase().includes(this._filterText.toLowerCase());
	}

	#rebuild() {
		const cursor = this._view[this._cursor];
		this._view = this._entries.filter(e => this.#passes(e));
		this._cursor = this._anchor = cursor ? this._view.indexOf(cursor) : -1;
		this._list.rowCount = this._view.length;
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
