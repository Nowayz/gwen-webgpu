import { Key, Pos } from '../core/types.js';
import { Event } from '../core/Event.js';
import { Input } from '../input/Input.js';
import { Base } from './Base.js';
import { Button } from './Button.js';
import { ScrollControl } from './ScrollControl.js';

const INDENT = 14;

class OpenToggleButton extends Button {
	constructor(parent) {
		super(parent);
		this.isToggle = true;
	}
	renderFocus(_skin) {}
	render(skin) { skin.drawTreeButton(this, this._toggleState); }
}

class TreeNodeText extends Button {
	constructor(parent) {
		super(parent);
		this.alignment = Pos.Left | Pos.CenterV;
		this.shouldDrawBackground = false;
		this.height = 16;
	}
	updateColours() {
		const skin = this.skin.colors;
		this.textColor = this.disabled ? skin.button.disabled
			: this._depressed || this._toggleState ? skin.tree.selected
			: this.isHovered ? skin.tree.hover : skin.tree.normal;
	}
}

/** One expandable entry of a tree (Gwen::Controls::TreeNode). */
export class TreeNode extends Base {
	constructor(parent, name) {
		super(parent, name);
		this._treeControl = null;
		this._toggle = null;
		this._title = null;
		this._root = false;
		this._selected = false;
		this.selectable = true;
		this.onNamePress = new Event();
		this.onRightPress = new Event();
		this.onSelectChange = new Event();
		this.onSelect = new Event();
		this.onUnselect = new Event();
		this._build();
	}

	/** @protected Creates the child controls; TreeControl replaces this. */
	_build() {
		const toggle = (this._toggle = new OpenToggleButton(this));
		toggle.setBounds(0, 0, 15, 15);
		toggle.onToggle.add(() => (toggle.toggleState ? this.open() : this.close()));

		const title = (this._title = new TreeNodeText(this));
		title.dock = Pos.Top;
		title.margin = [16, 0, 0, 0];
		title.onDoubleClick.add(() => { if (toggle.visible) toggle.toggle(); });
		title.onDown.add(() => {
			this.onNamePress.call(this);
			this.selected = !this._selected;
		});
		title.onRightPress.add(() => this.onRightPress.call(this));

		const inner = new Base(this);
		inner.dock = Pos.Top;
		inner.height = 100;
		inner.margin = [INDENT, 1, 0, 0];
		inner.hide();
		this._innerPanel = inner;
	}

	render(skin) {
		const inner = this._innerPanel, last = inner.children.at(-1);
		const bottom = last ? last.y + inner.y : 0;
		const half = this._toggle.y + Math.trunc(this._toggle.height * 0.5);
		skin.drawTreeNode(this, inner.visible, this._selected, this._title.height, this._title.textRight, half, bottom, this._root);
	}

	/** @returns {TreeNode} */
	addNode(label) {
		const node = new TreeNode(this);
		node.text = label;
		node.dock = Pos.Top;
		node._root = this === this._treeControl;
		node._treeControl = this._treeControl;
		this._treeControl?.onNodeAdded(node);
		return node;
	}

	layout(skin) {
		const toggle = this._toggle, inner = this._innerPanel;
		toggle.setPos(0, (this._title.height - toggle.height) * 0.5);
		if (inner.numChildren === 0) {
			toggle.hide();
			toggle.toggleState = false;
			inner.hide();
		} else {
			toggle.show();
			inner.sizeToChildren(false, true);
		}
		super.layout(skin);
	}

	postLayout(_skin) {
		if (this.sizeToChildren(false, true)) this.invalidateParent();
	}

	get text() { return this._title?.text ?? ''; }
	set text(t) { if (this._title) this._title.text = t; }
	setImage(source) { this._title?.setImage(source); }
	/** The button showing the node's caption. */
	get button() { return this._title; }

	get isOpen() { return !this._innerPanel.hidden; }
	open() {
		this._innerPanel.show();
		if (this._toggle) this._toggle.toggleState = true;
		this.invalidate();
	}
	close() {
		this._innerPanel.hide();
		if (this._toggle) this._toggle.toggleState = false;
		this.invalidate();
	}
	expandAll() {
		this.open();
		for (const node of this.childNodes) node.expandAll();
	}

	/** The nodes directly below this one. */
	get childNodes() { return this._innerPanel.getChildren().filter(c => c instanceof TreeNode); }

	get selected() { return this._selected; }
	set selected(b) { this.setSelected(b); }
	setSelected(b, fireEvents = true) {
		b = !!b;
		if (!this.selectable || this._selected === b) return;
		this._selected = b;
		if (this._title) this._title.toggleState = b;
		if (fireEvents) {
			this.onSelectChange.call(this);
			(b ? this.onSelect : this.onUnselect).call(this);
		}
		this.redraw();
	}

	deselectAll() {
		this._selected = false;
		if (this._title) this._title.toggleState = false;
		for (const node of this.childNodes) node.deselectAll();
	}
}

/** Tree content is docked, but unlike other docked content it must still be allowed to scroll. */
class TreeScroll extends ScrollControl {
	get contentsAreDocked() { return false; }
}

/** A scrolling tree of nodes (Gwen::Controls::TreeControl). */
export class TreeControl extends TreeNode {
	_build() {
		this._treeControl = this;
		/** Ctrl-click selects several nodes. */
		this.allowMultiSelect = false;
		const scroll = (this._scroll = new TreeScroll(this));
		scroll.dock = Pos.Fill;
		scroll.setScroll(false, true);
		scroll.autoHideBars = true;
		scroll.margin = [1, 1, 1, 1];
		this._innerPanel = scroll;
	}

	get scroller() { return this._scroll; }

	render(skin) { if (this.shouldDrawBackground) skin.drawTreeControl(this); }
	layout(_skin) {}
	postLayout(_skin) {}

	onChildBoundsChanged(_child) {
		this._scroll?.updateScrollBars();
		this.invalidate();
	}

	clear() { this._scroll.clear(); }

	/** @protected */
	onNodeAdded(node) {
		node.onNamePress.add(() => {
			if (!this.allowMultiSelect || !Input.isKeyDown(Key.Control)) this.deselectAll();
		});
	}
}
