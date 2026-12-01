import { Event } from '../core/Event.js';
import { wildcard } from '../core/Utility.js';
import { Base } from './Base.js';
import { DataGrid } from './DataGrid.js';

/**
 * One entry of a ListBox: the texts of its cells plus optional controls in
 * cells. It is a plain object, not a control, so that lists stay cheap at any
 * length; the list draws it when it is scrolled into view.
 */
export class ListBoxRow {
	constructor(list, text = '', name = '') {
		this._list = list;
		this.cells = [text];
		this.name = name;
		/** Anything the application wants to keep with the row. */
		this.userData = null;
		/** Cell containers for controls placed with setCellContents. */
		this._contents = null;
		this.disposed = false;
		this.onRowSelected = new Event();
	}

	get list() { return this._list; }
	get text() { return this.getText(0); }
	set text(t) { this.setCellText(0, t); }
	getText(i = 0) { return String(this.cells[i] ?? ''); }

	setCellText(i, text) {
		this.cells[i] = text;
		this._list?.refreshRow(this);
	}

	/**
	 * Puts a control into a cell; it fills the cell (docking works inside it).
	 * @param enableMouseInput let the control take clicks (otherwise they select the row)
	 */
	setCellContents(i, control, enableMouseInput = false) {
		this._contents ??= [];
		let box = this._contents[i];
		if (!box) {
			box = this._contents[i] = new Base(this._list._holder);
			box._column = i;
		}
		box.mouseInputEnabled = enableMouseInput;
		control.setParent(box);
		this._list?._contentsAdded(this);
	}

	getCellContents(i) { return this._contents?.[i] ?? null; }

	get selected() { return !!this._list?.isSelected(this); }
	setSelected(b) { this._list?.setRowSelected(this, b); }

	/** Selects the row as a click would. */
	doSelect() {
		this._list?.select(this);
		this.onRowSelected.call(this);
	}

	/** @internal */
	_dispose() {
		this.disposed = true;
		for (const box of this._contents ?? []) box?.dispose();
		this._contents = null;
		this._list = null;
	}
}

/**
 * A scrolling list of selectable rows, optionally with several columns
 * (Gwen::Controls::ListBox). It is a DataGrid without a header whose rows are
 * ListBoxRow items, so it shares the grid's virtualisation (very long lists
 * stay fast), keyboard handling and multi-selection, and can show a header
 * (`headerVisible`) and sort.
 */
export class ListBox extends DataGrid {
	constructor(parent, name) {
		super(parent, name);
		this.headerVisible = false;
		this.set({ margin: [1, 1, 1, 1] });
		this.setColumns([{ sortable: false }]);
	}

	/** Same as multiSelect (the GWEN name). */
	get allowMultiSelect() { return this.multiSelect; }
	set allowMultiSelect(b) { this.multiSelect = b; }

	get columnCount() { return this.columns.length; }
	set columnCount(n) {
		n = Math.max(1, n | 0);
		if (n === this.columns.length) return;
		/** @type {(import('./DataGrid.js').ColumnSpec|import('./DataGrid.js').GridColumn)[]} */
		const specs = this.columns.slice(0, n);
		while (specs.length < n) specs.push({ sortable: false });
		this.setColumns(specs);
	}

	/** GWEN compatibility: the list itself (rows, rowCount, getRow). */
	get table() { return this; }

	/** @returns {ListBoxRow} */
	addItem(label, name = '') {
		return this.addRow(new ListBoxRow(this, String(label ?? ''), name));
	}

	removeItem(row) {
		if (!this.removeRow(row)) return;
		row._dispose();
	}

	clear() {
		for (const row of this.rows) row._dispose?.();
		super.clear();
	}

	get selectedRowName() { return this.selectedRow?.name ?? ''; }

	setSelectedRow(row, clearOthers = true) {
		if (!(row instanceof ListBoxRow)) {
			if (clearOthers) this.unselectAll();
			return;
		}
		this.select(row, !clearOthers);
	}

	/** Selects every row whose first cell matches the pattern (one `*` wildcard allowed). */
	selectByString(pattern, clearOthers = true) {
		if (clearOthers) this.unselectAll();
		for (const row of this.view) if (wildcard(pattern, row.getText(0))) this.setRowSelected(row, true);
	}

	/** @internal A row gained cell controls: show them if it is visible. */
	_contentsAdded(row) {
		this.refreshRow(row);
		this.invalidate();
	}
}
