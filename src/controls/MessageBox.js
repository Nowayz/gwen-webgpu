import { Pos } from '../core/types.js';
import { Button } from './Button.js';
import { Base } from './Base.js';
import { Label } from './Label.js';
import { TextBox } from './TextBox.js';
import { WindowControl } from './Window.js';

/**
 * A modal message window with buttons and, optionally, a text field. Its
 * `result` promise settles when it closes: `{ button, value }`, where
 * `button` is the index of the button pressed (the cancel button's index
 * for Escape or the close button) and `value` the field's text.
 *
 * Dialogs.alert / confirm / prompt wrap it in one call.
 */
export class MessageBox extends WindowControl {
	/**
	 * @param {import('./Canvas.js').Canvas} canvas
	 * @param {{ title?: string, message?: string, buttons?: string[], defaultButton?: number, cancelButton?: number,
	 *           input?: string|null, placeholder?: string, width?: number }} [options]
	 *   input: initial text of a text field (null for none)
	 */
	constructor(canvas, { title = '', message = '', buttons = ['OK'], defaultButton = 0, cancelButton = buttons.length - 1,
		input = null, placeholder = '', width = 360 } = {}) {
		super(canvas);
		this.title = title;
		this.deleteOnClose = true;
		this.disableResizing();
		this.cancelButton = cancelButton;
		this._settled = false;
		this.result = new Promise(resolve => { this._resolve = resolve; });
		const body = this._innerPanel;
		body.padding = [12, 6, 12, 10];

		const text = (this._message = new Label(this));
		text.dock = Pos.Top;
		text.wrap = true;
		text.fitHeight = true;
		text.text = message;

		if (input !== null) {
			const field = (this._input = new TextBox(this));
			field.dock = Pos.Top;
			field.margin = [0, 10, 0, 0];
			field.text = input;
			field.placeholder = placeholder;
			field.onReturnPressed.add(() => this.#finish(defaultButton));
		}

		const row = (this._buttonRow = new Base(this));
		row.dock = Pos.Bottom;
		row.height = 24;
		row.margin = [0, 14, 0, 0];
		this._buttons = [];
		// Docked right, so added last to first.
		for (let i = buttons.length - 1; i >= 0; i--) {
			const b = new Button(row);
			b.text = buttons[i];
			b.dock = Pos.Right;
			b.margin = [6, 0, 0, 0];
			b.width = Math.max(80, b.textWidth + 24);
			b.tabable = true;
			b.keyboardInputEnabled = true;
			b.onPress.add(() => this.#finish(i));
			b.onKeyReturn = down => { if (!down) this.#finish(i); return true; };
			this._buttons[i] = b;
		}

		this.setSize(width, 140);
		this.makeModal(true);
		this.#centre();
		(this._input ?? this._buttons[defaultButton])?.focus();
		this._input?.onSelectAll();
	}

	/** The text field's contents ('' without a field). */
	get value() { return this._input?.text ?? ''; }

	#centre() {
		const c = this.canvas;
		this.setPos(Math.round((c.width - this._w) / 2), Math.round((c.height - this._h) / 3));
	}

	postLayout(skin) {
		super.postLayout?.(skin);
		// As tall as the content.
		const body = this._innerPanel, p = body.padding;
		let h = p.top + p.bottom;
		for (const child of body.children) if (!child.hidden) h += child.height + child.margin.top + child.margin.bottom;
		const want = this._titleBar.bottom + this._titleBar.margin.bottom + h + 4;
		if (Math.abs(want - this._h) > 0.5) {
			this.height = want;
			this.#centre();
		}
	}

	closeButtonPressed() {
		this.#finish(this.cancelButton, false);
		super.closeButtonPressed();
	}

	// Removed without an answer (its parent was cleared, the canvas torn down): that is a
	// cancel, so that whoever awaits `result` is not left waiting for ever.
	onDispose() {
		super.onDispose();
		if (!this._settled) {
			this._settled = true;
			this._resolve({ button: this.cancelButton, value: '' });
		}
	}

	#finish(button, close = true) {
		if (this._settled) return;
		this._settled = true;
		this._resolve({ button, value: this.value });
		if (close) super.closeButtonPressed();
	}
}
