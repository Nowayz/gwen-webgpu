import { Event } from '../core/Event.js';
import { Base } from './Base.js';

/**
 * A floating panel that behaves like a menu: it sits above everything on the
 * canvas, takes the keyboard while open, and closes on Escape or a click
 * elsewhere, giving the keyboard back. Date pickers, colour pickers and
 * split buttons use it; put any controls inside.
 */
export class Popup extends Base {
	constructor(canvas, name) {
		super(canvas, name);
		this.hidden = true;
		this.set({ padding: [6, 6, 6, 6] });
		this.keyboardInputEnabled = true;
		/** Control the popup was opened from; clicking it does not count as clicking away. */
		this.anchor = null;
		this.onClose = new Event();
	}

	get isMenuComponent() { return true; }
	get isMenu() { return true; }
	/** Tab stays inside an open popup. */
	get isPopup() { return true; }

	render(skin) { skin.drawMenu(this, true); }
	renderUnder(skin) {
		super.renderUnder(skin);
		skin.drawShadow(this);
	}

	/**
	 * Shows the popup below `anchor` (above it when there is no room below),
	 * or at canvas position (x, y) when given numbers.
	 */
	open(anchor, y = null) {
		const canvas = this.canvas;
		this.hidden = false;
		this.bringToFront();
		if (typeof anchor === 'number') {
			this.setPos(anchor, y ?? 0);
		} else if (anchor) {
			this.anchor = anchor;
			const p = anchor.localPosToCanvas(0, 0);
			const below = canvas.height - (p.y + anchor.height);
			const top = this._h > below && p.y > below ? p.y - this._h : p.y + anchor.height + 1;
			this.setPos(Math.max(0, Math.min(p.x, canvas.width - this._w)), Math.max(0, top));
		}
		canvas._menuTookFocus();
		this.focus();
	}

	get isOpen() { return !this._hidden; }

	close() {
		if (this._hidden) return;
		this.hidden = true;
		this.onClose.call(this);
	}

	/** Called by the canvas when menus close (a click elsewhere, Escape, another menu opening). */
	closeMenus() {
		super.closeMenus();
		this.close();
	}

	onKeyEscape(down) {
		if (down) this.canvas?.closeMenus();
		return true;
	}
}
