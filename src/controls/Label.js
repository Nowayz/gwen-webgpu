import { Font, Pos } from '../core/types.js';
import { Base } from './Base.js';
import { Text } from './Text.js';

/** A piece of static text (Gwen::Controls::Label), and the base of every control that shows text. */
export class Label extends Base {
	constructor(parent, name) {
		super(parent, name);
		this._text = new Text(this);
		this._text.font = this.skin.defaultFont;
		/** @type {number} */
		this._align = Pos.Left | Pos.Top;
		this.mouseInputEnabled = false;
		this.setBounds(0, 0, 100, 10);
	}

	get text() { return this._text.text; }
	set text(str) { this.setText(str); }

	/** @param doEvents pass false to change the text without notifying */
	setText(str, doEvents = true) {
		str = String(str ?? '');
		if (this._text.text === str) return;
		this._text.text = str;
		this.redraw();
		if (doEvents) this._textChanged();
	}

	/** @protected Called after the text changed through setText(). */
	_textChanged() {}

	/** @returns {any} */
	get value() { return this.text; }
	/** @param {any} v */
	set value(v) { this.text = v; }

	/** `Pos` flags placing the text inside the label. */
	get alignment() { return this._align; }
	set alignment(a) {
		if (this._align === a) return;
		this._align = a;
		this.invalidate();
	}

	get font() { return this._text.font; }
	set font(f) { this._text.font = f; }
	/** Gives the label its own font. */
	setFont(facename, size, bold = false) {
		this._text.font = new Font(facename, size, bold);
		this._text.refreshSize();
	}

	get textColor() { return this._text.textColor; }
	set textColor(c) { this._text.textColor = c; }
	get textColorOverride() { return this._text.textColorOverride; }
	set textColorOverride(c) { this._text.textColorOverride = c; }

	get textWidth() { return this._text.width; }
	get textHeight() { return this._text.height; }
	get textRight() { return this._text.right; }
	get textX() { return this._text.x; }
	get textY() { return this._text.y; }
	get textLength() { return this._text.length; }

	/** @returns {Readonly<import('../core/types.js').Margin>} */
	get textPadding() { return this._text.padding; }
	/** @param {import('../core/types.js').MarginLike} p */
	set textPadding(p) {
		this._text.padding = p;
		this.invalidate();
		this.invalidateParent();
	}

	get wrap() { return this._text.wrap; }
	set wrap(b) { this._text.wrap = b; }
	/** Keep the label exactly as tall as its (wrapped) text, e.g. for paragraphs docked to the top. */
	get fitHeight() { return !!this._fitHeight; }
	set fitHeight(b) {
		this._fitHeight = !!b;
		this.invalidate();
	}

	// These pick one of the skin's label colours by role, so the colour follows theme changes.
	makeColorNormal() { this.#role(null); }
	makeColorBright() { this.#role('bright'); }
	makeColorDark() { this.#role('dark'); }
	makeColorHighlight() { this.#role('highlight'); }
	#colorRole = null;
	#role(role) {
		this.#colorRole = role;
		this.textColor = role ? this.skin.colors.label[role] : null;
	}
	updateColours() {
		if (this.#colorRole) this.textColor = this.skin.colors.label[this.#colorRole];
		// Text that is disabled (itself, or by what it sits in) is drawn in the skin's
		// disabled colour; controls with a look of their own for that state override this.
		if (this._text) this._text.dimmed = this.disabled;
	}

	/** Caret rectangle before character `i`, in this label's space. */
	getCharacterPosition(i) {
		const r = this._text.getCharacterPosition(i);
		r.x += this._text.x;
		r.y += this._text.y;
		return r;
	}

	/** Resizes the label to fit its text plus padding. */
	sizeToContents() {
		const p = this._padding, t = this._text;
		t.setPos(p.left, p.top);
		t.refreshSize();
		this.setSize(t.width + p.left + p.right, t.height + p.top + p.bottom);
	}

	postLayout(_skin) {
		this._text.position(this._align);
		if (this.fitHeight) {
			const p = this._padding, h = this._text.height + p.top + p.bottom;
			if (h !== this._h) {
				this.height = h;
				this.invalidateParent();
			}
		}
	}

	onBoundsChanged(ox, oy, ow, oh) {
		super.onBoundsChanged(ox, oy, ow, oh);
		if (this._text?.wrap && this._w !== ow) {
			this._text.refreshSize();
			this.invalidate();
		}
	}
}

Base.createToolTipLabel = (owner, text) => {
	const tip = new Label(owner);
	tip.text = text;
	tip.textColorOverride = owner.skin.colors.tooltipText;
	tip.padding = [5, 3, 5, 3];
	tip.sizeToContents();
	return tip;
};
