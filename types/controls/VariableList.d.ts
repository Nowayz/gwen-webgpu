import { VirtualList } from './VirtualList.js';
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
export declare class VariableList extends VirtualList {
    #private;
    /** Asked for the height of item `index` at `width` pixels the first time it shows. @type {((index: number, width: number) => number)|null} */
    onMeasureRow: ((index: number, width: number) => number) | null;
    /** Block number → Float32Array of height − estimate per row (NaN where not measured). @type {Map<number, Float32Array>} */
    _blocks: Map<number, Float32Array>;
    /** Total of the differences per block, and the tree of partial sums over them (1-based). */
    _totals: Float64Array<ArrayBuffer>;
    _tree: Float64Array<ArrayBuffer>;
    _sum: number;
    _measuredWidth: number;
    _topRow: number;
    _topOffset: number;
    _lastScroll: number;
    /** Positions are tracked in doubles and found by bit tricks on the block number. */
    static MAX_ROWS: number;
    constructor(parent: any, name: any);
    /** The height of item `index` at `width`; override, or set `onMeasureRow`. */
    measureRow(index: any, width: any): number;
    get rowCount(): number;
    set rowCount(n: number);
    setRowCount(n: any, keep?: boolean): void;
    /** The items changed: every height is asked for again. */
    refresh(): void;
    /** Item `index` has another height now. */
    invalidateRow(index: any): void;
    _rowSize(i: any): number;
    _rowTop(i: any): number;
    _rowsHeight(): number;
    _rowAt(y: any): number;
    layout(skin: any): void;
    /** Scrolls the least distance that shows item `index` whole. */
    scrollToIndex(index: any): void;
    /** Rows that fit in the view, going by the rows that show now. */
    get pageRows(): number;
}
