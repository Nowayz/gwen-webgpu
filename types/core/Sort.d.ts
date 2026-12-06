/**
 * A key that orders like the default comparison but compares with plain
 * `<`: numbers stay numbers, text is folded (case, accents) and its digit runs
 * marked with their length, so "file 9" sorts before "file 10". Sorting on precomputed keys is
 * several times faster than calling a collator for every comparison. Plain
 * ASCII, which is most data, skips the Unicode work and builds a flat string in one pass.
 */
export declare function sortKey(v: any): any;
export declare function keyCompare(a: any, b: any): number;
/**
 * Sorts `perm` (positions 0..n-1 in rising order) by the strings in `keys`, rows with the
 * same key staying in order: an ASCII MSD counting radix pass for large ranges (splitting
 * up to 128 buckets in one linear pass) combined with three-way radix quicksort for small
 * ranges and non-ASCII characters, and insertion sort below 24 items.
 */
export declare function sortStrings(perm: any, keys: any): any;
export type PackedAsciiKeys = {
    buf: Uint8Array;
    off: Uint32Array;
    used: number;
    count: number;
};
/**
 * Packed flat-byte storage for pure-ASCII natural sort keys (`buf` + `off[0..count]`).
 * Avoids allocating millions of separate V8 heap strings and pointer-chasing during sorting.
 * @typedef {{ buf: Uint8Array, off: Uint32Array, used: number, count: number }} PackedAsciiKeys
 */
/** @returns {PackedAsciiKeys} */
export declare function createPackedAscii(count: any, initialBytes: any): PackedAsciiKeys;
/**
 * Appends the natural ASCII sort key for `s` into `packed` at slot `packed.count`.
 * Returns false (leaving `packed` unchanged) if `s` contains any non-ASCII code unit.
 * @param {PackedAsciiKeys} packed
 * @param {string} s
 */
export declare function appendPackedAscii(packed: PackedAsciiKeys, s: string): boolean;
/**
 * Materialises already-packed ASCII keys `0..packed.count-1` into a JS array (preserving
 * progress if a non-ASCII string or number turns up partway through a column).
 * @param {PackedAsciiKeys} packed
 * @param {number} total
 */
export declare function unpackAsciiKeys(packed: PackedAsciiKeys, total: number): any[];
/** @param {PackedAsciiKeys} packed @param {number} a @param {number} b */
export declare function equalPackedAscii(packed: PackedAsciiKeys, a: number, b: number): boolean;
/** Compares packed ASCII key `idx` against JS string key `str` (for sorted append bisection). */
export declare function comparePackedToString(packed: any, idx: any, str: any): number;
/**
 * Sorts `perm` (positions 0..n-1) stably by the packed ASCII byte keys in `packed`.
 * @param {Uint32Array} perm
 * @param {PackedAsciiKeys} packed
 * @param {boolean} [isIdentity]
 */
export declare function sortPackedAscii(perm: Uint32Array, packed: PackedAsciiKeys, isIdentity?: boolean): Uint32Array<ArrayBufferLike>;
/**
 * Sorts `perm` (positions 0..n-1 in rising order) by the numbers in `keys`, stably: a
 * radix sort over the bits of the doubles, which is linear and some ten times faster
 * here than a comparison sort calling back into JavaScript twenty million times.
 * NaN sorts last, as in the comparison it replaces.
 * When `isIdentity` is true, `perm` need not be pre-filled with `0..n-1`.
 */
export declare function radixSortNumbers(perm: any, keys: any, descending: any, isIdentity?: boolean): any;
/** Turns a stably sorted order round, keeping rows with equal keys in the order they had. */
export declare function reverseStable(order: any, same: any): void;
