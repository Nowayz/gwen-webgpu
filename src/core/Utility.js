/** String helpers (Gwen::Utility::Strings). */

/** Matches `haystack` against a pattern with at most one `*` wildcard. */
export function wildcard(pattern, haystack) {
	if (pattern === '*') return true;
	const star = pattern.indexOf('*');
	if (star < 0) return pattern === haystack;
	const head = pattern.slice(0, star), tail = pattern.slice(star + 1);
	return haystack.length >= head.length + tail.length && haystack.startsWith(head) && haystack.endsWith(tail);
}

/** Parses "1 2 3" into numbers; returns null unless exactly `count` values are present. */
export function toFloats(str, count) {
	const parts = String(str).trim().split(/\s+/).map(Number);
	return parts.length === count && parts.every(Number.isFinite) ? parts : null;
}

export function toBool(str) {
	str = String(str);
	if (!str.length) return false;
	return !/^[fFnN0]/.test(str);
}

/** Minimal printf: %i %d %f %s (enough for the strings GWEN formats). */
export function format(fmt, ...args) {
	let i = 0;
	return fmt.replace(/%([idfsS%])/g, (_, kind) => {
		if (kind === '%') return '%';
		const v = args[i++];
		return kind === 'i' || kind === 'd' ? String(Math.trunc(v)) : kind === 'f' ? Number(v).toFixed(6) : String(v);
	});
}

const CONSTANTS = { pi: Math.PI, e: Math.E, tau: Math.PI * 2 };
const FUNCTIONS = {
	sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan,
	sqrt: Math.sqrt, abs: Math.abs, floor: Math.floor, ceil: Math.ceil, round: Math.round,
	log: Math.log, log2: Math.log2, log10: Math.log10, exp: Math.exp, min: Math.min, max: Math.max, pow: Math.pow,
	deg: x => (x * 180) / Math.PI, rad: x => (x * Math.PI) / 180,
};

/**
 * Evaluates arithmetic typed into a number field: numbers, + - * / % ^,
 * parentheses, the constants pi, e and tau, and a few functions (sin, sqrt,
 * min, rad, …). Returns NaN for anything else. Nothing is passed to eval().
 */
export function evaluateExpression(text) {
	const src = String(text).trim().toLowerCase().replace(/×/g, '*').replace(/÷/g, '/');
	let i = 0;
	const space = () => { while (src[i] === ' ' || src[i] === '\t') i++; };
	const fail = () => { throw new SyntaxError(`Unexpected "${src[i] ?? 'end'}"`); };
	const eat = ch => {
		space();
		if (src[i] !== ch) return false;
		i++;
		return true;
	};
	const sum = () => {
		let v = product();
		for (;;) {
			if (eat('+')) v += product();
			else if (eat('-')) v -= product();
			else return v;
		}
	};
	const product = () => {
		let v = unary();
		for (;;) {
			if (eat('*')) v *= unary();
			else if (eat('/')) v /= unary();
			else if (eat('%')) v %= unary();
			else return v;
		}
	};
	// A sign binds less tightly than a power, as in mathematics: -2^2 is -4, 2^-1 is 0.5.
	const unary = () => {
		if (eat('-')) return -unary();
		if (eat('+')) return unary();
		return power();
	};
	const power = () => {
		const base = atom();
		return eat('^') ? base ** unary() : base;
	};
	const atom = () => {
		space();
		if (eat('(')) {
			const v = sum();
			if (!eat(')')) fail();
			return v;
		}
		const num = /^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/.exec(src.slice(i));
		if (num) {
			i += num[0].length;
			return Number(num[0]);
		}
		const word = /^[a-z_][a-z0-9_]*/.exec(src.slice(i));
		if (!word) fail();
		i += word[0].length;
		const name = word[0];
		if (name in CONSTANTS) return CONSTANTS[name];
		const fn = FUNCTIONS[name];
		if (!fn || !eat('(')) fail();
		const args = [];
		if (!eat(')')) {
			do args.push(sum()); while (eat(','));
			if (!eat(')')) fail();
		}
		return fn(...args);
	};
	try {
		const v = sum();
		space();
		return i === src.length ? v : NaN;
	} catch {
		return NaN;
	}
}

// ----------------------------------------------------------------------------------------------
// Caret positions. A string index is not always a place a caret may stand: an emoji is two
// UTF-16 units (more with a skin tone or a joiner), and an accent can be a character of its own
// that belongs to the letter before it. A caret inside one of these would let Backspace cut it
// in half, leaving text that is no longer valid.

const graphemes = typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
const isHigh = c => c >= 0xd800 && c <= 0xdbff, isLow = c => c >= 0xdc00 && c <= 0xdfff;

/** The caret position after the character at (or containing) index `i`. */
export function nextCaret(text, i) {
	const n = text.length;
	if (i >= n) return n;
	if (i < 0) return 0;
	if (graphemes) {
		const g = graphemes.segment(text).containing(i);
		return g.index + g.segment.length;
	}
	return i + (isHigh(text.charCodeAt(i)) && i + 1 < n ? 2 : 1);
}

/** The caret position before the character that ends at (or contains) index `i`. */
export function previousCaret(text, i) {
	if (i <= 0) return 0;
	if (i > text.length) return text.length;
	if (graphemes) return graphemes.segment(text).containing(i - 1).index;
	return i - (isLow(text.charCodeAt(i - 1)) && i > 1 ? 2 : 1);
}

/** `i` if a caret may stand there, else the end of the character it falls inside. */
export function snapCaret(text, i) {
	const n = text.length;
	if (i <= 0) return 0;
	if (i >= n) return n;
	if (graphemes) {
		const g = graphemes.segment(text).containing(i);
		return g.index === i ? i : g.index + g.segment.length;
	}
	return isLow(text.charCodeAt(i)) && isHigh(text.charCodeAt(i - 1)) ? i + 1 : i;
}
