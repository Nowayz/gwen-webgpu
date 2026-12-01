import { VirtualList } from './VirtualList.js';

/** Rows per block of measured heights. */
const BLOCK = 1024, SHIFT = 10;

/**
 * A virtual list whose rows have different heights: wrapped log messages, chat, cards, a
 * property list with editors of several sizes.
 *
 * A row's height is asked for when the row first comes into view (`onMeasureRow`, or override
 * `measureRow`); until then it counts as `rowHeight`, the estimate. So a list of a hundred million
 * rows opens at once, and the scroll bar becomes exact for the parts that have been looked at.
 *
 *     const list = new VariableList(parent);
 *     list.onCreateRow = l => new Label(l).set({ wrap: true });
 *     list.onBindRow = (row, i) => { row.text = messages[i]; };
 *     list.onMeasureRow = (i, width) => linesOf(messages[i], width) * 16 + 8;
 *     list.rowCount = messages.length;
 *
 * Heights are kept as differences from the estimate, in blocks of 1,024 rows that exist only
 * where rows have been measured, with a binary indexed tree over the block totals. Finding the
 * row at a position, or the position of a row, is a walk down that tree and a pass over one block:
 * the same few microseconds for a thousand rows or a thousand million, at four bytes per row seen.
 *
 * What shows is held still while heights come in: the list remembers which row is at the top of
 * the view and how far into it, moves that by what the user scrolled, row by row at true heights,
 * and puts the scroll bar where that lands. Rows measured above the view therefore never make the
 * view jump, in either direction.
 *
 * Heights depend on the width, so they are all dropped when the width changes; `refresh()` drops
 * them too (the items changed), `invalidateRow(i)` drops one.
 */
export class VariableList extends VirtualList {
	/** Positions are tracked in doubles and found by bit tricks on the block number. */
	static MAX_ROWS = 2 ** 40;

	constructor(parent, name) {
		super(parent, name);
		/** Asked for the height of item `index` at `width` pixels the first time it shows. @type {((index: number, width: number) => number)|null} */
		this.onMeasureRow = null;
		/** Block number → Float32Array of height − estimate per row (NaN where not measured). @type {Map<number, Float32Array>} */
		this._blocks = new Map();
		/** Total of the differences per block, and the tree of partial sums over them (1-based). */
		this._totals = new Float64Array(1);
		this._tree = new Float64Array(2);
		this._sum = 0;
		this._measuredWidth = -1;
		// The row at the top of the view at the last layout, how far the view was into it, and the scroll position then.
		this._topRow = 0;
		this._topOffset = 0;
		this._lastScroll = 0;
	}

	/** The height of item `index` at `width`; override, or set `onMeasureRow`. */
	measureRow(index, width) { return this.onMeasureRow?.(index, width) ?? this._rowHeight; }

	get rowCount() { return this._rowCount; }
	set rowCount(n) {
		super.rowCount = Math.min(VariableList.MAX_ROWS, Number(n) || 0);
		this.#resize();
	}

	setRowCount(n, keep = false) {
		super.setRowCount(Math.min(VariableList.MAX_ROWS, Number(n) || 0), keep);
		this.#resize();
	}

	/** The items changed: every height is asked for again. */
	refresh() {
		this.#forget();
		super.refresh();
	}

	/** Item `index` has another height now. */
	invalidateRow(index) {
		const block = this._blocks.get(Math.floor(index / BLOCK)), r = index % BLOCK;
		if (block && block[r] === block[r]) {
			this.#add(Math.floor(index / BLOCK), -block[r]);
			block[r] = NaN;
		}
		this._stale = true;
		this.refreshRow(index);
		this.invalidate();
	}

	// ------------------------------------------------------------------------------------------
	// heights

	#forget() {
		if (!this._blocks) return;
		this._blocks.clear();
		this._totals.fill(0);
		this._tree.fill(0);
		this._sum = 0;
		this._stale = true;
	}

	/** Room for the blocks the row count needs; what has been measured stays. */
	#resize() {
		const blocks = Math.ceil(this._rowCount / BLOCK) || 1;
		if (blocks === this._totals.length) return;
		const totals = new Float64Array(blocks);
		totals.set(this._totals.subarray(0, Math.min(blocks, this._totals.length)));
		// Rows that are gone take their heights with them.
		for (const b of this._blocks.keys()) if (b >= blocks) this._blocks.delete(b);
		const last = this._blocks.get(blocks - 1);
		if (last) {
			const from = this._rowCount - (blocks - 1) * BLOCK;
			let total = 0;
			for (let r = 0; r < BLOCK; r++) { if (r >= from) last[r] = NaN; else if (last[r] === last[r]) total += last[r]; }
			totals[blocks - 1] = total;
		}
		this._totals = totals;
		// The tree again from the totals, in one pass.
		const tree = new Float64Array(blocks + 1);
		let sum = 0;
		for (let i = 1; i <= blocks; i++) {
			tree[i] += totals[i - 1];
			sum += totals[i - 1];
			const up = i + (i & -i);
			if (up <= blocks) tree[up] += tree[i];
		}
		this._tree = tree;
		this._sum = sum;
		this._stale = true;
	}

	#add(block, delta) {
		this._totals[block] += delta;
		this._sum += delta;
		const tree = this._tree;
		for (let i = block + 1; i < tree.length; i += i & -i) tree[i] += delta;
	}

	/** Sum of the differences of all rows in blocks before `block`. */
	#before(block) {
		const tree = this._tree;
		let sum = 0;
		for (let i = block; i > 0; i -= i & -i) sum += tree[i];
		return sum;
	}

	/** Height of row `i`, measuring it if it has not been. */
	#measure(i) {
		const b = Math.floor(i / BLOCK), r = i - b * BLOCK;
		let block = this._blocks.get(b);
		if (block) {
			const d = block[r];
			if (d === d) return this._rowHeight + d;
		} else {
			block = new Float32Array(BLOCK).fill(NaN);
			this._blocks.set(b, block);
		}
		const h = Math.max(1, Math.round(Number(this.measureRow(i, this._measuredWidth)) || this._rowHeight));
		block[r] = h - this._rowHeight;
		if (h !== this._rowHeight) this.#add(b, h - this._rowHeight);
		this._stale = true;
		return h;
	}

	_rowSize(i) {
		const block = this._blocks.get(Math.floor(i / BLOCK)), d = block ? block[i % BLOCK] : NaN;
		return d === d ? this._rowHeight + d : this._rowHeight;
	}

	_rowTop(i) {
		const b = Math.floor(i / BLOCK), r = i - b * BLOCK, block = this._blocks.get(b);
		let top = i * this._rowHeight + this.#before(b);
		if (block) for (let k = 0; k < r; k++) { const d = block[k]; if (d === d) top += d; }
		return top;
	}

	_rowsHeight() { return this._rowCount * this._rowHeight + this._sum; }

	_rowAt(y) {
		const est = this._rowHeight, n = this._rowCount;
		if (y < 0 || !n) return Math.floor(y / est);
		// Down the tree: the last block that starts at or above y.
		const tree = this._tree, blocks = tree.length - 1;
		let pos = 0, rest = y, step = 1;
		while (step * 2 <= blocks) step *= 2;
		for (; step >= 1; step /= 2) {
			const next = pos + step;
			if (next > blocks) continue;
			const height = step * BLOCK * est + tree[next];
			if (rest >= height) { pos = next; rest -= height; }
		}
		if (pos >= blocks) return n + Math.floor(rest / est);
		// Then along the block.
		const block = this._blocks.get(pos), base = pos * BLOCK;
		if (!block) return base + Math.floor(rest / est);
		for (let r = 0; r < BLOCK; r++) {
			const d = block[r], h = d === d ? est + d : est;
			if (rest < h) return base + r;
			rest -= h;
		}
		return base + BLOCK;
	}

	// ------------------------------------------------------------------------------------------
	// keeping the view still

	layout(skin) {
		this.#settle();
		super.layout(skin);
		this._lastScroll = this.scrollY;
	}

	/** Measures the rows that show and puts the scroll position where the top row is at true heights. */
	#settle() {
		const n = this._rowCount;
		this.updateScrollBars();
		const [vw, vh] = this.viewSize, width = Math.max(1, this.contentWidth || vw);
		if (width !== this._measuredWidth) {
			// Other heights at this width; the same row stays at the top.
			this._measuredWidth = width;
			this.#forget();
			this._refreshAll = true;
		}
		if (!n) return;
		let top = this._topRow, into = this._topOffset;
		const scroll = this.scrollY, moved = scroll - this._lastScroll;
		if (top >= n || Math.abs(moved) > Math.max(vh, 1) * 4) {
			// Somewhere else altogether (the bar was dragged, or the list is another list): by position.
			if (scroll > 0 && scroll >= this.scrollRange[1] - 0.5) {
				// At the end of the bar means the end of the list, however long the rows there turn out to be.
				top = n - 1;
				into = 0;
			} else {
				top = Math.min(n - 1, Math.max(0, this._rowAt(scroll)));
				into = Math.max(0, scroll - this._rowTop(top));
				into = Math.min(into, this.#measure(top) - 1);
			}
		} else {
			// Nearby: from where the view was, by what it moved, at the heights the rows really have.
			into += moved;
			while (into < 0 && top > 0) into += this.#measure(--top);
			for (let h; top < n - 1 && into >= (h = this.#measure(top)); top++) into -= h;
			if (into < 0) into = 0;
		}
		// The rows that show from there down, and up if the list ends before the view does.
		let filled = -into;
		for (let i = top; i < n && filled < vh; i++) filled += this.#measure(i);
		while (filled < vh && top > 0) {
			const h = this.#measure(--top);
			filled += h;
			into = Math.max(0, filled - vh);
		}
		this._topRow = top;
		this._topOffset = into;
		const want = this._rowTop(top) + into;
		this.updateScrollBars();
		if (Math.abs(want - this.scrollY) >= 0.5) this.scrollY = want;
	}

	/** Scrolls the least distance that shows item `index` whole. */
	scrollToIndex(index) {
		const n = this._rowCount;
		if (!(index >= 0 && index < n)) return;
		this.updateScrollBars();
		if (this.viewSize[1] <= 0 || this._measuredWidth < 0) { this._revealLater = index; this.invalidate(); return; }
		const vh = this.viewSize[1], h = this.#measure(index), top = this._rowTop(index), scroll = this.scrollY;
		let row = index, into = 0;
		if (top >= scroll && top + h <= scroll + vh) return;
		if (top > scroll) {
			// Its bottom edge on the bottom of the view: count rows back up from it.
			let room = vh - h;
			while (room > 0 && row > 0) room -= this.#measure(--row);
			into = Math.max(0, -room);
		}
		this._topRow = row;
		this._topOffset = into;
		this.updateScrollBars();
		this.scrollY = this._rowTop(row) + into;
		this._lastScroll = this.scrollY;
		this.invalidate();
	}

	/** Rows that fit in the view, going by the rows that show now. */
	get pageRows() {
		const [first, last] = this.visibleRange;
		return Math.max(1, last - first);
	}
}
