import { CursorType, Key, Pos, Rect, clamp } from '../core/types.js';
import { nextCaret, previousCaret, snapCaret } from '../core/Utility.js';
import { Event } from '../core/Event.js';
import { Platform, State } from '../core/State.js';
import { Anim, Animation } from '../core/Anim.js';
import { Input, DOUBLE_CLICK_SPEED } from '../input/Input.js';
import { Base } from './Base.js';
import { Label } from './Label.js';
import { Button } from './Button.js';

/** Character classes for word movement: 0 space, 1 word, 2 punctuation. */
const charClass = ch => (!ch || /\s/.test(ch) ? 0 : /[\p{L}\p{N}_]/u.test(ch) ? 1 : 2);

class CaretBlink extends Animation {
	think() { this.control.updateCaretBlink(); }
	get finished() { return !this.control || this.control.disposed || !this.control.hasFocus; }
}

/**
 * A single-line text editor (Gwen::Controls::TextBox).
 *
 * Beyond GWEN: undo and redo (Ctrl+Z, Ctrl+Y or Ctrl+Shift+Z; typing is
 * grouped into words), word-wise movement and deletion with Ctrl,
 * double-click to select a word (dragging then extends by words),
 * triple-click to select the line, and colours taken from the skin.
 */
export class TextBox extends Label {
	constructor(parent, name) {
		super(parent, name);
		this._cursorPos = 0;
		this._cursorEnd = 0;
		this._selectAll = false;
		this._selectionBounds = new Rect();
		this._caretBounds = new Rect();
		this._caretVisible = true;
		this._nextCaretChange = 0;
		/** When false the text can be selected and copied but not changed. */
		this.editable = true;
		/** Number of undo steps kept. */
		this.maxUndo = 100;
		/** Text shown, dimmed, while the box is empty. */
		this.placeholder = '';
		this.onTextChanged = new Event();
		this.onReturnPressed = new Event();

		this.setSize(200, 20);
		this.mouseInputEnabled = true;
		this.keyboardInputEnabled = true;
		/** @type {number} */
		this.cursor = CursorType.Beam;
		this.alignment = Pos.Left | Pos.CenterV;
		this.set({ padding: [4, 2, 4, 2] });
		this.tabable = true;

		this.addAccelerator('Ctrl + C', this.onCopy);
		this.addAccelerator('Ctrl + X', this.onCut);
		this.addAccelerator('Ctrl + V', this.onPaste);
		this.addAccelerator('Ctrl + A', this.onSelectAll);
		this.addAccelerator('Ctrl + Z', this.undo);
		this.addAccelerator('Ctrl + Y', this.redo);
		this.addAccelerator('Ctrl + Shift + Z', this.redo);
	}

	get needsInputChars() { return true; }
	get accelOnlyFocus() { return true; }
	renderFocus(_skin) {}

	// ------------------------------------------------------------------------------------------
	// editing

	/** Subclasses veto insertions here (see TextBoxNumeric). */
	isTextAllowed(_str, _pos) { return true; }

	onChar(char) {
		if (char === '\t') return false;
		this.insertText(char);
		return true;
	}

	insertText(str) {
		if (!this.editable || !str) return;
		const pos = Math.min(Math.min(this._cursorPos, this._cursorEnd), this.textLength);
		if (!this.isTextAllowed(str, pos)) return;
		this.#record(str.length > 1 ? 'paste' : /\s/.test(str) ? 'space' : 'type');
		if (this.hasSelection) {
			// Typing over a selection is one step.
			this.#compound++;
			try { this.eraseSelection(); } finally { this.#compound--; }
		}
		const at = (this._cursorPos = Math.min(this._cursorPos, this.textLength));
		const text = this.text;
		this._cursorPos = this._cursorEnd = at + str.length;
		this.#edit(text.slice(0, at) + str + text.slice(at));
	}

	deleteText(start, length) {
		if (!this.editable || length <= 0) return;
		this.#record('delete');
		const text = this.text;
		if (this._cursorPos > start) this._cursorPos = Math.max(start, this._cursorPos - length);
		this._cursorEnd = this._cursorPos;
		this.#edit(text.slice(0, start) + text.slice(start + length));
	}

	/** Replaces the text as part of an edit, keeping the undo history. */
	#edit(text) {
		this.#editing = true;
		try {
			this.setText(text);
		} finally {
			this.#editing = false;
		}
		if (this.#group) this.#group.pos = this._cursorPos;
		this.refreshCursorBounds();
	}

	get hasSelection() { return this._cursorPos !== this._cursorEnd; }

	get selection() {
		return this.text.substring(Math.min(this._cursorPos, this._cursorEnd), Math.max(this._cursorPos, this._cursorEnd));
	}

	eraseSelection() {
		const start = Math.min(this._cursorPos, this._cursorEnd), end = Math.max(this._cursorPos, this._cursorEnd);
		this._cursorPos = this._cursorEnd = start;
		this.deleteText(start, end - start);
	}

	get cursorPos() { return this._cursorPos; }
	set cursorPos(i) {
		if (this._cursorPos === i) return;
		this._cursorPos = i;
		this.refreshCursorBounds();
	}
	/** The other end of the selection; equal to cursorPos when nothing is selected. */
	get cursorEnd() { return this._cursorEnd; }
	set cursorEnd(i) {
		if (this._cursorEnd === i) return;
		this._cursorEnd = i;
		this.refreshCursorBounds();
	}

	/** Selects the characters from `start` to `end`, with the caret at `end`. */
	select(start, end = start) {
		this._cursorEnd = clamp(start, 0, this.textLength);
		this._cursorPos = clamp(end, 0, this.textLength);
		this.#group = null;
		this.refreshCursorBounds();
	}

	/** Moves the caret, extending the selection while shift is held. */
	_moveCaret(pos) {
		this._cursorPos = clamp(pos, 0, this.textLength);
		if (!Input.isShiftDown) this._cursorEnd = this._cursorPos;
		this.#group = null;
		this.refreshCursorBounds();
		return true;
	}

	moveCaretToEnd() { this.select(this.textLength); }
	moveCaretToStart() { this.select(0); }

	/** Select everything the first time the box is clicked. */
	set selectAllOnFocus(b) {
		this._selectAll = b;
		if (b) this.onSelectAll();
	}

	_textChanged() {
		const n = this.textLength;
		if (this._cursorPos > n) this._cursorPos = n;
		if (this._cursorEnd > n) this._cursorEnd = n;
		// Text set from outside starts a new history.
		if (!this.#editing && !this.#restoring) this.clearUndo();
		this.onTextChanged?.call(this);
	}

	/** Called when Return was pressed in the box. */
	onEnter() { this.onReturnPressed.call(this); }

	// ------------------------------------------------------------------------------------------
	// undo

	#undo = [];
	#redo = [];
	/** The edit being extended by further typing: { kind, time, pos }. */
	#group = null;
	#editing = false;
	#restoring = false;
	#compound = 0;

	get canUndo() { return this.#undo.length > 0; }
	get canRedo() { return this.#redo.length > 0; }
	clearUndo() {
		this.#undo.length = 0;
		this.#redo.length = 0;
		this.#group = null;
	}

	#state() { return { text: this.text, pos: this._cursorPos, end: this._cursorEnd }; }

	/** Saves the state before an edit, unless the edit continues the previous one. */
	#record(kind) {
		if (this.#compound) return;
		const now = Platform.now(), g = this.#group;
		// Typing continues an undo step while the caret has not moved and the user keeps going;
		// a word and the spaces after it make one step.
		const same = g && (g.kind === kind || (g.kind === 'type' && kind === 'space'));
		const continues = same && kind !== 'paste' && g.pos === this._cursorPos && !this.hasSelection && now - g.time < 2;
		if (continues) {
			g.time = now;
			g.kind = kind;
			return;
		}
		this.#undo.push(this.#state());
		if (this.#undo.length > this.maxUndo) this.#undo.shift();
		this.#redo.length = 0;
		this.#group = { kind, time: now, pos: this._cursorPos };
	}

	#restore(state) {
		this.#restoring = true;
		try {
			this.setText(state.text);
		} finally {
			this.#restoring = false;
		}
		this._cursorPos = state.pos;
		this._cursorEnd = state.end;
		this.#group = null;
		this.refreshCursorBounds();
	}

	undo() {
		if (!this.editable || !this.#undo.length) return false;
		this.#redo.push(this.#state());
		this.#restore(this.#undo.pop());
		return true;
	}

	redo() {
		if (!this.editable || !this.#redo.length) return false;
		this.#undo.push(this.#state());
		this.#restore(this.#redo.pop());
		return true;
	}

	// ------------------------------------------------------------------------------------------
	// clipboard

	onPaste() { this.insertText(Platform.getClipboardText().replace(/\r/g, '').replace(/\n/g, ' ')); }
	onCopy() { if (this.hasSelection) Platform.setClipboardText(this.selection); }
	onCut() {
		if (!this.hasSelection || !this.editable) return;
		Platform.setClipboardText(this.selection);
		this.eraseSelection();
	}
	onSelectAll() { this.select(0, this.textLength); }

	// ------------------------------------------------------------------------------------------
	// words

	/** Whether Ctrl moves by words; a password box treats its contents as one word. */
	get _wordsVisible() { return true; }

	/** Start of the word before `i` (skipping spaces first). */
	wordStartBefore(i) {
		const t = this.text;
		if (!this._wordsVisible) return 0;
		while (i > 0 && charClass(t[i - 1]) === 0) i--;
		const c = charClass(t[i - 1]);
		while (i > 0 && charClass(t[i - 1]) === c) i--;
		return i;
	}

	/** Start of the next word after `i`. */
	wordStartAfter(i) {
		const t = this.text, n = t.length;
		if (!this._wordsVisible) return n;
		const c = charClass(t[i]);
		if (c !== 0) while (i < n && charClass(t[i]) === c) i++;
		while (i < n && charClass(t[i]) === 0 && t[i] !== '\n') i++;
		return i;
	}

	/** [start, end) of the run of same-class characters at `i`. */
	wordAt(i) {
		const t = this.text, n = t.length;
		if (!this._wordsVisible) return [0, n];
		if (i >= n || (i > 0 && charClass(t[i]) === 0 && charClass(t[i - 1]) !== 0)) i = Math.max(0, i - 1);
		const c = charClass(t[i]);
		let a = i, b = i;
		while (a > 0 && charClass(t[a - 1]) === c && t[a - 1] !== '\n') a--;
		while (b < n && charClass(t[b]) === c && t[b] !== '\n') b++;
		return [a, b];
	}

	/** [start, end) of the line containing `i`; the whole text in a single-line box. */
	lineAt(_i) { return [0, this.textLength]; }

	// ------------------------------------------------------------------------------------------
	// keyboard

	onKeyReturn(down) {
		if (down) return true;
		this.onKeyTab(true);
		if (this.hasFocus) this.blur();
		this.onEnter();
		return true;
	}

	onKeyBackspace(down) {
		if (!down) return true;
		if (this.hasSelection) this.eraseSelection();
		else if (this._cursorPos > 0) {
			const from = Input.isControlDown ? this.wordStartBefore(this._cursorPos) : previousCaret(this.text, this._cursorPos);
			this.deleteText(from, this._cursorPos - from);
		}
		return true;
	}

	onKeyDelete(down) {
		if (!down) return true;
		if (this.hasSelection) this.eraseSelection();
		else if (this._cursorPos < this.textLength) {
			const to = Input.isControlDown ? this.wordStartAfter(this._cursorPos) : nextCaret(this.text, this._cursorPos);
			this.deleteText(this._cursorPos, to - this._cursorPos);
		}
		return true;
	}

	#horizontal(down, dir) {
		if (!down) return true;
		const pos = this._cursorPos;
		// Without Shift, an arrow first collapses the selection to the side it points to.
		if (this.hasSelection && !Input.isShiftDown && !Input.isControlDown) {
			return this._moveCaret(dir < 0 ? Math.min(pos, this._cursorEnd) : Math.max(pos, this._cursorEnd));
		}
		if (Input.isControlDown) return this._moveCaret(dir < 0 ? this.wordStartBefore(pos) : this.wordStartAfter(pos));
		// One character as the user sees it, which may be several units of the string, to the side the
		// arrow points to: in text that runs right to left, the character on the left is the next one.
		const before = previousCaret(this.text, pos), after = nextCaret(this.text, pos), logical = dir < 0 ? before : after, other = dir < 0 ? after : before;
		const at = i => this._text.getCharacterPosition(i), here = at(pos);
		const onSide = i => { const p = at(i); return i !== pos && p.y === here.y && (dir < 0 ? p.x < here.x : p.x > here.x); };
		return this._moveCaret(onSide(logical) ? logical : onSide(other) ? other : logical);
	}
	onKeyLeft(down) { return this.#horizontal(down, -1); }
	onKeyRight(down) { return this.#horizontal(down, 1); }
	onKeyHome(down) { return down ? this._moveCaret(0) : true; }
	onKeyEnd(down) { return down ? this._moveCaret(this.textLength) : true; }

	// ------------------------------------------------------------------------------------------
	// mouse

	/** What dragging selects by: 'char', 'word' after a double click, 'line' after a triple click. */
	#unit = 'char';
	/** The range selected by the click that started the drag. */
	#anchor = [0, 0];
	#lastDoubleClick = -1;

	#charAt(x, y) {
		const p = this._text.canvasPosToLocal(x, y);
		return snapCaret(this.text, this._text.getClosestCharacter(p.x, p.y));
	}

	#rangeAt(i) {
		return this.#unit === 'word' ? this.wordAt(i) : this.#unit === 'line' ? this.lineAt(i) : [i, i];
	}

	/** Extends the selection from the anchor to the unit at `i`. */
	#dragTo(i) {
		const [a, b] = this.#rangeAt(i), [s, e] = this.#anchor;
		if (a < s) this.select(e, a);
		else this.select(s, Math.max(b, e));
	}

	onMouseClickLeft(x, y, down) {
		if (this._selectAll) {
			this.onSelectAll();
			this._selectAll = false;
			return;
		}
		const char = this.#charAt(x, y);
		if (down) {
			// A click soon after a double click is a triple click.
			const triple = Platform.now() - this.#lastDoubleClick < DOUBLE_CLICK_SPEED;
			this.#lastDoubleClick = -1;
			this.#unit = triple ? 'line' : 'char';
			if (triple) {
				this.#anchor = this.lineAt(char);
				this.select(...this.#anchor);
			} else if (Input.isShiftDown) {
				this._cursorPos = char;
				this.#anchor = [this._cursorEnd, this._cursorEnd];
				this.refreshCursorBounds();
			} else {
				this.#anchor = [char, char];
				this.select(char);
			}
			State.mouseFocus = this;
		} else if (State.mouseFocus === this) {
			this.#dragTo(char);
			State.mouseFocus = null;
		}
	}

	onMouseDoubleClickLeft(x, y) {
		this.#lastDoubleClick = Platform.now();
		this.#unit = 'word';
		this.#anchor = this.wordAt(this.#charAt(x, y));
		this.select(...this.#anchor);
		State.mouseFocus = this;
	}

	onMouseMoved(x, y) {
		if (State.mouseFocus === this) this.#dragTo(this.#charAt(x, y));
	}

	onCaptureLost() { this.#unit = 'char'; }

	// ------------------------------------------------------------------------------------------
	// caret & rendering

	onKeyboardFocus() {
		super.onKeyboardFocus();
		this._caretVisible = true;
		this._nextCaretChange = Platform.now() + 0.53;
		Anim.stop(this, CaretBlink);
		Anim.add(this, new CaretBlink());
	}

	updateCaretBlink() {
		const now = Platform.now();
		if (this._nextCaretChange > now) return;
		this._nextCaretChange = now + 0.53;
		if (!this.hasFocus) return;
		this._caretVisible = !this._caretVisible;
		this.redraw();
	}

	/** Brings the text control up to date so that caret geometry reflects the current string. */
	_syncText() {
		const t = this._text;
		if (t._textChanged) {
			t.refreshSize();
			t._textChanged = false;
		}
	}

	refreshCursorBounds() {
		// The caret stays solid while the user is working.
		this._nextCaretChange = Platform.now() + 0.8;
		this._caretVisible = true;
		this._syncText();
		this.makeCaratVisible();
		const a = this.getCharacterPosition(this._cursorPos), b = this.getCharacterPosition(this._cursorEnd);
		const left = Math.min(a.x, b.x);
		this._selectionBounds.set(left, this._text.y - 1, Math.max(a.x, b.x) - left, this._text.height + 2);
		this._caretBounds.set(a.x, a.y, 1, a.h);
		this.redraw();
	}

	/** Scrolls the text horizontally so that the caret stays inside the box. */
	makeCaratVisible() {
		const t = this._text, pad = this._padding;
		const innerW = Math.max(0, this._w - pad.left - pad.right);
		if (t.width <= innerW) {
			t.position(this._align);
			return;
		}
		let y = t.y;
		if (this._align & Pos.Top) y = pad.top;
		if (this._align & Pos.Bottom) y = this._h - t.height - pad.bottom;
		if (this._align & Pos.CenterV) y = pad.top + (this._h - pad.top - pad.bottom - t.height) * 0.5;
		const caret = t.getCharacterPosition(this._cursorPos).x;
		const real = caret + t.x;
		const leftBound = pad.left, rightBound = this._w - pad.right;
		const zone = Math.min(t.font.size + 1, Math.max(2, Math.floor(innerW * 0.25)));
		if (real >= leftBound + zone && real <= rightBound - zone) {
			t.setPos(t.x, y);
			return;
		}
		let x = t.x;
		if (real > rightBound - zone) x = rightBound - caret - zone;
		if (real < leftBound + zone) x = leftBound - caret + zone;
		if (x + t.width < rightBound) x = rightBound - t.width;
		if (x > leftBound) x = leftBound;
		t.setPos(x, y);
	}

	/** Keep children inside the 1px frame border when a box background is drawn. */
	get childClipInset() { return this.shouldDrawBackground ? 1 : 0; }

	/** @internal Padded inner text viewport `[x, y, w, h]` so text never paints over borders, icons or spin buttons. */
	get _textClipRect() {
		const b = this.childClipInset, pad = this._padding;
		const x0 = Math.max(b, pad.left - 1), x1 = this._w - Math.max(b, pad.right - 1);
		return [x0, b, Math.max(0, x1 - x0), Math.max(0, this._h - b * 2)];
	}

	layout(skin) {
		super.layout(skin);
		this.refreshCursorBounds();
	}

	// The text is positioned by makeCaratVisible(), not by the label's alignment pass.
	postLayout(_skin) {}

	/** @protected Selection fill colour. */
	_selectionColor(skin) {
		const a = skin.colors.accent;
		return a.withAlpha(Math.round(a.a * 0.4));
	}

	/** @protected */
	_drawPlaceholder(skin) {
		// Shown for as long as the box is empty, focused or not: it says what to type.
		if (!this.placeholder || this.textLength) return;
		const r = skin.renderer, t = this._text;
		r.setDrawColor(skin.colors.textDim);
		r.renderText(t.font ?? skin.defaultFont, t.x + t.padding.left, t.y + t.padding.top, this.placeholder);
	}

	/** @protected */
	_drawCaret(skin) {
		if (!this._caretVisible) return;
		const r = skin.renderer, c = this._caretBounds;
		r.setDrawColor(this.textColor);
		r.drawFilledRect(c.x, c.y, c.w, c.h);
	}

	render(skin) {
		if (this.shouldDrawBackground) skin.drawTextBox(this);
		const r = skin.renderer, clip = this._textClipRect;
		r.pushClip();
		r.clipTo(clip[0], clip[1], clip[2], clip[3]);
		this._drawPlaceholder(skin);
		if (this.hasFocus) {
			if (this.hasSelection) {
				const s = this._selectionBounds;
				r.setDrawColor(this._selectionColor(skin));
				r.drawFilledRect(s.x, s.y, s.w, s.h);
			}
			this._drawCaret(skin);
		}
		r.popClip();
	}
}

/** A text box that only accepts a number. */
export class TextBoxNumeric extends TextBox {
	constructor(parent, name) {
		super(parent, name);
		this.text = '0';
	}

	isTextAllowed(str, _pos) {
		// Judged by what the text would become: typing over a selection replaces it, so a
		// selected "1.5" may be overtyped with ".25" or "-3".
		const text = this.text, a = Math.min(this._cursorPos, this._cursorEnd), b = Math.max(this._cursorPos, this._cursorEnd);
		return /^-?\d*\.?\d*$/.test(text.slice(0, a) + str + text.slice(b));
	}

	/** The text as a number (0 when it is not one). */
	get floatValue() { return Number.parseFloat(this.text) || 0; }
}

/** A word-wrapping, multi-line text editor. */
export class TextBoxMultiline extends TextBox {
	constructor(parent, name) {
		super(parent, name);
		this.wrap = true;
		this.alignment = Pos.Left | Pos.Top;
	}

	onPaste() { this.insertText(Platform.getClipboardText().replace(/\r/g, '')); }

	onKeyReturn(down) {
		if (down) this.insertText('\n');
		return true;
	}
	// Holding Return adds lines.
	keyRepeats(key) { return key !== Key.Escape; }

	get currentLine() { return this._text.getLineFromChar(this._cursorPos); }

	/** [start, end) of the visual line containing `i`. */
	lineAt(i) {
		this._syncText();
		const t = this._text;
		if (!t.numLines) return [0, this.textLength];
		const line = t.getLineFromChar(i), start = t.getStartCharFromLine(line), end = t.getEndCharFromLine(line);
		// Leave out the line break, as editors do.
		return [start, line < t.numLines - 1 && end > start && /\s/.test(this.text[end - 1]) ? end - 1 : end];
	}

	onKeyHome(down) {
		if (!down) return true;
		return this._moveCaret(Input.isControlDown ? 0 : this._text.getStartCharFromLine(this.currentLine));
	}

	onKeyEnd(down) {
		if (!down) return true;
		if (Input.isControlDown) return this._moveCaret(this.textLength);
		const t = this._text, line = this.currentLine, end = t.getEndCharFromLine(line);
		// The index after a line's last character is the next line's first; stop one short.
		return this._moveCaret(line < t.numLines - 1 && end > 0 ? end - 1 : t.length);
	}

	/** Lines that fit in the box, for Page Up / Page Down. */
	get #pageLines() {
		const t = this._text, line = t.getLine(0);
		return Math.max(1, Math.floor((this._h - this._padding.top - this._padding.bottom) / Math.max(1, line?.height ?? t.font.size)) - 1);
	}
	onKeyPageUp(down) { return down ? this.#moveLine(-this.#pageLines) : true; }
	onKeyPageDown(down) { return down ? this.#moveLine(this.#pageLines) : true; }

	#moveLine(by) {
		this._syncText();
		const t = this._text, current = this.currentLine;
		const target = clamp(current + by, 0, Math.max(0, t.numLines - 1));
		if (target === current) return this._moveCaret(by < 0 ? 0 : this.textLength);
		const line = t.getLine(target);
		if (!line) return true;
		// Keep the caret's x position rather than its column.
		const x = t.getCharacterPosition(this._cursorPos).x;
		let local = line.getClosestCharacter(x - line.x, 0);
		if (target < t.numLines - 1) local = Math.min(local, Math.max(0, line.length - 1));
		return this._moveCaret(snapCaret(this.text, t.getStartCharFromLine(target) + local));
	}
	onKeyUp(down) { return down ? this.#moveLine(-1) : true; }
	onKeyDown(down) { return down ? this.#moveLine(1) : true; }

	/** Scrolls the text vertically so that the caret stays inside the box. */
	makeCaratVisible() {
		const t = this._text, pad = this._padding;
		if (!t) return;
		if (t.height < this._h) t.position(this._align);
		const pos = t.getCharacterPosition(this._cursorPos);
		const real = pos.y + t.y;
		const bottom = this._h - pos.h - pad.bottom;
		if (real >= pad.top && real <= bottom) return;
		let y = 0;
		if (real > bottom) y = bottom - pos.y;
		if (real < pad.top) y = -pos.y + pad.top;
		if (y + t.height < this._h - pad.bottom) y = -t.height + (this._h - pad.bottom);
		if (y > pad.top) y = pad.top;
		let x = 0;
		if (this._align & Pos.Left) x = pad.left;
		if (this._align & Pos.Right) x = this._w - t.width - pad.right;
		if (this._align & Pos.CenterH) x = (this._w - t.width) * 0.5;
		t.setPos(x, y);
	}

	render(skin) {
		if (this.shouldDrawBackground) skin.drawTextBox(this);
		this._drawPlaceholder(skin);
		if (!this.hasFocus) return;
		const r = skin.renderer, t = this._text;
		if (this.hasSelection && t.numLines) {
			const from = Math.min(this._cursorPos, this._cursorEnd), to = Math.max(this._cursorPos, this._cursorEnd);
			const firstLine = t.getLineFromChar(from), lastLine = t.getLineFromChar(to);
			r.setDrawColor(this._selectionColor(skin));
			for (let line = firstLine; line <= lastLine; line++) {
				const box = t.getLineBox(line);
				const x0 = line === firstLine ? this.getCharacterPosition(from).x : box.x + t.x;
				const x1 = line === lastLine ? this.getCharacterPosition(to).x : box.x + t.x + box.w;
				r.drawFilledRect(x0, box.y + t.y - 1, Math.max(1, x1 - x0), box.h + 2);
			}
		}
		this._drawCaret(skin);
	}
}

/** A text box that shows a mask character instead of its contents. */
export class PasswordTextBox extends TextBox {
	constructor(parent, name) {
		super(parent, name);
		this._real ??= '';
		this._passwordChar = '*';
	}

	get passwordChar() { return this._passwordChar; }
	set passwordChar(c) {
		this._passwordChar = c;
		this._text.text = c.repeat(this._real.length);
	}

	get text() { return this._real ?? ''; }
	set text(str) { this.setText(str); }

	setText(str, doEvents = true) {
		str = String(str ?? '');
		if (this._real === str) return;
		this._real = str;
		this._text.text = (this._passwordChar ?? '*').repeat(str.length);
		this.redraw();
		if (doEvents) this._textChanged();
	}

	// Never put the secret on the clipboard, nor reveal where its words are.
	onCopy() {}
	onCut() {}
	get _wordsVisible() { return false; }
}

class NumericUpDownButton extends Button {
	constructor(parent, up) {
		super(parent);
		this.up = up;
		this.setSize(7, 7);
	}
	render(skin) { skin.drawNumericUpDownButton(this, this.isArmed, this.up); }
}

/** An integer entry with up/down buttons (Gwen::Controls::NumericUpDown). */
export class NumericUpDown extends TextBoxNumeric {
	constructor(parent, name) {
		super(parent, name);
		this._number = 0;
		this._min = 0;
		this._max = 100;
		this.onChanged = new Event();
		this.setSize(100, 20);

		const column = (this._buttons = new Base(this));
		const up = (this._upButton = new NumericUpDownButton(column, true));
		up.onPress.add(() => this.#step(1));
		up.dock = Pos.Top;
		const down = new NumericUpDownButton(column, false);
		down.onPress.add(() => this.#step(-1));
		down.dock = Pos.Fill;
		this.set({ padding: [4, 2, 16, 2] });
	}

	layout(skin) {
		const h = Math.max(2, this._h - 4);
		this._buttons.setBounds(this._w - 15, 2, 13, h);
		this._upButton.height = Math.floor(h / 2);
		super.layout(skin);
	}

	get min() { return this._min; }
	set min(i) { this._min = i; }
	get max() { return this._max; }
	set max(i) { this._max = i; }
	/** Sets both bounds and clamps the current value into `[min, max]`. */
	setRange(min, max) {
		this._min = min;
		this._max = max;
		this.#set(this._number, true);
	}

	get value() { return this._number; }
	set value(i) { this.#set(i, true); }

	/** @param show also write the number into the box */
	#set(i, show) {
		i = clamp(Math.trunc(Number(i) || 0), this._min, this._max);
		const changed = this._number !== i;
		this._number = i;
		if (show && this.text !== String(i)) {
			this.#showing = true;
			try { this.text = String(i); } finally { this.#showing = false; }
		}
		if (changed) this.onChanged.call(this);
	}
	#showing = false;

	#step(by) {
		this.#set(Math.trunc(this.floatValue), false);
		this.#set(this._number + by, true);
	}

	_textChanged() {
		super._textChanged();
		// Runs during construction too, before this class has set itself up.
		if (!this.onChanged || this.#showing) return;
		// While the user types, the number follows the text but the text is left alone:
		// "-" on the way to "-5", or "2" on the way to "25" with a minimum of 10, must not be
		// replaced under the caret. The box shows the number proper once editing ends.
		this.#set(Math.trunc(this.floatValue), !this.hasFocus);
	}

	onEnter() {
		this.#set(Math.trunc(this.floatValue), true);
		super.onEnter();
	}

	onLostKeyboardFocus() {
		this.#set(Math.trunc(this.floatValue), true);
		super.onLostKeyboardFocus?.();
	}

	onKeyUp(down) {
		if (down) this.#step(1);
		return true;
	}
	onKeyDown(down) {
		if (down) this.#step(-1);
		return true;
	}
}
