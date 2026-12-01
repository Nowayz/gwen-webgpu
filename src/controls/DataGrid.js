import { CursorType, Pos, clamp } from '../core/types.js';
import { Event } from '../core/Event.js';
import { State } from '../core/State.js';
import { Anim, AnimCallback } from '../core/Anim.js';
import { Input } from '../input/Input.js';
import { Base } from './Base.js';
import { Label } from './Label.js';
import { VirtualList } from './VirtualList.js';
import { fitText } from './Text.js';

const RESIZE_ZONE = 4;
const CELL_PADDING = 4;
/** Rows looked at by one type-ahead key before it gives up. */
const TYPE_AHEAD_ROWS = 20000;

/**
 * @typedef {object} ColumnSpec
 * @property {string} [title] header text
 * @property {string|number} [key] property (or array index) of a row holding the value
 * @property {(row: any) => any} [get] computes the value from a row (wins over `key`)
 * @property {(value: any, row: any) => string} [format] turns the value into cell text
 * @property {number} [width] in pixels; 0 shares the space the fixed columns leave
 * @property {number} [minWidth]
 * @property {'left'|'center'|'right'} [align]
 * @property {boolean} [sortable] default true
 * @property {boolean} [resizable] default true
 * @property {(a: any, b: any) => number} [compare] orders two values (default: numbers first, then text in
 *   natural order, ignoring case and accents)
 */

/** A column of a DataGrid. */
export class GridColumn {
	/** @param {ColumnSpec} spec */
	constructor(spec = {}) {
		this.title = spec.title ?? '';
		this.key = spec.key;
		this.get = spec.get ?? null;
		this.format = spec.format ?? null;
		this.width = spec.width ?? 0;
		this.minWidth = spec.minWidth ?? 24;
		this.align = spec.align ?? 'left';
		this.sortable = spec.sortable ?? true;
		this.resizable = spec.resizable ?? true;
		this.compare = spec.compare ?? null;
		/** The grid's model's `value`, when it has one: asked before `key`. */
		this.source = null;
		/** Resolved position and width, in content pixels. */
		this.x = 0;
		this.w = 0;
	}

	/** The value of this column for `row` (`index` is the column's position). */
	value(row, index) {
		if (this.get) return this.get(row);
		if (this.source) return this.source(row, this, index);
		if (row == null) return '';
		if (typeof row.getText === 'function') return row.getText(index);
		if (this.key !== undefined) return row[this.key];
		return Array.isArray(row) ? row[index] : index === 0 ? row : '';
	}

	text(row, index) {
		const v = this.value(row, index);
		if (this.format) return String(this.format(v, row) ?? '');
		return v == null ? '' : String(v);
	}
}

const NON_ASCII = /[^\x00-\x7f]/, DIGIT = /\d/;
/**
 * A run of digits as it goes into a sort key: its length first, then the digits without
 * leading zeros, so that a longer number comes after a shorter one whatever its digits.
 * The length is written in digits too (1 to 8, then 90 to 98, and 99 for anything longer,
 * which then orders by its digits alone), so that a number still compares to a letter or
 * a sign at the same place as its first digit would. Half the size of padding every run
 * to a fixed width, and quicker to make.
 */
const markDigits = d => {
	let i = 0;
	while (i < d.length - 1 && d.charCodeAt(i) === 48) i++;
	const n = d.length - i, t = i ? d.slice(i) : d;
	return (n < 9 ? String.fromCharCode(48 + n) : '9' + String.fromCharCode(48 + Math.min(n - 9, 9))) + t;
};

/**
 * A key that orders like the default comparison but compares with plain
 * `<`: numbers stay numbers, text is folded (case, accents) and its digit runs
 * marked with their length, so "file 9" sorts before "file 10". Sorting on precomputed keys is
 * several times faster than calling a collator for every comparison. Plain
 * ASCII, which is most data, skips the Unicode work.
 */
export function sortKey(v) {
	if (typeof v === 'number') return v;
	if (v == null) return '';
	let s = typeof v === 'string' ? v : String(v);
	if (NON_ASCII.test(s)) s = s.normalize('NFD').replace(/\p{M}/gu, '');
	s = s.toLowerCase();
	return DIGIT.test(s) ? s.replace(/\d+/g, markDigits) : s;
}

export function keyCompare(a, b) {
	if (typeof a === 'number') return typeof b === 'number' ? a - b : -1;
	if (typeof b === 'number') return 1;
	return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Sorts `perm` (positions 0..n-1 in rising order) by the strings in `keys`, rows with the
 * same key staying in order: a three-way radix quicksort, which looks at one character of
 * each string at a time and never at a character twice, where a comparison sort starts
 * every one of its twenty million comparisons from the first character again. Measured on
 * a million keys it takes between a third and four fifths of the time of sort() with a
 * comparison (docs/design.md has the table).
 */
function sortStrings(perm, keys) {
	const a = perm, stack = [0, a.length, 0];
	while (stack.length) {
		let d = stack.pop();
		const hi = stack.pop(), lo = stack.pop(), m = hi - lo;
		if (m < 2) continue;
		if (m < 16) {
			// Few enough to put in place one by one.
			for (let i = lo + 1; i < hi; i++) {
				const v = a[i], key = keys[v];
				let j = i - 1;
				for (; j >= lo; j--) {
					const w = a[j], other = keys[w];
					if (other < key || (other === key && w < v)) break;
					a[j + 1] = w;
				}
				a[j + 1] = v;
			}
			continue;
		}
		// Split by the character at `d` around the middle one of three: below, the same, above.
		const s0 = keys[a[lo]], s1 = keys[a[lo + (m >> 1)]], s2 = keys[a[hi - 1]];
		const c0 = d < s0.length ? s0.charCodeAt(d) : -1, c1 = d < s1.length ? s1.charCodeAt(d) : -1, c2 = d < s2.length ? s2.charCodeAt(d) : -1;
		const pivot = c0 < c1 ? (c1 < c2 ? c1 : c0 < c2 ? c2 : c0) : (c0 < c2 ? c0 : c1 < c2 ? c2 : c1);
		let lt = lo, gt = hi - 1;
		for (let i = lo; i <= gt; ) {
			const s = keys[a[i]], c = d < s.length ? s.charCodeAt(d) : -1;
			if (c < pivot) { const t = a[lt]; a[lt++] = a[i]; a[i++] = t; }
			else if (c > pivot) { const t = a[i]; a[i] = a[gt]; a[gt--] = t; }
			else i++;
		}
		if (pivot < 0) {
			// These have all ended, so they are equal: back into the order they came in.
			a.subarray(lt, gt + 1).sort();
		} else if (lt === lo && gt === hi - 1) {
			// All of them share this character, and likely more (paths in one folder): find how
			// much with startsWith, which compares at machine speed, and step over it at once.
			const s = keys[a[lo]];
			let end = s.length;
			for (let i = lo + 1; i < hi && end > d + 1; i++) {
				const t = keys[a[i]];
				if (t.startsWith(end === s.length && d === 0 ? s : s.slice(d, end), d)) continue;
				let e = d + 1;
				while (e < end && e < t.length && s.charCodeAt(e) === t.charCodeAt(e)) e++;
				end = e;
			}
			stack.push(lo, hi, end);
			continue;
		} else {
			stack.push(lt, gt + 1, d + 1);
		}
		stack.push(lo, lt, d, gt + 1, hi, d);
	}
	return perm;
}

/**
 * Sorts `perm` (positions 0..n-1 in rising order) by the numbers in `keys`, stably: a
 * radix sort over the bits of the doubles, which is linear and some ten times faster
 * here than a comparison sort calling back into JavaScript twenty million times.
 * NaN sorts last, as in the comparison it replaces.
 */
function radixSortNumbers(perm, keys, descending) {
	const n = perm.length;
	if (n < 2) return perm;
	// Each double as two words whose unsigned order is the numeric order.
	const copy = new Float64Array(n);
	for (let i = 0; i < n; i++) { const v = keys[i]; copy[i] = v !== v ? Infinity : v + 0; }
	const words = new Uint32Array(copy.buffer), flip = descending ? 0xffffffff : 0;
	for (let i = 0; i < n; i++) {
		let lo = words[2 * i], hi = words[2 * i + 1];
		if (hi & 0x80000000) { hi = ~hi; lo = ~lo; } else hi |= 0x80000000;
		words[2 * i] = (lo ^ flip) >>> 0;
		words[2 * i + 1] = (hi ^ flip) >>> 0;
	}
	let from = perm, to = new Uint32Array(n);
	const counts = new Uint32Array(65536);
	for (let pass = 0; pass < 4; pass++) {
		const word = pass >> 1, shift = (pass & 1) * 16;
		counts.fill(0);
		const first = (words[word] >>> shift) & 0xffff;
		let same = true;
		for (let i = 0; i < n; i++) {
			const d = (words[2 * i + word] >>> shift) & 0xffff;
			counts[d]++;
			if (d !== first) same = false;
		}
		// Whole numbers below two million have nothing in half of their bits.
		if (same) continue;
		for (let d = 0, sum = 0; d < 65536; d++) { const c = counts[d]; counts[d] = sum; sum += c; }
		for (let i = 0; i < n; i++) {
			const p = from[i];
			to[counts[(words[2 * p + word] >>> shift) & 0xffff]++] = p;
		}
		const t = from; from = to; to = t;
	}
	if (from !== perm) perm.set(from);
	return perm;
}

/** Turns a stably sorted order round, keeping rows with equal keys in the order they had. */
function reverseStable(order, same) {
	const n = order.length;
	order.reverse();
	for (let i = 0; i < n; ) {
		let j = i + 1;
		while (j < n && same(order[i], order[j])) j++;
		if (j - i > 1) order.subarray(i, j).reverse();
		i = j;
	}
}

/**
 * @internal Places `columns` side by side in a view `view` pixels wide: fixed widths first, the
 * rest shared between the columns without one. Returns whether any moved, and their width in all.
 * @returns {[boolean, number]}
 */
export function placeColumns(columns, view) {
	let fixed = 0, auto = 0, moved = false;
	for (const c of columns) if (c.width > 0) fixed += c.width; else auto++;
	const share = auto ? Math.max(0, (view - fixed) / auto) : 0;
	let x = 0;
	for (const c of columns) {
		const cx = Math.round(x);
		const w = c.width > 0 ? c.width : Math.max(c.minWidth, share);
		x += w;
		const cw = Math.round(x) - cx;
		if (c.x !== cx || c.w !== cw) moved = true;
		c.x = cx;
		c.w = cw;
	}
	return [moved, Math.round(x)];
}

/**
 * @internal Draws the text of the cells of one row: of the columns that show, which are found
 * by bisection, so a thousand columns cost what the dozen in view cost. The text of a cell is
 * fetched, formatted and fitted to its column once and kept in `row._cells` for as long as the
 * caller leaves it there. `inset` is room kept free at the left of the first column (a tree
 * draws its indent and expander there).
 */
export function drawCells(skin, row, columns, item, font, color, inset = 0) {
	const r = skin.renderer, h = row.height, n = columns.length, cells = row._cells;
	const y = Math.round((h - r.measureText(font, 'Mg').y) / 2);
	const hosted = item?._contents;
	// The clip rectangle in the row's own coordinates.
	const left = r.clipX - r.offsetX, right = left + r.clipW;
	let first = 0;
	for (let lo = 0, hi = n; ; ) {
		if (lo >= hi) { first = lo; break; }
		const mid = (lo + hi) >> 1;
		if (columns[mid].x + columns[mid].w <= left) lo = mid + 1; else hi = mid;
	}
	r.setDrawColor(color);
	let i = first;
	for (; i < n; i++) {
		const column = columns[i];
		if (column.x >= right) break;
		const lead = i === 0 ? inset : 0, avail = column.w - CELL_PADDING * 2 - lead;
		if (hosted?.[i] || avail <= 0) continue;
		const cell = (cells[i] ??= fitText(r, font, column.text(item, i), avail));
		if (!cell[0]) continue;
		let x = column.x + CELL_PADDING + lead;
		if (column.align === 'right') x += avail - cell[1];
		else if (column.align === 'center') x += Math.round((avail - cell[1]) / 2);
		r.pushClip();
		r.clipTo(column.x, 0, column.w, h);
		r.renderText(font, x, y, cell[0]);
		r.popClip();
	}
	if (first > 0 || i < n) r.noteClipped((first > 0 ? 1 : 0) | (i < n ? 4 : 0));
}

/** One visible line of a grid; rows are pooled and re-bound as the grid scrolls. */
class GridRow extends Base {
	constructor(grid, parent) {
		super(parent);
		this._grid = grid;
		/** The data row shown, and its position in the grid's view. */
		this.item = null;
		this.index = -1;
		/** Controls hosted in cells (see ListBoxRow.setCellContents). */
		this._hosted = [];
		/** Text of the cells drawn so far, fitted to their columns: [shown, width] per column. */
		this._cells = [];
		this._cellsFor = -1;
		this.mouseInputEnabled = true;
	}

	get selected() { return this._grid.isSelected(this.item); }
	get even() { return (this.index & 1) === 0; }
	/** Skins dim the selection of a list that does not have the keyboard. */
	get parentHasFocus() { return this._grid.containsFocus; }

	bind(index, item) {
		this.index = index;
		if (this.item === item && !this._grid._contentsChanged) return;
		this.item = item;
		this._cellsFor = -1;
		for (const box of this._hosted) if (box._parent === this) box.setParent(this._grid._holder);
		this._hosted = [];
		const contents = item?._contents;
		if (contents) {
			for (const box of contents) {
				if (!box) continue;
				box.setParent(this);
				this._hosted.push(box);
			}
		}
		this.invalidate();
	}

	layout(_skin) {
		const columns = this._grid._columns;
		for (const box of this._hosted) {
			const column = columns[box._column];
			if (column) box.setBounds(column.x, 0, column.w, this._h);
			box.hidden = !column;
		}
	}

	render(skin) {
		skin.drawListBoxLine(this, this.selected, this.even);
		this._grid._renderCells(skin, this);
	}

	onMouseClickLeft(_x, _y, down) {
		if (down) this._grid._clickRow(this.index);
	}
	onMouseDoubleClickLeft(_x, _y) {
		this._grid._clickRow(this.index);
		this._grid.activate(this.item);
	}
	onMouseClickRight(_x, _y, down) {
		if (!down) return;
		if (!this.selected) this._grid._clickRow(this.index);
		this._grid.onRowRightClicked.call(this._grid, { row: this.item });
	}
}

/** The scrolling body of a grid. */
class GridBody extends VirtualList {
	constructor(grid) {
		super(grid);
		this._grid = grid;
		this.setScroll(true, true);
	}
	createRow() { return new GridRow(this._grid, this); }
	bindRow(row, index) { row.bind(index, this._grid._rowAt(index)); }
}

/** One column title; click to sort, drag its right edge to resize, double-click the edge to fit. */
export class ColumnHeader extends Label {
	constructor(header, column) {
		super(header);
		this._grid = header._grid;
		this.column = column;
		this.mouseInputEnabled = true;
		this._depressed = false;
		this._resizing = false;
		this._grabX = 0;
		this._grabW = 0;
		this.text = column.title;
		this.set({ textPadding: [CELL_PADDING + 2, 0, CELL_PADDING + 14, 0] });
		this.alignment = (column.align === 'right' ? Pos.Right : column.align === 'center' ? Pos.CenterH : Pos.Left) | Pos.CenterV;
	}

	#onEdge(x) {
		const p = this.canvasPosToLocal(x, 0);
		return this.column.resizable && p.x >= this._w - RESIZE_ZONE;
	}

	get capturesTouchDrag() { return this._resizing || this._depressed; }

	render(skin) {
		const grid = this._grid, sort = grid.sortColumn === this.column ? grid.sortDirection : 0;
		skin.drawColumnHeader(this, this.isHovered && !this._resizing, this._depressed, sort);
	}

	onMouseMoved(x, _y) {
		if (this._resizing) {
			const w = this._grabW + (x - this._grabX);
			this._grid.setColumnWidth(this.column, Math.max(this.column.minWidth, w));
			return;
		}
		this.cursor = this.#onEdge(x) ? CursorType.SizeWE : CursorType.Normal;
		this.updateCursor();
	}

	onMouseClickLeft(x, _y, down) {
		if (down) {
			if (this.#onEdge(x)) {
				this._resizing = true;
				this._grabX = x;
				this._grabW = this.column.w;
			} else {
				this._depressed = true;
			}
			State.mouseFocus = this;
		} else {
			if (this._resizing) this._grid.onColumnResized.call(this._grid, { column: this.column });
			// Released on the header it was pressed on: dragging off it calls the click off.
			else if (this._depressed && this.containsCanvasPoint(x, _y) && this.column.sortable) this._grid.toggleSort(this.column);
			this._resizing = this._depressed = false;
			State.mouseFocus = null;
		}
		this.redraw();
	}

	onMouseDoubleClickLeft(x, _y) {
		if (this.#onEdge(x)) this._grid.autoSizeColumn(this.column);
		else this.onMouseClickLeft(x, 0, true);
	}

	onCaptureLost() {
		this._resizing = this._depressed = false;
		this.redraw();
	}
}

export class GridHeader extends Base {
	constructor(grid) {
		super(grid);
		this._grid = grid;
		this.dock = Pos.Top;
		this.mouseInputEnabled = true;
	}
	render(skin) { skin.drawColumnHeader(this, false, false, 0); }
	layout(_skin) {
		const scroll = this._grid._body.scrollX;
		for (const child of this.children) {
			if (child instanceof ColumnHeader) child.setBounds(child.column.x - scroll, 0, child.column.w, this._h);
		}
	}
}

/**
 * A table of rows and columns with a header, sorting, column resizing and
 * multi-selection, virtualised so that it handles very many rows.
 *
 * Rows are any values: objects (columns pick properties by `key`, or compute
 * with `get`), arrays (columns read by index), or ListBoxRow items. The grid
 * shows a view of them, filtered and sorted, without changing the array.
 *
 *     const grid = new DataGrid(parent);
 *     grid.columns = [{ title: 'Name', key: 'name' }, { title: 'Size', key: 'size', width: 80, align: 'right' }];
 *     grid.rows = files;
 *     grid.onRowActivated.add((g, { row }) => open(row));
 *
 * Call refresh() after changing the rows array or the rows in it.
 *
 * The view is kept as an array of row numbers, and not at all while every row
 * shows in its own order, so a grid costs the same whether it holds a thousand
 * rows or ten million. Data that is not an array of objects (a column store, a
 * database cursor, a hundred million computed rows) is shown through a model:
 *
 *     grid.columns = [{ title: 'Time', key: 't' }, { title: 'Value', key: 'v' }];
 *     grid.setModel({ count: samples.length / 2, value: (row, column) => samples[row * 2 + (column.key === 'v' ? 1 : 0)] });
 *
 * where the rows handed to columns, events and the selection are the integers 0 to count - 1.
 */
export class DataGrid extends Base {
	constructor(parent, name) {
		super(parent, name);
		/** @type {GridColumn[]} */
		this._columns = [];
		/** The rows; null while a model stands for them. @type {any[]|null} */
		this._rows = [];
		/** @type {GridModel|null} */
		this._model = null;
		/** Rows there are, shown or not. */
		this._n = 0;
		/** The rows shown, as positions in the source, in view order; null when that is all of them as they come. @type {Uint32Array|null} */
		this._order = null;
		/** Rows shown. */
		this._count = 0;
		this._viewArray = null;
		this._viewDirty = false;
		this._selection = new Set();
		this._anchor = -1;
		this._cursor = -1;
		// The rows the cursor and the anchor are on, to find them again when the order changes.
		this._cursorRow = undefined;
		this._anchorRow = undefined;
		this._sortColumn = null;
		this._sortDir = 0;
		/** Sort keys of every row for the column sorted by, while nothing is filtered out. */
		this._sortCache = null;
		this._filter = null;
		/** The filter being worked through: { test, source, total, pos, out, count, done, needle }. */
		this._job = null;
		/** What the last text filter matched, for the next one to start from when it only adds letters. */
		this._lastMatch = null;
		this._rowHeight = 0;
		this._contentsChanged = false;
		/** Bumped whenever cell text fitted to the columns may no longer be right. */
		this._cellRevision = 0;
		/** Allow selecting several rows (Ctrl toggles, Shift selects a range). */
		this.multiSelect = false;
		/** Font of the cells; null uses the skin's. */
		this.font = null;
		/** Colour of the cell text; null uses the skin's. */
		this.textColor = null;
		/**
		 * With more rows than this, a filter is worked through a slice per frame (`filterBudget`
		 * milliseconds of it), the matches showing as they are found, so that typing into a search
		 * box never waits for a million rows. Up to this many, it is done at once.
		 */
		this.asyncFilterRows = 100000;
		/** Milliseconds a filter may take per frame; Infinity always finishes at once. */
		this.filterBudget = 6;

		this.onRowSelected = new Event();
		this.onRowActivated = new Event();
		this.onRowRightClicked = new Event();
		this.onSort = new Event();
		this.onColumnResized = new Event();
		/** Fired when a filter worked through over several frames has gone through every row. */
		this.onFilterDone = new Event();

		this.set({ padding: [1, 1, 1, 1] });
		this.keyboardInputEnabled = true;
		this.tabable = true;
		this._header = new GridHeader(this);
		this._body = new GridBody(this);
		this._body.dock = Pos.Fill;
		this._body._hbar.onBarMoved.add(() => this._header.invalidate());
		// Parks controls hosted by rows that are scrolled out of view.
		this._holder = new Base(this);
		this._holder.hidden = true;
		this.setColumns([{}]);
	}

	// ------------------------------------------------------------------------------------------
	// columns

	/** @returns {GridColumn[]} */
	get columns() { return this._columns; }
	/** @param {(ColumnSpec|GridColumn)[]} specs */
	set columns(specs) { this.setColumns(specs); }

	/** Replaces the columns. @param {(ColumnSpec|GridColumn)[]} specs */
	setColumns(specs) {
		this._columns = specs.map(s => (s instanceof GridColumn ? s : new GridColumn(s)));
		for (const column of this._columns) column.source = this._model?.value ?? null;
		for (const child of [...this._header.children]) child.dispose();
		for (const column of this._columns) new ColumnHeader(this._header, column);
		if (this._sortColumn && !this._columns.includes(this._sortColumn)) this._sortColumn = null;
		this.refresh();
	}

	/** A column by index, key or title. */
	column(which) {
		if (which instanceof GridColumn) return which;
		if (typeof which === 'number') return this._columns[which] ?? null;
		return this._columns.find(c => c.key === which) ?? this._columns.find(c => c.title === which) ?? null;
	}

	setColumnWidth(which, width) {
		const column = this.column(which);
		if (!column || column.width === width) return;
		column.width = width;
		this.invalidate();
		this._body.invalidate();
		this._header.invalidate();
		this.redraw();
	}

	/** Sizes a column to fit its title and the text of the visible rows. */
	autoSizeColumn(which) {
		const column = this.column(which), skin = this.skin;
		if (!column) return;
		const r = skin.renderer, font = this.font ?? skin.defaultFont, i = this._columns.indexOf(column);
		let w = r.measureText(font, column.title).x + CELL_PADDING * 2 + 18;
		const [first, last] = this._body.visibleRange;
		for (let k = Math.max(0, first); k <= last; k++) w = Math.max(w, r.measureText(font, column.text(this.getRow(k), i)).x + CELL_PADDING * 2 + 2);
		this.setColumnWidth(column, Math.ceil(w));
	}

	get headerVisible() { return !this._header.hidden; }
	set headerVisible(b) { this._header.hidden = !b; }

	/** Row height; 0 fits the font. */
	get rowHeight() { return this._rowHeight || this._body.rowHeight; }
	set rowHeight(h) {
		this._rowHeight = h;
		this.invalidate();
	}

	// ------------------------------------------------------------------------------------------
	// rows

	/** The rows given, or null while a model stands for them. */
	get rows() { return this._rows; }
	set rows(rows) {
		this._rows = rows ?? [];
		this._model = null;
		for (const column of this._columns) column.source = null;
		this._selection.clear();
		this.#cursorTo(-1);
		this.refresh();
	}

	/**
	 * Shows data that is not an array of rows. The rows are then the integers 0 to
	 * `model.count` - 1: that is what `get` and `format` of the columns, the events and the
	 * selection are given. Nothing is kept per row, so the count may be in the billions.
	 *
	 * Sorting and filtering are done by the grid, over row numbers, unless the model takes them
	 * on (as one backed by a database would): then it rearranges what its rows stand for and
	 * the grid reads `count` again.
	 * @param {GridModel|null} model
	 */
	setModel(model) {
		this._model = model;
		this._rows = model ? null : [];
		for (const column of this._columns) column.source = model?.value ?? null;
		this._selection.clear();
		this.#cursorTo(-1);
		this.refresh();
	}
	get model() { return this._model; }

	/** Re-applies filter and sort and redraws, after the rows changed. */
	refresh() {
		this._viewDirty = true;
		this._contentsChanged = true;
		this._cellRevision++;
		this._sortCache = null;
		this._job = null;
		this._lastMatch = null;
		this.invalidate();
		this._body.refresh();
	}

	/** Redraws one row after its contents changed. */
	refreshRow(row) {
		// Only a row that shows has anything to redraw; no need to look for it among all of them.
		for (const control of /** @type {GridRow[]} */ (this._body.visibleRows)) {
			if (control.item !== row) continue;
			control._cellsFor = -1;
			this._contentsChanged = true;
			this._body.refreshRow(control.index);
			this._contentsChanged = false;
		}
	}

	/**
	 * Adds a row at the end of the rows. It goes where it belongs in the view (by the sort,
	 * if it passes the filter) without the view being worked out again, so rows can be added
	 * as they arrive, however many there already are.
	 */
	addRow(row) {
		if (!this._rows) throw new Error('DataGrid.addRow: the rows belong to a model; change the model and call refresh().');
		this._rows.push(row);
		if (!this._viewDirty) this.#insert(this._rows.length - 1);
		return row;
	}

	/** Adds several rows; see addRow(). */
	addRows(rows) {
		for (const row of rows) this.addRow(row);
	}

	removeRow(row) {
		if (!this._rows) return false;
		const i = this._rows.indexOf(row);
		if (i < 0) return false;
		this._rows.splice(i, 1);
		if (this._selection.delete(row)) this.onRowSelected.call(this, { row: null });
		this.refresh();
		return true;
	}

	clear() {
		const had = this._selection.size > 0;
		if (this._rows) this._rows = [];
		this._selection.clear();
		this.#cursorTo(-1);
		this.refresh();
		if (had) this.onRowSelected.call(this, { row: null });
	}

	/**
	 * The rows as shown, filtered and sorted, as an array. The grid does not keep one: this
	 * builds it (once per change), so prefer rowCount and getRow() where there are many rows.
	 */
	get view() {
		this.#settle(true);
		return (this._viewArray ??= Array.from({ length: this._count }, (_, i) => this.#handle(this._order ? this._order[i] : i)));
	}

	// Asking what the view holds gets the whole answer: a filter still being worked through
	// (asyncFilterRows) is finished there and then. What the grid itself draws meanwhile does not ask.

	/** Number of rows shown. */
	get rowCount() {
		this.#settle(true);
		return this._count;
	}
	/** The shown row at `index`. */
	getRow(index) {
		this.#settle(true);
		return this._rowAt(index);
	}
	/** @internal The shown row at `index`, of the view as it stands. */
	_rowAt(index) {
		return index >= 0 && index < this._count ? this.#handle(this._order ? this._order[index] : index) : null;
	}
	/** Where `row` is in the view, or -1. */
	indexOfRow(row) {
		this.#settle(true);
		return this.#indexOf(row);
	}
	#indexOf(row) {
		const source = this._rows ? this._rows.indexOf(row) : Number.isInteger(row) && row >= 0 && row < this._n ? row : -1;
		if (source < 0) return -1;
		return this._order ? this._order.indexOf(source) : source < this._count ? source : -1;
	}

	/** Text of a cell, as drawn. */
	cellText(row, columnIndex) { return this._columns[columnIndex]?.text(row, columnIndex) ?? ''; }

	/** True while a filter is still being worked through (see asyncFilterRows). */
	get filtering() {
		if (this._filter == null || this._model?.filter) return false;
		return this._job ? !this._job.done : this._viewDirty;
	}

	#handle(source) { return this._rows ? this._rows[source] : source; }

	/** Brings the view up to date; with `finish`, to the end of a filter that is running in slices. */
	#settle(finish = false) {
		if (this._viewDirty || (finish && this._job && !this._job.done)) this.#rebuildView(finish);
	}

	#cursorTo(index, anchorToo = true) {
		this._cursor = index;
		this._cursorRow = index >= 0 ? this._rowAt(index) : undefined;
		if (anchorToo) { this._anchor = index; this._anchorRow = this._cursorRow; }
	}

	#rebuildView(finish = false) {
		this._viewDirty = false;
		this._viewArray = null;
		const model = this._model;
		const n = this._n = model ? Math.max(0, Math.floor(Number(model.count) || 0)) : this._rows.length;

		// Which rows show.
		let matches = null, count = n;
		if (this._filter != null && !model?.filter) {
			const job = (this._job ??= this.#startFilter());
			if (!job.done) this.#runFilter(job, finish || n <= this.asyncFilterRows ? Infinity : this.filterBudget);
			if (!job.done) this.#continueLater();
			// While sorted, half a result would have to be sorted again and again: the view waits.
			if (!job.done && this._sortColumn && this._sortDir && this._order) return;
			matches = job.out;
			count = job.count;
		}

		// In which order.
		const column = this._sortColumn, dir = this._sortDir;
		if (column && dir && !model?.sort) this._order = this.#sorted(matches, count, column, dir);
		else this._order = matches ? matches.subarray(0, count) : null;
		this._count = count;

		// The cursor stays on its row.
		this._cursor = this._cursorRow === undefined ? -1 : this.#indexOf(this._cursorRow);
		this._anchor = this._anchorRow === undefined ? -1 : this.#indexOf(this._anchorRow);
		this._body.rowCount = count;
		this._viewChanged();
	}

	/** @protected The rows shown have been worked out again (also for each slice of a filter in progress). */
	_viewChanged() {}

	// ------------------------------------------------------------------------------------------
	// sorting and filtering

	get sortColumn() { return this._sortColumn; }
	/** 1 ascending, -1 descending, 0 unsorted. */
	get sortDirection() { return this._sortDir; }

	/** Sorts the view by a column (index, key, title or GridColumn); direction 0 restores the original order. */
	sortBy(which, direction = 1) {
		const column = direction ? this.column(which) : null, dir = column ? Math.sign(direction) : 0;
		const flipped = column && column === this._sortColumn && dir === -this._sortDir;
		this._sortColumn = column;
		this._sortDir = dir;
		this._model?.sort?.(column, dir);
		if (flipped && this.#flip()) {
			this._viewArray = null;
			this._cursor = this._cursorRow === undefined ? -1 : this.#indexOf(this._cursorRow);
			this._anchor = this._anchorRow === undefined ? -1 : this.#indexOf(this._anchorRow);
		} else {
			this._viewDirty = true;
			if (this._model?.sort) this.refresh();
		}
		this._contentsChanged = true;
		this.invalidate();
		this._body.refresh();
		this._header.redraw();
		for (const h of this._header.children) h.redraw();
		this.onSort.call(this, { column: this._sortColumn, direction: this._sortDir });
	}

	/** Header click: ascending first, then flips. */
	toggleSort(which) {
		const column = this.column(which);
		this.sortBy(column, this._sortColumn === column ? -this._sortDir || 1 : 1);
	}

	/**
	 * The rows numbered in `list` (all of them when null), sorted by `column`.
	 *
	 * Keys are worked out once per row, not once per comparison. A column of numbers is then
	 * sorted by radix, in linear time; anything else by comparing the keys. Rows with equal
	 * keys keep the order they come in, whichever the direction.
	 */
	#sorted(list, count, column, dir) {
		const ci = this._columns.indexOf(column), custom = column.compare;
		const cache = !list && this._sortCache?.column === column && this._sortCache.count === count ? this._sortCache : null;
		let numeric = cache?.numeric ?? null, keys = cache?.keys ?? null, text = cache?.text ?? !custom;
		if (!cache) {
			// Numbers until something else turns up; then keys of any kind, from the start.
			numeric = custom ? null : new Float64Array(count);
			for (let p = 0; p < count; p++) {
				const v = column.value(this.#handle(list ? list[p] : p), ci);
				if (numeric) {
					if (typeof v === 'number') { numeric[p] = v; continue; }
					keys = new Array(count);
					for (let q = 0; q < p; q++) keys[q] = numeric[q];
					numeric = null;
					if (p) text = false;
				}
				const key = keys[p] = custom ? v : sortKey(v);
				if (text && typeof key !== 'string') text = false;
			}
			if (numeric === null && keys === null) keys = [];
			if (!list) this._sortCache = { column, count, numeric, keys, text };
		}
		const perm = new Uint32Array(count);
		for (let p = 0; p < count; p++) perm[p] = p;
		if (numeric) radixSortNumbers(perm, numeric.subarray(0, count), dir < 0);
		else if (custom) perm.sort((a, b) => custom(keys[a], keys[b]) * dir || a - b);
		else if (text) {
			sortStrings(perm, keys);
			if (dir < 0) reverseStable(perm, (a, b) => keys[a] === keys[b]);
		} else perm.sort((a, b) => keyCompare(keys[a], keys[b]) * dir || a - b);
		if (list) for (let p = 0; p < count; p++) perm[p] = list[perm[p]];
		return perm;
	}

	/** Turns the sorted view round without sorting again. False if it has to be sorted. */
	#flip() {
		const cache = this._sortCache, order = this._order;
		if (this._viewDirty || !order || !cache || cache.column !== this._sortColumn || cache.count !== order.length) return false;
		const { numeric, keys } = cache, custom = cache.column.compare;
		reverseStable(order, numeric ? (a, b) => numeric[a] === numeric[b] || (numeric[a] !== numeric[a] && numeric[b] !== numeric[b])
			: custom ? (a, b) => custom(keys[a], keys[b]) === 0 : (a, b) => keys[a] === keys[b]);
		return true;
	}

	/** Puts the row just added to the rows, number `source`, into the view where it belongs. */
	#insert(source) {
		const row = this._rows[source];
		this._n = this._rows.length;
		this._viewArray = null;
		// A filter still running will come to it; one that is done is asked now.
		const job = this._job;
		if (job) {
			if (!job.done) {
				// One going through everything reaches it in time; one going through an earlier result starts over.
				if (job.source) { this._job = this._lastMatch = null; this._viewDirty = true; this.invalidate(); }
				else job.total = this._n;
				return;
			}
			if (!job.test(row)) return;
			if (job.count === job.out.length) job.out = grow(job.out, job.count + 1);
			job.out[job.count++] = source;
		}
		const column = this._sortColumn, dir = this._sortDir;
		if (!(column && dir)) {
			// Unsorted, new rows go at the end, where they already are.
			if (job) this._order = job.out.subarray(0, job.count);
			this._count++;
			this._body.setRowCount(this._count, true);
			this.invalidate();
			return;
		}
		// Sorted: found by bisection, after the rows with the same key.
		const ci = this._columns.indexOf(column), custom = column.compare, cache = job ? null : this._sortCache;
		const value = column.value(row, ci), key = custom ? value : sortKey(value);
		if (cache) {
			if (cache.numeric && typeof value !== 'number') return void this.refresh();
			if (cache.numeric) {
				if (source >= cache.numeric.length) cache.numeric = grow(cache.numeric, source + 1);
				cache.numeric[source] = value;
			} else {
				cache.keys[source] = key;
				if (cache.text && typeof key !== 'string') cache.text = false;
			}
			cache.count = source + 1;
		}
		const keyOf = cache ? (cache.numeric ? s => cache.numeric[s] : s => cache.keys[s])
			: s => { const v = column.value(this._rows[s], ci); return custom ? v : sortKey(v); };
		const compare = custom ?? keyCompare, order = this._order, count = this._count;
		let lo = 0, hi = count;
		while (lo < hi) {
			const mid = (lo + hi) >> 1;
			if (compare(keyOf(order[mid]), key) * dir <= 0) lo = mid + 1; else hi = mid;
		}
		// One longer: in the same memory while there is room behind it, else in half as much again.
		const room = order.byteOffset + (count + 1) * 4 <= order.buffer.byteLength;
		const next = room ? new Uint32Array(order.buffer, order.byteOffset, count + 1) : grow(order, count + 1).subarray(0, count + 1);
		next.copyWithin(lo + 1, lo, count);
		next[lo] = source;
		this._order = next;
		this._count = count + 1;
		if (this._cursor >= lo) this._cursor++;
		if (this._anchor >= lo) this._anchor++;
		this._body.setRowCount(this._count, true);
		// Rows from there on have moved down one.
		if (lo <= this._body.visibleRange[1]) this._body.refresh();
		this.invalidate();
	}

	/**
	 * Hides rows. A function keeps the rows it returns true for; a string keeps
	 * rows with a cell containing it (ignoring case); null shows everything.
	 */
	get filter() { return this._filter; }
	set filter(f) {
		f = f === '' ? null : f;
		if (f === this._filter) return;
		// What matched the text so far is where a longer text starts looking.
		const job = this._job;
		this._lastMatch = job?.done && typeof job.needle === 'string' ? job : this._lastMatch;
		this._filter = f;
		this._job = null;
		if (this._model?.filter) {
			this._model.filter(f);
			this.refresh();
			return;
		}
		this._viewDirty = true;
		this._contentsChanged = true;
		this.invalidate();
		this._body.refresh();
	}

	#startFilter() {
		const f = this._filter, columns = this._columns;
		let test, needle = null, source = null, total = this._n;
		if (typeof f === 'function') {
			test = f;
		} else {
			needle = String(f).toLowerCase();
			// Plain letters are looked for without making a lower-case copy of every cell.
			const plain = /^[\x20-\x7e]*$/.test(needle) ? new RegExp(needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') : null;
			test = plain
				? row => { for (let i = 0; i < columns.length; i++) if (plain.test(columns[i].text(row, i))) return true; return false; }
				: row => columns.some((c, i) => c.text(row, i).toLowerCase().includes(needle));
			// A row that did not contain "sha" does not contain "shad".
			const last = this._lastMatch;
			if (last && needle.includes(last.needle)) { source = last.out; total = last.count; }
		}
		return { test, needle, source, total, pos: 0, out: new Uint32Array(Math.min(total, 1024) || 1), count: 0, done: false };
	}

	/** Works through the filter for `budget` milliseconds, or to the end. */
	#runFilter(job, budget) {
		const rows = this._rows, start = performance.now(), { test, source } = job;
		let { pos, count, out } = job;
		while (pos < job.total) {
			const end = Math.min(job.total, pos + 4096);
			if (count + (end - pos) > out.length) out = grow(out, count + (end - pos));
			for (; pos < end; pos++) {
				const s = source ? source[pos] : pos;
				if (test(rows ? rows[s] : s)) out[count++] = s;
			}
			if (budget !== Infinity && performance.now() - start >= budget) break;
		}
		job.pos = pos;
		job.count = count;
		job.out = out;
		job.done = pos >= job.total;
	}

	/** Comes back every frame until the filter is through. */
	#continueLater() {
		if (this._continuing) return;
		this._continuing = true;
		Anim.add(this, new AnimCallback(() => {
			const job = this._job;
			if (job && !job.done) {
				this._viewDirty = true;
				this.#settle();
				this.invalidate();
				this._body.redraw();
			}
			if (this._job && !this._job.done) return true;
			this._continuing = false;
			if (this._job) this.onFilterDone.call(this, { count: this._count });
			return false;
		}));
	}

	// ------------------------------------------------------------------------------------------
	// selection

	isSelected(row) { return row != null && this._selection.has(row); }
	/** Selected rows, in the order they were selected. */
	get selectedRows() { return [...this._selection]; }
	get selectedRow() { return this._selection.values().next().value ?? null; }

	/** Selects `row` (replacing the selection unless `add`). */
	select(row, add = false) {
		if (!add) this.#clearSelection();
		if (row != null) this._selection.add(row);
		const i = this.indexOfRow(row);
		if (i >= 0) this.#cursorTo(i);
		this.#selectionChanged(row);
	}

	/** Changes one row's selection without touching the others. */
	setRowSelected(row, selected) {
		if (selected === this._selection.has(row)) return;
		if (selected) this._selection.add(row); else this._selection.delete(row);
		this.#selectionChanged(row);
	}

	unselectAll() {
		if (!this._selection.size) return;
		this.#clearSelection();
		this.#selectionChanged(null);
	}

	selectAll() {
		if (!this.multiSelect) return;
		for (let i = 0, n = this.rowCount; i < n; i++) this._selection.add(this.getRow(i));
		this.#selectionChanged(null);
	}

	#clearSelection() { this._selection.clear(); }

	#selectionChanged(row) {
		this._body.redraw();
		for (const r of this._body.visibleRows) r.redraw();
		this.onRowSelected.call(this, { row });
	}

	/** Selects the row at view index `i` as a click or arrow key does, honouring Ctrl and Shift. */
	_clickRow(i, fromKeyboard = false) {
		// Of the view as it stands: a click does not wait for a filter that is still running.
		this.#settle();
		if (i < 0 || i >= this._count) return;
		const row = this._rowAt(i);
		if (this.multiSelect && Input.isShiftDown && this._anchor >= 0) {
			if (!Input.isControlDown) this.#clearSelection();
			const [a, b] = this._anchor < i ? [this._anchor, i] : [i, this._anchor];
			for (let k = a; k <= b; k++) this._selection.add(this._rowAt(k));
			this.#cursorTo(i, false);
		} else if (this.multiSelect && Input.isControlDown && !fromKeyboard) {
			if (this._selection.has(row)) this._selection.delete(row); else this._selection.add(row);
			this.#cursorTo(i);
		} else {
			this.#clearSelection();
			this._selection.add(row);
			this.#cursorTo(i);
		}
		this._body.scrollToIndex(i);
		this.#selectionChanged(row);
	}

	/** Fires onRowActivated (double click or Return). */
	activate(row) {
		if (row != null) this.onRowActivated.call(this, { row });
	}

	/** The control drawing `row` while it is scrolled into view, else null. */
	controlForRow(row) { return /** @type {GridRow[]} */ (this._body.visibleRows).find(c => c.item === row) ?? null; }

	/** Scrolls the least distance that shows `row`. */
	scrollToRow(row) { this._body.scrollToIndex(this.indexOfRow(row)); }
	scrollToTop() { this._body.scrollY = 0; }
	scrollToBottom() {
		this._body.updateScrollBars();
		this._body.scrollY = this._body.scrollRange[1];
	}

	// ------------------------------------------------------------------------------------------
	// keyboard

	#moveCursor(to) {
		this.#settle();
		const n = this._count;
		if (!n) return true;
		this._clickRow(clamp(to, 0, n - 1), true);
		return true;
	}
	onKeyUp(down) { return down ? this.#moveCursor(this._cursor < 0 ? 0 : this._cursor - 1) : true; }
	onKeyDown(down) { return down ? this.#moveCursor(this._cursor + 1) : true; }
	onKeyPageUp(down) { return down ? this.#moveCursor(this._cursor - this._body.pageRows) : true; }
	onKeyPageDown(down) { return down ? this.#moveCursor(Math.max(0, this._cursor) + this._body.pageRows) : true; }
	onKeyHome(down) { return down ? this.#moveCursor(0) : true; }
	onKeyEnd(down) { return down ? this.#moveCursor(Infinity) : true; }
	onKeyReturn(down) {
		if (!down) this.activate(this.getRow(this._cursor) ?? this.selectedRow);
		return true;
	}
	onKeyLeft(down) {
		if (down) this._body.scrollBy(-this._body._hbar.nudgeDistance, 0);
		return true;
	}
	onKeyRight(down) {
		if (down) this._body.scrollBy(this._body._hbar.nudgeDistance, 0);
		return true;
	}
	onChar(char) {
		if (char === ' ') return true;
		// Jump to the next row whose first column starts with the letter. It looks a long way,
		// not all the way: a key must not take a second because nothing in a million rows starts with it.
		const lower = char.toLowerCase(), n = this.rowCount, reach = Math.min(n, TYPE_AHEAD_ROWS);
		for (let k = 1; k <= reach; k++) {
			const i = (Math.max(0, this._cursor) + k) % n;
			if (this.cellText(this.getRow(i), 0).toLowerCase().startsWith(lower)) return this.#moveCursor(i);
		}
		return true;
	}
	handleAccelerator(accel) {
		if (accel === 'CTRL+A' && this.hasFocus && this.multiSelect) {
			this.selectAll();
			return true;
		}
		return super.handleAccelerator(accel);
	}

	// ------------------------------------------------------------------------------------------
	// layout & drawing

	render(skin) { if (this.shouldDrawBackground) skin.drawListBox(this); }
	// The selection shows the focus (it is dimmed while the grid does not have it).
	renderFocus(_skin) {}

	onScaleChanged() {
		super.onScaleChanged();
		this._cellRevision++;
	}

	layout(skin) {
		this.#settle();
		const font = this.font ?? skin.defaultFont;
		const rowHeight = this._rowHeight || Math.ceil(skin.renderer.measureText(font, 'Mg').y) + 8;
		this._body.rowHeight = rowHeight;
		this._header.height = rowHeight + 2;
		this.#resolveColumns();
		super.layout(skin);
	}

	postLayout(_skin) {
		this._contentsChanged = false;
		// The view width is only known once the scroll bars have settled.
		const before = this._body.contentWidth;
		this.#resolveColumns();
		if (this._body.contentWidth !== before) this._body.invalidate();
		this._header.invalidate();
	}

	/** Positions the columns: fixed widths first, then the rest shared between the auto columns. */
	#resolveColumns() {
		const view = Math.max(0, this._body.viewSize[0]), [moved, total] = placeColumns(this._columns, view);
		// Text fitted to the old widths is no longer the text to draw.
		if (moved) {
			this._cellRevision++;
			for (const row of this._body.visibleRows) row.redraw();
		}
		this._body.contentWidth = total > view ? total : 0;
	}

	/** @internal Draws the text of the cells of one row (see drawCells). */
	_renderCells(skin, row) {
		const item = row.item;
		if (item == null) return;
		const font = this.font ?? skin.defaultFont;
		if (row._cellsFor !== this._cellRevision || row._cellsFont !== font) {
			row._cells.length = 0;
			row._cellsFor = this._cellRevision;
			row._cellsFont = font;
		}
		drawCells(skin, row, this._columns, item, font, row.selected ? skin.colors.selectionText : this.textColor ?? skin.colors.label.default);
	}
}

/** A copy of a typed array with room for at least `size` entries (half as much again, so that growing by one is cheap). */
function grow(array, size) {
	const next = new array.constructor(Math.max(size, Math.ceil(array.length * 1.5) + 16));
	next.set(array);
	return next;
}

/**
 * @typedef {object} GridModel
 * @property {number} count how many rows there are
 * @property {(row: number, column: GridColumn, columnIndex: number) => any} [value] the value of a cell, for
 *   columns without a `get` of their own
 * @property {(column: GridColumn|null, direction: number) => void} [sort] takes sorting on: the model
 *   rearranges its rows itself (direction 1, -1, or 0 for the original order)
 * @property {(filter: string|Function|null) => void} [filter] takes filtering on: the model changes `count`
 */
