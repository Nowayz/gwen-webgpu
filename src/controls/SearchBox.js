import { CursorType } from '../core/types.js';
import { Event } from '../core/Event.js';
import { Platform, State } from '../core/State.js';
import { Anim, AnimCallback } from '../core/Anim.js';
import { Base } from './Base.js';
import { TextBox } from './TextBox.js';

class ClearButton extends Base {
	constructor(box) {
		super(box);
		this._box = box;
		this._depressed = false;
		this.mouseInputEnabled = true;
		this.cursor = CursorType.Finger;
	}
	render(skin) {
		const k = skin.colors, s = Math.min(this._w, this._h);
		skin.drawCross(this._w / 2, this._h / 2, s * 0.32, this.isHovered ? k.label.default : k.textDim, 1.4);
	}
	onMouseMoved() {
		if (this._depressed) this.redraw();
	}
	onCaptureLost() {
		this._depressed = false;
		this.redraw();
	}
	onMouseClickLeft(x, y, down) {
		if (down) {
			this._depressed = true;
			State.mouseFocus = this;
			this.redraw();
		} else {
			if (!this._depressed) return;
			const armed = this.containsCanvasPoint(x, y);
			this._depressed = false;
			if (State.mouseFocus === this) State.mouseFocus = null;
			this.redraw();
			if (armed) this._box.clear();
		}
	}
}

/**
 * A text box for filtering: a search icon, a placeholder, a button that
 * clears it, and an onSearch event that fires shortly after typing stops
 * (and at once on Return or when cleared). Escape clears the text.
 */
export class SearchBox extends TextBox {
	constructor(parent, name) {
		super(parent, name);
		this.placeholder = 'Search';
		/** Seconds of quiet typing before onSearch fires. */
		this.delay = 0.15;
		this.onSearch = new Event();
		this.set({ padding: [22, 2, 20, 2] });
		this._clear = new ClearButton(this);
		this._clear.hidden = true;
		this._due = -1;
		this._timer = null;
	}

	/** The current search text, trimmed. */
	get query() { return this.text.trim(); }

	clear() {
		if (!this.text) return;
		this.text = '';
		this.#fire();
	}

	_textChanged() {
		super._textChanged();
		if (!this._clear) return;
		this._clear.hidden = !this.textLength;
		this._due = Platform.now() + this.delay;
		if (!this._timer) {
			this._timer = Anim.add(this, new AnimCallback(() => {
				if (this._due < 0) return true;
				if (Platform.now() < this._due) return true;
				this.#fire();
				this._timer = null;
				return false;
			}));
		}
	}

	#fire() {
		this._due = -1;
		this.onSearch.call(this, { query: this.query });
	}

	onEnter() {
		this.#fire();
		super.onEnter();
	}

	// Return searches without moving the focus on.
	onKeyReturn(down) {
		if (!down) this.onEnter();
		return true;
	}

	onKeyEscape(down) {
		if (!this.textLength) return false;
		if (down) this.clear();
		return true;
	}

	layout(skin) {
		// In the right padding, outside the text area.
		this._clear.setBounds(this._w - 20, 0, 18, this._h);
		super.layout(skin);
	}

	render(skin) {
		super.render(skin);
		const size = Math.min(14, this._h - 6);
		skin.drawSearchIcon(4 + size / 2 + 1, this._h / 2, size, skin.colors.textDim, 1.4);
	}
}
