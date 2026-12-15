import { Key, Margin, Pos } from '../core/types.js';
import { Event } from '../core/Event.js';
import { Input } from '../input/Input.js';
import { Base } from './Base.js';
import { Button } from './Button.js';
import { ScrollControl } from './ScrollControl.js';

const INDENT = 14;
const TITLE_MARGIN = Object.freeze(new Margin(16, 0, 0, 0));
const INNER_MARGIN = Object.freeze(new Margin(INDENT, 1, 0, 0));
const SCROLL_MARGIN = Object.freeze(new Margin(1, 1, 1, 1));

class OpenToggleButton extends Button {
	constructor(parent) {
		super(parent);
		this._node = parent;
		this.isToggle = true;
	}
	get toggleState() { return this._toggleState; }
	set toggleState(b) {
		b = !!b;
		if (this._toggleState === b) return;
		this._toggleState = b;
		this._onToggle?.call(this);
		(b ? this._onToggleOn : this._onToggleOff)?.call(this);
		this.redraw();
		if (b) this._node.open(); else this._node.close();
	}
	renderFocus(_skin) {}
	render(skin) { skin.drawTreeButton(this, this._toggleState); }
}

class TreeNodeText extends Button {
	constructor(parent) {
		super(parent);
		this._node = parent;
		this.alignment = Pos.Left | Pos.CenterV;
		this.shouldDrawBackground = false;
		this.height = 16;
	}
	onMouseClickLeft(x, y, down) {
		super.onMouseClickLeft(x, y, down);
		if (down && !this.disabled) this._node._titleDown();
	}
	onMouseClickRight(x, y, down) {
		super.onMouseClickRight(x, y, down);
		if (down && !this.disabled) this._node._titleDown();
	}
	onMouseDoubleClickLeft(x, y) {
		super.onMouseDoubleClickLeft(x, y);
		if (!this.disabled) this._node._titleDoubleClick();
	}
	rightPress() {
		super.rightPress();
		this._node._titleRightPress();
	}
	updateColours() {
		const skin = this.skin.colors;
		this.textColor = this.disabled ? skin.button.disabled
			: this.isArmed || this._toggleState ? skin.tree.selected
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
		this._onNamePress = null;
		this._onRightPress = null;
		this._onSelectChange = null;
		this._onSelect = null;
		this._onUnselect = null;
		this._build();
	}

	/** @returns {Event} */
	get onNamePress() { return (this._onNamePress ??= new Event()); }
	set onNamePress(e) { this._onNamePress = e; }
	/** @returns {Event} */
	get onRightPress() { return (this._onRightPress ??= new Event()); }
	set onRightPress(e) { this._onRightPress = e; }
	/** @returns {Event} */
	get onSelectChange() { return (this._onSelectChange ??= new Event()); }
	set onSelectChange(e) { this._onSelectChange = e; }
	/** @returns {Event} */
	get onSelect() { return (this._onSelect ??= new Event()); }
	set onSelect(e) { this._onSelect = e; }
	/** @returns {Event} */
	get onUnselect() { return (this._onUnselect ??= new Event()); }
	set onUnselect(e) { this._onUnselect = e; }

	/** @internal */
	_titleDown() {
		this._treeControl?._beforeNodePress(this);
		this._onNamePress?.call(this);
		this.selected = !this._selected;
	}
	/** @internal */
	_titleDoubleClick() {
		if (this._toggle?.visible) this._toggle.toggle();
	}
	/** @internal */
	_titleRightPress() {
		this._onRightPress?.call(this);
	}

	/** @protected Creates the child controls; TreeControl replaces this. */
	_build() {
		const toggle = (this._toggle = new OpenToggleButton(this));
		toggle.setBounds(0, 0, 15, 15);

		const title = (this._title = new TreeNodeText(this));
		title.dock = Pos.Top;
		title.margin = TITLE_MARGIN;

		const inner = new Base(this);
		inner.dock = Pos.Top;
		inner.height = 100;
		inner.margin = INNER_MARGIN;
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
		toggle.setPos(0, Math.trunc((this._title.height - toggle.height) * 0.5));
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
			this._onSelectChange?.call(this);
			(b ? this._onSelect : this._onUnselect)?.call(this);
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
		scroll.margin = SCROLL_MARGIN;
		this._innerPanel = scroll;
	}

	get scroller() { return this._scroll; }

	render(skin) { if (this.shouldDrawBackground) skin.drawTreeControl(this); }
	layout(_skin) {}
	postLayout(_skin) {}

	onChildBoundsChanged(_child) {
		if (this._scroll) {
			this._scroll._stale = true;
			this._scroll.invalidate();
		}
		this.invalidate();
	}

	clear() { this._scroll.clear(); }

	/** @internal */
	_beforeNodePress(_node) {
		if (!this.allowMultiSelect || !Input.isKeyDown(Key.Control)) this.deselectAll();
	}

	/** @protected */
	onNodeAdded(_node) {}
}
