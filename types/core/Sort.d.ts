/**
 * A key that orders like the default comparison but compares with plain
 * `<`: numbers stay numbers, text is folded (case, accents) and its digit runs
 * marked with their length, so "file 9" sorts before "file 10". Sorting on precomputed keys is
 * several times faster than calling a collator for every comparison. Plain
 * ASCII, which is most data, skips the Unicode work.
 */
export declare function sortKey(v: any): string | number;
export declare function keyCompare(a: any, b: any): number;
/**
 * Sorts `perm` (positions 0..n-1 in rising order) by the strings in `keys`, rows with the
 * same key staying in order: a three-way radix quicksort, which looks at one character of
 * each string at a time and never at a character twice, where a comparison sort starts
 * every one of its twenty million comparisons from the first character again. Measured on
 * a million keys it takes between a third and four fifths of the time of sort() with a
 * comparison (docs/design.md has the table).
 */
export declare function sortStrings(perm: any, keys: any): any;
/**
 * Sorts `perm` (positions 0..n-1 in rising order) by the numbers in `keys`, stably: a
 * radix sort over the bits of the doubles, which is linear and some ten times faster
 * here than a comparison sort calling back into JavaScript twenty million times.
 * NaN sorts last, as in the comparison it replaces.
 */
export declare function radixSortNumbers(perm: any, keys: any, descending: any): any;
/** Turns a stably sorted order round, keeping rows with equal keys in the order they had. */
export declare function reverseStable(order: any, same: any): void;
