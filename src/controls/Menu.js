import { Margin, Pos } from '../core/types.js';
import { Event } from '../core/Event.js';
import { State } from '../core/State.js';
import { Input } from '../input/Input.js';
import { Base } from './Base.js';
import { Button } from './Button.js';
import { Label } from './Label.js';
import { ScrollControl } from './ScrollControl.js';

const ITEM_PADDING = Object.freeze(new Margin(2, 4, 4, 4));
const ITEM_TEXT_PAD_ICON = Object.freeze(new Margin(22, 0, 16, 0));
const ITEM_TEXT_PAD_PLAIN = Object.freeze(new Margin(2, 0, 16, 0));
const STRIP_TEXT_PAD = Object.freeze(new Margin(5, 0, 5, 0));
const STRIP_PADDING = Object.freeze(new Margin(10, 0, 10, 0));

class RightArrow extends Base {
	constructor(parent) {
		super(parent);
		this.mouseInputEnabled = false;
		this.setSize(15, 15);
	}
	render(skin) { skin.drawMenuRightArrow(this); }
}

export class MenuDivider extends Base {
	constructor(parent, name) {
		super(parent, name);
		this.height = 1;
	}
	render(skin) { skin.drawMenuDivider(this); }
}

/** One entry of a menu; may own a submenu, a check mark and a shortcut (Gwen::Controls::MenuItem). */
export class MenuItem extends Button {
	constructor(parent, name) {
		super(parent, name);
		this._menu = null;
		this._submenuArrow = null;
		this._accelerator = null;
		this._checked = false;
		/** True for the top-level items of a MenuStrip. */
		this.onStrip = false;
		/** Show a check mark that toggles on every press. */
		this.checkable = false;
		this._onMenuItemSelected = null;
		this._onChecked = null;
		this._onUnChecked = null;
		this._onCheckChange = null;
	}

	/** @returns {Event} */
	get onMenuItemSelected() { return (this._onMenuItemSelected ??= new Event()); }
	set onMenuItemSelected(e) { this._onMenuItemSelected = e; }
	/** @returns {Event} */
	get onChecked() { return (this._onChecked ??= new Event()); }
	set onChecked(e) { this._onChecked = e; }
	/** @returns {Event} */
	get onUnChecked() { return (this._onUnChecked ??= new Event()); }
	set onUnChecked(e) { this._onUnChecked = e; }
	/** @returns {Event} */
	get onCheckChange() { return (this._onCheckChange ??= new Event()); }
	set onCheckChange(e) { this._onCheckChange = e; }

	onMouseEnter() {
		super.onMouseEnter();
		if (this._parent?.isMenu) this._parent.onHoverItem(this);
	}

	onMouseLeave() {
		super.onMouseLeave();
		if (this._parent?.isMenu) this._parent.onLeaveItem(this);
	}

	/** True while the keyboard is on this item. */
	get isHighlighted() { return this._parent?.highlighted === this; }

	render(skin) {
		skin.drawMenuItem(this, this.isMenuOpen, this.checkable && this._checked);
		if (this._accelerator) this._accelerator.textColorOverride = this.textColor;
	}

	layout(skin) {
		this._submenuArrow?.position(Pos.Right | Pos.CenterV, 4, 0);
		super.layout(skin);
	}

	sizeToContents() {
		super.sizeToContents();
		if (this._accelerator) {
			this._accelerator.sizeToContents();
			this.width = this._w + this._accelerator.width;
		}
	}

	/** The submenu, created on first use. */
	get menu() {
		if (!this._menu) {
			this._menu = new Menu(this.canvas);
			this._menu.hidden = true;
			this._menu.ownerItem = this;
			if (!this.onStrip) this._submenuArrow = new RightArrow(this);
			this.invalidate();
		}
		return this._menu;
	}

	get checked() { return this._checked; }
	set checked(b) {
		b = !!b;
		if (b === this._checked) return;
		this._checked = b;
		this._onCheckChange?.call(this);
		(b ? this._onChecked : this._onUnChecked)?.call(this);
		this.redraw();
	}

	press() {
		if (this._menu) {
			this.toggleMenu();
		} else if (!this.onStrip) {
			this.checked = !this._checked;
			this._onMenuItemSelected?.call(this);
			this.canvas?.closeMenus();
		}
		super.press();
	}

	get isMenuOpen() { return !!this._menu && !this._menu.hidden; }
	toggleMenu() { if (this.isMenuOpen) this.closeMenu(); else this.openMenu(); }

	/**
	 * Shows the submenu. Menus dropped from the menu bar take the keyboard so
	 * that the arrow keys work at once.
	 * @param fromKeyboard also highlight the first item
	 */
	openMenu(fromKeyboard = false) {
		const menu = this._menu;
		if (!menu) return;
		menu.hidden = false;
		menu.bringToFront();
		const p = this.localPosToCanvas(0, 0);
		// Below a title of the menu bar; else beside the parent menu (whose width the item
		// takes on at the next layout), on its left where the right has no room.
		if (this.onStrip) menu.placeAt(p.x, p.y + this._h + 1);
		else menu.placeAt(p.x + Math.max(this._w, this._actualParent?.width ?? 0), p.y, { flipX: p.x });
		this.redraw();
		if (fromKeyboard || this.onStrip) menu.takeFocus(fromKeyboard);
	}

	closeMenu() {
		if (!this._menu) return;
		this._menu.closeAll();
		this._menu.close();
		this.redraw();
	}

	/** Runs `fn` when the item is chosen, and on its shortcut if it has one. */
	setAction(fn, owner = null) {
		if (this._accelerator) this.addAccelerator(this._accelerator.text, fn, owner);
		this.onMenuItemSelected.add(fn, owner);
		return this;
	}

	/** Shows shortcut text such as "Ctrl + S" at the right edge. */
	setAccelerator(text) {
		this._accelerator?.delayedDelete();
		this._accelerator = null;
		if (!text) return;
		const label = (this._accelerator = new Label(this));
		label.dock = Pos.Right;
		label.alignment = Pos.Right | Pos.CenterV;
		label.text = text;
		label.margin = [0, 0, 16, 0];
	}

	onDispose() {
		// The submenu is parented to the canvas, so it has to be destroyed by hand.
		this._menu?.delayedDelete();
		this._menu = null;
	}
}

/**
 * A popup list of menu items (Gwen::Controls::Menu).
 *
 * Keyboard: Up/Down/Home/End move the highlight, Right opens a submenu (or
 * moves to the next menu of the menu bar), Left goes back, Return or Space
 * chooses, Escape closes one level, and typing a letter jumps to the next
 * item starting with it.
 */
export class Menu extends ScrollControl {
	constructor(parent, name) {
		super(parent, name);
		/** Drop the 24px icon gutter on the left. */
		this._iconMarginDisabled = false;
		/** Destroy the menu when it closes (for one-shot context menus). */
		this.deleteOnClose = false;
		/** The item whose submenu this is, if any. */
		this.ownerItem = null;
		this._highlighted = null;
		/** Where the menu was asked to open; layout keeps it on the canvas from there. */
		this._place = null;
		this.onMenuClosed = new Event();
		this.setBounds(0, 0, 10, 10);
		this.frame = 2;
		this.autoHideBars = true;
		this.keyboardInputEnabled = true;
		this.setScroll(false, true);
	}

	get isMenuComponent() { return true; }
	get isMenu() { return true; }

	/** Drop the 24px icon gutter on the left; updating after items are added re-aligns them. */
	get iconMarginDisabled() { return this._iconMarginDisabled; }
	set iconMarginDisabled(disabled) {
		const next = !!disabled;
		if (next === this._iconMarginDisabled) return;
		this._iconMarginDisabled = next;
		const gutter = next ? 0 : 22;
		let maxW = 10;
		for (const child of this._innerPanel.children) {
			if (child instanceof MenuItem) {
				child.textPadding = gutter ? ITEM_TEXT_PAD_ICON : ITEM_TEXT_PAD_PLAIN;
				child.imageGutter = gutter;
				child.sizeToContents();
				maxW = Math.max(maxW, child.width + 42);
			} else if (child instanceof MenuDivider) {
				child.margin = [gutter ? 22 : 2, 2, 2, 2];
			}
		}
		if (this._innerPanel.children.length) this.setSize(maxW, this._h);
		this.invalidate();
	}

	/** The item the keyboard is on. */
	get highlighted() { return this._highlighted; }
	set highlighted(item) {
		if (this._highlighted === item) return;
		this._highlighted?.redraw();
		this._highlighted = item;
		if (item) {
			item.redraw();
			item.scrollIntoView();
		}
	}

	/** Items the keyboard can land on. */
	get navigableItems() { return this.items.filter(i => !i.hidden && !i.disabled); }

	/** Gives the menu the keyboard, remembering where it was so that closing gives it back. */
	takeFocus(highlightFirst = false) {
		this.canvas?._menuTookFocus();
		this.focus();
		if (highlightFirst) this.highlighted = this.navigableItems[0] ?? null;
	}

	/** Moves the highlight by `dir` items, wrapping around. */
	moveHighlight(dir) {
		const items = this.navigableItems;
		if (!items.length) return null;
		const i = items.indexOf(this._highlighted);
		const next = i < 0 ? items[dir > 0 ? 0 : items.length - 1] : items[(i + dir + items.length) % items.length];
		this.highlighted = next;
		return next;
	}

	/** The menu bar this menu hangs from, and the bar item that opened it. */
	#stripRoot() {
		let item = this.ownerItem;
		while (item && !item.onStrip) item = item._parent?.ownerItem ?? null;
		return item ? [item._parent, item] : [null, null];
	}

	/** Closes this level and hands the keyboard to whatever opened it. */
	closeLevel() {
		const owner = this.ownerItem, parent = owner?._parent;
		if (!parent?.isMenu) {
			this.canvas?.closeMenus();
			return;
		}
		owner.closeMenu();
		parent.focus();
		parent.highlighted = owner;
	}

	onKeyUp(down) { if (down) this.moveHighlight(-1); return true; }
	onKeyDown(down) { if (down) this.moveHighlight(1); return true; }
	onKeyHome(down) { if (down) this.highlighted = this.navigableItems[0] ?? null; return true; }
	onKeyEnd(down) { if (down) this.highlighted = this.navigableItems.at(-1) ?? null; return true; }
	onKeyPageUp(down) { return this.onKeyHome(down); }
	onKeyPageDown(down) { return this.onKeyEnd(down); }
	onKeyTab(_down) { return true; }

	onKeyRight(down) {
		if (!down) return true;
		const item = this._highlighted;
		if (item?._menu) {
			item.openMenu(true);
			return true;
		}
		const [strip, root] = this.#stripRoot();
		strip?.switchMenu(root, 1);
		return true;
	}

	onKeyLeft(down) {
		if (!down) return true;
		const owner = this.ownerItem;
		if (owner && !owner.onStrip && owner._parent?.isMenu) {
			this.closeLevel();
			return true;
		}
		const [strip, root] = this.#stripRoot();
		strip?.switchMenu(root, -1);
		return true;
	}

	// Choosing happens on release, so that the key-up does not reach the control the focus returns to.
	onKeyReturn(down) {
		if (down) return true;
		const item = this._highlighted;
		if (item && !item.disabled) {
			if (item._menu) item.openMenu(true);
			else item.press();
		}
		return true;
	}
	onKeySpace(down) { return this.onKeyReturn(down); }

	onKeyEscape(down) {
		if (down) this.closeLevel();
		return true;
	}

	onChar(char) {
		const items = this.navigableItems, start = items.indexOf(this._highlighted);
		const lower = char.toLowerCase();
		for (let k = 1; k <= items.length; k++) {
			const item = items[(start + k) % items.length];
			if (item.text.trim().toLowerCase().startsWith(lower)) {
				this.highlighted = item;
				break;
			}
		}
		return true;
	}
	/** Whether hovering an item opens its submenu. */
	get shouldHoverOpenMenu() { return true; }

	render(skin) { skin.drawMenu(this, this.iconMarginDisabled); }
	renderUnder(skin) {
		super.renderUnder(skin);
		skin.drawShadow(this);
	}

	/**
	 * Opens the menu's top-left corner at canvas position (x, y), or as near to it as keeps
	 * the menu on the canvas. Its size is only known once it is laid out, so the place is
	 * settled then: a menu that does not fit below moves up (to end at `flipY`, the top of
	 * what it drops from, if given), one that does not fit to the right moves left (to end
	 * at `flipX`, the left edge of the menu it belongs to, if given).
	 * @param {number} x
	 * @param {number} y
	 * @param {{ flipX?: number, flipY?: number }} [flip]
	 */
	placeAt(x, y, { flipX = null, flipY = null } = {}) {
		this._place = { x, y, flipX, flipY };
		this.setPos(x, y);
		this.invalidate();
	}

	layout(skin) {
		// As tall as the items that show, plus top/bottom frame border; a hidden one leaves no gap.
		let height = this._frame * 2;
		for (const child of this._innerPanel.children) {
			if (!child.hidden) height += child.height + child.margin.top + child.margin.bottom;
		}
		const canvas = this.canvas, place = this._place;
		if (canvas && place && this._parent === canvas) {
			let { x, y } = place;
			const w = this._w;
			if (x + w > canvas.width) x = place.flipX != null && place.flipX - w >= 0 ? place.flipX - w : Math.max(0, canvas.width - w);
			if (y + height > canvas.height) {
				const above = place.flipY;
				// Upwards from what it dropped from when there is more room there; else just moved up.
				if (above != null && above > canvas.height - y) {
					y = Math.max(0, above - height);
					height = Math.min(height, above - y);
				} else {
					y = Math.max(0, canvas.height - height);
				}
			}
			this.setBounds(x, y, w, Math.min(height, canvas.height - y));
		} else {
			if (canvas && this._y + height > canvas.height) height = Math.max(0, canvas.height - this._y);
			this.setSize(this._w, height);
		}
		super.layout(skin);
	}

	/**
	 * Adds a menu item. `iconOrAction` may be an icon image path or a click callback
	 * (in which case it is wired via `setAction` after any `accelerator`).
	 * @param {string} text
	 * @param {string | ((sender: MenuItem, info?: any) => void)} [iconOrAction]
	 * @param {string} [accelerator]
	 * @returns {MenuItem}
	 */
	addItem(text, iconOrAction = '', accelerator = '') {
		if (typeof iconOrAction === 'string' && iconOrAction && this._iconMarginDisabled) {
			this.iconMarginDisabled = false;
		}
		const item = new MenuItem(this);
		item.padding = ITEM_PADDING;
		item.text = text;
		if (typeof iconOrAction === 'string' && iconOrAction) item.setImage(iconOrAction);
		if (accelerator) item.setAccelerator(accelerator);
		if (typeof iconOrAction === 'function') item.setAction(iconOrAction);
		this.onAddItem(item);
		return item;
	}

	/** @protected */
	onAddItem(item) {
		const gutter = this.iconMarginDisabled ? 0 : 22;
		item.textPadding = gutter ? ITEM_TEXT_PAD_ICON : ITEM_TEXT_PAD_PLAIN;
		item.imageGutter = gutter;
		item.dock = Pos.Top;
		item.sizeToContents();
		item.alignment = Pos.CenterV | Pos.Left;
		this.setSize(Math.max(item.width + 10 + 32, this._w), this._h);
	}

	/** The pointer leaving an item takes the highlight with it, unless its submenu is open. */
	onLeaveItem(item) {
		if (this._highlighted === item && !item.isMenuOpen) this.highlighted = null;
	}

	addDivider() {
		const divider = new MenuDivider(this);
		divider.dock = Pos.Top;
		divider.margin = [this.iconMarginDisabled ? 2 : 22, 2, 2, 2];
		return divider;
	}

	/** The MenuItems of this menu, in order. */
	get items() { return this._innerPanel.children.filter(c => c instanceof MenuItem); }

	clearItems() {
		for (const child of this._innerPanel.children) {
			child.hidden = true;
			child.delayedDelete();
		}
	}

	closeAll() { for (const item of this.items) item.closeMenu(); }
	get isMenuOpen() { return this.items.some(item => item.isMenuOpen); }

	onHoverItem(item) {
		if (item instanceof MenuItem && !item.disabled) this.highlighted = item;
		if (!this.shouldHoverOpenMenu || !(item instanceof MenuItem) || item.isMenuOpen) return;
		this.closeAll();
		item.openMenu();
	}

	/**
	 * Shows the menu at the mouse position (a context menu), or at (x, y) on
	 * the canvas, and gives it the keyboard.
	 * @param fromKeyboard highlight the first item
	 */
	open(x = Input.mousePosition.x, y = Input.mousePosition.y, fromKeyboard = false) {
		this.hidden = false;
		this.bringToFront();
		this.placeAt(x, y);
		this.highlighted = null;
		this.takeFocus(fromKeyboard);
	}

	close() {
		this.hidden = true;
		this.highlighted = null;
		if (this.deleteOnClose) this.delayedDelete();
	}

	closeMenus() {
		super.closeMenus();
		this.closeAll();
		const wasOpen = !this._hidden;
		this.close();
		if (wasOpen) this.onMenuClosed.call(this);
	}
}

/**
 * The horizontal menu bar docked to the top of a window (Gwen::Controls::MenuStrip).
 * Alt (pressed and released on its own) or F10 activates it from the keyboard.
 */
export class MenuStrip extends Menu {
	constructor(parent, name) {
		super(parent, name);
		this.frame = 0;
		this.setBounds(0, 0, 200, 22);
		this.dock = Pos.Top;
		this._innerPanel.padding = [5, 0, 0, 0];
	}

	get isMenuStrip() { return true; }

	/** Highlights the first title; pressing it again (or Alt) leaves the bar. */
	activateFromKeyboard() {
		if (State.keyboardFocus === this || this.isMenuOpen) {
			this.canvas?.closeMenus();
			return;
		}
		this.takeFocus(true);
	}

	/** Moves from the open menu of `item` to the menu `dir` titles along. */
	switchMenu(item, dir) {
		this.highlighted = item;
		const next = this.moveHighlight(dir);
		this.closeAll();
		if (next?._menu) next.openMenu(true);
		else this.focus();
	}

	onKeyLeft(down) { if (down) this.moveHighlight(-1); return true; }
	onKeyRight(down) { if (down) this.moveHighlight(1); return true; }
	onKeyDown(down) {
		if (down) this._highlighted?.openMenu(true);
		return true;
	}
	onKeyUp(down) { return this.onKeyDown(down); }
	onKeyReturn(down) {
		if (!down) this._highlighted?.openMenu(true);
		return true;
	}
	onKeyEscape(down) {
		if (down) this.canvas?.closeMenus();
		return true;
	}
	onLostKeyboardFocus() {
		// The highlight stays while one of the bar's own menus has the keyboard.
		if (!this.isMenuOpen) this.highlighted = null;
	}

	render(skin) { skin.drawMenuStrip(this); }
	renderUnder(_skin) {}
	// A bar keeps the height it was given; its titles fill it.
	layout(_skin) { this.updateScrollBars(); }

	onAddItem(item) {
		item.dock = Pos.Left;
		item.textPadding = STRIP_TEXT_PAD;
		item.padding = STRIP_PADDING;
		item.sizeToContents();
		item.onStrip = true;
	}

	onLeaveItem(item) {
		// While the bar has the keyboard its highlight belongs to the keyboard.
		if (State.keyboardFocus !== this) super.onLeaveItem(item);
	}

	// Once one menu is open, hovering the next title switches to it.
	get shouldHoverOpenMenu() { return this.isMenuOpen; }
	close() {}
	closeMenus() {
		super.closeMenus();
		this.highlighted = null;
	}
}
