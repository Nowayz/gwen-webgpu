import { CursorType, Pos, clamp } from '../core/types.js';
import { Event } from '../core/Event.js';
import { State } from '../core/State.js';
import { Input } from '../input/Input.js';
import { Base } from './Base.js';
import { Label } from './Label.js';
import { VirtualList } from './VirtualList.js';

const RESIZE_ZONE = 4;
const CELL_PADDING = 4;
const ELLIPSIS = '…';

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
		/** Resolved position and width, in content pixels. */
		this.x = 0;
		this.w = 0;
	}

	/** The value of this column for `row` (`index` is the column's position). */
	value(row, index) {
		if (this.get) return this.get(row);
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

/**
 * A key that orders like the default comparison but compares with plain
 * `<`: numbers stay numbers, text is folded (case, accents) and its digit runs
 * padded, so "file 9" sorts before "file 10". Sorting on precomputed keys is
 * several times faster than calling a collator for every comparison.
 */
function sortKey(v) {
	if (typeof v === 'number') return v;
	if (v == null) return '';
	return String(v).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
		.replace(/\d+/g, d => d.replace(/^0+(?=\d)/, '').padStart(16, '0'));
}

function keyCompare(a, b) {
	if (typeof a === 'number') return typeof b === 'number' ? a - b : -1;
	if (typeof b === 'number') return 1;
	return a < b ? -1 : a > b ? 1 : 0;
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
	bindRow(row, index) { row.bind(index, this._grid.view[index]); }
}

/** One column title; click to sort, drag its right edge to resize, double-click the edge to fit. */
class ColumnHeader extends Label {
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

class GridHeader extends Base {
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
 */
export class DataGrid extends Base {
	constructor(parent, name) {
		super(parent, name);
		/** @type {GridColumn[]} */
		this._columns = [];
		this._rows = [];
		this._view = [];
		this._viewDirty = false;
		this._selection = new Set();
		this._anchor = -1;
		this._cursor = -1;
		this._sortColumn = null;
		this._sortDir = 0;
		this._filter = null;
		this._rowHeight = 0;
		this._contentsChanged = false;
		/** Allow selecting several rows (Ctrl toggles, Shift selects a range). */
		this.multiSelect = false;
		/** Font of the cells; null uses the skin's. */
		this.font = null;
		/** Colour of the cell text; null uses the skin's. */
		this.textColor = null;

		this.onRowSelected = new Event();
		this.onRowActivated = new Event();
		this.onRowRightClicked = new Event();
		this.onSort = new Event();
		this.onColumnResized = new Event();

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
		for (const child of [...this._header.children]) child.dispose();
		for (const column of this._columns) new ColumnHeader(this._header, column);
		if (this._sortColumn && !this._columns.includes(this._sortColumn)) this._sortColumn = null;
		this._viewDirty = true;
		this._contentsChanged = true;
		this.invalidate();
		this._body.refresh();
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
		const [first, last] = this._body.visibleRange, view = this.view;
		for (let k = Math.max(0, first); k <= last; k++) w = Math.max(w, r.measureText(font, column.text(view[k], i)).x + CELL_PADDING * 2 + 2);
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

	get rows() { return this._rows; }
	set rows(rows) {
		this._rows = rows ?? [];
		this._selection.clear();
		this._cursor = this._anchor = -1;
		this.refresh();
	}

	/** Re-applies filter and sort and redraws, after the rows changed. */
	refresh() {
		this._viewDirty = true;
		this._contentsChanged = true;
		this.invalidate();
		this._body.refresh();
	}

	/** Redraws one row after its contents changed. */
	refreshRow(row) {
		const i = this.indexOfRow(row);
		if (i < 0) return;
		this._contentsChanged = true;
		this._body.refreshRow(i);
		this._contentsChanged = false;
	}

	addRow(row) {
		this._rows.push(row);
		this.refresh();
		return row;
	}

	removeRow(row) {
		const i = this._rows.indexOf(row);
		if (i < 0) return false;
		this._rows.splice(i, 1);
		if (this._selection.delete(row)) this.onRowSelected.call(this, { row: null });
		this.refresh();
		return true;
	}

	clear() {
		const had = this._selection.size > 0;
		this._rows = [];
		this._selection.clear();
		this._cursor = this._anchor = -1;
		this.refresh();
		if (had) this.onRowSelected.call(this, { row: null });
	}

	/** The rows as shown: filtered and sorted. */
	get view() {
		if (this._viewDirty) this.#rebuildView();
		return this._view;
	}

	/** Number of rows shown. */
	get rowCount() { return this.view.length; }
	/** The shown row at `index`. */
	getRow(index) { return this.view[index] ?? null; }
	indexOfRow(row) { return this.view.indexOf(row); }

	/** Text of a cell, as drawn. */
	cellText(row, columnIndex) { return this._columns[columnIndex]?.text(row, columnIndex) ?? ''; }

	#rebuildView() {
		const cursorRow = this._view[this._cursor], anchorRow = this._view[this._anchor];
		const filter = this.#filterFn();
		let view = filter ? this._rows.filter(filter) : this._rows.slice();
		const column = this._sortColumn, dir = this._sortDir;
		if (column && dir) {
			const i = this._columns.indexOf(column), custom = column.compare;
			// Decorate once: values may be computed, and keys are cheaper to compare than text.
			const keyed = view.map((row, n) => [custom ? column.value(row, i) : sortKey(column.value(row, i)), n, row]);
			const cmp = custom ?? keyCompare;
			keyed.sort((a, b) => cmp(a[0], b[0]) * dir || a[1] - b[1]);
			view = keyed.map(k => k[2]);
		}
		this._view = view;
		this._viewDirty = false;
		this._cursor = cursorRow === undefined ? -1 : view.indexOf(cursorRow);
		this._anchor = anchorRow === undefined ? -1 : view.indexOf(anchorRow);
		this._body.rowCount = view.length;
	}

	// ------------------------------------------------------------------------------------------
	// sorting and filtering

	get sortColumn() { return this._sortColumn; }
	/** 1 ascending, -1 descending, 0 unsorted. */
	get sortDirection() { return this._sortDir; }

	/** Sorts the view by a column (index, key, title or GridColumn); direction 0 restores the original order. */
	sortBy(which, direction = 1) {
		const column = this.column(which);
		this._sortColumn = direction ? column : null;
		this._sortDir = column ? Math.sign(direction) : 0;
		this.refresh();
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
	 * Hides rows. A function keeps the rows it returns true for; a string keeps
	 * rows with a cell containing it (ignoring case); null shows everything.
	 */
	get filter() { return this._filter; }
	set filter(f) {
		this._filter = f === '' ? null : f;
		this.refresh();
	}

	#filterFn() {
		const f = this._filter;
		if (!f) return null;
		if (typeof f === 'function') return f;
		const needle = String(f).toLowerCase(), columns = this._columns;
		return row => columns.some((c, i) => c.text(row, i).toLowerCase().includes(needle));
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
		if (i >= 0) this._cursor = this._anchor = i;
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
		for (const row of this.view) this._selection.add(row);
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
		const view = this.view, row = view[i];
		if (row === undefined) return;
		if (this.multiSelect && Input.isShiftDown && this._anchor >= 0) {
			if (!Input.isControlDown) this.#clearSelection();
			const [a, b] = this._anchor < i ? [this._anchor, i] : [i, this._anchor];
			for (let k = a; k <= b; k++) this._selection.add(view[k]);
			this._cursor = i;
		} else if (this.multiSelect && Input.isControlDown && !fromKeyboard) {
			if (this._selection.has(row)) this._selection.delete(row); else this._selection.add(row);
			this._cursor = this._anchor = i;
		} else {
			this.#clearSelection();
			this._selection.add(row);
			this._cursor = this._anchor = i;
		}
		this._body.scrollToIndex(i);
		this.#selectionChanged(row);
	}

	/** Fires onRowActivated (double click or Return). */
	activate(row) {
		if (row != null) this.onRowActivated.call(this, { row });
	}

	/** The control drawing `row` while it is scrolled into view, else null. */
	controlForRow(row) { return this._body.rowFor(this.indexOfRow(row)); }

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
		const n = this.rowCount;
		if (!n) return true;
		this._clickRow(clamp(to, 0, n - 1), true);
		return true;
	}
	onKeyUp(down) { return down ? this.#moveCursor(this._cursor < 0 ? 0 : this._cursor - 1) : true; }
	onKeyDown(down) { return down ? this.#moveCursor(this._cursor + 1) : true; }
	onKeyPageUp(down) { return down ? this.#moveCursor(this._cursor - this._body.pageRows) : true; }
	onKeyPageDown(down) { return down ? this.#moveCursor(Math.max(0, this._cursor) + this._body.pageRows) : true; }
	onKeyHome(down) { return down ? this.#moveCursor(0) : true; }
	onKeyEnd(down) { return down ? this.#moveCursor(this.rowCount - 1) : true; }
	onKeyReturn(down) {
		if (!down) this.activate(this.view[this._cursor] ?? this.selectedRow);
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
		// Jump to the next row whose first column starts with the letter.
		const view = this.view, lower = char.toLowerCase(), n = view.length;
		for (let k = 1; k <= n; k++) {
			const i = (Math.max(0, this._cursor) + k) % n;
			if (this.cellText(view[i], 0).toLowerCase().startsWith(lower)) return this.#moveCursor(i);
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

	layout(skin) {
		if (this._viewDirty) this.#rebuildView();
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
		const columns = this._columns, view = Math.max(0, this._body.viewSize[0]);
		let fixed = 0, auto = 0;
		for (const c of columns) if (c.width > 0) fixed += c.width; else auto++;
		const share = auto ? Math.max(0, (view - fixed) / auto) : 0;
		let x = 0;
		for (const c of columns) {
			c.x = Math.round(x);
			const w = c.width > 0 ? c.width : Math.max(c.minWidth, share);
			x += w;
			c.w = Math.round(x) - c.x;
		}
		const total = Math.round(x);
		this._body.contentWidth = total > view ? total : 0;
	}

	/** @internal Draws the text of the cells of one row. */
	_renderCells(skin, row) {
		const item = row.item;
		if (item == null) return;
		const r = skin.renderer, font = this.font ?? skin.defaultFont, h = row.height;
		const color = row.selected ? skin.colors.selectionText : this.textColor ?? skin.colors.label.default;
		const lineHeight = r.measureText(font, 'Mg').y;
		const y = Math.round((h - lineHeight) / 2);
		const hosted = item._contents;
		r.setDrawColor(color);
		this._columns.forEach((column, i) => {
			if (hosted?.[i] || column.w <= CELL_PADDING * 2) return;
			const text = column.text(item, i);
			if (!text) return;
			const avail = column.w - CELL_PADDING * 2;
			const [shown, width] = fitText(r, font, text, avail);
			let x = column.x + CELL_PADDING;
			if (column.align === 'right') x += avail - width;
			else if (column.align === 'center') x += Math.round((avail - width) / 2);
			r.pushClip();
			r.clipTo(column.x, 0, column.w, h);
			r.renderText(font, x, y, shown);
			r.popClip();
		});
	}
}

/** `text`, shortened with an ellipsis to fit `width`; returns [text, its width]. */
function fitText(r, font, text, width) {
	const full = r.measureText(font, text).x;
	if (full <= width) return [text, full];
	const offsets = r.textOffsets(font, text), dots = r.measureText(font, ELLIPSIS).x;
	let n = text.length;
	while (n > 0 && offsets[n] + dots > width) n--;
	// Do not split a surrogate pair.
	if (n > 0 && /[\ud800-\udbff]/.test(text[n - 1])) n--;
	return [text.slice(0, n).trimEnd() + ELLIPSIS, offsets[n] + dots];
}
