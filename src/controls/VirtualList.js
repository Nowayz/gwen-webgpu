import { Base } from './Base.js';
import { ScrollControl } from './ScrollControl.js';

/**
 * A scrolling list of any length whose rows are created only for what is
 * visible. Rows have one fixed height; the list keeps a small pool of row
 * controls and binds each to the item it currently shows, so a list of a
 * million entries costs no more to lay out and draw than one of twenty.
 *
 * Subclasses (or users, through the hooks) provide:
 *  - `rowCount`, the number of items;
 *  - `createRow()`, which makes a row control;
 *  - `bindRow(row, index)`, which makes `row` show item `index`.
 *
 * Call `refresh()` after the items changed, or `refreshRow(index)` for one.
 */
export class VirtualList extends ScrollControl {
	/** The most rows a list takes: positions stay exact integers in a double up to here. */
	static MAX_ROWS = 2 ** 44;

	constructor(parent, name) {
		super(parent, name);
		this._rowCount = 0;
		this._rowHeight = 20;
		/** Width of the content; 0 makes it as wide as the view (no horizontal scrolling). */
		this.contentWidth = 0;
		/** @type {Base[]} */
		this._pool = [];
		/** Row control → index it shows (-1 for none). */
		this._bound = new Map();
		this._refreshAll = true;
		/** A row asked to be scrolled to before the list had a size. */
		this._revealLater = -1;
		/** Hooks for use without subclassing. */
		this.onCreateRow = null;
		this.onBindRow = null;

		this.setScroll(false, true);
		this.autoHideBars = true;
		this._innerPanel.margin = [0, 0, 0, 0];
		this._vbar.nudgeDistance = this._rowHeight * 3;
	}

	/** Number of items. Not limited by pixels: the list scrolls by position (ScrollControl.MAX_EXTENT). */
	get rowCount() { return this._rowCount; }
	set rowCount(n) {
		n = Math.min(VirtualList.MAX_ROWS, Math.max(0, Math.floor(Number(n) || 0)));
		if (this._rowCount === n) return;
		this._rowCount = n;
		this.refresh();
	}

	/**
	 * Sets the number of items. With `keep`, the rows showing stay as they are bound: for
	 * items added at the end (a log growing), where nothing that shows has changed.
	 */
	setRowCount(n, keep = false) {
		if (!keep) return void (this.rowCount = n);
		n = Math.min(VirtualList.MAX_ROWS, Math.max(0, Math.floor(Number(n) || 0)));
		if (this._rowCount === n) return;
		this._rowCount = n;
		this._stale = true;
		this.invalidate();
	}

	// Where rows are: one fixed height here; VariableList overrides these four.
	/** @protected Top of row `i` in the content, in pixels. */
	_rowTop(i) { return i * this._rowHeight; }
	/** @protected Height of row `i`. */
	_rowSize(_i) { return this._rowHeight; }
	/** @protected Index of the row that content position `y` falls in (unclamped). */
	_rowAt(y) { return Math.floor(y / this._rowHeight); }
	/** @protected Height of all the rows. */
	_rowsHeight() { return this._rowCount * this._rowHeight; }

	get rowHeight() { return this._rowHeight; }
	set rowHeight(h) {
		h = Math.max(1, Math.round(h));
		if (this._rowHeight === h) return;
		this._rowHeight = h;
		this._vbar.nudgeDistance = h * 3;
		this.refresh();
	}

	/** Makes a row control; override or set `onCreateRow`. */
	createRow() { return this.onCreateRow?.(this) ?? new Base(this); }

	/** Makes `row` show item `index`; override or set `onBindRow`. */
	bindRow(row, index) { this.onBindRow?.(row, index); }

	/** Rebinds every visible row at the next layout. */
	refresh() {
		this._refreshAll = true;
		this._stale = true;
		this.invalidate();
		this.redraw();
	}

	/** Rebinds the row showing `index`, if it is visible. */
	refreshRow(index) {
		for (const [row, i] of this._bound) {
			if (i === index) {
				this.bindRow(row, index);
				row.redraw();
			}
		}
	}

	/** The row control showing item `index`, or null when that item is not visible. */
	rowFor(index) {
		for (const [row, i] of this._bound) if (i === index) return row;
		return null;
	}

	/** The item index a row control shows (-1 if none). */
	indexOf(row) { return this._bound.get(row) ?? -1; }

	/** Index of the item at a canvas position, or -1. */
	indexAt(x, y) {
		const p = this._innerPanel.canvasPosToLocal(x, y);
		const i = this._rowAt(p.y + this.contentOrigin[1]);
		return i >= 0 && i < this._rowCount ? i : -1;
	}

	/** First and last (inclusive) item indices that are at least partly visible. */
	get visibleRange() {
		const [, vh] = this.viewSize, top = this.scrollY;
		const first = Math.max(0, this._rowAt(top));
		const last = Math.min(this._rowCount - 1, this._rowAt(top + Math.max(0, vh) - 1));
		return [first, last];
	}

	/** Number of rows that fit in the view, for paging. */
	get pageRows() { return Math.max(1, Math.floor(this.viewSize[1] / this._rowHeight)); }

	/** Scrolls the least distance that shows item `index` whole. */
	scrollToIndex(index) {
		if (index < 0 || index >= this._rowCount) return;
		this.updateScrollBars();
		const [, vh] = this.viewSize, top = this._rowTop(index), height = this._rowSize(index), sy = this.scrollY;
		// Before the list has a size there is no telling what shows: at the first layout, then.
		if (vh <= 0) { this._revealLater = index; this.invalidate(); return; }
		if (top < sy) this.scrollY = top;
		else if (top + height > sy + vh) this.scrollY = top + height - vh;
	}

	ensureVisible(control) {
		const index = this._bound.get(control);
		if (index !== undefined && index >= 0) this.scrollToIndex(index);
		else super.ensureVisible(control);
	}

	/** The content's size follows from the number of rows; the row controls are only a window onto it. */
	contentExtent() { return [this.contentWidth, this._rowsHeight()]; }

	layout(skin) {
		super.layout(skin);
		if (this._revealLater >= 0 && this.viewSize[1] > 0) {
			const index = this._revealLater;
			this._revealLater = -1;
			this.scrollToIndex(index);
		}
		this.#placeRows();
	}

	/** Binds pool rows to the visible items. */
	#placeRows() {
		const [first, last] = this.visibleRange, need = Math.max(0, last - first + 1);
		while (this._pool.length < need) {
			const row = this.createRow();
			if (row._parent !== this) row.setParent(this);
			this._pool.push(row);
			this._bound.set(row, -1);
		}
		const width = Math.max(1, this.contentWidth || this.viewSize[0]);
		// Rows keep their item when it is still visible; the others take the newly visible items.
		const keep = new Set(), free = [];
		for (const row of this._pool) {
			const i = this._bound.get(row);
			if (!this._refreshAll && i >= first && i <= last) keep.add(i);
			else free.push(row);
		}
		for (let i = first; i <= last && need; i++) {
			if (keep.has(i)) continue;
			const row = free.pop();
			this._bound.set(row, i);
			this.bindRow(row, i);
			row.redraw();
		}
		for (const row of free) {
			this._bound.set(row, -1);
			row.hidden = true;
		}
		// The inner panel holds the rows at their content positions, unless there is more content
		// than a panel can be: then it is a window over the content, and rows go where they show in it.
		const originY = this.contentOrigin[1];
		for (const row of this._pool) {
			const i = this._bound.get(row);
			if (i < 0) continue;
			row.hidden = false;
			row.setBounds(0, this._rowTop(i) - originY, width, this._rowSize(i));
		}
		this._refreshAll = false;
	}

	/** The row controls currently showing items. */
	get visibleRows() { return this._pool.filter(r => this._bound.get(r) >= 0); }

	/** Destroys the row pool, e.g. after the row layout changed fundamentally. */
	resetRows() {
		for (const row of this._pool) row.dispose();
		this._pool = [];
		this._bound.clear();
		this.refresh();
	}

	// Lists show the keyboard focus through their selection; a ring would cut across the rows.
	renderFocus(_skin) {}

	// Rows are placed by the list, whatever their docking says.
	get contentsAreDocked() { return false; }
}

