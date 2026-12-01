import { Event } from '../core/Event.js';
import { Platform } from '../core/State.js';
import { Input } from '../input/Input.js';
import { Base } from './Base.js';
import { VirtualList } from './VirtualList.js';

const INDENT = 16;
const EXPANDER = 16;

/** A node of the default TreeView model. */
export class TreeViewNode {
	constructor(text = '', userData = null) {
		this.text = String(text);
		this.userData = userData;
		/** @type {TreeViewNode[]} */
		this.children = [];
		this.parent = null;
		this.expanded = false;
	}

	/** Appends a child node and returns it. */
	add(text, userData = null) {
		const node = text instanceof TreeViewNode ? text : new TreeViewNode(text, userData);
		node.parent = this;
		this.children.push(node);
		return node;
	}

	remove(node) {
		const i = this.children.indexOf(node);
		if (i >= 0) this.children.splice(i, 1);
		node.parent = null;
	}
}

/**
 * How a TreeView reads its data. Any object graph works: pass functions that
 * return a node's children and text. Expansion state is kept by the view, so
 * the data needs no extra fields.
 * @typedef {object} TreeModel
 * @property {(node: any) => any[]} children
 * @property {(node: any) => string} text
 * @property {(node: any) => boolean} [hasChildren] cheaper test, for lazily loaded children
 * @property {(node: any) => any} [parent] a node's parent, where the data knows it: revealing a node
 *   then follows the parents instead of searching the whole tree
 */

/** @type {TreeModel} */
const NODE_MODEL = {
	children: n => n.children,
	text: n => n.text,
	hasChildren: n => n.children.length > 0,
	parent: n => n.parent,
};

class Expander extends Base {
	constructor(row) {
		super(row);
		this._row = row;
		this.mouseInputEnabled = true;
	}
	render(skin) {
		if (this._row.entry?.hasChildren) skin.drawTreeButton(this, this._row.entry.expanded);
	}
	onMouseClickLeft(_x, _y, down) {
		if (down && this._row.entry) this._row._tree.toggle(this._row.entry.node);
	}
}

class TreeViewRow extends Base {
	constructor(tree) {
		super(tree);
		this._tree = tree;
		/** The flattened entry shown: { node, depth, hasChildren, expanded }. */
		this.entry = null;
		this.index = -1;
		this.mouseInputEnabled = true;
		this._expander = new Expander(this);
	}

	get selected() { return !!this.entry && this._tree.isSelected(this.entry.node); }
	get even() { return (this.index & 1) === 0; }
	get parentHasFocus() { return this._tree.containsFocus; }

	bind(index, entry) {
		this.index = index;
		this.entry = entry;
		this.invalidate();
	}

	layout(_skin) {
		const depth = this.entry?.depth ?? 0;
		this._expander.setBounds(4 + depth * INDENT, Math.round((this._h - EXPANDER) / 2), EXPANDER, EXPANDER);
	}

	render(skin) {
		const entry = this.entry;
		if (!entry) return;
		skin.drawListBoxLine(this, this.selected, true);
		const tree = this._tree, r = skin.renderer, font = tree.font ?? skin.defaultFont;
		const x = 4 + entry.depth * INDENT + EXPANDER + 3;
		const lineHeight = r.measureText(font, 'Mg').y;
		r.setDrawColor(this.selected ? skin.colors.selectionText : tree.textColor ?? skin.colors.label.default);
		r.renderText(font, x, Math.round((this._h - lineHeight) / 2), tree.model.text(entry.node));
	}

	onMouseClickLeft(_x, _y, down) {
		if (down && this.entry) this._tree._click(this.index);
	}
	onMouseDoubleClickLeft(_x, _y) {
		if (!this.entry) return;
		if (this.entry.hasChildren) this._tree.toggle(this.entry.node);
		else this._tree.activate(this.entry.node);
	}
	onMouseClickRight(_x, _y, down) {
		if (!down || !this.entry) return;
		if (!this.selected) this._tree._click(this.index);
		this._tree.onNodeRightClicked.call(this._tree, { node: this.entry.node });
	}
}

/**
 * A tree for large hierarchies. Only the expanded part of the tree is
 * flattened into rows, and only the rows on screen exist as controls, so a
 * scene graph or file system with hundreds of thousands of nodes stays fast.
 *
 * TreeControl (GWEN's) builds a control per node and can host arbitrary
 * controls in nodes, as PropertyTree does; TreeView trades that flexibility
 * for scale.
 *
 *     const tree = new TreeView(parent);
 *     const folder = tree.root.add('Assets');
 *     folder.add('mesh.glb');
 *     // or show your own objects:
 *     tree.setModel(scene, { children: o => o.children, text: o => o.name || o.type });
 */
export class TreeView extends VirtualList {
	constructor(parent, name) {
		super(parent, name);
		/** Root of the default model; its children are the top-level nodes. */
		this.root = new TreeViewNode('root');
		this.root.expanded = true;
		/** @type {TreeModel} */
		this.model = NODE_MODEL;
		this._rootNode = this.root;
		/** Show the root node itself as a row. */
		this.showRoot = false;
		this._expanded = new Set([this.root]);
		/** @type {{ node: any, depth: number, hasChildren: boolean, expanded: boolean }[]} */
		this._flat = [];
		this._flatDirty = true;
		this._selection = new Set();
		this._cursor = -1;
		this._anchor = -1;
		/** Allow selecting several nodes (Ctrl toggles, Shift selects a range). */
		this.multiSelect = false;
		this.font = null;
		this.textColor = null;

		this.onSelect = new Event();
		this.onActivate = new Event();
		this.onExpand = new Event();
		this.onCollapse = new Event();
		this.onNodeRightClicked = new Event();

		this.keyboardInputEnabled = true;
		this.tabable = true;
		this.set({ margin: [1, 1, 1, 1] });
		this.frame = 1;
		this.setScroll(true, true);
		this._typed = '';
		this._typedAt = -Infinity;
	}

	/** Shows an object graph through `model` (see TreeModel), starting at `root`. */
	setModel(root, model) {
		this._rootNode = root;
		this.model = { hasChildren: n => (model.children(n)?.length ?? 0) > 0, ...model };
		this._expanded = new Set([root]);
		this._selection.clear();
		this._cursor = this._anchor = -1;
		this.refresh();
	}

	/** Rebuilds the rows after the data changed. */
	refresh() {
		this._flatDirty = true;
		super.refresh();
	}

	render(skin) { if (this.shouldDrawBackground) skin.drawTreeControl(this); }

	// ------------------------------------------------------------------------------------------
	// expansion

	isExpanded(node) { return node === this._rootNode ? true : node instanceof TreeViewNode ? node.expanded : this._expanded.has(node); }

	#setExpanded(node, b) {
		if (node instanceof TreeViewNode) node.expanded = b;
		if (b) this._expanded.add(node); else this._expanded.delete(node);
	}

	expand(node) {
		if (this.isExpanded(node) || !this.model.hasChildren(node)) return;
		this.#setExpanded(node, true);
		this.onExpand.call(this, { node });
		this.refresh();
	}

	collapse(node) {
		if (!this.isExpanded(node) || node === this._rootNode) return;
		this.#setExpanded(node, false);
		this.onCollapse.call(this, { node });
		this.refresh();
	}

	toggle(node) {
		if (this.isExpanded(node)) this.collapse(node); else this.expand(node);
	}

	/** Expands every ancestor of `node` (found by search from the root) and scrolls to it. */
	reveal(node) {
		const path = this.#pathTo(node);
		if (!path) return false;
		for (const n of path.slice(0, -1)) this.#setExpanded(n, true);
		this.refresh();
		this.#flatten();
		this.scrollToIndex(this._flat.findIndex(e => e.node === node));
		return true;
	}

	expandAll() {
		const walk = n => {
			if (!this.model.hasChildren(n)) return;
			this.#setExpanded(n, true);
			for (const c of this.model.children(n)) walk(c);
		};
		walk(this._rootNode);
		this.refresh();
	}

	collapseAll() {
		for (const n of [...this._expanded]) if (n !== this._rootNode) this.#setExpanded(n, false);
		const walk = n => { if (n instanceof TreeViewNode) { n.expanded = n === this._rootNode; n.children.forEach(walk); } };
		walk(this._rootNode);
		this.refresh();
	}

	#pathTo(target) {
		const up = this.model.parent;
		if (up) {
			const path = [];
			for (let n = target; n != null; n = up(n)) {
				path.unshift(n);
				if (n === this._rootNode) return path;
			}
			return null;
		}
		/** @type {[any, any[]][]} */
		const stack = [[this._rootNode, [this._rootNode]]];
		while (stack.length) {
			const [n, path] = stack.pop();
			if (n === target) return path;
			for (const c of this.model.children(n) ?? []) stack.push([c, [...path, c]]);
		}
		return null;
	}

	// ------------------------------------------------------------------------------------------
	// flattening

	/** The visible entries, top to bottom. */
	get entries() {
		this.#flatten();
		return this._flat;
	}

	#flatten() {
		if (!this._flatDirty) return;
		const flat = [], model = this.model;
		const cursorNode = this._flat[this._cursor]?.node, anchorNode = this._flat[this._anchor]?.node;
		const visit = (node, depth) => {
			const hasChildren = model.hasChildren(node), expanded = hasChildren && this.isExpanded(node);
			flat.push({ node, depth, hasChildren, expanded });
			if (expanded) for (const c of model.children(node)) visit(c, depth + 1);
		};
		if (this.showRoot) visit(this._rootNode, 0);
		else for (const c of model.children(this._rootNode) ?? []) visit(c, 0);
		this._flat = flat;
		this._flatDirty = false;
		this._cursor = cursorNode === undefined ? -1 : flat.findIndex(e => e.node === cursorNode);
		this._anchor = anchorNode === undefined ? -1 : flat.findIndex(e => e.node === anchorNode);
		this.rowCount = flat.length;
	}

	layout(skin) {
		this.#flatten();
		const font = this.font ?? skin.defaultFont;
		this.rowHeight = Math.max(EXPANDER + 2, Math.ceil(skin.renderer.measureText(font, 'Mg').y) + 6);
		// Wide enough for the deepest visible row.
		let widest = 0;
		const [first, last] = this.visibleRange;
		for (let i = first; i <= last; i++) {
			const e = this._flat[i];
			if (e) widest = Math.max(widest, 4 + e.depth * INDENT + EXPANDER + 6 + skin.renderer.measureText(font, this.model.text(e.node)).x);
		}
		this.contentWidth = widest > this.viewSize[0] ? Math.ceil(widest) : 0;
		super.layout(skin);
	}

	createRow() { return new TreeViewRow(this); }
	bindRow(row, index) { row.bind(index, this._flat[index] ?? null); }

	// ------------------------------------------------------------------------------------------
	// selection

	isSelected(node) { return this._selection.has(node); }
	get selectedNodes() { return [...this._selection]; }
	get selectedNode() { return this._selection.values().next().value ?? null; }

	/** Selects `node`, revealing it. */
	select(node, add = false) {
		if (!add) this._selection.clear();
		if (node != null) {
			this.reveal(node);
			this._selection.add(node);
			this._cursor = this._anchor = this._flat.findIndex(e => e.node === node);
		}
		this.#changed(node);
	}

	unselectAll() {
		this._selection.clear();
		this.#changed(null);
	}

	#changed(node) {
		for (const row of this.visibleRows) row.redraw();
		this.onSelect.call(this, { node });
	}

	_click(index, fromKeyboard = false) {
		const flat = this.entries, entry = flat[index];
		if (!entry) return;
		const node = entry.node;
		if (this.multiSelect && Input.isShiftDown && this._anchor >= 0) {
			if (!Input.isControlDown) this._selection.clear();
			const [a, b] = this._anchor < index ? [this._anchor, index] : [index, this._anchor];
			for (let k = a; k <= b; k++) this._selection.add(flat[k].node);
			this._cursor = index;
		} else if (this.multiSelect && Input.isControlDown && !fromKeyboard) {
			if (this._selection.has(node)) this._selection.delete(node); else this._selection.add(node);
			this._cursor = this._anchor = index;
		} else {
			this._selection.clear();
			this._selection.add(node);
			this._cursor = this._anchor = index;
		}
		this.scrollToIndex(index);
		this.#changed(node);
	}

	activate(node) { if (node != null) this.onActivate.call(this, { node }); }

	// ------------------------------------------------------------------------------------------
	// keyboard

	#move(to) {
		const n = this.entries.length;
		if (n) this._click(Math.min(Math.max(to, 0), n - 1), true);
		return true;
	}
	onKeyUp(down) { return down ? this.#move(this._cursor < 0 ? 0 : this._cursor - 1) : true; }
	onKeyDown(down) { return down ? this.#move(this._cursor + 1) : true; }
	onKeyHome(down) { return down ? this.#move(0) : true; }
	onKeyEnd(down) { return down ? this.#move(this.entries.length - 1) : true; }
	onKeyPageUp(down) { return down ? this.#move(this._cursor - this.pageRows) : true; }
	onKeyPageDown(down) { return down ? this.#move(Math.max(0, this._cursor) + this.pageRows) : true; }

	// Right opens a node, then steps to its first child; Left closes it, then steps to the parent.
	onKeyRight(down) {
		if (!down) return true;
		const e = this.entries[this._cursor];
		if (!e?.hasChildren) return true;
		if (!e.expanded) this.expand(e.node);
		else this.#move(this._cursor + 1);
		return true;
	}
	onKeyLeft(down) {
		if (!down) return true;
		const flat = this.entries, e = flat[this._cursor];
		if (!e) return true;
		if (e.expanded) return this.collapse(e.node), true;
		for (let i = this._cursor - 1; i >= 0; i--) if (flat[i].depth < e.depth) return this.#move(i);
		return true;
	}
	onKeyReturn(down) {
		if (!down) this.activate(this.entries[this._cursor]?.node ?? null);
		return true;
	}
	onKeySpace(down) {
		const e = this.entries[this._cursor];
		if (down && e?.hasChildren) this.toggle(e.node);
		return true;
	}

	// Type-ahead over the visible rows.
	onChar(char) {
		if (char === ' ') return true;
		const now = Platform.now();
		this._typed = now - this._typedAt < 1 ? this._typed + char.toLowerCase() : char.toLowerCase();
		this._typedAt = now;
		const flat = this.entries, n = flat.length, start = Math.max(0, this._cursor);
		for (let k = this._typed.length > 1 ? 0 : 1; k <= n; k++) {
			const i = (start + k) % n;
			if (String(this.model.text(flat[i].node)).toLowerCase().startsWith(this._typed)) return this.#move(i);
		}
		return true;
	}
}

