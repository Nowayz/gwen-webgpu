// Where carets stand in text that does not simply run left to right, glyph after glyph: text with
// right-to-left scripts in it, and scripts whose letters change shape or combine with their
// neighbours. Worked out from the widths of pieces of the text (any function that measures a
// string will do: the renderer passes the canvas's), so it holds for whatever font the text is in,
// including the system fonts that scripts missing from an application's own fonts fall back to.

const MARK = /[\p{Mn}\p{Me}]/u, DIGIT = /\p{Nd}/u, CURRENCY = /\p{Sc}/u, SPACE = /\p{Zs}/u, WORD = /[\p{L}\p{N}]/u, FORMAT = /\p{Cf}/u;
/** Letters that join to their neighbours (Arabic, Syriac, N'Ko, Mandaic, Mongolian): their shape depends on what follows. */
const JOINING = /[\u0620-\u064a\u066e-\u06d3\u06fa-\u06ff\u0710-\u077f\u07ca-\u07ea\u0840-\u0858\u0860-\u086a\u08a0-\u08c9\u1820-\u18aa]/;
const ZWJ = '\u200d', TATWEEL = '\u0640';
/** Arabic letters: a font that has them has the tatweel, the stroke that lengthens the join between two letters. */
const ARABIC = /[\u0620-\u064a\u066e-\u06d3\u06fa-\u06ff\u0750-\u077f\u08a0-\u08c9]/;

/** The bidirectional class of a code point, as far as the rules below need it (Unicode Standard Annex 9, table 4). */
function classOf(cp, ch) {
	if (cp < 0x80) {
		if ((cp >= 65 && cp <= 90) || (cp >= 97 && cp <= 122)) return 'L';
		if (cp >= 48 && cp <= 57) return 'EN';
		if (cp === 32) return 'WS';
		if (cp === 43 || cp === 45) return 'ES';
		if (cp === 35 || cp === 36 || cp === 37) return 'ET';
		if (cp === 44 || cp === 46 || cp === 47 || cp === 58) return 'CS';
		return cp === 9 ? 'S' : cp === 10 || cp === 13 ? 'B' : 'ON';
	}
	if (cp === 0x200e) return 'L';
	if (cp === 0x200f) return 'R';
	if (cp === 0x61c) return 'AL';
	if (MARK.test(ch)) return 'NSM';
	if (FORMAT.test(ch) && cp !== 0x6dd) return 'BN';
	if ((cp >= 0x660 && cp <= 0x669) || cp === 0x66b || cp === 0x66c || cp === 0x6dd) return 'AN';
	if (cp === 0x60c || cp === 0xa0) return 'CS';
	if (cp === 0x66a || cp === 0xb0 || (cp >= 0x2030 && cp <= 0x2034) || CURRENCY.test(ch)) return 'ET';
	if (cp === 0x2212) return 'ES';
	if (DIGIT.test(ch)) return 'EN';
	if ((cp >= 0x600 && cp <= 0x7bf) || (cp >= 0x860 && cp <= 0x8ff) || (cp >= 0xfb50 && cp <= 0xfdff) || (cp >= 0xfe70 && cp <= 0xfeff)) return 'AL';
	if ((cp >= 0x590 && cp <= 0x5ff) || (cp >= 0x7c0 && cp <= 0x85f) || (cp >= 0xfb1d && cp <= 0xfb4f) || (cp >= 0x10800 && cp <= 0x10fff) || (cp >= 0x1e800 && cp <= 0x1efff)) return 'R';
	if (SPACE.test(ch)) return 'WS';
	if (cp === 0x2028 || cp === 0x2029) return 'B';
	return WORD.test(ch) ? 'L' : 'ON';
}

/**
 * The embedding level of every UTF-16 unit of a line laid out left to right: 0 for text that
 * runs left to right, 1 for right to left, 2 for numbers inside right-to-left text.
 *
 * This is the Unicode bidirectional algorithm for one paragraph with a left-to-right base and no
 * explicit embeddings, overrides or isolates (rules W1 to W7, N1, N2, I1 and I2 of Annex 9): what
 * a canvas does with plain text. The bracket-pairing rule N0 is left out; with a left-to-right
 * base it changes the result only for brackets around text of one direction inside the other.
 */
export function bidiLevels(text) {
	const n = text.length, levels = new Uint8Array(n), types = [], at = [];
	for (let i = 0; i < n; i++) {
		const cp = text.codePointAt(i), ch = cp > 0xffff ? text.slice(i, i + 2) : text[i], type = classOf(cp, ch);
		// Formatting characters take no part (X9); they get the level of what is before them at the end.
		if (type !== 'BN') { types.push(type); at.push(i); }
		if (cp > 0xffff) i++;
	}
	const m = types.length;
	// W1 to W3: marks take the type of their base; numbers after Arabic letters are Arabic numbers; Arabic letters are right-to-left.
	for (let k = 0, strong = 'L'; k < m; k++) {
		if (types[k] === 'NSM') types[k] = k ? types[k - 1] : 'L';
		if (types[k] === 'EN' && strong === 'AL') types[k] = 'AN';
		if (types[k] === 'L' || types[k] === 'R' || types[k] === 'AL') strong = types[k];
	}
	for (let k = 0; k < m; k++) if (types[k] === 'AL') types[k] = 'R';
	// W4: one separator between two numbers of a kind is part of the number.
	for (let k = 1; k < m - 1; k++) {
		const a = types[k - 1], b = types[k + 1];
		if (types[k] === 'ES' && a === 'EN' && b === 'EN') types[k] = 'EN';
		else if (types[k] === 'CS' && a === b && (a === 'EN' || a === 'AN')) types[k] = a;
	}
	// W5, W6: terminators next to a European number belong to it; other separators and terminators are neutral.
	for (let k = 0; k < m; k++) {
		if (types[k] !== 'ET') continue;
		let end = k;
		while (end < m && types[end] === 'ET') end++;
		const number = (k && types[k - 1] === 'EN') || (end < m && types[end] === 'EN');
		for (let j = k; j < end; j++) types[j] = number ? 'EN' : 'ON';
		k = end - 1;
	}
	for (let k = 0, strong = 'L'; k < m; k++) {
		if (types[k] === 'ES' || types[k] === 'CS') types[k] = 'ON';
		// W7: a European number after left-to-right text is left-to-right text.
		if (types[k] === 'EN' && strong === 'L') types[k] = 'L';
		if (types[k] === 'L' || types[k] === 'R') strong = types[k];
	}
	// N1, N2: neutrals between text of one direction take it (numbers count as right-to-left); others run left to right.
	const side = t => (t === 'L' ? 'L' : 'R');
	for (let k = 0; k < m; k++) {
		const t = types[k];
		if (t === 'L' || t === 'R' || t === 'EN' || t === 'AN') continue;
		let end = k;
		while (end < m && types[end] !== 'L' && types[end] !== 'R' && types[end] !== 'EN' && types[end] !== 'AN') end++;
		const before = k ? side(types[k - 1]) : 'L', after = end < m ? side(types[end]) : 'L';
		for (let j = k; j < end; j++) types[j] = before === after ? before : 'L';
		k = end - 1;
	}
	// I1: the levels.
	for (let k = 0; k < m; k++) levels[at[k]] = types[k] === 'L' ? 0 : types[k] === 'R' ? 1 : 2;
	for (let i = 0, k = 0; i < n; i++) { if (at[k] === i) k++; else levels[i] = i ? levels[i - 1] : 0; }
	return levels;
}

/**
 * The runs of one level, in the order they stand on the line from left to right (rule L2):
 * [start, end, level] each, over UTF-16 units.
 * @returns {[number, number, number][]}
 */
export function visualRuns(levels) {
	const runs = [], n = levels.length;
	let highest = 0;
	for (let i = 0; i < n; ) {
		let j = i + 1;
		while (j < n && levels[j] === levels[i]) j++;
		runs.push([i, j, levels[i]]);
		if (levels[i] > highest) highest = levels[i];
		i = j;
	}
	// From the highest level down, every stretch of runs at that level or above is turned round.
	for (let level = highest; level >= 1; level--) {
		for (let a = 0; a < runs.length; a++) {
			if (runs[a][2] < level) continue;
			let b = a;
			while (b + 1 < runs.length && runs[b + 1][2] >= level) b++;
			for (let i = a, j = b; i < j; i++, j--) { const t = runs[i]; runs[i] = runs[j]; runs[j] = t; }
			a = b;
		}
	}
	return runs;
}

let segmenter;
/** Where a caret may stand: 1 at the start of every character as a reader counts them (a letter with its marks, a syllable), and at the end. */
export function caretStops(text) {
	const n = text.length, stops = new Uint8Array(n + 1);
	stops[n] = 1;
	if (typeof Intl !== 'undefined' && Intl.Segmenter) {
		segmenter ??= new Intl.Segmenter(undefined, { granularity: 'grapheme' });
		for (const part of segmenter.segment(text)) stops[part.index] = 1;
	} else {
		for (let i = 0; i < n; i++) { const c = text.charCodeAt(i); stops[i] = (c >= 0xdc00 && c <= 0xdfff) || MARK.test(text[i]) ? 0 : 1; }
	}
	return stops;
}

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
export function caretOffsets(text, measure) {
	const n = text.length, out = new Float32Array(n + 1), stops = caretStops(text);
	let left = 0, tatweel;
	for (const [start, end, level] of visualRuns(bidiLevels(text))) {
		const width = measure(text.slice(start, end)), rtl = level & 1;
		if (start === 0) out[0] = left + (rtl ? width : 0);
		for (let i = start + 1, last = 0; i <= end; i++) {
			if (i === end) last = width;
			else if (stops[i]) {
				let before = i - 1;
				while (before > start && MARK.test(text[before])) before--;
				const joined = JOINING.test(text[before]) && JOINING.test(text[i]), piece = text.slice(start, i);
				const upTo = !joined ? measure(piece) : ARABIC.test(text[before]) ? measure(piece + TATWEEL) - (tatweel ??= measure(TATWEEL)) : measure(piece + ZWJ);
				last = Math.min(width, Math.max(last, upTo));
			}
			out[i] = left + (rtl ? width - last : last);
		}
		left += width;
	}
	return out;
}
