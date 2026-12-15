import { Pos } from '../core/types.js';
import { Event } from '../core/Event.js';
import { Base } from './Base.js';
import { Button } from './Button.js';
import { Popup } from './Popup.js';
import { SearchBox } from './SearchBox.js';
import { DataGrid } from './DataGrid.js';

/**
 * How well `query` matches `text` as an abbreviation of it: every character of the query must
 * occur in the text, in order ("gcm" matches "git commit --amend"). Returns a score, higher for
 * better matches, or -Infinity when it does not match. Case is ignored.
 *
 * Characters score more at the start of a word (after a space or sign, or a capital after a
 * small letter) and when they follow the previous match directly, the more the longer the run;
 * a gap costs unless it ends at the start of a word, so that initials count as much as a run.
 * The best placement is found, not the first: a table of the best score ending at each
 * position of the text is carried from one query character to the next, which is query
 * length × text length steps.
 */
export function fuzzyScore(query, text) {
	const m = query.length, n = text.length;
	if (!m) return 0;
	if (m > n) return -Infinity;
	const q = query.toLowerCase(), t = text.toLowerCase();
	// Not a subsequence at all: the common case, and cheap to tell.
	for (let i = 0, j = 0; i < m; i++, j++) {
		j = t.indexOf(q[i], j);
		if (j < 0) return -Infinity;
	}
	const START = 9, WORD = 8, HUMP = 6, NEXT = 6, GAP = 2;
	if (n > scratch.length / 5) scratch = new Float64Array(n * 5);
	// What a match at each position of the text is worth by where it is.
	const worth = scratch.subarray(0, n);
	for (let j = 0; j < n; j++) {
		const c = text.charCodeAt(j), p = j ? text.charCodeAt(j - 1) : 32;
		const upper = c >= 65 && c <= 90, pLower = p >= 97 && p <= 122, pAlnum = pLower || (p >= 65 && p <= 90) || (p >= 48 && p <= 57) || p > 127;
		worth[j] = 1 + (j === 0 ? START : !pAlnum ? WORD : upper && pLower ? HUMP : 0);
	}
	// best[j]: the best score with the query so far matched and its last character at j;
	// run[j]: how many characters in a row that match ends with.
	let best = scratch.subarray(n, 2 * n), next = scratch.subarray(2 * n, 3 * n), run = scratch.subarray(3 * n, 4 * n), nextRun = scratch.subarray(4 * n, 5 * n);
	const first = q.charCodeAt(0);
	for (let j = 0; j < n; j++) {
		best[j] = t.charCodeAt(j) === first ? worth[j] - Math.min(j, 3) : -Infinity;
		run[j] = 1;
	}
	for (let i = 1; i < m; i++) {
		const c = q.charCodeAt(i);
		// The best of everything up to two back (a gap), and the one right before (no gap).
		let far = -Infinity;
		for (let j = 0; j < n; j++) {
			if (j >= 2 && best[j - 2] > far) far = best[j - 2];
			if (t.charCodeAt(j) !== c || j < i) { next[j] = -Infinity; continue; }
			const near = j ? best[j - 1] + NEXT + Math.min(run[j - 1], 3) : -Infinity;
			const apart = far - (worth[j] > 1 ? 0 : GAP);
			next[j] = worth[j] + Math.max(near, apart);
			nextRun[j] = near >= apart ? run[j - 1] + 1 : 1;
		}
		let swap = best; best = next; next = swap;
		swap = run; run = nextRun; nextRun = swap;
	}
	let score = -Infinity;
	for (let j = m - 1; j < n; j++) if (best[j] > score) score = best[j];
	// Of two texts matched as well, the shorter is the closer.
	return score - n * 0.01;
}
let scratch = new Float64Array(5 * 256);

/** The text box of a picker: it keeps the keyboard, and passes the keys that move through the list on to it. */
class FilterBox extends SearchBox {
	constructor(picker) {
		super(picker);
		this._picker = picker;
		this.placeholder = 'Type to filter';
	}
	_textChanged() {
		super._textChanged();
		this._picker?._typed(this.text);
	}
	onKeyUp(down) { return this._picker.list.onKeyUp(down); }
	onKeyDown(down) { return this._picker.list.onKeyDown(down); }
	onKeyPageUp(down) { return this._picker.list.onKeyPageUp(down); }
	onKeyPageDown(down) { return this._picker.list.onKeyPageDown(down); }
	onKeyReturn(down) {
		if (down) this._picker._chooseCursor();
		return true;
	}
	onKeyEscape(down) {
		if (down) this.canvas?.closeMenus();
		return true;
	}
	onKeyTab(_down) { return true; }
}

/** The list of a picker: a grid without a header where a click chooses, and the first row is the one Return takes. */
class PickList extends DataGrid {
	constructor(picker) {
		super(picker);
		this._picker = picker;
		this.headerVisible = false;
		this.tabable = false;
	}
	// The selection is drawn as in a list that has the keyboard: the text box next to it has it on its behalf.
	get containsFocus() { return true; }
	_clickRow(i, fromKeyboard = false) {
		super._clickRow(i, fromKeyboard);
		if (!fromKeyboard) this._picker._chooseCursor();
	}
	layout(skin) {
		super.layout(skin);
		// The height of a row is known now.
		this._picker._fit();
	}
	/** Forgets which row was chosen: the first of the next rows will be. */
	restart() {
		this._selection.clear();
		this._cursor = this._anchor = -1;
		this._cursorRow = this._anchorRow = undefined;
		// With the rows about to change, the first of the new ones; else the first of these.
		if (!this._viewDirty) this._viewChanged();
		for (const row of this._body.visibleRows) row.redraw();
	}
	_viewChanged() {
		// What Return would take: the row the user moved to if it still shows, else the first.
		if (this._cursor < 0 && this._count && !this._selection.size) {
			const row = this._rowAt(0);
			this._selection.clear();
			this._selection.add(row);
			this._cursor = this._anchor = 0;
			this._cursorRow = this._anchorRow = row;
		}
		this._picker?._fit();
	}
}

/**
 * @internal A popup with a text box over a list: what a DropDown opens and what a
 * CommandPalette is. The list is a DataGrid, so it is virtualised, filters in slices and
 * takes a model as a grid does.
 */
export class PickerPopup extends Popup {
	constructor(canvas, name) {
		super(canvas, name);
		this.set({ padding: [4, 4, 4, 4] });
		/** Most rows shown before the list scrolls. */
		this.maxRows = 12;
		this.box = new FilterBox(this);
		this.box.set({ dock: Pos.Top, margin: [0, 0, 0, 4] });
		this.box.height = 22;
		this.list = new PickList(this);
		this.list.dock = Pos.Fill;
		/** Fired with { row } when a row is clicked or Return is pressed on it. */
		this.onChoose = new Event();
		this._placed = null;
	}

	/** @internal The text in the box changed. */
	_typed(_text) {}

	_chooseCursor() {
		const list = this.list, row = list._cursor >= 0 ? list._rowAt(list._cursor) : null;
		if (row != null) this.onChoose.call(this, { row });
	}

	/** Shows the popup with an empty box, at `anchor` (a control, or [x, y] on the canvas). */
	showAt(anchor, width) {
		this._placed = { anchor, width };
		this.box.text = '';
		this.list.restart();
		this._fit();
		if (Array.isArray(anchor)) super.open(anchor[0], anchor[1]); else super.open(anchor);
		this.box.focus();
		this.list.scrollToTop();
	}

	/** As tall as its rows, up to maxRows of them. */
	_fit() {
		if (!this._placed) return;
		const list = this.list, rows = Math.max(1, Math.min(this.maxRows, list._count));
		const pad = this.padding, height = pad.top + pad.bottom + this.box.height + 4 + rows * list.rowHeight + 2;
		if (this._w === this._placed.width && this._h === height) return;
		this.setSize(this._placed.width, height);
		// A popup that opened above its anchor stays against it.
		const anchor = this._placed.anchor;
		if (!this.hidden && !Array.isArray(anchor) && anchor && this._y < anchor.localPosToCanvas(0, 0).y) {
			this.setPos(this._x, Math.max(0, anchor.localPosToCanvas(0, 0).y - height));
		}
	}

	close() {
		const was = !this._hidden;
		super.close();
		if (was) this._placed = null;
	}
}

class DropArrow extends Base {
	constructor(owner) {
		super(owner);
		this._owner = owner;
		this.mouseInputEnabled = false;
		this.setSize(15, 15);
	}
	render(skin) {
		const c = this._owner;
		skin.drawComboDownArrow(this, c.isHovered, c.isArmed, c.isOpen, c.disabled);
	}
}

/**
 * A drop-down for long lists: it opens a list that is virtualised and has a box to type in,
 * which narrows the list to the items containing what was typed. A ComboBox builds a menu
 * item per option, which suits a dozen; this suits a dozen or ten million (every font on the
 * system, every asset of a project, every country).
 *
 *     const pick = new DropDown(parent);
 *     pick.items = ['Albania', 'Algeria', …];
 *     // or, without making the items:
 *     pick.setItems(assets.count, i => assets.name(i));
 *     pick.onSelection.add((_c, { index, text }) => …);
 *
 * Keyboard: Up and Down change the selection, Space or Return open the list, and typing
 * opens it with what was typed. In the list, arrows and Page keys move, Return chooses,
 * Escape closes.
 */
export class DropDown extends Button {
	constructor(parent, name) {
		super(parent, name);
		this._count = 0;
		this._getText = _i => '';
		this._items = null;
		this._selected = -1;
		/** Shown while nothing is selected. */
		this.placeholder = '';
		/** Most rows the open list shows before it scrolls. */
		this.maxVisibleRows = 12;
		/** Fired with { index, text } when the user chooses an item. */
		this.onSelection = new Event();
		this._popup = null;
		this._arrow = new DropArrow(this);
		this.setSize(140, 22);
		this.alignment = Pos.Left | Pos.CenterV;
		this.set({ textPadding: [6, 0, 20, 0] });
		this.ellipsis = true;
		this.tabable = true;
		this.keyboardInputEnabled = true;
		this.text = '';
	}

	/** The items, when they were given as an array. */
	get items() { return this._items; }
	set items(list) {
		const arr = (this._items = list ?? []);
		this.#set(arr.length, i => {
			const v = arr[i];
			return typeof v === 'string' ? v : String(v?.text ?? v ?? '');
		});
	}

	/** Shows `count` items whose texts `getText(index)` gives: nothing is made per item. */
	setItems(count, getText) {
		this._items = null;
		this.#set(count, getText);
	}

	#set(count, getText) {
		this._count = Math.max(0, Math.floor(count));
		this._getText = getText;
		if (this._selected >= this._count) this._selected = -1;
		this._popup?.list.setModel({ count: this._count, value: getText });
		this.#show();
	}

	get count() { return this._count; }
	get selectedIndex() { return this._selected; }
	set selectedIndex(i) {
		i = i >= 0 && i < this._count ? Math.floor(i) : -1;
		if (i === this._selected) return;
		this._selected = i;
		this.#show();
	}
	get selectedText() { return this._selected >= 0 ? this._getText(this._selected) : ''; }
	/** The selected item, when the items were given as an array. */
	get selectedItem() { return this._items && this._selected >= 0 ? this._items[this._selected] : null; }

	#show() {
		this.text = this._selected >= 0 ? this._getText(this._selected) : this.placeholder;
		this.redraw();
	}

	#choose(index, close = true) {
		if (close) this.close();
		if (index === this._selected || index < 0 || index >= this._count) return;
		this._selected = index;
		this.#show();
		this.onSelection.call(this, { index, text: this.selectedText });
	}

	get isOpen() { return !!this._popup?.isOpen; }
	get isMenuComponent() { return this.isOpen || super.isMenuComponent; }

	/** Opens the list, with `typed` in its box. */
	open(typed = '') {
		const canvas = this.canvas;
		if (!canvas || this.disabled) return;
		if (!this._popup) {
			const popup = (this._popup = new PickerPopup(canvas));
			popup.list.columns = [{}];
			popup.list.setModel({ count: this._count, value: this._getText });
			popup._typed = text => { popup.list.filter = text; popup.list.restart(); };
			popup.onChoose.add((_p, { row }) => this.#choose(row));
			popup.onClose.add(() => { this.redraw(); if (popup.box.hasFocus || popup.containsFocus) this.focus(); });
		}
		const popup = this._popup;
		popup.maxRows = this.maxVisibleRows;
		popup.showAt(this, Math.max(this._w, 160));
		if (typed) {
			popup.box.text = typed;
			popup.box.moveCaretToEnd();
		} else if (this._selected >= 0) {
			// The current choice is where the list starts.
			const list = popup.list;
			list.select(this._selected);
			list._body.scrollToIndex(this._selected);
		}
		this.redraw();
	}

	close() {
		if (this.isOpen) this.canvas?.closeMenus();
	}

	press() {
		const wasOpen = this.isOpen;
		this.canvas?.closeMenus();
		if (!wasOpen) this.open();
	}

	onKeyUp(down) {
		if (down) this.#choose(Math.max(0, this._selected - 1), false);
		return true;
	}
	onKeyDown(down) {
		if (down) this.#choose(Math.min(this._count - 1, this._selected + 1), false);
		return true;
	}
	onKeyHome(down) {
		if (down) this.#choose(0, false);
		return true;
	}
	onKeyEnd(down) {
		if (down) this.#choose(this._count - 1, false);
		return true;
	}
	onChar(char) {
		if (char === ' ') return true;
		this.open(char);
		return true;
	}

	render(skin) {
		if (this.shouldDrawBackground) skin.drawComboBox(this, this.isArmed, this.isOpen);
	}
	renderFocus(_skin) {}

	layout(skin) {
		this._arrow.position(Pos.Right | Pos.CenterV, 4, 0);
		super.layout(skin);
	}

	dispose() {
		this._popup?.dispose();
		this._popup = null;
		super.dispose();
	}
}

/**
 * @typedef {object} Command
 * @property {string} title what the palette shows and matches against, e.g. "View: Toggle Wireframe"
 * @property {string} [shortcut] shown at the right, e.g. "Ctrl+Shift+W"
 * @property {() => void} [run] called when the command is chosen
 * @property {boolean} [enabled] false leaves the command out
 */

/**
 * A command palette: a box in the middle of the canvas that finds a command by a few of its
 * letters ("tw" for "View: Toggle Wireframe") and runs it on Return.
 *
 *     const palette = new CommandPalette(canvas);
 *     palette.commands = [{ title: 'File: Save', shortcut: 'Ctrl+S', run: save }, …];
 *     canvas.addAccelerator('CTRL+SHIFT+P', () => palette.open());
 *
 * With nothing typed, the commands run last come first. Matching is fuzzyScore().
 */
export class CommandPalette extends PickerPopup {
	constructor(canvas, name) {
		super(canvas, name);
		/** @type {Command[]} */
		this._commands = [];
		/** Commands run, the latest first. */
		this._recent = [];
		/** Width of the palette, at most (it is narrower on a narrow canvas). */
		this.maxWidth = 520;
		/** Fired with { command } after a command ran. */
		this.onRun = new Event();
		this.box.placeholder = 'Type a command';
		this.list.columns = [{ key: 'title' }, { key: 'shortcut', width: 110, align: 'right', format: v => v ?? '' }];
		this.onChoose.add((_p, { row }) => this.run(row));
	}

	get commands() { return this._commands; }
	set commands(list) {
		this._commands = list ?? [];
		this._recent = this._recent.filter(c => this._commands.includes(c));
		if (this.isOpen) this._typed(this.box.text);
	}

	/** Adds one command and returns it. */
	add(title, run, shortcut) {
		const command = { title, run, shortcut };
		this._commands.push(command);
		return command;
	}

	/** The commands that match `query`, the best first. */
	match(query) {
		const usable = this._commands.filter(c => c.enabled !== false);
		query = query.trim();
		if (!query) {
			const recent = this._recent.filter(c => usable.includes(c)), seen = new Set(recent);
			return [...recent, ...usable.filter(c => !seen.has(c))];
		}
		const scored = [];
		for (let i = 0; i < usable.length; i++) {
			const score = fuzzyScore(query, usable[i].title);
			if (score > -Infinity) scored.push({ command: usable[i], score, i });
		}
		scored.sort((a, b) => b.score - a.score || a.i - b.i);
		return scored.map(s => s.command);
	}

	_typed(text) {
		const list = this.list;
		list.rows = this.match(text);
		list.restart();
		list.scrollToTop();
	}

	/** Opens the palette near the top of the canvas. */
	open() {
		const canvas = this.canvas, width = Math.min(this.maxWidth, canvas.width - 20);
		this.list.rows = this.match('');
		this.showAt([Math.round((canvas.width - width) / 2), Math.round(canvas.height * 0.12)], width);
	}

	/** Closes the palette and runs `command`. */
	run(command) {
		this.close();
		if (!command) return;
		this._recent = [command, ...this._recent.filter(c => c !== command)].slice(0, 50);
		command.run?.();
		this.onRun.call(this, { command });
	}
}
