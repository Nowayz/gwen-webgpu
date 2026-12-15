import { Color, clamp } from '../core/types.js';
import { Event } from '../core/Event.js';
import { State, Platform } from '../core/State.js';
import { Anim, AnimCallback } from '../core/Anim.js';
import { Input } from '../input/Input.js';
import { Base } from './Base.js';
import { VirtualList } from './VirtualList.js';
import { rising } from './Text.js';

/** Kinds of token a tokenizer hands out; the editor has a colour for each. */
export const Token = Object.freeze({ text: 0, keyword: 1, type: 2, number: 3, string: 4, comment: 5, function: 6, punctuation: 7, meta: 8 });

const isWord = c => (c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95 || c === 36 || c > 127;
const isDigit = c => c >= 48 && c <= 57;
const GUTTER_TINT_DARK = new Color(140, 146, 160, 18);
const GUTTER_TINT_LIGHT = new Color(0, 0, 0, 18);
const GUTTER_LINE_DARK = new Color(160, 168, 184, 30);
const GUTTER_LINE_LIGHT = new Color(0, 0, 0, 34);

/**
 * Makes a tokenizer for a language with C's lexical shape: // and block comments, quoted
 * strings, numbers, identifiers. A tokenizer is a function of a line and the state the line
 * before it ended in, returning the tokens as [start, kind, start, kind, …] and the state this
 * line ends in (0 normal, 1 inside a block comment, 2 inside a template string), which is how
 * a comment over a thousand lines costs nothing to carry.
 *
 * @param {object} [options]
 * @param {string[]} [options.keywords]
 * @param {string[]} [options.types]
 * @param {RegExp} [options.typePattern] identifiers that are types by their shape (vec3, mat4x4)
 * @param {boolean} [options.preprocessor] lines starting with # are directives
 * @param {boolean} [options.attributes] a name after an at sign is an attribute (WGSL)
 * @param {boolean} [options.templates] `…` strings that run over lines (JavaScript)
 */
export function clikeTokenizer({ keywords = [], types = [], typePattern = null, preprocessor = false, attributes = false, templates = false } = {}) {
	const keywordSet = new Set(keywords), typeSet = new Set(types);
	return (text, state) => {
		const tokens = [], n = text.length;
		let i = 0, last = -1;
		const push = (at, kind) => { if (kind !== last) { tokens.push(at, kind); last = kind; } };
		// Finishes a string opened by `quote` from `from`; -1 if the line ends first.
		const closeOf = (quote, from) => {
			for (let j = from; j < n; j++) {
				const c = text.charCodeAt(j);
				if (c === 92) j++; else if (c === quote) return j + 1;
			}
			return -1;
		};
		if (state === 1) {
			const end = text.indexOf('*/');
			push(0, Token.comment);
			if (end < 0) return { tokens, state: 1 };
			i = end + 2;
		} else if (state === 2) {
			const end = closeOf(96, 0);
			push(0, Token.string);
			if (end < 0) return { tokens, state: 2 };
			i = end;
		}
		let onlySpaceSoFar = i === 0;
		while (i < n) {
			const c = text.charCodeAt(i);
			if (c === 32 || c === 9) { i++; continue; }
			const next = i + 1 < n ? text.charCodeAt(i + 1) : 0;
			if (c === 47 && next === 47) { push(i, Token.comment); break; }
			if (c === 47 && next === 42) {
				push(i, Token.comment);
				const end = text.indexOf('*/', i + 2);
				if (end < 0) return { tokens, state: 1 };
				i = end + 2;
			} else if (c === 35 && preprocessor && onlySpaceSoFar) {
				push(i, Token.meta);
				break;
			} else if (c === 34 || c === 39 || (c === 96 && templates)) {
				push(i, Token.string);
				const end = closeOf(c, i + 1);
				if (end < 0) return { tokens, state: c === 96 ? 2 : 0 };
				i = end;
			} else if (isDigit(c) || (c === 46 && isDigit(next))) {
				push(i, Token.number);
				for (i++; i < n; i++) {
					const d = text.charCodeAt(i);
					if (!(isWord(d) || d === 46 || ((d === 43 || d === 45) && (text.charCodeAt(i - 1) | 32) === 101 && text.charCodeAt(i - 2) !== 120))) break;
				}
			} else if (c === 64 && attributes && isWord(next)) {
				push(i, Token.meta);
				for (i++; i < n && isWord(text.charCodeAt(i)); i++);
			} else if (isWord(c)) {
				const from = i;
				for (i++; i < n && isWord(text.charCodeAt(i)); i++);
				const word = text.slice(from, i);
				let after = i;
				while (after < n && text.charCodeAt(after) === 32) after++;
				push(from, keywordSet.has(word) ? Token.keyword : typeSet.has(word) || typePattern?.test(word) ? Token.type : text.charCodeAt(after) === 40 ? Token.function : Token.text);
			} else {
				push(i, Token.punctuation);
				i++;
			}
			onlySpaceSoFar = false;
		}
		return { tokens, state: 0 };
	};
}

const words = s => s.split(' ');
/** Tokenizers by name, for `editor.language`. Add your own: a name and a tokenizer function. */
export const Languages = {
	text: null,
	js: clikeTokenizer({
		templates: true,
		keywords: words('async await break case catch class const continue debugger default delete do else export extends false finally for from function get if import in instanceof let new null of return set static super switch this throw true try typeof undefined var void while with yield'),
		types: words('Array ArrayBuffer BigInt Boolean DataView Date Error Float32Array Float64Array Int16Array Int32Array Int8Array JSON Map Math Number Object Promise Proxy Reflect RegExp Set String Symbol Uint16Array Uint32Array Uint8Array WeakMap WeakSet'),
	}),
	wgsl: clikeTokenizer({
		attributes: true,
		keywords: words('alias break case const const_assert continue continuing default diagnostic discard else enable false fn for if let loop override requires return struct switch true var while'),
		types: words('array atomic bool f16 f32 i32 u32 ptr sampler sampler_comparison'),
		typePattern: /^(vec[234][fihu]?|mat[234]x[234][fh]?|texture_\w+)$/,
	}),
	glsl: clikeTokenizer({
		preprocessor: true,
		keywords: words('attribute break case centroid const continue default discard do else false flat for highp if in inout invariant layout lowp mediump noperspective out precision return smooth struct switch true uniform varying while'),
		types: words('bool double float int uint void'),
		typePattern: /^([biud]?vec[234]|d?mat[234](x[234])?|[iu]?(sampler|image|texture)\w+)$/,
	}),
	c: clikeTokenizer({
		preprocessor: true,
		keywords: words('auto break case class const constexpr continue default delete do else enum explicit extern false for friend goto if inline namespace new nullptr operator private protected public return sizeof static struct switch template this throw true try typedef typename union using virtual volatile while'),
		types: words('bool char double float int long short signed size_t unsigned void int8_t int16_t int32_t int64_t uint8_t uint16_t uint32_t uint64_t'),
	}),
};

/** One visible line; pooled and re-bound as the editor scrolls. */
class CodeLine extends Base {
	constructor(editor) {
		super(editor);
		this._editor = editor;
		this.index = -1;
		/** What drawing this line needed, kept until the line changes: its text with tabs expanded, the x of each character, its tokens. */
		this._shown = null;
		this.mouseInputEnabled = true;
	}
	render(skin) { this._editor._renderLine(skin, this); }
	onMouseClickLeft(x, y, down) { this._editor._mouse(this, x, y, down, 1); }
	onMouseDoubleClickLeft(x, y) { this._editor._mouse(this, x, y, true, 2); }
	onMouseMoved(x, y) { if (State.mouseFocus === this) this._editor._mouse(this, x, y, null, 1); }
	get capturesTouchDrag() { return State.mouseFocus === this; }
}

/**
 * @typedef {object} Marker a diagnostic shown in the text
 * @property {number} line zero-based
 * @property {number} [col] first column underlined; default the whole line
 * @property {number} [endCol]
 * @property {string} [message] shown as the line's tool tip
 * @property {'error'|'warning'|'info'} [severity] default 'error'
 */

/**
 * A text editor for code: shaders, scripts, configuration. Line numbers, syntax colours,
 * diagnostics under the text they are about, undo, and the keys of an editor (word and line
 * movement, selection, indent kept on Return, Tab indents a selection).
 *
 *     const editor = new CodeEditor(parent);
 *     editor.language = 'wgsl';
 *     editor.text = source;
 *     editor.onTextChanged.add(() => compile(editor.text));
 *     editor.markers = [{ line: 11, col: 4, endCol: 9, message: 'unknown identifier', severity: 'error' }];
 *
 * The text is an array of lines. Only the lines in view are measured, coloured and drawn, each
 * a control with its own cached drawing, so scrolling redraws the lines that come into view and
 * typing redraws one line. Colouring keeps the tokenizer's state at the end of every line it
 * has reached; an edit recolours from its line until the state comes out as it was before, and
 * a jump far ahead in a long file colours in the background, a few milliseconds a frame.
 */
export class CodeEditor extends VirtualList {
	constructor(parent, name) {
		super(parent, name);
		/** @type {string[]} */
		this._lines = [''];
		this._caret = { line: 0, col: 0 };
		this._anchor = { line: 0, col: 0 };
		/** The column Up and Down try to keep, in expanded columns. */
		this._goal = -1;
		this._undo = [];
		this._redo = [];
		this._tokenizer = null;
		/** The tokenizer's state at the end of each line, for the lines before `_valid`. */
		this._states = [];
		this._valid = 0;
		/** @type {Map<number, Marker[]>} */
		this._markers = new Map();
		this._markerList = [];
		this._longest = 0;
		this._metrics = null;
		this._blinkOn = true;
		this._blinkAt = 0;
		this._blink = null;
		/** The animation that carries colouring on while it is behind the view. */
		this._colouring = null;
		/** Columns a tab stop is apart. */
		this.tabSize = 4;
		/** Tab inserts spaces. */
		this.insertSpaces = false;
		this.readOnly = false;
		this.lineNumbers = true;
		/** Edits kept for undo. */
		this.undoLimit = 2000;
		/** Font of the text; null uses the skin's fixed-pitch font. */
		this.font = null;
		/** Colours by token kind (see Token); null takes them from the skin. @type {Color[]|null} */
		this.tokenColors = null;
		this.onTextChanged = new Event();
		this.onCaretMoved = new Event();

		this.setScroll(true, true);
		this.frame = 1;
		this.keyboardInputEnabled = true;
		this.tabable = true;
		this.set({ margin: [1, 1, 1, 1] });
		this._hbar.onBarMoved.add(() => { for (const row of this.visibleRows) row.redraw(); });
		this.addAccelerator('Ctrl + C', this.copy);
		this.addAccelerator('Ctrl + X', this.cut);
		this.addAccelerator('Ctrl + V', this.paste);
		this.addAccelerator('Ctrl + A', this.selectAll);
		this.addAccelerator('Ctrl + Z', this.undo);
		this.addAccelerator('Ctrl + Y', this.redo);
		this.addAccelerator('Ctrl + Shift + Z', this.redo);
		this.rowCount = 1;
	}

	createRow() { return new CodeLine(this); }
	bindRow(row, index) {
		row.index = index;
		row._shown = null;
		const markers = this._markers.get(index);
		row.setToolTip(markers ? markers.map(m => m.message).filter(Boolean).join('\n') || null : null);
	}

	// ------------------------------------------------------------------------------------------
	// text

	get text() { return this._lines.join('\n'); }
	set text(text) {
		const raw = typeof text === 'string' ? text : String(text ?? '');
		const lines = (raw.indexOf('\r') >= 0 ? raw.replace(/\r\n?/g, '\n') : raw).split('\n');
		this._lines = lines;
		this._caret = { line: 0, col: 0 };
		this._anchor = { line: 0, col: 0 };
		this._undo = [];
		this._redo = [];
		this._states = [];
		this._valid = 0;
		let longest = 0;
		const tabExtra = this.tabSize - 1;
		for (let i = 0; i < lines.length; i++) {
			const line = lines[i];
			let n = line.length;
			if (n + 64 <= longest) continue;
			if (n > 0 && line.charCodeAt(0) === 9) {
				for (let j = 0; j < n && line.charCodeAt(j) === 9; j++) n += tabExtra;
			}
			if (n > longest) longest = n;
		}
		this._longest = longest;
		this.rowCount = lines.length;
		this.refresh();
		this.scrollY = 0;
		this.onTextChanged.call(this, {});
	}

	/** Keeps the length of the longest line, in the columns it is drawn in (an indent of tabs counts in full). */
	#noteLength(line) {
		let n = line.length;
		if (n + 64 <= this._longest) return;
		for (let i = 0; i < n && line.charCodeAt(i) === 9; i++) n += this.tabSize - 1;
		if (n > this._longest) this._longest = n;
	}

	get lineCount() { return this._lines.length; }
	getLine(i) { return this._lines[i] ?? ''; }

	/** A tokenizer by name (see Languages), or 'text' for none. */
	set language(name) {
		if (!(name in Languages)) throw new Error(`CodeEditor.language: no "${name}"; there are ${Object.keys(Languages).join(', ')}`);
		this.tokenizer = Languages[name];
	}
	/** The function that splits a line into tokens (see clikeTokenizer); null draws plain text. */
	get tokenizer() { return this._tokenizer; }
	set tokenizer(fn) {
		this._tokenizer = fn ?? null;
		this._states = [];
		this._valid = 0;
		this.refresh();
	}

	/** Diagnostics shown in the text. @returns {Marker[]} */
	get markers() { return this._markerList; }
	set markers(list) {
		this._markerList = list ?? [];
		this._markers = new Map();
		for (const m of this._markerList) {
			const at = this._markers.get(m.line);
			if (at) at.push(m); else this._markers.set(m.line, [m]);
		}
		this.refresh();
	}

	// ------------------------------------------------------------------------------------------
	// caret and selection

	/** Where the caret is: { line, col }, both from zero. */
	get caret() { return { ...this._caret }; }
	/** The selection in text order: { start, end }, equal when nothing is selected. */
	get selection() {
		const a = this._anchor, c = this._caret, forward = a.line < c.line || (a.line === c.line && a.col <= c.col);
		return forward ? { start: { ...a }, end: { ...c } } : { start: { ...c }, end: { ...a } };
	}
	get hasSelection() { return this._anchor.line !== this._caret.line || this._anchor.col !== this._caret.col; }
	get selectedText() { const { start, end } = this.selection; return this.#slice(start, end); }

	/** Puts the caret at a line and column (clamped to the text), selecting from where it was if `extend`. */
	setCaret(line, col = 0, extend = false) {
		line = clamp(Math.floor(line), 0, this._lines.length - 1);
		col = clamp(Math.floor(col), 0, this._lines[line].length);
		const before = this._caret.line, wasSelected = this.hasSelection;
		this._caret = { line, col };
		if (!extend) this._anchor = { line, col };
		this._blinkOn = true;
		this._blinkAt = Platform.now() + 0.8;
		this.#reveal();
		// The lines whose look changed: the two the caret was and is on, or all that show when a selection is involved.
		if (wasSelected || this.hasSelection) for (const row of this.visibleRows) row.redraw();
		else { this.rowFor(before)?.redraw(); this.rowFor(line)?.redraw(); }
		this.onCaretMoved.call(this, { line, col });
	}

	select(startLine, startCol, endLine, endCol) {
		this.setCaret(startLine, startCol);
		this.setCaret(endLine, endCol, true);
	}
	selectAll() {
		const last = this._lines.length - 1;
		this.select(0, 0, last, this._lines[last].length);
	}

	/** Scrolls so that the caret shows. */
	#reveal() {
		const { line, col } = this._caret, m = this._metrics;
		this.scrollToIndex(line);
		if (!m) return;
		const x = m.gutter + this.#expand(this._lines[line].slice(0, col)).length * m.charWidth, [vw] = this.viewSize, sx = this.scrollX;
		if (x - m.gutter < sx) this.scrollX = Math.max(0, x - m.gutter - 40);
		else if (x > sx + vw - 20) this.scrollX = x - vw + 60;
	}

	#slice(a, b) {
		const lines = this._lines;
		if (a.line === b.line) return lines[a.line].slice(a.col, b.col);
		const out = [lines[a.line].slice(a.col)];
		for (let i = a.line + 1; i < b.line; i++) out.push(lines[i]);
		out.push(lines[b.line].slice(0, b.col));
		return out.join('\n');
	}

	// ------------------------------------------------------------------------------------------
	// editing

	/** Where text put in at `at` ends. */
	static #endOf(at, text) {
		const lastBreak = text.lastIndexOf('\n');
		if (lastBreak < 0) return { line: at.line, col: at.col + text.length };
		let breaks = 1;
		for (let i = text.indexOf('\n'); i !== lastBreak; i = text.indexOf('\n', i + 1)) breaks++;
		return { line: at.line + breaks, col: text.length - lastBreak - 1 };
	}

	/** Replaces the text from `a` to `b` by `text`; everything that edits goes through here. Returns where the new text ends. */
	#replace(a, b, text, record = true) {
		const lines = this._lines, removed = record ? this.#slice(a, b) : '';
		const head = lines[a.line].slice(0, a.col), tail = lines[b.line].slice(b.col);
		const fresh = text.includes('\n') ? text.split('\n') : [text], gone = b.line - a.line + 1;
		const end = { line: a.line + fresh.length - 1, col: fresh[fresh.length - 1].length + (fresh.length === 1 ? head.length : 0) };
		fresh[0] = head + fresh[0];
		fresh[fresh.length - 1] += tail;
		for (const line of fresh) this.#noteLength(line);
		const sameCount = fresh.length === gone;
		if (fresh.length === 1 && gone === 1) lines[a.line] = fresh[0];
		else if (fresh.length < 30000) lines.splice(a.line, gone, ...fresh);
		else this._lines = lines.slice(0, a.line).concat(fresh, lines.slice(b.line + 1));
		if (record) this.#record(a, removed, text, end);
		this.#recolour(a.line, fresh.length, gone);
		// Diagnostics were about the text as it was.
		if (this._markers.size && !sameCount) this.markers = [];
		if (sameCount) for (let i = a.line; i <= end.line; i++) this.refreshRow(i);
		else { this.rowCount = this._lines.length; this.refresh(); }
		this.invalidate();
		return end;
	}

	#record(at, removed, inserted, end) {
		const last = this._undo[this._undo.length - 1], now = Platform.now();
		// Letters typed one after another are one step back.
		if (last && !removed && !last.removed && inserted.length === 1 && inserted !== '\n' && inserted !== ' ' && last.end.line === at.line && last.end.col === at.col && now - last.time < 1 && !last.inserted.includes('\n')) {
			last.inserted += inserted;
			last.end = end;
			last.time = now;
		} else {
			this._undo.push({ at: { ...at }, removed, inserted, end, caret: { ...this._caret }, anchor: { ...this._anchor }, time: now });
			if (this._undo.length > this.undoLimit) this._undo.shift();
		}
		this._redo.length = 0;
	}

	/** Types `text` at the caret, over the selection if there is one. */
	insert(text) {
		if (this.readOnly) return;
		const { start, end } = this.selection;
		const at = this.#replace(start, end, String(text).replace(/\r\n?/g, '\n'));
		this.setCaret(at.line, at.col);
		this.onTextChanged.call(this, {});
	}

	#delete(a, b) {
		if (this.readOnly || (a.line === b.line && a.col === b.col)) return;
		this.#replace(a, b, '');
		this.setCaret(a.line, a.col);
		this.onTextChanged.call(this, {});
	}

	undo() { this.#step(this._undo, this._redo, true); }
	redo() { this.#step(this._redo, this._undo, false); }
	#step(from, to, back) {
		const e = from.pop();
		if (!e || this.readOnly) return;
		const was = back ? e.inserted : e.removed, now = back ? e.removed : e.inserted;
		const end = this.#replace(e.at, CodeEditor.#endOf(e.at, was), now, false);
		to.push(e);
		if (back) { this.setCaret(e.anchor.line, e.anchor.col); this.setCaret(e.caret.line, e.caret.col, true); }
		else this.setCaret(end.line, end.col);
		this.onTextChanged.call(this, {});
	}

	copy() { if (this.hasSelection) Platform.setClipboardText(this.selectedText); }
	cut() {
		if (!this.hasSelection || this.readOnly) return;
		this.copy();
		const { start, end } = this.selection;
		this.#delete(start, end);
	}
	paste() { this.insert(Platform.getClipboardText()); }

	// ------------------------------------------------------------------------------------------
	// keyboard

	keyRepeats(_key) { return true; }

	#wordEdge(pos, dir) {
		let { line, col } = pos;
		const lines = this._lines;
		if (dir < 0) {
			if (col === 0) return line ? { line: line - 1, col: lines[line - 1].length } : pos;
			const s = lines[line];
			while (col > 0 && !isWord(s.charCodeAt(col - 1))) col--;
			while (col > 0 && isWord(s.charCodeAt(col - 1))) col--;
		} else {
			const s = lines[line];
			if (col === s.length) return line < lines.length - 1 ? { line: line + 1, col: 0 } : pos;
			while (col < s.length && isWord(s.charCodeAt(col))) col++;
			while (col < s.length && !isWord(s.charCodeAt(col))) col++;
		}
		return { line, col };
	}

	#moveH(dir) {
		const c = this._caret, lines = this._lines, extend = Input.isShiftDown;
		this._goal = -1;
		if (!extend && this.hasSelection && !Input.isControlDown) {
			const { start, end } = this.selection, to = dir < 0 ? start : end;
			return this.setCaret(to.line, to.col);
		}
		let to;
		if (Input.isControlDown) to = this.#wordEdge(c, dir);
		else if (dir < 0) to = c.col > 0 ? { line: c.line, col: c.col - 1 } : c.line ? { line: c.line - 1, col: lines[c.line - 1].length } : c;
		else to = c.col < lines[c.line].length ? { line: c.line, col: c.col + 1 } : c.line < lines.length - 1 ? { line: c.line + 1, col: 0 } : c;
		this.setCaret(to.line, to.col, extend);
	}

	#moveV(by) {
		const c = this._caret, lines = this._lines;
		if (this._goal < 0) this._goal = this.#expand(lines[c.line].slice(0, c.col)).length;
		const goal = this._goal, line = clamp(c.line + by, 0, lines.length - 1);
		this.setCaret(line, this.#colAt(lines[line], goal), Input.isShiftDown);
		this._goal = goal;
	}

	onKeyLeft(down) { if (down) this.#moveH(-1); return true; }
	onKeyRight(down) { if (down) this.#moveH(1); return true; }
	onKeyUp(down) { if (down) this.#moveV(-1); return true; }
	onKeyDown(down) { if (down) this.#moveV(1); return true; }
	onKeyPageUp(down) { if (down) this.#moveV(-this.pageRows); return true; }
	onKeyPageDown(down) { if (down) this.#moveV(this.pageRows); return true; }
	onKeyHome(down) {
		if (!down) return true;
		this._goal = -1;
		if (Input.isControlDown) return this.setCaret(0, 0, Input.isShiftDown), true;
		// To the first character of the line, then to its very start.
		const { line, col } = this._caret, indent = this._lines[line].length - this._lines[line].trimStart().length;
		this.setCaret(line, col === indent ? 0 : indent, Input.isShiftDown);
		return true;
	}
	onKeyEnd(down) {
		if (!down) return true;
		this._goal = -1;
		const line = Input.isControlDown ? this._lines.length - 1 : this._caret.line;
		this.setCaret(line, this._lines[line].length, Input.isShiftDown);
		return true;
	}
	onKeyReturn(down) {
		if (!down) return true;
		// The new line starts where this one does.
		const line = this._lines[this.selection.start.line], indent = line.slice(0, Math.min(line.length - line.trimStart().length, this.selection.start.col));
		this.insert('\n' + indent);
		return true;
	}
	onKeyBackspace(down) {
		if (!down) return true;
		const { start, end } = this.selection;
		if (this.hasSelection) this.#delete(start, end);
		else if (Input.isControlDown) this.#delete(this.#wordEdge(start, -1), start);
		else if (start.col > 0) this.#delete({ line: start.line, col: start.col - 1 }, start);
		else if (start.line > 0) this.#delete({ line: start.line - 1, col: this._lines[start.line - 1].length }, start);
		return true;
	}
	onKeyDelete(down) {
		if (!down) return true;
		const { start, end } = this.selection, lines = this._lines;
		if (this.hasSelection) this.#delete(start, end);
		else if (Input.isControlDown) this.#delete(start, this.#wordEdge(start, 1));
		else if (start.col < lines[start.line].length) this.#delete(start, { line: start.line, col: start.col + 1 });
		else if (start.line < lines.length - 1) this.#delete(start, { line: start.line + 1, col: 0 });
		return true;
	}
	onKeyTab(down) {
		if (!down || this.readOnly) return true;
		const { start, end } = this.selection, unit = this.insertSpaces ? ' '.repeat(this.tabSize) : '\t';
		if (start.line === end.line && !Input.isShiftDown) {
			this.insert(this.insertSpaces ? ' '.repeat(this.tabSize - (this.#expand(this._lines[start.line].slice(0, start.col)).length % this.tabSize)) : '\t');
			return true;
		}
		// Several lines, or Shift: the lines move in or out, and stay selected.
		const last = end.col === 0 && end.line > start.line ? end.line - 1 : end.line, lines = this._lines;
		const before = lines.slice(start.line, last + 1), after = before.map(l => (Input.isShiftDown ? l.replace(/^(\t| {1,4})/, '') : l ? unit + l : l));
		this.#replace({ line: start.line, col: 0 }, { line: last, col: lines[last].length }, after.join('\n'));
		this.select(start.line, 0, last, this._lines[last].length);
		this.onTextChanged.call(this, {});
		return true;
	}
	onChar(char) {
		if (this.readOnly || char === '\n' || char === '\r' || char === '\t') return true;
		this.insert(char);
		return true;
	}

	onKeyboardFocus() {
		super.onKeyboardFocus();
		this._blinkOn = true;
		this.rowFor(this._caret.line)?.redraw();
		// The caret blinks for as long as the editor has the keyboard.
		this._blink ??= Anim.add(this, new AnimCallback(() => {
			if (!this.hasFocus) { this._blink = null; return false; }
			const now = Platform.now();
			if (now >= this._blinkAt) {
				this._blinkAt = now + 0.53;
				this._blinkOn = !this._blinkOn;
				this.rowFor(this._caret.line)?.redraw();
			}
			return true;
		}));
	}
	onLostKeyboardFocus() {
		super.onLostKeyboardFocus();
		for (const row of this.visibleRows) row.redraw();
	}

	// ------------------------------------------------------------------------------------------
	// mouse

	/** @internal A press (down true), release (false) or drag (null) on a line. */
	_mouse(row, x, y, down, clicks) {
		if (down === false) { if (State.mouseFocus === row) State.mouseFocus = null; return; }
		const p = this.innerPanel.canvasPosToLocal(x, y);
		const line = clamp(Math.floor((p.y + this.contentOrigin[1]) / this.rowHeight), 0, this._lines.length - 1);
		const col = this.#colAtX(line, p.x + this.contentOrigin[0]);
		if (down) {
			this.focus();
			State.mouseFocus = row;
		}
		this._goal = -1;
		if (clicks === 2) {
			const s = this._lines[line];
			let a = col, b = col;
			while (a > 0 && isWord(s.charCodeAt(a - 1))) a--;
			while (b < s.length && isWord(s.charCodeAt(b))) b++;
			return this.select(line, a, line, b);
		}
		this.setCaret(line, col, down === null || Input.isShiftDown);
	}

	// ------------------------------------------------------------------------------------------
	// columns and pixels

	/** `s` with its tabs as spaces up to the next tab stop: what is drawn. */
	#expand(s) {
		if (!s.includes('\t')) return s;
		const size = this.tabSize;
		let out = '';
		for (let i = 0, from = 0; ; ) {
			const tab = s.indexOf('\t', from);
			if (tab < 0) { out += s.slice(from); break; }
			out += s.slice(from, tab);
			out += ' '.repeat(size - (out.length % size));
			from = tab + 1;
			i = from;
		}
		return out;
	}

	/** The column of `line` that expanded column `goal` falls on. */
	#colAt(line, goal) {
		if (!line.includes('\t')) return Math.min(goal, line.length);
		const size = this.tabSize;
		let at = 0;
		for (let i = 0; i < line.length; i++) {
			const w = line.charCodeAt(i) === 9 ? size - (at % size) : 1;
			if (at + w / 2 > goal) return i;
			at += w;
		}
		return line.length;
	}

	/** What a row needs to draw line `i`, worked out once per binding. */
	#shown(row, r, font) {
		if (row._shown) return row._shown;
		const text = this._lines[row.index] ?? '', display = this.#expand(text);
		return (row._shown = { text, display, offsets: r.textOffsets(font, display), tokens: this.#tokens(row.index, text) });
	}

	/** The column at content x of a line: the gap between characters nearest to it. */
	#colAtX(line, x) {
		const m = this._metrics, text = this._lines[line], skin = this.skin;
		if (!m) return 0;
		const row = this.rowFor(line), display = this.#expand(text);
		const offsets = row instanceof CodeLine ? this.#shown(row, skin.renderer, m.font).offsets : skin.renderer.textOffsets(m.font, display);
		const target = x - m.gutter;
		let lo = 0, hi = display.length;
		if (!rising(offsets)) {
			// Right-to-left text in the line: the caret nearest to x, wherever in the line it is.
			for (let i = 1; i <= hi; i++) if (Math.abs(offsets[i] - target) < Math.abs(offsets[lo] - target)) lo = i;
			return this.#colAt(text, lo);
		}
		while (lo < hi) {
			const mid = (lo + hi) >> 1;
			if ((offsets[mid] + offsets[mid + 1]) / 2 < target) lo = mid + 1; else hi = mid;
		}
		return this.#colAt(text, lo);
	}

	// ------------------------------------------------------------------------------------------
	// colouring

	/** The tokenizer's state at the start of line `i`, or -1 when colouring has not got there yet. */
	#stateBefore(i) { return i === 0 ? 0 : i <= this._valid ? this._states[i - 1] : -1; }

	#tokens(i, text) {
		const tokenizer = this._tokenizer;
		if (!tokenizer || text.length > 20000) return null;
		const before = this.#stateBefore(i), result = tokenizer(text, before < 0 ? 0 : before);
		if (before >= 0 && i === this._valid) { this._states[i] = result.state; this._valid = i + 1; }
		return result.tokens;
	}

	/** Lines `from` on were replaced: `fresh` lines where `gone` were. */
	#recolour(from, fresh, gone) {
		const states = this._states;
		if (!this._tokenizer || from >= this._valid) return;
		const oldEnd = states[from + gone - 1];
		if (fresh !== gone) states.splice(from, gone, ...new Array(fresh).fill(0));
		// Through the new lines; if they end in the state the old ones did, what follows is as it was.
		let state = this.#stateBefore(from);
		for (let i = from; i < from + fresh; i++) states[i] = state = this._tokenizer(this._lines[i], state).state;
		if (state === oldEnd && from + gone <= this._valid) this._valid += fresh - gone;
		else {
			this._valid = from + fresh;
			for (const row of this.visibleRows) if (/** @type {CodeLine} */ (row).index >= from + fresh) { /** @type {CodeLine} */ (row)._shown = null; row.redraw(); }
		}
	}

	/** Carries the colouring towards the lines in view, for a few milliseconds; true when it has got there. */
	#catchUp() {
		if (!this._tokenizer) return true;
		const [first, last] = this.visibleRange, lines = this._lines, states = this._states, tokenizer = this._tokenizer;
		if (this._valid > last || first < 0) return true;
		const started = performance.now(), wasBehind = this._valid < first;
		let i = this._valid, state = this.#stateBefore(i);
		for (; i <= last && i < lines.length; i++) {
			states[i] = state = tokenizer(lines[i], state).state;
			if ((i & 63) === 63 && performance.now() - started > 4) { i++; break; }
		}
		this._valid = i;
		if (i <= last && i < lines.length) {
			// More to do: a slice per frame from here on, whether or not anything else happens.
			this._colouring ??= Anim.add(this, new AnimCallback(() => {
				if (!this.#catchUp()) return true;
				this._colouring = null;
				return false;
			}));
			return false;
		}
		// It has arrived: the lines in view, drawn so far as if nothing came before them, get their colours.
		if (wasBehind || this._colouring) for (const row of this.visibleRows) { /** @type {CodeLine} */ (row)._shown = null; row.redraw(); }
		return true;
	}

	// ------------------------------------------------------------------------------------------
	// layout & drawing

	#measure(skin) {
		const font = this.font ?? skin.monoFont, r = skin.renderer, m = this._metrics, digits = Math.max(2, String(this._lines.length).length);
		if (m && m.font === font && m.scale === r.scale && m.revision === skin.revision && m.digits === digits && m.numbers === this.lineNumbers) return m;
		const charWidth = r.measureText(font, '0').x, lineHeight = Math.ceil(r.measureText(font, 'Mg').y);
		const dark = skin.colors.label.default.r + skin.colors.label.default.g + skin.colors.label.default.b > 380;
		// A hue per kind of token, lighter on a dark skin.
		const hue = (h, s = 0.5) => (dark ? Color.fromHSV(h, s * 0.9, 0.92) : Color.fromHSV(h, s * 1.6 > 1 ? 1 : s * 1.6, 0.62));
		const colors = [skin.colors.label.default, hue(285), hue(180), hue(32), hue(100), skin.colors.textDim, hue(212), skin.colors.label.default, hue(350)];
		for (const row of this.visibleRows) /** @type {CodeLine} */ (row)._shown = null;
		return (this._metrics = { font, scale: r.scale, revision: skin.revision, digits, numbers: this.lineNumbers, dark, charWidth, lineHeight, gutter: this.lineNumbers ? Math.ceil(digits * charWidth) + 18 : 6, colors });
	}

	layout(skin) {
		const m = this.#measure(skin);
		this.rowHeight = m.lineHeight + 2;
		const width = m.gutter + Math.ceil(this._longest * m.charWidth) + 24;
		this.contentWidth = width > this.viewSize[0] ? width : 0;
		super.layout(skin);
		this.#catchUp();
	}

	render(skin) {
		if (this.shouldDrawBackground) skin.drawTextBox(this);
		if (!this.lineNumbers) return;
		const m = this.#measure(skin), r = skin.renderer;
		const f = (r.scale * r.pixelRatio) || 1, inv = 1 / f;
		const frame = this._frame;
		const bw = frame ? Math.max(1, Math.round(frame * f)) : 0;
		const x0 = Math.round(r.offsetX * f) + bw;
		const y0 = Math.round(r.offsetY * f) + bw;
		const x1 = this._vbar.hidden
			? Math.round((this._w + r.offsetX) * f) - bw
			: Math.round((this._vbar._x + r.offsetX) * f);
		const y1 = this._hbar.hidden
			? Math.round((this._h + r.offsetY) * f) - bw
			: Math.round((this._hbar._y + r.offsetY) * f);
		const gx1 = Math.min(x1, Math.round((frame + m.gutter - 6 + r.offsetX) * f));
		if (gx1 <= x0 || y1 <= y0) return;
		const div = Math.max(1, Math.round(f));
		// Translucent tint keeps the text-box border and inset shading intact underneath the full-height gutter.
		r.setDrawColor(m.dark ? GUTTER_TINT_DARK : GUTTER_TINT_LIGHT);
		if (gx1 - div > x0) r.drawFilledRect(x0 * inv - r.offsetX, y0 * inv - r.offsetY, (gx1 - div - x0) * inv, (y1 - y0) * inv);
		r.setDrawColor(m.dark ? GUTTER_LINE_DARK : GUTTER_LINE_LIGHT);
		r.drawFilledRect((gx1 - div) * inv - r.offsetX, y0 * inv - r.offsetY, div * inv, (y1 - y0) * inv);
	}
	renderFocus(_skin) {}

	/** @internal Draws one line. */
	_renderLine(skin, row) {
		const i = row.index, lines = this._lines;
		if (i < 0 || i >= lines.length) return;
		const m = this.#measure(skin), r = skin.renderer, font = m.font, h = row.height;
		const shown = this.#shown(row, r, font), { display, offsets, tokens } = shown, colors = this.tokenColors ?? m.colors;
		const focused = this.hasFocus, caret = this._caret, textX = m.gutter, y = Math.round((h - m.lineHeight) / 2);
		const xOf = dcol => textX + offsets[Math.min(dcol, display.length)];
		const dcolOf = col => (shown.text.includes('\t') ? this.#expand(shown.text.slice(0, col)).length : col);
		const accent = skin.colors.accent;
		const gx = this._frame - this._innerPanel._x;
		const gutterW = this.lineNumbers ? m.gutter - 6 : 0;
		if (i === caret.line && focused && !this.hasSelection) { r.setDrawColor(skin.colors.label.default.withAlpha(14)); r.drawFilledRect(0, 0, row.width, h); }
		// Clip scrolled code, selection, markers and caret to the right of the gutter so they never bleed into it.
		if (gutterW) {
			r.pushClip();
			r.clipTo(gx + gutterW, 0, Math.max(0, row.width - (gx + gutterW)), h);
		}
		// The selected part of the line; a selected line break shows as a little more.
		const { start, end } = this.selection;
		if (this.hasSelection && i >= start.line && i <= end.line) {
			const a = i === start.line ? xOf(dcolOf(start.col)) : textX, b = i === end.line ? xOf(dcolOf(end.col)) : xOf(display.length) + m.charWidth * 0.6;
			r.setDrawColor(accent.withAlpha(Math.round(accent.a * (focused ? 0.4 : 0.2))));
			r.drawFilledRect(Math.round(Math.min(a, b)), 0, Math.max(1, Math.round(Math.abs(b - a))), h);
		}
		// The text: of a long line, only the stretch in the clip rectangle.
		const left = r.clipX - r.offsetX - textX, right = left + r.clipW;
		let from = 0, to = display.length;
		if (display.length > 300) {
			let lo = 0, hi = display.length;
			while (lo < hi) { const mid = (lo + hi) >> 1; if (offsets[mid + 1] < left) lo = mid + 1; else hi = mid; }
			from = lo;
			for (hi = display.length; lo < hi; ) { const mid = (lo + hi) >> 1; if (offsets[mid] <= right) lo = mid + 1; else hi = mid; }
			to = lo;
			if (from > 0 || to < display.length) r.noteClipped((from > 0 ? 1 : 0) | (to < display.length ? 4 : 0));
		}
		if (!tokens || !tokens.length) {
			r.setDrawColor(colors[0]);
			if (to > from) r.renderText(font, xOf(from), y, from || to < display.length ? display.slice(from, to) : display);
		} else {
			// Token starts are columns of the text; with tabs in it they are moved to where they are drawn.
			const tabs = shown.text.includes('\t');
			if (tokens[0] > 0) { r.setDrawColor(colors[0]); const e = Math.min(to, tabs ? dcolOf(tokens[0]) : tokens[0]); if (e > from) r.renderText(font, xOf(from), y, display.slice(from, e)); }
			for (let t = 0; t < tokens.length; t += 2) {
				let a = tokens[t], b = t + 2 < tokens.length ? tokens[t + 2] : shown.text.length;
				if (tabs) { a = dcolOf(a); b = dcolOf(b); }
				if (b <= from) continue;
				if (a >= to) break;
				a = Math.max(a, from);
				b = Math.min(b, to);
				r.setDrawColor(colors[tokens[t + 1]] ?? colors[0]);
				// A stretch that runs right to left starts at its other end.
				r.renderText(font, Math.min(xOf(a), xOf(b)), y, display.slice(a, b));
			}
		}
		// Diagnostics under what they are about.
		const markers = this._markers.get(i);
		if (markers) {
			for (const mk of markers) {
				const a = xOf(dcolOf(mk.col ?? shown.text.length - shown.text.trimStart().length)), b = xOf(dcolOf(mk.endCol ?? shown.text.length));
				r.setDrawColor(mk.severity === 'warning' ? skin.colors.toast.warning : mk.severity === 'info' ? skin.colors.toast.info : skin.colors.toast.error);
				r.drawFilledRect(Math.round(a), h - 2, Math.max(4, Math.round(b - a)), 2);
			}
		}
		if (i === caret.line && focused && this._blinkOn) {
			r.setDrawColor(skin.colors.label.default);
			r.drawFilledRect(Math.round(xOf(dcolOf(caret.col))), 1, 1, h - 2);
		}
		if (gutterW) r.popClip();
		// The line number, pinned at the left edge inside the frame however far the text is scrolled sideways.
		if (this.lineNumbers) {
			if (markers) { const worst = markers.some(k => (k.severity ?? 'error') === 'error') ? 'error' : markers.some(k => k.severity === 'warning') ? 'warning' : 'info'; r.setDrawColor(skin.colors.toast[worst]); r.drawFilledRect(gx, 0, 3, h); }
			const label = String(i + 1);
			r.setDrawColor(i === caret.line ? skin.colors.label.default : skin.colors.textDim);
			r.renderText(font, gx + m.gutter - 12 - r.measureText(font, label).x, y, label);
		}
	}
}
