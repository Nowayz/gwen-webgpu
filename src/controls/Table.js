import { Pos } from '../core/types.js';
import { Event } from '../core/Event.js';
import { Base } from './Base.js';
import { Label } from './Label.js';

const MAX_COLUMNS = 16;

/** One row of a Table: a label per column (Gwen::Controls::Layout::TableRow). */
export class TableRow extends Base {
	static MaxColumns = MAX_COLUMNS;

	constructor(parent, name) {
		super(parent, name);
		/** @type {Label[]} */
		this._columns = [];
		/** Natural width of each cell, measured by sizeToContents(). */
		this._contentWidths = [];
		/** Alternates per row; skins use it for zebra striping. */
		this.even = false;
		this.onRowSelected = new Event();
	}

	get columnCount() { return this._columns.length; }
	set columnCount(count) {
		count = Math.min(count, MAX_COLUMNS);
		while (this._columns.length > count) this._columns.pop().delayedDelete();
		while (this._columns.length < count) {
			const cell = new Label(this);
			cell.dock = Pos.Left;
			cell.padding = [3, 3, 3, 3];
			this._columns.push(cell);
		}
	}

	setColumnWidth(i, width) {
		const cell = this._columns[i];
		if (cell && cell.width !== width) cell.width = width;
	}

	setCellText(i, text) { if (this._columns[i]) this._columns[i].text = text; }
	getText(i = 0) { return this._columns[i]?.text ?? ''; }

	/** Puts a control into a cell. */
	setCellContents(i, control, enableMouseInput = false) {
		const cell = this._columns[i];
		if (!cell) return;
		control.setParent(cell);
		cell.mouseInputEnabled = enableMouseInput;
	}
	getCellContents(i) { return this._columns[i] ?? null; }

	/** Sets the row height to fit its tallest cell and records each cell's natural width. */
	sizeToContents() {
		let height = 0;
		this._contentWidths.length = 0;
		for (const cell of this._columns) {
			const p = cell.padding;
			let w, h;
			if (cell.numChildren > 1) {
				const size = cell.childrenSize();
				w = size.x + p.right;
				h = size.y + p.bottom;
			} else {
				const t = cell._text;
				t.refreshSize();
				w = t.width + p.left + p.right;
				h = t.height + p.top + p.bottom;
			}
			this._contentWidths.push(w);
			height = Math.max(height, h);
		}
		this.height = height;
	}

	set textColor(color) { for (const cell of this._columns) cell.textColor = color; }

	get selected() { return false; }
	setSelected(_b) {}
}

/** Rows of equally-divided columns (Gwen::Controls::Layout::Table). */
export class Table extends Base {
	constructor(parent, name) {
		super(parent, name);
		this._columnCount = 1;
		this._columnWidths = new Array(MAX_COLUMNS).fill(0);
		this._sizeToContents = false;
		this.defaultRowHeight = 22;
	}

	get rows() { return this.children.filter(c => c instanceof TableRow && !c.hidden); }
	get rowCount() { return this.rows.length; }
	getRow(i) { return this.rows[i] ?? null; }

	get columnCount() { return this._columnCount; }
	set columnCount(count) {
		if (this._columnCount === count) return;
		this._columnCount = Math.min(count, MAX_COLUMNS);
		for (const row of this.rows) row.columnCount = this._columnCount;
	}

	/** A width of 0 lets the column share whatever space is left. */
	setColumnWidth(i, width) {
		if (this._columnWidths[i] === width) return;
		this._columnWidths[i] = width;
		this.invalidate();
	}

	/** Adds `row`, or creates a plain TableRow. */
	addRow(row = new TableRow(this)) {
		row.setParent(this);
		row.columnCount = this._columnCount;
		row.height = this.defaultRowHeight;
		row.dock = Pos.Top;
		this.invalidate();
		return row;
	}

	remove(row) {
		row.hidden = true;
		row.delayedDelete();
	}

	clear() { for (const row of this.rows) this.remove(row); }

	/** Sizes every column to its widest cell on the next layout. */
	sizeToContents() {
		this._sizeToContents = true;
		this.invalidate();
	}

	layout(skin) {
		super.layout(skin);
		const rows = this.rows, widths = this._columnWidths, count = this._columnCount;
		for (const row of rows) row.sizeToContents();

		if (this._sizeToContents) {
			widths.fill(10);
			for (const row of rows) {
				row._contentWidths.forEach((w, i) => { widths[i] = Math.max(widths[i], w); });
			}
		}

		let remainder = this._w, autoColumns = 0;
		for (let i = 0; i < count; i++) {
			remainder -= widths[i];
			if (widths[i] === 0) autoColumns++;
		}
		if (autoColumns > 1) remainder = Math.trunc(remainder / autoColumns);

		let even = false;
		for (const row of rows) {
			row.even = even;
			even = !even;
			for (let i = 0; i < count; i++) row.setColumnWidth(i, widths[i] === 0 ? remainder : widths[i]);
		}
		this.invalidateParent();
	}

	postLayout(_skin) {
		if (!this._sizeToContents) return;
		this.sizeToChildren();
		this._sizeToContents = false;
	}
}
