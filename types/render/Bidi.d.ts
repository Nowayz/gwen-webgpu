/**
 * The embedding level of every UTF-16 unit of a line laid out left to right: 0 for text that
 * runs left to right, 1 for right to left, 2 for numbers inside right-to-left text.
 *
 * This is the Unicode bidirectional algorithm for one paragraph with a left-to-right base and no
 * explicit embeddings, overrides or isolates (rules W1 to W7, N1, N2, I1 and I2 of Annex 9): what
 * a canvas does with plain text. The bracket-pairing rule N0 is left out; with a left-to-right
 * base it changes the result only for brackets around text of one direction inside the other.
 */
export declare function bidiLevels(text: any): Uint8Array<any>;
/**
 * The runs of one level, in the order they stand on the line from left to right (rule L2):
 * [start, end, level] each, over UTF-16 units.
 * @returns {[number, number, number][]}
 */
export declare function visualRuns(levels: any): [number, number, number][];
/** Where a caret may stand: 1 at the start of every character as a reader counts them (a letter with its marks, a syllable), and at the end. */
export declare function caretStops(text: any): Uint8Array<any>;
/**
 * The x of the caret before every UTF-16 unit of `text` (and after the last), from the left end
 * of the line: text.length + 1 numbers. In right-to-left text they fall as the index rises.
 *
 * `measure(string)` gives the width of a string as it is drawn. A run of one direction is drawn
 * as a piece, so the line is its runs side by side in visual order, each as wide as it measures
 * on its own. Inside a run the caret after a character is where the text up to it ends, measured
 * from the side the run starts on. Where the cut falls between two joining letters, the last
 * letter of the piece has to have the shape it has in the word, not the shape of a letter at the
 * end of one. For Arabic the piece is measured with a tatweel after it and the tatweel's width
 * taken off again: a tatweel joins like a letter, is as wide wherever it stands, and comes from
 * the same font as the letters (a zero-width joiner may come from another font, and then joins
 * nothing). Other joining scripts get the zero-width joiner. A caret does not stand inside a
 * character with its marks: those positions get the place of the character's start.
 *
 * At the border of two runs, the caret is at the end of the character before it.
 * @param {string} text
 * @param {(piece: string) => number} measure
 * @returns {Float32Array}
 */
export declare function caretOffsets(text: string, measure: (piece: string) => number): Float32Array;
