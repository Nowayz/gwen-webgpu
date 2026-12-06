import { Event } from '../core/Event.js';
import { Platform } from '../core/State.js';
import { Input } from '../input/Input.js';
import { Base } from './Base.js';
import { VirtualList } from './VirtualList.js';

const INDENT = 16;
const EXPANDER = 16;
/** How many rows a typed letter looks through for a match: a key must not take a second on a million rows. */
const TYPE_AHEAD_ROWS = 20000;
const EMPTY = Object.freeze([]);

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
		if (down && this._row.entry) this._row._tree.toggle(this._row.entry.node, this._row.index);
	}
}

/** @internal One visible line of a TreeView; TreeGrid draws columns on it. */
export class TreeViewRow extends Base {
	constructor(tree) {
		super(tree);
		this._tree = tree;
		/** What the row shows: { node, depth, hasChildren, expanded }. */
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

	/** Where the text starts: past the indent and the expander. */
	get textX() { return 4 + (this.entry?.depth ?? 0) * INDENT + EXPANDER + 3; }

	layout(_skin) {
		const depth = this.entry?.depth ?? 0;
		this._expander.setBounds(4 + depth * INDENT, Math.round((this._h - EXPANDER) / 2), EXPANDER, EXPANDER);
	}

	render(skin) {
		const entry = this.entry;
		if (!entry) return;
		skin.drawListBoxLine(this, this.selected, true);
		const tree = this._tree, r = skin.renderer, font = tree.font ?? skin.defaultFont;
		const lineHeight = r.measureText(font, 'Mg').y;
		r.setDrawColor(this.selected ? skin.colors.selectionText : tree.textColor ?? skin.colors.label.default);
		r.renderText(font, this.textX, Math.round((this._h - lineHeight) / 2), tree.model.text(entry.node));
	}

	onMouseClickLeft(_x, _y, down) {
		if (down && this.entry) this._tree._click(this.index);
	}
	onMouseDoubleClickLeft(_x, _y) {
		if (!this.entry) return;
		if (this.entry.hasChildren) this._tree.toggle(this.entry.node, this.index);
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
 * scene graph or file system with millions of nodes stays fast.
 *
 * The rows are kept as two flat arrays (the node and a word of depth and
 * flags per row), not an object each. Opening or closing a node puts its
 * descendants into those arrays or takes them out; nothing else is walked
 * again, so it costs what that node shows, whatever the size of the tree.
 * Only refresh(), expandAll() and collapseAll() go over the whole of it.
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
		/** The node of each row, top to bottom. @type {any[]} */
		this._nodes = [];
		/** Per row: depth << 2 | has children << 1 | expanded. @type {number[]} */
		this._meta = [];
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

	/** Opens `node`. `at` is its row, where the caller knows it. */
	expand(node, at = -1) {
		if (this.isExpanded(node) || !this.model.hasChildren(node)) return;
		this.#setExpanded(node, true);
		this.onExpand.call(this, { node });
		this.#opened(node, at);
	}

	collapse(node, at = -1) {
		if (!this.isExpanded(node) || node === this._rootNode) return;
		this.#setExpanded(node, false);
		this.onCollapse.call(this, { node });
		this.#closed(node, at);
	}

	toggle(node, at = -1) {
		if (this.isExpanded(node)) this.collapse(node, at); else this.expand(node, at);
	}

	/** Expands every ancestor of `node` (found by search from the root unless the model knows parents) and scrolls to it. */
	reveal(node) {
		const path = this.#pathTo(node);
		if (!path) return false;
		this.#flatten();
		for (const n of path.slice(0, -1)) {
			if (this.isExpanded(n)) continue;
			this.#setExpanded(n, true);
			this.#opened(n, -1);
		}
		this.#flatten();
		this.scrollToIndex(this._nodes.indexOf(node));
		return true;
	}

	expandAll() {
		const model = this.model, hasChildren = model.hasChildren, getChildren = model.children;
		const expanded = this._expanded, isNodeModel = this._rootNode instanceof TreeViewNode;
		const stack = [this._rootNode];
		while (stack.length) {
			const n = stack.pop();
			if (!hasChildren(n)) continue;
			if (isNodeModel && n instanceof TreeViewNode) n.expanded = true;
			expanded.add(n);
			const kids = getChildren(n);
			if (!kids) continue;
			for (let i = 0; i < kids.length; i++) {
				const c = kids[i];
				if (hasChildren(c)) stack.push(c);
			}
		}
		this.refresh();
	}

	collapseAll() {
		for (const n of this._expanded) if (n !== this._rootNode && n instanceof TreeViewNode) n.expanded = false;
		this._expanded = new Set([this._rootNode]);
		// Nodes of the default model keep the flag themselves, set or not through the view.
		if (this._rootNode instanceof TreeViewNode) {
			const stack = [...this._rootNode.children];
			while (stack.length) {
				const n = stack.pop();
				if (!(n instanceof TreeViewNode) || !n.expanded) continue;
				n.expanded = false;
				for (const c of n.children) stack.push(c);
			}
		}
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
			for (const c of this._children(n)) stack.push([c, [...path, c]]);
		}
		return null;
	}

	// ------------------------------------------------------------------------------------------
	// the rows

	/** @internal The children of a node, in the order they show. */
	_children(node) {
		const list = this.model.children(node);
		return list == null ? EMPTY : Array.isArray(list) ? list : [...list];
	}

	/** Rows showing: the nodes that are not inside a closed one. */
	get rowCount() {
		this.#flatten();
		return super.rowCount;
	}
	set rowCount(n) { super.rowCount = n; }

	/** The row at `index`: { node, depth, hasChildren, expanded }, or null. */
	entryAt(index) {
		this.#flatten();
		if (index < 0 || index >= this._nodes.length) return null;
		const m = this._meta[index];
		return { node: this._nodes[index], depth: m >> 2, hasChildren: (m & 2) !== 0, expanded: (m & 1) !== 0 };
	}
	/** The node shown by row `index`. */
	nodeAt(index) {
		this.#flatten();
		return this._nodes[index] ?? null;
	}
	/** The row that shows `node`, or -1 while it is inside a closed node. */
	indexOf(node) {
		this.#flatten();
		return this._nodes.indexOf(node);
	}

	/**
	 * The visible rows, top to bottom, as an array of entries. Made on request, an object per
	 * row: with many rows, use rowCount and entryAt() instead.
	 */
	get entries() {
		this.#flatten();
		return this._nodes.map((_, i) => this.entryAt(i));
	}

	/** Appends the rows under `start` (not `start` itself), which is at `depth` - 1, to `nodes` and `meta`. */
	#walk(start, depth, nodes, meta) {
		const model = this.model, hasChildren = model.hasChildren;
		const expanded = this._expanded, root = this._rootNode;
		const isNodeModel = root instanceof TreeViewNode;
		// The lists being gone through, innermost last, and how far each has got. No recursion:
		// a tree may be deeper than the stack.
		const lists = [this._children(start)], at = [0];
		while (lists.length) {
			const top = lists.length - 1, list = lists[top], len = list.length;
			const depthBits = (depth + top) << 2;
			let i = at[top];
			while (i < len) {
				const node = list[i++];
				const has = !!hasChildren(node);
				if (!has) {
					nodes.push(node);
					meta.push(depthBits);
					continue;
				}
				const open = node === root ? true : (isNodeModel && node instanceof TreeViewNode) ? node.expanded : expanded.has(node);
				nodes.push(node);
				meta.push(depthBits | (open ? 3 : 2));
				if (open) {
					at[top] = i;
					lists.push(this._children(node));
					at.push(0);
					break;
				}
			}
			if (lists.length - 1 === top) {
				lists.pop();
				at.pop();
			}
		}
	}

	#flatten() {
		if (!this._flatDirty) return;
		this._flatDirty = false;
		const cursorNode = this._nodes[this._cursor], anchorNode = this._nodes[this._anchor];
		const nodes = [], meta = [], root = this._rootNode;
		if (this.showRoot) {
			const has = !!this.model.hasChildren(root);
			nodes.push(root);
			meta.push(has ? 3 : 0);
			if (has) this.#walk(root, 1, nodes, meta);
		} else {
			this.#walk(root, 0, nodes, meta);
		}
		this._nodes = nodes;
		this._meta = meta;
		this._cursor = cursorNode === undefined ? -1 : nodes.indexOf(cursorNode);
		this._anchor = anchorNode === undefined ? -1 : nodes.indexOf(anchorNode);
		this.#rowsChanged();
	}

	/** The rows are other rows now: show them, without going over the tree again. */
	#rowsChanged() {
		this.setRowCount(this._nodes.length, true);
		super.refresh();
	}

	/**
	 * The row of `node` for opening or closing it there: -1 when it does not show, -2 when it
	 * shows more than once (a model without parents may hand the same object out twice), which
	 * is left to a full rebuild.
	 */
	#find(node, at) {
		const nodes = this._nodes;
		if (this.model.parent && at >= 0 && nodes[at] === node) return at;
		const first = nodes.indexOf(node);
		if (first < 0 || this.model.parent) return first;
		return nodes.indexOf(node, first + 1) < 0 ? first : -2;
	}

	#opened(node, at) {
		if (this._flatDirty) return;
		const i = this.#find(node, at);
		if (i === -2) return void this.refresh();
		if (i < 0) return;
		const nodes = [], meta = [];
		this.#walk(node, (this._meta[i] >> 2) + 1, nodes, meta);
		this._meta[i] |= 3;
		this.#splice(i + 1, 0, nodes, meta);
	}

	#closed(node, at) {
		if (this._flatDirty) return;
		const i = this.#find(node, at);
		if (i === -2) return void this.refresh();
		if (i < 0) return;
		const meta = this._meta, n = meta.length, depth = meta[i] >> 2;
		let end = i + 1;
		while (end < n && meta[end] >> 2 > depth) end++;
		meta[i] &= ~1;
		this.#splice(i + 1, end - i - 1, EMPTY, EMPTY);
	}

	/** Takes `remove` rows out at `at` and puts `nodes` in there. */
	#splice(at, remove, nodes, meta) {
		const add = nodes.length;
		if (remove) {
			this._nodes.splice(at, remove);
			this._meta.splice(at, remove);
		}
		if (add && add <= 30000) {
			this._nodes.splice(at, 0, ...nodes);
			this._meta.splice(at, 0, ...meta);
		} else if (add) {
			// Too many to pass as arguments.
			this._nodes = this._nodes.slice(0, at).concat(nodes, this._nodes.slice(at));
			this._meta = this._meta.slice(0, at).concat(meta, this._meta.slice(at));
		}
		// The cursor stays on its row; one inside what closed goes to the node that closed.
		const moved = c => (c >= at + remove ? c + add - remove : c >= at ? at - 1 : c);
		this._cursor = moved(this._cursor);
		this._anchor = moved(this._anchor);
		this.#rowsChanged();
	}

	/** @internal Width of the content, where it is wider than the view; TreeGrid has its columns decide. */
	_contentWidthFor(skin, font) {
		// Wide enough for the widest visible row.
		let widest = 0;
		const [first, last] = this.visibleRange;
		for (let i = Math.max(0, first); i <= last && i < this._nodes.length; i++) {
			widest = Math.max(widest, 4 + (this._meta[i] >> 2) * INDENT + EXPANDER + 6 + skin.renderer.measureText(font, this.model.text(this._nodes[i])).x);
		}
		return widest > this.viewSize[0] ? Math.ceil(widest) : 0;
	}

	layout(skin) {
		this.#flatten();
		const font = this.font ?? skin.defaultFont;
		this.rowHeight = Math.max(EXPANDER + 2, Math.ceil(skin.renderer.measureText(font, 'Mg').y) + 6);
		this.contentWidth = this._contentWidthFor(skin, font);
		super.layout(skin);
	}

	createRow() { return new TreeViewRow(this); }
	bindRow(row, index) { row.bind(index, this.entryAt(index)); }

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
			this._cursor = this._anchor = this._nodes.indexOf(node);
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
		this.#flatten();
		const nodes = this._nodes;
		if (index < 0 || index >= nodes.length) return;
		const node = nodes[index];
		if (this.multiSelect && Input.isShiftDown && this._anchor >= 0) {
			if (!Input.isControlDown) this._selection.clear();
			const [a, b] = this._anchor < index ? [this._anchor, index] : [index, this._anchor];
			for (let k = a; k <= b; k++) this._selection.add(nodes[k]);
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
		this.#flatten();
		const n = this._nodes.length;
		if (n) this._click(Math.min(Math.max(to, 0), n - 1), true);
		return true;
	}
	onKeyUp(down) { return down ? this.#move(this._cursor < 0 ? 0 : this._cursor - 1) : true; }
	onKeyDown(down) { return down ? this.#move(this._cursor + 1) : true; }
	onKeyHome(down) { return down ? this.#move(0) : true; }
	onKeyEnd(down) { return down ? this.#move(Infinity) : true; }
	onKeyPageUp(down) { return down ? this.#move(this._cursor - this.pageRows) : true; }
	onKeyPageDown(down) { return down ? this.#move(Math.max(0, this._cursor) + this.pageRows) : true; }

	// Right opens a node, then steps to its first child; Left closes it, then steps to the parent.
	onKeyRight(down) {
		if (!down) return true;
		const e = this.entryAt(this._cursor);
		if (!e?.hasChildren) return true;
		if (!e.expanded) this.expand(e.node, this._cursor);
		else this.#move(this._cursor + 1);
		return true;
	}
	onKeyLeft(down) {
		if (!down) return true;
		const e = this.entryAt(this._cursor);
		if (!e) return true;
		if (e.expanded) return this.collapse(e.node, this._cursor), true;
		for (let i = this._cursor - 1; i >= 0; i--) if (this._meta[i] >> 2 < e.depth) return this.#move(i);
		return true;
	}
	onKeyReturn(down) {
		if (!down) this.activate(this.nodeAt(this._cursor));
		return true;
	}
	onKeySpace(down) {
		const e = this.entryAt(this._cursor);
		if (down && e?.hasChildren) this.toggle(e.node, this._cursor);
		return true;
	}

	// Type-ahead over the visible rows.
	onChar(char) {
		if (char === ' ') return true;
		const now = Platform.now();
		this._typed = now - this._typedAt < 1 ? this._typed + char.toLowerCase() : char.toLowerCase();
		this._typedAt = now;
		this.#flatten();
		const nodes = this._nodes, n = nodes.length, start = Math.max(0, this._cursor), reach = Math.min(n, TYPE_AHEAD_ROWS);
		for (let k = this._typed.length > 1 ? 0 : 1; k <= reach; k++) {
			const i = (start + k) % n;
			if (String(this.model.text(nodes[i])).toLowerCase().startsWith(this._typed)) return this.#move(i);
		}
		return true;
	}
}
