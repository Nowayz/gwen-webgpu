import { Pos } from '../core/types.js';
import { Event } from '../core/Event.js';
import { Base } from './Base.js';
import { TreeView, TreeViewRow } from './TreeView.js';
import { sortKey, keyCompare } from '../core/Sort.js';
import { GridColumn, ColumnHeader, GridHeader, placeColumns, drawCells } from './DataGrid.js';

class TreeGridRow extends TreeViewRow {
	constructor(tree) {
		super(tree);
		/** Text of the cells drawn so far, fitted to their columns (see drawCells). */
		this._cells = [];
		this._cellsFor = -1;
	}

	bind(index, entry) {
		super.bind(index, entry);
		this._cells.length = 0;
	}

	render(skin) {
		const entry = this.entry;
		if (!entry) return;
		const grid = this._tree._grid, font = grid.font ?? skin.defaultFont;
		skin.drawListBoxLine(this, this.selected, this.even);
		if (this._cellsFor !== grid._cellRevision || this._cellsFont !== font) {
			this._cells.length = 0;
			this._cellsFor = grid._cellRevision;
			this._cellsFont = font;
		}
		// The first column starts after the indent and the expander.
		drawCells(skin, this, grid._columns, entry.node, font, this.selected ? skin.colors.selectionText : grid.textColor ?? skin.colors.label.default, this.textX - 4);
	}
}

/** The scrolling body of a TreeGrid: a TreeView whose rows draw columns. */
class TreeGridBody extends TreeView {
	constructor(grid) {
		super(grid);
		this._grid = grid;
		this.dock = Pos.Fill;
		this.set({ margin: [0, 0, 0, 0] });
		this.frame = 0;
	}
	createRow() { return new TreeGridRow(this); }
	render(_skin) {}
	_contentWidthFor(_skin, _font) { return this._grid._contentWidth; }
	_children(node) {
		const list = super._children(node);
		const grid = this._grid;
		return grid._sortColumn && grid._sortDir && list.length > 1 ? grid._sortedChildren(node, list) : list;
	}
}

/**
 * A tree with columns: a scene outliner with type and visibility, a profiler's call tree
 * with times, a file tree with sizes. It is a TreeView (virtualised, opened and closed in
 * place) under a DataGrid's header (columns that resize, auto-fit and sort), drawing only
 * the columns in view.
 *
 *     const grid = new TreeGrid(parent);
 *     grid.columns = [{ title: 'Name', key: 'name' }, { title: 'Self ms', key: 'self', width: 80, align: 'right' }];
 *     grid.setModel(profile, { children: n => n.calls });
 *
 * The first column carries the indent and the expander. Columns read a node as grid columns
 * read a row (`key`, `get`, `format`), or the model gives the values (`value(node, column,
 * index)`). Sorting by a column orders the children of every node, each list when it is
 * first shown.
 */
export class TreeGrid extends Base {
	constructor(parent, name) {
		super(parent, name);
		/** @type {GridColumn[]} */
		this._columns = [];
		this._sortColumn = null;
		this._sortDir = 0;
		/** Node → its children in sorted order, for the nodes shown since the sort changed. */
		this._sorted = new Map();
		this._cellRevision = 0;
		this._contentWidth = 0;
		this._model = null;
		/** Font of the cells; null uses the skin's. */
		this.font = null;
		/** Colour of the cell text; null uses the skin's. */
		this.textColor = null;

		this.onSort = new Event();
		this.onColumnResized = new Event();
		this.onSelect = new Event();
		this.onActivate = new Event();
		this.onExpand = new Event();
		this.onCollapse = new Event();
		this.onNodeRightClicked = new Event();

		this.set({ padding: [1, 1, 1, 1] });
		this._header = new GridHeader(this);
		this._body = new TreeGridBody(this);
		this._body._hbar.onBarMoved.add(() => this._header.invalidate());
		for (const event of ['onSelect', 'onActivate', 'onExpand', 'onCollapse', 'onNodeRightClicked']) {
			this._body[event].add((_body, info) => this[event].call(this, info));
		}
		this.#bind();
		this.setColumns([{ title: 'Name' }]);
	}

	// ------------------------------------------------------------------------------------------
	// the tree

	/** Root of the default model (TreeViewNode); its children are the top-level rows. */
	get root() { return this._body.root; }
	/** The TreeView doing the rows, for anything not passed through here. */
	get tree() { return this._body; }

	/**
	 * Shows an object graph. `model` is a TreeModel (children, and optionally hasChildren,
	 * parent, text) that may also give cell values: `value(node, column, columnIndex)`.
	 */
	setModel(root, model) {
		this._model = model;
		this._sorted.clear();
		this.#bind();
		this._body.setModel(root, { ...model, text: model.text ?? (node => this._columns[0]?.text(node, 0) ?? '') });
	}

	/** Where columns without a `get` of their own find their values. */
	#bind() {
		const model = this._model;
		const source = model
			? (node, column, i) => (model.value ? model.value(node, column, i) : column.key !== undefined ? node?.[column.key] : i === 0 && model.text ? model.text(node) : '')
			// Nodes of the default model: their text, then what their userData holds.
			: (node, column, i) => (column.key !== undefined ? node?.userData?.[column.key] ?? node?.[column.key] : i === 0 ? node?.text : '');
		for (const column of this._columns) column.source = source;
	}

	/** Rebuilds the rows after the data changed. */
	refresh() {
		this._sorted.clear();
		this._cellRevision++;
		this._body.refresh();
	}

	get showRoot() { return this._body.showRoot; }
	set showRoot(b) { this._body.showRoot = b; this._body.refresh(); }
	get multiSelect() { return this._body.multiSelect; }
	set multiSelect(b) { this._body.multiSelect = b; }
	/** Rows showing: the nodes that are not inside a closed one. */
	get rowCount() { return this._body.rowCount; }
	entryAt(index) { return this._body.entryAt(index); }
	nodeAt(index) { return this._body.nodeAt(index); }
	isExpanded(node) { return this._body.isExpanded(node); }
	expand(node) { this._body.expand(node); }
	collapse(node) { this._body.collapse(node); }
	toggle(node) { this._body.toggle(node); }
	reveal(node) { return this._body.reveal(node); }
	expandAll() { this._body.expandAll(); }
	collapseAll() { this._body.collapseAll(); }
	select(node, add = false) { this._body.select(node, add); }
	unselectAll() { this._body.unselectAll(); }
	isSelected(node) { return this._body.isSelected(node); }
	get selectedNode() { return this._body.selectedNode; }
	get selectedNodes() { return this._body.selectedNodes; }
	focus() { this._body.focus(); }

	// ------------------------------------------------------------------------------------------
	// columns

	/** @returns {GridColumn[]} */
	get columns() { return this._columns; }
	/** @param {(import('./DataGrid.js').ColumnSpec|GridColumn)[]} specs */
	set columns(specs) { this.setColumns(specs); }

	setColumns(specs) {
		this._columns = specs.map(s => (s instanceof GridColumn ? s : new GridColumn(s)));
		this.#bind();
		for (const child of [...this._header.children]) child.dispose();
		for (const column of this._columns) new ColumnHeader(this._header, column);
		if (this._sortColumn && !this._columns.includes(this._sortColumn)) { this._sortColumn = null; this._sortDir = 0; }
		this.refresh();
		this.invalidate();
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
		let w = r.measureText(font, column.title).x + 8 + 18;
		for (const row of /** @type {TreeGridRow[]} */ (this._body.visibleRows)) {
			if (row.entry) w = Math.max(w, r.measureText(font, column.text(row.entry.node, i)).x + 10 + (i === 0 ? row.textX - 4 : 0));
		}
		this.setColumnWidth(column, Math.ceil(w));
	}

	get headerVisible() { return !this._header.hidden; }
	set headerVisible(b) { this._header.hidden = !b; }

	get sortColumn() { return this._sortColumn; }
	/** 1 ascending, -1 descending, 0 as the model gives them. */
	get sortDirection() { return this._sortDir; }

	/** Orders the children of every node by a column (index, key, title or GridColumn); direction 0 restores the model's order. */
	sortBy(which, direction = 1) {
		const column = direction ? this.column(which) : null;
		this._sortColumn = column;
		this._sortDir = column ? Math.sign(direction) : 0;
		this._sorted.clear();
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

	/** @internal The children of `node` in the order they show. */
	_sortedChildren(node, list) {
		const column = this._sortColumn, dir = this._sortDir;
		if (!column || !dir || list.length < 2) return list;
		let sorted = this._sorted.get(node);
		if (sorted && sorted.length === list.length) return sorted;
		const ci = this._columns.indexOf(column), custom = column.compare, compare = custom ?? keyCompare;
		const keys = list.map(child => { const v = column.value(child, ci); return custom ? v : sortKey(v); });
		const order = list.map((_, i) => i).sort((a, b) => compare(keys[a], keys[b]) * dir || a - b);
		sorted = order.map(i => list[i]);
		this._sorted.set(node, sorted);
		return sorted;
	}

	// ------------------------------------------------------------------------------------------
	// layout & drawing

	render(skin) { if (this.shouldDrawBackground) skin.drawListBox(this); }

	onScaleChanged() {
		super.onScaleChanged();
		this._cellRevision++;
	}

	layout(skin) {
		const font = this.font ?? skin.defaultFont;
		this._body.font = this.font;
		this._body.textColor = this.textColor;
		this._header.height = Math.ceil(skin.renderer.measureText(font, 'Mg').y) + 10;
		this.#resolveColumns();
		super.layout(skin);
	}

	postLayout(_skin) {
		// The view width is only known once the scroll bars have settled.
		this.#resolveColumns();
		this._header.invalidate();
	}

	#resolveColumns() {
		const view = Math.max(0, this._body.viewSize[0]), [moved, total] = placeColumns(this._columns, view);
		if (moved) {
			this._cellRevision++;
			for (const row of this._body.visibleRows) row.redraw();
		}
		const width = total > view ? total : 0;
		if (width !== this._contentWidth) {
			this._contentWidth = width;
			this._body.invalidate();
		}
	}
}
