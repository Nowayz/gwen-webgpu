import { Color, Pos, Rect, clamp } from '../core/types.js';
import { Event } from '../core/Event.js';
import { DragAndDrop } from '../input/DragAndDrop.js';
import { Base } from './Base.js';
import { Button } from './Button.js';
import { Label } from './Label.js';
import { Resizer } from './Dragger.js';
import { ScrollBarButton } from './ScrollBar.js';
import { Highlight } from './Misc.js';

const TAB_MOVE = 'TabButtonMove';
const WINDOW_MOVE = 'TabWindowMove';

/** The clickable header of one tab page (Gwen::Controls::TabButton). */
export class TabButton extends Button {
	constructor(parent, name) {
		super(parent, name);
		this._page = null;
		this._control = null;
		this.dragSetPackage(true, TAB_MOVE);
		this.alignment = Pos.Top | Pos.Left;
		this.set({ textPadding: [2, 2, 2, 2] });
	}

	get shouldClip() { return false; }

	/** The control shown while this tab is selected. */
	get page() { return this._page; }
	set page(p) { this._page = p; }

	get tabControl() { return this._control; }
	setTabControl(control) {
		if (this._control === control) return;
		const previous = this._control;
		this._control = control;
		previous?.loseTab(this);
	}

	get isActive() { return !!this._page && this._page.visible; }
	get #stripDock() { return this._control?.tabStrip.dock ?? Pos.Top; }

	#syncPadding() {
		const dock = this.#stripDock;
		this.set({ padding: dock === Pos.Bottom ? [3, 1, 5, 4] : dock === Pos.Top ? [3, 3, 5, 2] : [3, 2, 5, 2] });
	}

	/** Natural integer content size without mutating bounds. */
	_contentSize() {
		this.#syncPadding();
		const p = this._padding, t = this._text;
		t.setPos(p.left, p.top);
		t.refreshSize();
		const cw = (t.width + p.left + p.right) | 0;
		let ch = (t.height + p.top + p.bottom) | 0;
		if (this._image && ch < this._image.height + 4) ch = (this._image.height + 4) | 0;
		return [Math.max(1, cw), Math.max(1, ch)];
	}

	sizeToContents() {
		const [bw, bh] = this._contentSize();
		this.setSize(bw, bh);
	}

	layout(skin) {
		this.#syncPadding();
		super.layout(skin);
	}

	render(skin) { skin.drawTabButton(this, this.isActive, this.#stripDock); }

	dragShouldStart() { return !!this._control?.doesAllowDrag; }
	dragStart(_pkg, _x, _y) { this.hidden = true; }
	dragEnd(_success, _x, _y) {
		this.hidden = false;
		this.setDepressed(false);
	}

	#selectSibling(by) {
		const siblings = this._actualParent.children.filter(c => c instanceof TabButton);
		const next = siblings[siblings.indexOf(this) + by];
		if (next) {
			this._control.onTabPressed(next);
			next.focus();
		}
		return true;
	}
	onKeyLeft(down) { return down ? this.#selectSibling(-1) : true; }
	onKeyUp(down) { return down ? this.#selectSibling(-1) : true; }
	onKeyRight(down) { return down ? this.#selectSibling(1) : true; }
	onKeyDown(down) { return down ? this.#selectSibling(1) : true; }

	updateColours() {
		const active = !!this._page && this._page.visible;
		const c = this.skin.colors.tab[active ? 'active' : 'inactive'];
		this.setImageAlpha(active ? 1 : 0.5);
		this.textColor = this.disabled ? c.disabled : this.isArmed ? c.down : this.isHovered ? c.hover : c.normal;
	}
}

/** The row (or column) of tab buttons (Gwen::Controls::TabStrip). */
export class TabStrip extends Base {
	constructor(parent, name) {
		super(parent, name);
		this._dropMarker = null;
		this._clipWidth = 0;
		/** Let the user drag tabs to reorder them or move them between tab controls. */
		this.allowReorder = false;
	}

	get shouldClip() { return false; }
	get buttons() { return this.children.filter(c => c instanceof TabButton); }

	getControlAt(x, y, onlyIfMouseEnabled = true) {
		if (this._clipWidth > 0 && (x < -this._x || x >= -this._x + this._clipWidth)) return null;
		return super.getControlAt(x, y, onlyIfMouseEnabled);
	}

	/** Paint inactive tabs first and the active tab last so neighbouring tabs never clip its border. */
	_renderChildren(skin) {
		const paint = () => {
			let active = null;
			for (let i = 0; i < this.children.length; i++) {
				const c = this.children[i];
				if (c._hidden) continue;
				if (c instanceof TabButton && c.isActive) active = c;
				else c.doRender(skin);
			}
			active?.doRender(skin);
		};
		if (this._clipWidth > 0) {
			const r = skin.renderer, sx = -this._x;
			r.pushClip();
			// Clip overflowing tabs horizontally before the scroll arrows without clipping the active tab's seam bridge.
			r.clipTo(sx, -16, this._clipWidth, this._h + 32);
			paint();
			r.popClip();
		} else {
			paint();
		}
	}

	/** Docks the strip to an edge of the tab control. */
	setTabPosition(pos) {
		this.dock = pos;
		this.set({ padding: pos === Pos.Left || pos === Pos.Right ? [0, 5, 0, 0] : [5, 0, 0, 0] });
		this.invalidateChildren(true);
	}

	layout(skin) {
		const horizontal = this._dock === Pos.Top || this._dock === Pos.Bottom;
		const btns = this.buttons, sizes = new Array(btns.length);
		let largestW = 5, largestH = 5;
		for (let i = 0; i < btns.length; i++) {
			const pair = btns[i]._contentSize();
			sizes[i] = pair;
			if (pair[0] > largestW) largestW = pair[0];
			if (pair[1] > largestH) largestH = pair[1];
		}
		for (let i = 0; i < btns.length; i++) {
			const button = btns[i], [bw, bh] = sizes[i];
			button.setSize(horizontal ? bw : largestW, horizontal ? largestH : bh);
			const overlap = i === 0 ? 0 : -1;
			button.margin = horizontal ? [overlap, 0, 0, 0] : [0, overlap, 0, 0];
			button.dock = horizontal ? Pos.Left : Pos.Top;
		}
		if (horizontal) this.setSize(this._w, largestH); else this.setSize(largestW, this._h);
		super.layout(skin);
	}

	dropCanAccept(pkg) { return this.allowReorder && pkg.name === TAB_MOVE; }

	dropHandle(_pkg, x, y) {
		const button = DragAndDrop.sourceControl, tabControl = this._parent;
		if (!(button instanceof TabButton)) return false;
		if (tabControl instanceof TabControl && button.tabControl !== tabControl) tabControl.addPage(button);
		const horizontal = this._dock === Pos.Top || this._dock === Pos.Bottom;
		const local = this.canvasPosToLocal(x, y);
		const droppedOn = this.getControlAt(local.x, local.y);
		if (droppedOn && droppedOn !== this) {
			const p = droppedOn.canvasPosToLocal(x, y);
			const after = horizontal ? p.x > droppedOn.width / 2 : p.y > droppedOn.height / 2;
			button.bringNextToControl(droppedOn, after);
		} else {
			button.bringToFront();
		}
		return true;
	}

	dropHoverEnter(_pkg, _x, _y) {
		this._dropMarker?.dispose();
		const marker = (this._dropMarker = new Highlight(this));
		const horizontal = this._dock === Pos.Top || this._dock === Pos.Bottom;
		marker.mouseInputEnabled = false;
		marker.includeInSize = false;
		marker.setSize(horizontal ? 3 : this._w, horizontal ? this._h : 3);
	}

	dropHoverLeave(_pkg) {
		this._dropMarker?.dispose();
		this._dropMarker = null;
	}

	dropHover(_pkg, x, y) {
		const marker = this._dropMarker;
		if (!marker) return;
		const horizontal = this._dock === Pos.Top || this._dock === Pos.Bottom;
		const local = this.canvasPosToLocal(x, y);
		const over = this.getControlAt(local.x, local.y);
		marker.bringToFront();
		if (over && over !== this) {
			const p = over.canvasPosToLocal(x, y);
			marker.dock = Pos.None;
			if (horizontal) marker.setBounds(over.x - 1 + (p.x > over.width / 2 ? over.width - 1 : 0), 0, 3, this._h);
			else marker.setBounds(0, over.y - 1 + (p.y > over.height / 2 ? over.height - 1 : 0), this._w, 3);
		} else {
			marker.dock = horizontal ? Pos.Left : Pos.Top;
		}
	}
}

class TabControlInner extends Base {
	render(skin) { skin.drawTabControl(this); }
}

/** Pages selected by tabs along one edge (Gwen::Controls::TabControl). */
export class TabControl extends Base {
	constructor(parent, name) {
		super(parent, name);
		this._current = null;
		this._scrollOffset = 0;
		this.onLoseTab = new Event();
		this.onAddTab = new Event();

		this._strip = new TabStrip(this);
		this._strip.setTabPosition(Pos.Top);

		// Arrows that appear when the tabs do not fit. 15×15 matches the TexturedSkin scroll button sprite.
		this._scroll = [Pos.Left, Pos.Right].map((dir, i) => {
			const b = new ScrollBarButton(this);
			b.direction = dir;
			b.setSize(15, 15);
			b.onPress.add(() => { this._scrollOffset += i ? 120 : -120; this.invalidate(); });
			return b;
		});

		this._innerPanel = new TabControlInner(this);
		this._innerPanel.dock = Pos.Fill;
		this._innerPanel.sendToBack();
	}

	get tabStrip() { return this._strip; }
	get currentButton() { return this._current; }
	get tabCount() { return this._strip.buttons.length; }
	getTab(i) { return this._strip.buttons[i] ?? null; }

	get doesAllowDrag() { return this._strip.allowReorder; }
	set allowReorder(b) { this._strip.allowReorder = b; }
	get tabStripPosition() { return this._strip.dock; }
	set tabStripPosition(dock) { this._strip.setTabPosition(dock); }
	setTabStripPosition(dock) { this._strip.setTabPosition(dock); }
	/** Selects a tab by zero-based index or `TabButton` instance. */
	selectTab(indexOrButton) {
		const btn = typeof indexOrButton === 'number' ? this.getTab(indexOrButton) : indexOrButton;
		if (btn) this.onTabPressed(btn);
		return btn ?? null;
	}

	/**
	 * Adds a tab. Pass a caption (and optionally the page control), or an
	 * existing TabButton to move it here from another tab control.
	 * @returns {TabButton}
	 */
	addPage(textOrButton, page = null) {
		let button = textOrButton;
		if (!(button instanceof TabButton)) {
			if (page) page.setParent(this); else page = new Base(this);
			button = new TabButton(this._strip);
			button.text = textOrButton;
			button.page = page;
		}
		page = button.page;
		page.setParent(this);
		page.hidden = true;
		page.margin = [6, 6, 6, 6];
		page.dock = Pos.Fill;

		button.setParent(this._strip);
		button.dock = Pos.Left;
		button.sizeToContents();
		if (button.tabControl) button.onPress.removeOwner(button.tabControl);
		button.setTabControl(this);
		button.onPress.add(this.onTabPressed, this);
		if (!this._current) this.onTabPressed(button);
		this.onAddTab.call(this);
		this.invalidate();
		return button;
	}

	/** Removes a tab and destroys its page. */
	removePage(button) {
		const page = button.page;
		button.setParent(null);
		this.loseTab(button);
		button.dispose();
		page?.delayedDelete();
	}

	/** Shows the page of `button`. */
	onTabPressed(button) {
		if (!(button instanceof TabButton) || !button.page || this._current === button) return;
		const previous = this._current;
		this._current = button;
		if (previous?.page) previous.page.hidden = true;
		button.page.hidden = false;
		previous?.redraw();
		button.redraw();
		this._strip.invalidate();
		this.invalidate();
	}

	/** A tab left this control (it was removed or dragged elsewhere). */
	loseTab(button) {
		if (this._current === button) {
			this._current = null;
			// Fall back to another tab rather than showing an empty control.
			const next = this._strip.buttons.find(b => b !== button);
			if (next) this.onTabPressed(next);
		}
		this.onLoseTab.call(this);
		this.invalidate();
	}

	postLayout(skin) {
		super.postLayout(skin);
		this.#handleOverflow();
	}

	#handleOverflow() {
		const strip = this._strip, [left, right] = this._scroll;
		const tabsWidth = strip.childrenSize().x;
		// Tabs along the top or the bottom scroll sideways when they do not all fit.
		const needed = tabsWidth > this._w && (strip.dock === Pos.Top || strip.dock === Pos.Bottom) && !strip.hidden;
		left.hidden = right.hidden = !needed;
		if (!needed) {
			this._scrollOffset = 0;
			strip._clipWidth = 0;
			strip.margin = 0;
			return;
		}
		strip._clipWidth = Math.max(0, this._w - 32);
		this._scrollOffset = Math.round(clamp(this._scrollOffset, 0, tabsWidth - this._w + 32));
		strip.margin = [-this._scrollOffset, 0, 0, 0];
		const y = strip.y + Math.max(0, Math.round((strip.height - left.height) / 2));
		left.setPos(this._w - 30, y);
		right.setPos(left.right, y);
		// Above the tabs. Only when they are not there already: reordering asks for another
		// layout, and two controls that each move to the front would take turns for ever.
		const siblings = left._actualParent.children, n = siblings.length;
		if (siblings[n - 2] !== left || siblings[n - 1] !== right) {
			left.bringToFront();
			right.bringToFront();
		}
	}
}

/** Title bar of a docked tab group; dragging it moves the whole group. */
export class TabTitleBar extends Label {
	constructor(parent, name) {
		super(parent, name);
		this.mouseInputEnabled = true;
		this.set({ textPadding: [5, 2, 5, 2] });
		this.set({ padding: [1, 2, 1, 2] });
		this.dragSetPackage(true, WINDOW_MOVE);
	}

	render(skin) { skin.drawTabTitleBar(this); }

	dragStart(pkg, x, y) {
		// Drag the tab control this bar belongs to, not the bar itself.
		DragAndDrop.sourceControl = this._parent;
		this._parent.dragStart(pkg, x, y);
	}

	updateFromTab(button) {
		this.text = button.text;
		this.sizeToContents();
	}
}

/** The tab control used inside dock panels: tabs at the bottom, a draggable title bar on top. */
export class DockedTabControl extends TabControl {
	constructor(parent, name) {
		super(parent, name);
		this.dock = Pos.Fill;
		this._titleBar = new TabTitleBar(this);
		this._titleBar.dock = Pos.Top;
		this._titleBar.hidden = true;
		this.allowReorder = true;
	}

	set showTitlebar(show) { this._titleBar.hidden = !show; }

	layout(skin) {
		this._strip.hidden = this.tabCount <= 1;
		if (this._current) this._titleBar.updateFromTab(this._current);
		super.layout(skin);
	}

	dragStart(pkg, x, y) {
		super.dragStart(pkg, x, y);
		this.hidden = true;
		// Hide the dock panel too, so the drop zones underneath can be targeted.
		this._parent.hidden = true;
	}

	dragEnd(success, _x, _y) {
		this.hidden = false;
		if (!success) this._parent.hidden = false;
	}

	/** Moves every tab to another docked tab control. */
	moveTabsTo(target) {
		for (const button of this._strip.buttons) target.addPage(button);
		this.invalidate();
	}
}

const HOVER_FILL = new Color(255, 100, 255, 20);
const HOVER_ZONE = new Color(255, 100, 255, 100);
const HOVER_EDGE = new Color(255, 100, 255, 200);

/**
 * A panel that can sprout docked, resizable tab groups on each side and
 * accepts tabs dragged onto it (Gwen::Controls::DockBase).
 */
export class DockBase extends Base {
	constructor(parent, name) {
		super(parent, name);
		this._docks = new Map();
		this._tabControl = null;
		this._drawHover = false;
		this._dropFar = false;
		this._hoverRect = new Rect();
		this.set({ padding: [1, 1, 1, 1] });
		this.setSize(200, 200);
	}

	/** The tab control of this dock panel (null for the root, which holds the main content). */
	get tabControl() { return this._tabControl; }

	// Named *Dock because `right` and `bottom` are already the control's edges.
	get leftDock() { return this.getChildDock(Pos.Left); }
	get rightDock() { return this.getChildDock(Pos.Right); }
	get topDock() { return this.getChildDock(Pos.Top); }
	get bottomDock() { return this.getChildDock(Pos.Bottom); }

	/** The child dock on the given side, created on first use. */
	getChildDock(pos) {
		let dock = this._docks.get(pos);
		if (!dock) {
			dock = new DockBase(this);
			dock.#setupChildDock(pos);
			this._docks.set(pos, dock);
		}
		dock.hidden = false;
		return dock;
	}

	#setupChildDock(pos) {
		if (!this._tabControl) {
			const tabs = (this._tabControl = new DockedTabControl(this));
			tabs.onLoseTab.add(this.#tabRemoved, this);
			tabs.setTabStripPosition(Pos.Bottom);
			tabs.showTitlebar = true;
		}
		this.dock = pos;
		// The resize handle sits on the edge facing the centre.
		const edge = pos === Pos.Left ? Pos.Right : pos === Pos.Top ? Pos.Bottom : pos === Pos.Bottom ? Pos.Top : Pos.Left;
		const sizer = new Resizer(this);
		sizer.dock = edge;
		sizer.resizeDir = edge;
		sizer.setSize(3, 3);
		sizer.target = this;
	}

	#existing(pos) {
		const dock = this._docks.get(pos);
		return dock && !dock.hidden ? dock : null;
	}

	get isEmpty() {
		if (this._tabControl && this._tabControl.tabCount > 0) return false;
		for (const dock of this._docks.values()) if (!dock.isEmpty) return false;
		return true;
	}

	#tabRemoved() {
		this.#redundancyCheck();
		this.#consolidateCheck();
	}

	/** An emptied child dock hides itself. */
	#redundancyCheck() {
		if (!this.isEmpty) return;
		const parent = this._parent;
		if (!(parent instanceof DockBase)) return;
		this.hidden = true;
		parent.#tabRemoved();
	}

	/** A dock whose own tabs are gone adopts those of a child dock. */
	#consolidateCheck() {
		const tabs = this._tabControl;
		if (!tabs || this.isEmpty || tabs.tabCount > 0) return;
		for (const pos of [Pos.Bottom, Pos.Top, Pos.Left, Pos.Right]) {
			const dock = this._docks.get(pos);
			if (dock && !dock.isEmpty) dock._tabControl.moveTabsTo(tabs);
		}
	}

	/** Which side a drop at (x, y) would dock to; Pos.Fill means "join this panel's tabs". */
	#dropDirection(x, y) {
		const w = this._w, h = this._h;
		const top = y / h, left = x / w, right = (w - x) / w, bottom = (h - y) / h;
		const minimum = Math.min(top, left, right, bottom);
		this._dropFar = minimum < 0.2;
		if (minimum > 0.3) return Pos.Fill;
		if (top === minimum && !this.#existing(Pos.Top)) return Pos.Top;
		if (left === minimum && !this.#existing(Pos.Left)) return Pos.Left;
		if (right === minimum && !this.#existing(Pos.Right)) return Pos.Right;
		if (bottom === minimum && !this.#existing(Pos.Bottom)) return Pos.Bottom;
		return Pos.Fill;
	}

	dropCanAccept(pkg) { return pkg.name === TAB_MOVE || pkg.name === WINDOW_MOVE; }

	dropHandle(pkg, x, y) {
		const p = this.canvasPosToLocal(x, y);
		const dir = this.#dropDirection(p.x, p.y);
		let addTo = this._tabControl;
		if (dir === Pos.Fill && !addTo) return false;
		if (dir !== Pos.Fill) {
			const dock = this.getChildDock(dir);
			addTo = dock._tabControl;
			// Dropping near the very edge spans the whole side; further in, only the centre.
			if (this._dropFar) dock.sendToBack(); else dock.bringToFront();
		}
		const source = DragAndDrop.sourceControl;
		if (pkg.name === TAB_MOVE) {
			if (!(source instanceof TabButton)) return false;
			addTo.addPage(source);
		} else if (pkg.name === WINDOW_MOVE) {
			if (!(source instanceof DockedTabControl) || source === addTo) return false;
			source.moveTabsTo(addTo);
		}
		this.invalidate();
		return true;
	}

	dropHoverEnter(_pkg, _x, _y) { this._drawHover = true; }
	dropHoverLeave(_pkg) { this._drawHover = false; this.redraw(); }

	dropHover(_pkg, x, y) {
		const p = this.canvasPosToLocal(x, y);
		const dir = this.#dropDirection(p.x, p.y), r = this._hoverRect;
		this.redraw();
		if (dir === Pos.Fill) {
			const b = this.innerBounds;
			if (this._tabControl) r.set(b.x, b.y, b.w, b.h); else r.set(0, 0, 0, 0);
			return;
		}
		r.set(0, 0, this._w, this._h);
		if (dir === Pos.Left) r.w = Math.trunc(r.w * 0.25);
		if (dir === Pos.Right) { const bar = Math.trunc(r.w * 0.25); r.x = r.w - bar; r.w = bar; }
		if (dir === Pos.Top) r.h = Math.trunc(r.h * 0.25);
		if (dir === Pos.Bottom) { const bar = Math.trunc(r.h * 0.25); r.y = r.h - bar; r.h = bar; }
		if (this._dropFar) return;
		const L = this.#existing(Pos.Left), R = this.#existing(Pos.Right), T = this.#existing(Pos.Top), B = this.#existing(Pos.Bottom);
		if (dir === Pos.Top || dir === Pos.Bottom) {
			if (L) { r.x += L.width; r.w -= L.width; }
			if (R) r.w -= R.width;
		} else {
			if (T) { r.y += T.height; r.h -= T.height; }
			if (B) r.h -= B.height;
		}
	}

	renderOver(skin) {
		if (!this._drawHover) return;
		const r = skin.renderer, h = this._hoverRect;
		r.setDrawColor(HOVER_FILL);
		r.drawFilledRect(0, 0, this._w, this._h);
		if (h.w === 0) return;
		r.setDrawColor(HOVER_ZONE);
		r.drawFilledRect(h.x, h.y, h.w, h.h);
		r.setDrawColor(HOVER_EDGE);
		r.drawLinedRect(h.x, h.y, h.w, h.h);
	}
}
