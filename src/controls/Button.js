import { Color, CursorType, Key, Pos } from '../core/types.js';
import { Event } from '../core/Event.js';
import { State } from '../core/State.js';
import { Input } from '../input/Input.js';
import { Label } from './Label.js';
import { ImagePanel } from './ImagePanel.js';

/** A push or toggle button (Gwen::Controls::Button). */
export class Button extends Label {
	constructor(parent, name) {
		super(parent, name);
		this._image = null;
		this._imageGutter = 0;
		this._centerImage = false;
		this._depressed = false;
		this._keyHeld = false;
		this._toggleState = false;
		/** A toggle button flips its toggleState on every press. */
		this.isToggle = false;

		this.onPress = new Event();
		this.onRightPress = new Event();
		this.onDown = new Event();
		this.onUp = new Event();
		this.onDoubleClick = new Event();
		this.onToggle = new Event();
		this.onToggleOn = new Event();
		this.onToggleOff = new Event();

		this.mouseInputEnabled = true;
		this.setSize(100, 20);
		this.alignment = Pos.Center;
		this.set({ textPadding: [3, 0, 3, 0] });
	}

	/**
	 * Held down with the cursor still on the button. While a button is held it
	 * captures the mouse, so "hovered" alone would stay true anywhere; GWEN
	 * therefore fired a press even when the cursor was released elsewhere.
	 */
	get isArmed() {
		return this._depressed && this.isHovered && this.containsCanvasPoint(Input.mousePosition.x, Input.mousePosition.y);
	}

	render(skin) {
		if (!this.shouldDrawBackground) return;
		const keyHeld = this._keyHeld && Input.isKeyDown(Key.Space);
		skin.drawButton(this, this.isArmed || keyHeld || (this.isToggle && this._toggleState), this.isHovered && this.shouldDrawHover, this.disabled);
	}

	onMouseMoved(_x, _y, _dx, _dy) {
		// The pressed look follows the cursor on and off the button.
		if (this._depressed) this.redraw();
	}

	#click(down, press) {
		if (this.disabled) return;
		if (down) {
			this.setDepressed(true);
			State.mouseFocus = this;
			this.onDown.call(this);
		} else {
			if (this.isArmed) press.call(this);
			this.setDepressed(false);
			State.mouseFocus = null;
			this.onUp.call(this);
		}
	}

	onMouseClickLeft(_x, _y, down) { this.#click(down, this.press); }
	onMouseClickRight(_x, _y, down) { this.#click(down, this.rightPress); }

	onMouseDoubleClickLeft(x, y) {
		if (this.disabled) return;
		this.onMouseClickLeft(x, y, true);
		this.onDoubleClick.call(this);
	}

	// Space presses the button when it is let go, once however long it was held, and only if
	// the button was the one it went down on.
	onKeySpace(down) {
		const held = this._keyHeld;
		this._keyHeld = down;
		this.redraw();
		if (!down && held && !this.disabled) this.press();
		return true;
	}
	onLostKeyboardFocus() {
		this._keyHeld = false;
		super.onLostKeyboardFocus();
	}

	/** Activates the button, exactly as a click would. */
	press() {
		if (this.isToggle) this.toggleState = !this._toggleState;
		this.onPress.call(this);
	}

	rightPress() { this.onRightPress.call(this); }
	acceleratePressed() { this.press(); }
	doAction() { this.press(); }
	setAction(fn, owner, data) { this.onPress.add(fn, owner, data); }

	/** A touch drag that turned into scrolling cancels the press. */
	onCaptureLost() { this.setDepressed(false); }

	get isDepressed() { return this._depressed; }
	setDepressed(b) {
		if (this._depressed === b) return;
		this._depressed = b;
		this.redraw();
	}

	get toggleState() { return this._toggleState; }
	set toggleState(b) {
		b = !!b;
		if (this._toggleState === b) return;
		this._toggleState = b;
		this.onToggle.call(this);
		(b ? this.onToggleOn : this.onToggleOff).call(this);
		this.redraw();
	}
	toggle() { this.toggleState = !this._toggleState; }

	/** Shows an icon left of the text (or centred). Pass an empty value to remove it. */
	setImage(source, center = false) {
		if (!source) {
			this._image?.dispose();
			this._image = null;
			return;
		}
		if (!this._image) {
			this._image = new ImagePanel(this);
			this._image.onImageLoaded.add(this.#imageResized, this);
		}
		this._centerImage = center;
		this._image.setImage(source);
		this._image.sizeToContents();
		this._image.margin = [2, 0, 2, 0];
		this.#imageResized();
	}

	/**
	 * The least room kept left of the text while an icon shows. Menus set it to their icon
	 * column so that text lines up whether or not an item has an icon, however late the
	 * icon finishes loading.
	 */
	get imageGutter() { return this._imageGutter; }
	set imageGutter(px) {
		this._imageGutter = px;
		if (this._image) this.#imageResized();
	}

	#imageResized() {
		const p = this.textPadding.clone();
		p.left = Math.max(this._image.right + 2, this._imageGutter);
		this.textPadding = p;
		this.invalidate();
	}

	setImageAlpha(f) {
		if (this._image) this._image.drawColor = new Color(255, 255, 255, 255 * f);
	}

	sizeToContents() {
		super.sizeToContents();
		if (this._image && this._h < this._image.height + 4) this.height = this._image.height + 4;
	}

	postLayout(skin) {
		super.postLayout(skin);
		this._image?.position(this._centerImage ? Pos.Center : Pos.Left | Pos.CenterV);
	}

	updateColours() {
		const c = this.skin.colors.button;
		this.textColor = this.disabled ? c.disabled : this._depressed || this._toggleState ? c.down : this.isHovered ? c.hover : c.normal;
	}
}

/** A button that looks like a label (Gwen::Controls::LabelClickable). */
export class LabelClickable extends Button {
	constructor(parent, name) {
		super(parent, name);
		this.cursor = CursorType.Finger;
		this.alignment = Pos.Left | Pos.CenterV;
	}
	render(_skin) {}
}
