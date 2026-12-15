import { Point, Pos } from '../core/types.js';
import { Event } from '../core/Event.js';
import { State } from '../core/State.js';
import { Base } from './Base.js';
import { Button } from './Button.js';
import { Label } from './Label.js';
import { Dragger, Resizer } from './Dragger.js';

/**
 * A control with drag handles on its edges and corners
 * (Gwen::Controls::ResizableControl). Handles are numbered like a numeric
 * keypad: 1 bottom-left … 9 top-right.
 */
export class ResizableControl extends Base {
	constructor(parent, name) {
		super(parent, name);
		this._minimumSize = new Point(5, 5);
		/** Keep the control inside its parent when moved or resized. */
		this.clampMovement = false;
		this.onResize = new Event();
		this._resizers = [];

		const add = (index, holder, dock, dir) => {
			const r = new Resizer(holder);
			r.dock = dock;
			r.resizeDir = dir;
			r.target = this;
			r.onResize.add(this.#resized, this);
			return (this._resizers[index] = r);
		};
		const bottom = add(2, this, Pos.Bottom, Pos.Bottom);
		add(1, bottom, Pos.Left, Pos.Bottom | Pos.Left);
		add(3, bottom, Pos.Right, Pos.Bottom | Pos.Right);
		const top = add(8, this, Pos.Top, Pos.Top);
		add(7, top, Pos.Left, Pos.Top | Pos.Left);
		add(9, top, Pos.Right, Pos.Top | Pos.Right);
		add(4, this, Pos.Left, Pos.Left);
		add(6, this, Pos.Right, Pos.Right);
	}

	get minimumSize() { return this._minimumSize; }
	set minimumSize(p) { this._minimumSize = p; }

	/** @param i keypad position 1–9 (there is no 5) */
	getResizer(i) { return this._resizers[i] ?? null; }

	disableResizing() {
		for (const r of this._resizers) if (r) r.mouseInputEnabled = false;
	}

	setBounds(x, y, w, h) {
		const min = this.minimumSize;
		if (w < min.x) w = min.x;
		if (h < min.y) h = min.y;
		const parent = this._parent;
		if (parent && this.clampMovement) {
			if (x + w > parent.width) x = parent.width - w;
			if (x < 0) x = 0;
			if (y + h > parent.height) y = parent.height - h;
			if (y < 0) y = 0;
		}
		return super.setBounds(x, y, w, h);
	}

	layout(skin) {
		super.layout(skin);
		// The parent may have shrunk (the browser window, say): come back inside it.
		if (this.clampMovement) this.setBounds(this._x, this._y, this._w, this._h);
	}

	/** Hook: the user resized the control. */
	onResized() {}

	#resized() {
		this.onResize.call(this);
		this.onResized();
	}
}

/** Full-canvas blocker placed behind a modal window. */
export class Modal extends Base {
	constructor(parent, name) {
		super(parent, name);
		this.keyboardInputEnabled = true;
		this.mouseInputEnabled = true;
		this.setBounds(0, 0, parent.width, parent.height);
	}
	layout(_skin) {
		const canvas = this.canvas;
		this.setBounds(0, 0, canvas.width, canvas.height);
	}
	render(skin) { skin.drawModalControl(this); }
	/** Tab stays inside the front-most modal, and Escape closes its window. */
	get isModal() { return true; }
}

export class WindowCloseButton extends Button {
	constructor(parent, name) {
		super(parent, name);
		/** The window this button belongs to; nothing is drawn without one. */
		this.window = null;
		this.setSize(31, 31);
		this.text = '';
	}
	/** @protected */
	_draw(skin, depressed, hovered) { skin.drawWindowCloseButton(this, depressed, hovered, this.disabled); }
	render(skin) {
		if (this.window) this._draw(skin, this.isArmed, this.isHovered && this.shouldDrawHover);
	}
}

export class WindowMaximizeButton extends WindowCloseButton {
	constructor(parent, name) {
		super(parent, name);
		this.maximized = false;
	}
	_draw(skin, depressed, hovered) { skin.drawWindowMaximizeButton(this, depressed, hovered, this.disabled, this.maximized); }
}

export class WindowMinimizeButton extends WindowCloseButton {
	_draw(skin, depressed, hovered) { skin.drawWindowMinimizeButton(this, depressed, hovered, this.disabled); }
}

/** A movable, resizable window with a title bar (Gwen::Controls::WindowControl). */
export class WindowControl extends ResizableControl {
	constructor(parent, name) {
		super(parent, name);
		this._modal = null;
		/** Destroy the window when its close button is pressed (otherwise it is just hidden). */
		this.deleteOnClose = false;
		this.onWindowClosed = new Event();

		const bar = (this._titleBar = new Dragger(this));
		bar.height = 24;
		bar.margin = [0, 0, 0, 4];
		bar.target = this;
		bar.dock = Pos.Top;

		const title = (this._title = new Label(bar));
		title.alignment = Pos.Left | Pos.CenterV;
		title.text = 'Window';
		title.dock = Pos.Fill;
		title.padding = [8, 0, 0, 0];
		title.textColor = this.skin.colors.window.titleInactive;

		const close = (this._closeButton = new WindowCloseButton(bar, 'closeButton'));
		close.dock = Pos.Right;
		close.onPress.add(this.closeButtonPressed, this);
		close.window = this;

		this._innerPanel = new Base(this);
		this._innerPanel.dock = Pos.Fill;

		// The title bar already moves the window, so the top handles are not needed.
		this.getResizer(8).hide();
		this.bringToFront();
		State.keyboardFocus?.blur();
		this.minimumSize = new Point(100, 40);
		this.clampMovement = true;
	}

	get title() { return this._title.text; }
	set title(text) { this._title.text = text; }

	// Route padding to `_innerPanel` so `window.padding = ...` pads the content area without pushing the title bar down.
	get padding() { return this._innerPanel ? this._innerPanel.padding : super.padding; }
	set padding(p) { if (this._innerPanel) this._innerPanel.padding = p; else super.padding = p; }

	get closable() { return !this._closeButton.hidden; }
	set closable(b) { this._closeButton.hidden = !b; }

	renderFocus(_skin) {}

	/** True if this is the front-most window of its parent. */
	get isOnTop() {
		const siblings = this._actualParent?.children ?? [];
		for (let i = siblings.length - 1; i >= 0; i--) {
			if (siblings[i] instanceof WindowControl && !siblings[i].hidden) return siblings[i] === this;
		}
		return false;
	}

	updateColours() {
		if (!this._title) return;
		const c = this.skin.colors.window;
		this._title.textColor = this.isOnTop ? c.titleActive : c.titleInactive;
	}

	render(skin) {
		skin.drawWindow(this, this._titleBar.bottom, this.isOnTop);
	}

	renderUnder(skin) {
		super.renderUnder(skin);
		skin.drawShadow(this);
	}

	// Which window looks active depends on the order of its siblings, so they all redraw.
	#refreshSiblings() {
		for (const sibling of this._actualParent?.children ?? []) if (sibling instanceof WindowControl) sibling.redraw();
	}

	bringToFront() {
		super.bringToFront();
		this.#refreshSiblings();
	}

	setHidden(hidden) {
		if (!hidden) this.bringToFront();
		super.setHidden(hidden);
		this.#refreshSiblings();
	}

	touch() {
		super.touch();
		this.bringToFront();
	}

	closeButtonPressed() {
		this.destroyModal();
		this.onWindowClosed.call(this);
		this.hidden = true;
		if (this.deleteOnClose) this.delayedDelete();
	}

	/** Blocks input to everything else on the canvas until the window closes. */
	makeModal(drawBackground = true) {
		if (this._modal) return;
		this._modal = new Modal(this.canvas);
		this.setParent(this._modal);
		this._modal.shouldDrawBackground = drawBackground;
	}

	destroyModal() {
		const modal = this._modal;
		if (!modal) return;
		this._modal = null;
		this.setParent(modal.canvas);
		modal.delayedDelete();
	}

	dispose() {
		const modal = this._modal;
		this._modal = null;
		super.dispose();
		modal?.dispose();
	}
}
