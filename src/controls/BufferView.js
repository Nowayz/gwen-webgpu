import { Font, Pos, clamp } from '../core/types.js';
import { Event } from '../core/Event.js';
import { State, Platform } from '../core/State.js';
import { Input } from '../input/Input.js';
import { Base } from './Base.js';
import { Label } from './Label.js';
import { VirtualList } from './VirtualList.js';

const HEX = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, '0'));
const CHARS = Array.from({ length: 256 }, (_, i) => (i >= 32 && i < 127 ? String.fromCharCode(i) : '.'));
const PAD = 6;

/**
 * The types a field can have: bytes each, and how to read one from a DataView.
 * @type {Record<string, [number, (d: DataView, o: number, le?: boolean) => any]>}
 */
const TYPES = {
	u8: [1, (d, o) => d.getUint8(o)],
	i8: [1, (d, o) => d.getInt8(o)],
	u16: [2, (d, o, le) => d.getUint16(o, le)],
	i16: [2, (d, o, le) => d.getInt16(o, le)],
	u32: [4, (d, o, le) => d.getUint32(o, le)],
	i32: [4, (d, o, le) => d.getInt32(o, le)],
	u64: [8, (d, o, le) => d.getBigUint64(o, le)],
	i64: [8, (d, o, le) => d.getBigInt64(o, le)],
	f16: [2, (d, o, le) => halfToNumber(d.getUint16(o, le))],
	f32: [4, (d, o, le) => d.getFloat32(o, le)],
	f64: [8, (d, o, le) => d.getFloat64(o, le)],
};
/** Widest text of a value of each type, in characters. */
const CHARS_WIDE = { u8: 3, i8: 4, u16: 5, i16: 6, u32: 10, i32: 11, u64: 20, i64: 20, f16: 10, f32: 12, f64: 14 };

/** An IEEE 754 half as a number. */
function halfToNumber(h) {
	const sign = h & 0x8000 ? -1 : 1, exponent = (h >> 10) & 31, fraction = h & 1023;
	if (exponent === 0) return sign * fraction * 2 ** -24;
	if (exponent === 31) return fraction ? NaN : sign * Infinity;
	return sign * (1 + fraction / 1024) * 2 ** (exponent - 15);
}

function formatValue(v, type, hex) {
	if (typeof v === 'bigint') return hex ? '0x' + BigInt.asUintN(64, v).toString(16) : v.toString();
	if (type[0] === 'f') return Number.isInteger(v) && Math.abs(v) < 1e7 ? v.toFixed(1) : Number.isFinite(v) ? String(+v.toPrecision(type === 'f64' ? 10 : 7)) : String(v);
	return hex ? '0x' + (v >>> 0).toString(16).padStart(TYPES[type][0] * 2, '0').slice(-TYPES[type][0] * 2) : String(v);
}

/**
 * @typedef {object} BufferField
 * @property {string} name
 * @property {'u8'|'i8'|'u16'|'i16'|'u32'|'i32'|'u64'|'i64'|'f16'|'f32'|'f64'} type
 * @property {number} [count] components (3 for a vec3); default 1
 * @property {number} [offset] byte offset in the element; default: after the field before it
 * @property {boolean} [hex] show integers in hexadecimal
 */

class BufferRow extends Base {
	constructor(list) {
		super(list);
		this._view = list._view;
		this.index = -1;
		this.mouseInputEnabled = true;
	}
	render(skin) { this._view._renderRow(skin, this); }
	onMouseClickLeft(x, y, down) { this._view._mouse(this, x, y, down); }
	onMouseMoved(x, y) { if (State.mouseFocus === this) this._view._mouse(this, x, y, null); }
	onMouseDoubleClickLeft(x, y) { this._view._mouse(this, x, y, true, true); }
	get capturesTouchDrag() { return State.mouseFocus === this; }
}

class BufferList extends VirtualList {
	constructor(view) {
		super(view);
		this._view = view;
		this.dock = Pos.Fill;
		this.setScroll(true, true);
	}
	createRow() { return new BufferRow(this); }
	bindRow(row, index) { row.index = index; }
}

class BufferHeader extends Base {
	constructor(view) {
		super(view);
		this._view = view;
		this.dock = Pos.Top;
	}
	render(skin) {
		skin.drawColumnHeader(this, false, false, 0);
		this._view._renderHeader(skin, this);
	}
}

/**
 * Shows the bytes of a buffer: as a hex dump with an ASCII column, or, given its fields, as
 * a table with a row per element and a column per component — a vertex buffer as
 * positions, normals and colours, a uniform block as its fields.
 *
 *     const view = new BufferView(parent);
 *     view.data = vertexData;                       // ArrayBuffer, typed array or DataView; not copied
 *     view.fields = [{ name: 'position', type: 'f32', count: 3 }, { name: 'uv', type: 'f32', count: 2 },
 *                    { name: 'color', type: 'u8', count: 4 }];
 *     view.fields = null;                           // back to hex
 *
 * Only the rows in view are read and drawn, so a gigabyte opens as fast as a kilobyte.
 * Click or drag selects bytes (in a table, components); the line at the bottom reads the bytes
 * at the caret as each number type. Arrows, Page keys, Home and End move, Shift extends,
 * Ctrl+C copies the selection as hex. Call refresh() when the bytes changed.
 */
export class BufferView extends Base {
	constructor(parent, name) {
		super(parent, name);
		this._bytes = new Uint8Array(0);
		this._dv = new DataView(this._bytes.buffer);
		/** @type {BufferField[]|null} */
		this._layout = null;
		this._fields = [];
		this._stride = 0;
		/** Bytes the fields take end to end. */
		this._natural = 0;
		this._offset = 0;
		this._bytesPerRow = 16;
		this._littleEndian = true;
		this._cursor = 0;
		this._anchor = 0;
		this._metrics = null;
		/** Font of the bytes; null uses the skin's fixed-pitch font. */
		this.font = null;
		/** Fired with { start, end } (end exclusive) when the selection changes. */
		this.onSelectionChanged = new Event();

		this.set({ padding: [1, 1, 1, 1] });
		this.keyboardInputEnabled = true;
		this.tabable = true;
		this._header = new BufferHeader(this);
		this._inspector = new Label(this);
		this._inspector.set({ dock: Pos.Bottom, ellipsis: true, textPadding: [PAD, 2, PAD, 2] });
		this._list = new BufferList(this);
		this._list._hbar.onBarMoved.add(() => this._header.redraw());
		this.addAccelerator('Ctrl + C', this.copy);
		this.addAccelerator('Ctrl + A', () => this.select(0, this.byteLength));
	}

	// ------------------------------------------------------------------------------------------
	// what is shown

	/** The bytes shown, as a Uint8Array over the data given. */
	get data() { return this._bytes; }
	set data(data) {
		if (data == null) this._bytes = new Uint8Array(0);
		else if (data instanceof ArrayBuffer || (typeof SharedArrayBuffer !== 'undefined' && data instanceof SharedArrayBuffer)) this._bytes = new Uint8Array(data);
		else if (ArrayBuffer.isView(data)) this._bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
		else throw new TypeError('BufferView.data: an ArrayBuffer, a typed array or a DataView');
		this._dv = new DataView(this._bytes.buffer, this._bytes.byteOffset, this._bytes.byteLength);
		this._cursor = this._anchor = 0;
		this.#changed();
	}
	get byteLength() { return this._bytes.length; }

	/** Fields of one element, to show the buffer as a table; null shows a hex dump. @returns {BufferField[]|null} */
	get fields() { return this._layout; }
	/** @param {BufferField[]|null} fields */
	set fields(fields) {
		this._layout = fields?.length ? fields : null;
		this._fields = [];
		let at = 0;
		for (const f of this._layout ?? []) {
			const type = TYPES[f.type];
			if (!type) throw new Error(`BufferView.fields: no type "${f.type}"`);
			const offset = f.offset ?? at, count = f.count ?? 1;
			this._fields.push({ ...f, offset, count, size: type[0], read: type[1] });
			at = offset + type[0] * count;
		}
		this._natural = at;
		this.#changed();
	}

	/** Bytes from one element to the next; 0 means the fields end to end. */
	get stride() { return this._stride || this._natural || 1; }
	set stride(n) { this._stride = Math.max(0, Math.floor(n)); this.#changed(); }
	/** Where the first element starts, for a table. */
	get offset() { return this._offset; }
	set offset(n) { this._offset = Math.max(0, Math.floor(n)); this.#changed(); }
	/** Bytes per row of the hex dump. */
	get bytesPerRow() { return this._bytesPerRow; }
	set bytesPerRow(n) { this._bytesPerRow = clamp(Math.floor(n), 1, 256); this.#changed(); }
	get littleEndian() { return this._littleEndian; }
	set littleEndian(b) { this._littleEndian = !!b; this.#changed(); }
	get inspectorVisible() { return !this._inspector.hidden; }
	set inspectorVisible(b) { this._inspector.hidden = !b; }

	/** Rows there are: lines of the dump, or elements of the table. */
	get rowCount() {
		const n = this._bytes.length;
		return this._layout ? Math.max(0, Math.floor((n - this._offset) / this.stride)) : Math.ceil(n / this._bytesPerRow);
	}

	/** Reads the bytes again and redraws, after they changed. */
	refresh() {
		this._list.refresh();
		for (const row of this._list.visibleRows) row.redraw();
		this.#inspect();
	}

	#changed() {
		this._metrics = null;
		this._list.rowCount = this.rowCount;
		this._list.refresh();
		this._header.redraw();
		this.invalidate();
		this.#inspect();
	}

	// ------------------------------------------------------------------------------------------
	// selection

	/** The byte the caret is on. */
	get caret() { return this._cursor; }
	/** The selected bytes: [start, end), at least the byte (or component) under the cursor. */
	get selection() {
		const unit = this.#unit(this._cursor), other = this.#unit(this._anchor);
		return [Math.min(unit[0], other[0]), Math.max(unit[1], other[1])];
	}

	/** Selects bytes [start, end) and scrolls the start into view. */
	select(start, end = start + 1) {
		const n = this._bytes.length;
		if (!n) return;
		this._anchor = clamp(Math.floor(start), 0, n - 1);
		this._cursor = clamp(Math.floor(end) - 1, this._anchor, n - 1);
		this.#moved(this._anchor);
	}

	/** Moves the cursor to a byte and scrolls it into view. */
	goTo(offset) { this.select(offset, offset + 1); }

	/** The bytes a click on `offset` selects: the byte, or in a table the component it is in. */
	#unit(offset) {
		if (!this._layout) return [offset, offset + 1];
		const stride = this.stride, rel = offset - this._offset, base = this._offset + Math.floor(rel / stride) * stride, within = rel - (base - this._offset);
		for (const f of this._fields) {
			if (within >= f.offset && within < f.offset + f.size * f.count) {
				const k = Math.floor((within - f.offset) / f.size);
				return [base + f.offset + k * f.size, base + f.offset + (k + 1) * f.size];
			}
		}
		return [offset, offset + 1];
	}

	#rowOf(offset) { return this._layout ? Math.floor((offset - this._offset) / this.stride) : Math.floor(offset / this._bytesPerRow); }

	#moved(show = this._cursor) {
		this._list.scrollToIndex(clamp(this.#rowOf(show), 0, Math.max(0, this.rowCount - 1)));
		for (const row of this._list.visibleRows) row.redraw();
		this.#inspect();
		const [start, end] = this.selection;
		this.onSelectionChanged.call(this, { start, end });
	}

	/** The selected bytes as hex, separated by spaces. */
	get selectedHex() {
		const [a, b] = this.selection, bytes = this._bytes, out = [];
		for (let i = a; i < Math.min(b, bytes.length, a + (1 << 20)); i++) out.push(HEX[bytes[i]]);
		return out.join(' ');
	}

	copy() { if (this._bytes.length) Platform.setClipboardText(this.selectedHex); }

	/** The bytes at `offset` read as each type that fits: { u8, i8, u16, … }. */
	inspect(offset = this._cursor) {
		const out = {}, n = this._bytes.length;
		for (const [name, [size, read]] of Object.entries(TYPES)) if (offset >= 0 && offset + size <= n) out[name] = read(this._dv, offset, this._littleEndian);
		return out;
	}

	#inspect() {
		if (!this._bytes.length) { this._inspector.text = 'No data'; return; }
		const [a, b] = this.selection, v = this.inspect(a);
		const parts = [`0x${a.toString(16).padStart(8, '0')}${b - a > 1 ? ` +${b - a}` : ''}`];
		for (const type of ['u8', 'i8', 'u16', 'i16', 'u32', 'i32', 'f32', 'f64']) if (type in v) parts.push(`${type} ${formatValue(v[type], type, false)}`);
		this._inspector.text = parts.join('   ');
	}

	// ------------------------------------------------------------------------------------------
	// keyboard and mouse

	#step(delta, toRowEdge = 0) {
		const n = this._bytes.length;
		if (!n) return true;
		const [a, b] = this.#unit(this._cursor);
		let to = delta > 0 ? b - 1 + delta : a + delta;
		if (toRowEdge) {
			const per = this._layout ? this.stride : this._bytesPerRow, base = this._layout ? this._offset : 0;
			const start = base + Math.floor((this._cursor - base) / per) * per;
			to = Input.isControlDown ? (toRowEdge < 0 ? 0 : n - 1) : toRowEdge < 0 ? start : start + per - 1;
		}
		this._cursor = clamp(to, 0, n - 1);
		if (!Input.isShiftDown) this._anchor = this._cursor;
		this.#moved();
		return true;
	}
	get #rowBytes() { return this._layout ? this.stride : this._bytesPerRow; }
	get #unitBytes() { const [a, b] = this.#unit(this._cursor); return b - a; }
	onKeyLeft(down) { return down ? this.#step(-1) : true; }
	onKeyRight(down) { return down ? this.#step(1) : true; }
	onKeyUp(down) { return down ? this.#step(-this.#rowBytes) : true; }
	onKeyDown(down) { return down ? this.#step(this.#rowBytes - (this.#unitBytes - 1)) : true; }
	onKeyPageUp(down) { return down ? this.#step(-this.#rowBytes * this._list.pageRows) : true; }
	onKeyPageDown(down) { return down ? this.#step(this.#rowBytes * this._list.pageRows - (this.#unitBytes - 1)) : true; }
	onKeyHome(down) { return down ? this.#step(0, -1) : true; }
	onKeyEnd(down) { return down ? this.#step(0, 1) : true; }

	/** @internal A press (down true), release (false) or drag (null) on a row. */
	_mouse(row, x, y, down, double = false) {
		if (down === false) { if (State.mouseFocus === row) State.mouseFocus = null; return; }
		const offset = this.#offsetAt(x, y);
		if (offset < 0) return;
		if (down) {
			this.focus();
			State.mouseFocus = row;
		}
		this._cursor = offset;
		if (down && !Input.isShiftDown) this._anchor = offset;
		if (double && !this._layout) {
			// The row.
			this._anchor = Math.floor(offset / this._bytesPerRow) * this._bytesPerRow;
			this._cursor = Math.min(this._bytes.length, this._anchor + this._bytesPerRow) - 1;
		}
		this.#moved();
	}

	/** The byte at a canvas position, or -1. */
	#offsetAt(x, y) {
		const m = this.#measure(this.skin), list = this._list, n = this._bytes.length;
		const p = list.innerPanel.canvasPosToLocal(x, y), px = p.x + list.contentOrigin[0];
		const row = clamp(Math.floor((p.y + list.contentOrigin[1]) / list.rowHeight), 0, this.rowCount - 1);
		if (!n || row < 0) return -1;
		if (this._layout) {
			const base = this._offset + row * this.stride;
			let best = this._fields[0], k = 0;
			for (const cell of m.cells) if (px >= cell.x) { best = cell.field; k = cell.k; }
			return Math.min(n - 1, base + best.offset + k * best.size);
		}
		const per = this._bytesPerRow, base = row * per;
		let col;
		if (px >= m.asciiX - m.gap / 2) col = Math.floor((px - m.asciiX) / m.asciiPitch);
		else {
			// Undo the wider gap between groups of eight.
			col = 0;
			for (let c = per - 1; c >= 0; c--) if (px >= m.hexX + c * m.pitch + (c >> 3) * m.gap - m.byteGap / 2) { col = c; break; }
		}
		return Math.min(n - 1, base + clamp(col, 0, per - 1));
	}

	// ------------------------------------------------------------------------------------------
	// layout & drawing

	/** Where the columns are, for the font and layout in use. */
	#measure(skin) {
		const font = this.font ?? skin.monoFont, r = skin.renderer, scale = r.scale;
		const m = this._metrics;
		if (m && m.font === font && m.scale === scale && m.revision === skin.revision) return m;
		let digit = 0;
		for (const c of '0123456789abcdef') digit = Math.max(digit, r.measureText(font, c).x);
		let wide = digit;
		for (const c of 'MW@m') wide = Math.max(wide, r.measureText(font, c).x);
		digit = Math.ceil(digit);
		const lineHeight = Math.ceil(r.measureText(font, 'Mg').y), gap = digit, byteGap = Math.ceil(digit * 0.6);
		const offsetDigits = Math.max(8, (Math.max(1, this._bytes.length - 1)).toString(16).length), hexX = PAD + offsetDigits * digit + gap * 2;
		const headerFont = new Font(font.facename, font.size, font.bold, true);
		const out = { font, headerFont, scale, revision: skin.revision, digit, lineHeight, gap, byteGap, offsetDigits, hexX, pitch: digit * 2 + byteGap, asciiPitch: Math.ceil(wide), asciiX: 0, cells: [], width: 0 };
		if (this._layout) {
			let x = hexX;
			for (const field of this._fields) {
				const w = Math.max(CHARS_WIDE[field.type] + (field.hex ? 2 : 0), 4) * digit + gap;
				for (let k = 0; k < field.count; k++) { out.cells.push({ field, k, x, w }); x += w; }
				x += gap;
			}
			out.width = x + PAD;
		} else {
			const per = this._bytesPerRow;
			out.asciiX = hexX + per * out.pitch + ((per - 1) >> 3) * gap + gap * 2 - byteGap;
			out.width = out.asciiX + per * out.asciiPitch + PAD;
		}
		return (this._metrics = out);
	}

	layout(skin) {
		const m = this.#measure(skin);
		this._list.rowHeight = m.lineHeight + 4;
		this._header.height = m.lineHeight + 6;
		this._inspector.height = Math.ceil(skin.renderer.measureText(skin.defaultFont, 'Mg').y) + 6;
		this._list.contentWidth = m.width > this._list.viewSize[0] ? m.width : 0;
		super.layout(skin);
	}

	postLayout(skin) {
		const m = this.#measure(skin), width = m.width > this._list.viewSize[0] ? m.width : 0;
		if (width !== this._list.contentWidth) { this._list.contentWidth = width; this._list.invalidate(); }
	}

	render(skin) { if (this.shouldDrawBackground) skin.drawListBox(this); }
	renderFocus(_skin) {}

	/** @internal */
	_renderHeader(skin, header) {
		const m = this.#measure(skin), r = skin.renderer, hf = m.headerFont, x0 = -this._list.scrollX, y = Math.round((header.height - m.lineHeight) / 2);
		r.setDrawColor(skin.colors.label.default);
		r.renderText(hf, x0 + PAD, y, 'Offset');
		if (this._layout) {
			const names = 'xyzw';
			for (const cell of m.cells) {
				const f = cell.field, title = f.count === 1 ? f.name : cell.k === 0 ? f.name + (f.count <= 4 ? '.x' : '[0]') : f.count <= 4 ? '.' + names[cell.k] : `[${cell.k}]`;
				const w = r.measureText(hf, title).x;
				r.renderText(hf, x0 + cell.x + cell.w - m.gap - w, y, title);
			}
		} else {
			for (let c = 0; c < this._bytesPerRow; c++) r.renderText(hf, x0 + m.hexX + c * m.pitch + (c >> 3) * m.gap, y, HEX[c & 255]);
			r.renderText(hf, x0 + m.asciiX, y, 'ASCII');
		}
	}

	/** @internal Draws one row: only this row's bytes are read. */
	_renderRow(skin, row) {
		const i = row.index, bytes = this._bytes, n = bytes.length;
		if (i < 0) return;
		const m = this.#measure(skin), r = skin.renderer, font = m.font, h = row.height, y = Math.round((h - m.lineHeight) / 2);
		const [selA, selB] = n ? this.selection : [0, 0], focused = this.containsFocus;
		const text = skin.colors.label.default, dim = skin.colors.textDim, accent = skin.colors.accent, mark = accent.withAlpha(Math.round(accent.a * (focused ? 0.4 : 0.2)));
		const highlight = (x, w) => { r.setDrawColor(mark); r.drawFilledRect(Math.round(x), 1, Math.round(w), h - 2); };
		if (this._layout) {
			const base = this._offset + i * this.stride;
			r.setDrawColor(dim);
			r.renderText(font, PAD, y, base.toString(16).padStart(m.offsetDigits, '0'));
			for (const cell of m.cells) {
				const f = cell.field, at = base + f.offset + cell.k * f.size;
				if (at + f.size > n) continue;
				const selected = at < selB && at + f.size > selA;
				if (selected) highlight(cell.x - m.gap / 2, cell.w);
				const s = formatValue(f.read(this._dv, at, this._littleEndian), f.type, f.hex);
				r.setDrawColor(text);
				r.renderText(font, cell.x + cell.w - m.gap - r.measureText(font, s).x, y, s);
			}
			return;
		}
		const per = this._bytesPerRow, base = i * per, end = Math.min(n, base + per);
		r.setDrawColor(dim);
		r.renderText(font, PAD, y, base.toString(16).padStart(m.offsetDigits, '0'));
		// The selected stretch of this row, behind its bytes and its characters.
		const a = Math.max(selA, base) - base, b = Math.min(selB, end) - base;
		if (b > a) {
			const xa = m.hexX + a * m.pitch + (a >> 3) * m.gap, xb = m.hexX + (b - 1) * m.pitch + ((b - 1) >> 3) * m.gap + m.digit * 2;
			highlight(xa - m.byteGap / 2, xb - xa + m.byteGap);
			highlight(m.asciiX + a * m.asciiPitch, (b - a) * m.asciiPitch);
		}
		let colour = null;
		for (let k = 0; base + k < end; k++) {
			const v = bytes[base + k], want = v ? text : dim;
			if (want !== colour) r.setDrawColor((colour = want));
			r.renderText(font, m.hexX + k * m.pitch + (k >> 3) * m.gap, y, HEX[v]);
		}
		colour = null;
		for (let k = 0; base + k < end; k++) {
			const v = bytes[base + k], want = v >= 32 && v < 127 ? text : dim;
			if (want !== colour) r.setDrawColor((colour = want));
			r.renderText(font, m.asciiX + k * m.asciiPitch, y, CHARS[v]);
		}
	}
}
