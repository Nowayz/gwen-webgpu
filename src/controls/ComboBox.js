import { Key, Pos } from '../core/types.js';
import { Platform } from '../core/State.js';
import { Input } from '../input/Input.js';
import { Event } from '../core/Event.js';
import { Base } from './Base.js';
import { Button } from './Button.js';
import { Menu, MenuItem } from './Menu.js';

class DownArrow extends Base {
	constructor(combo) {
		super(combo);
		this._combo = combo;
		this.mouseInputEnabled = false;
		this.setSize(15, 15);
	}
	render(skin) {
		const c = this._combo;
		if (!c.shouldDrawBackground) skin.drawComboDownArrow(this, false, false, false, c.disabled);
		else skin.drawComboDownArrow(this, c.isHovered, c.isArmed, c.isMenuOpen, c.disabled);
	}
}

/**
 * A drop-down list of options (Gwen::Controls::ComboBox).
 *
 * Keyboard: Up/Down/Home/End change the selection, typing selects the next
 * option starting with what was typed, and Alt+Down, F4 or Space open the
 * list (which is then a menu: arrows, Return, Escape).
 */
export class ComboBox extends Button {
	constructor(parent, name) {
		super(parent, name);
		this._selected = null;
		this.onSelection = new Event();
		this.setSize(100, 20);

		this._menu = new Menu(this);
		this._menu.hidden = true;
		this._menu.iconMarginDisabled = true;
		this._arrow = new DownArrow(this);

		this.alignment = Pos.Left | Pos.CenterV;
		this.text = '';
		this.set({ textPadding: [5, 0, 22, 0] });
		this.ellipsis = true;
		this.tabable = true;
		this.keyboardInputEnabled = true;
	}

	get isMenuComponent() { return this.isMenuOpen || super.isMenuComponent; }
	get isMenuOpen() { return !!this._menu && !this._menu.hidden; }
	renderFocus(_skin) {}

	render(skin) {
		if (this.shouldDrawBackground) skin.drawComboBox(this, this.isArmed, this.isMenuOpen);
	}

	layout(skin) {
		this._arrow.position(Pos.Right | Pos.CenterV, 4, 0);
		super.layout(skin);
	}

	updateColours() {
		if (!this.shouldDrawBackground) this.textColor = this.disabled ? this.skin.colors.button.disabled : this.skin.colors.button.normal;
		else super.updateColours();
	}

	/** @returns {MenuItem} */
	addItem(label, name = '') {
		const item = this._menu.addItem(label);
		item.name = name;
		item.onMenuItemSelected.add(this.#itemSelected, this);
		if (!this._selected) this.selectItem(item, false);
		return item;
	}

	clearItems() {
		this._menu.clearItems();
		this._selected = null;
		this.text = '';
	}

	get items() { return this._menu.items.filter(item => !item.hidden); }
	/** The chosen MenuItem (use `.text` / `.name`), or null. */
	get selectedItem() { return this._selected; }
	get value() { return this._selected?.name ?? ''; }
	set value(name) { this.selectItemByName(name, false); }

	selectItem(item, fireChangeEvents = true) {
		if (this._selected === item) return;
		this._selected = item;
		this.text = item.text;
		this._menu.hidden = true;
		this.invalidate();
		if (fireChangeEvents) {
			this.onSelection.call(this);
			this.focus();
		}
	}

	selectItemByName(name, fireChangeEvents = true) {
		const item = this.items.find(i => i.name === name);
		if (item) this.selectItem(item, fireChangeEvents);
	}

	#itemSelected(item) {
		if (item instanceof MenuItem) this.selectItem(item);
	}

	press() {
		const canvas = this.canvas;
		const wasClosed = !this.isMenuOpen;
		canvas.closeMenus();
		if (wasClosed) this.openList();
	}

	openList() {
		const menu = this._menu, canvas = this.canvas;
		// The list has to live on the canvas to escape this control's clip rectangle.
		menu.setParent(canvas);
		menu.hidden = false;
		menu.bringToFront();
		const p = this.localPosToCanvas(0, 0);
		// Below the box, or upwards from its top when there is more room there. The list's
		// height is only known once it is laid out, so the menu settles the side then.
		menu.width = this._w;
		menu.placeAt(p.x, p.y + this._h, { flipY: p.y });
		menu.takeFocus(false);
		menu.highlighted = this._selected;
		this.redraw();
	}

	closeList() {
		if (this.isMenuOpen) this.canvas?.closeMenus();
	}

	#selectRelative(by) {
		const items = this.items.filter(i => !i.disabled), next = items[items.indexOf(this._selected) + by];
		if (next) this.selectItem(next);
		return true;
	}
	onKeyUp(down) {
		if (down && Input.isAltDown) return this.onKeyF4(down);
		return down ? this.#selectRelative(-1) : true;
	}
	onKeyDown(down) {
		if (down && Input.isAltDown) return this.onKeyF4(down);
		return down ? this.#selectRelative(1) : true;
	}
	onKeyHome(down) {
		const first = this.items.find(i => !i.disabled);
		if (down && first) this.selectItem(first);
		return true;
	}
	onKeyEnd(down) {
		const last = this.items.findLast(i => !i.disabled);
		if (down && last) this.selectItem(last);
		return true;
	}
	onKeyF4(down) {
		if (down && !this.isMenuOpen) this.openList();
		return true;
	}
	onKeySpace(down) { return this.onKeyF4(down); }
	onKeyPress(key, press = true) {
		if (key === Key.F4) return this.onKeyF4(press);
		return super.onKeyPress(key, press);
	}

	// Type-to-select: letters typed within a second of each other form a prefix.
	#typed = '';
	#typedAt = -Infinity;
	onChar(char) {
		const now = Platform.now();
		this.#typed = now - this.#typedAt < 1 ? this.#typed + char.toLowerCase() : char.toLowerCase();
		this.#typedAt = now;
		const items = this.items.filter(i => !i.disabled);
		const start = Math.max(0, items.indexOf(this._selected));
		// A repeated single letter cycles through the options starting with it.
		const cycling = this.#typed.length > 1 && [...this.#typed].every(c => c === this.#typed[0]);
		const prefix = cycling ? this.#typed[0] : this.#typed;
		for (let k = cycling || this.#typed.length === 1 ? 1 : 0; k <= items.length; k++) {
			const item = items[(start + k) % items.length];
			if (item.text.toLowerCase().startsWith(prefix)) {
				this.selectItem(item);
				break;
			}
		}
		return true;
	}

	onDispose() {
		if (this._menu && !this._menu.disposed) this._menu.delayedDelete();
	}
}
