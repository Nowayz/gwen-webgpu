// Sorting for the data controls: keys that put text in natural order, and sorts that go over
// the keys in linear time where a comparison sort would call back into JavaScript for every
// pair. docs/design.md has the measurements behind each.

const NON_ASCII = /[^\x00-\x7f]/, DIGIT = /\d/;
/**
 * A run of digits as it goes into a sort key: its length first, then the digits without
 * leading zeros, so that a longer number comes after a shorter one whatever its digits.
 * The length is written in digits too (1 to 8, then 90 to 98, and 99 for anything longer,
 * which then orders by its digits alone), so that a number still compares to a letter or
 * a sign at the same place as its first digit would. Half the size of padding every run
 * to a fixed width, and quicker to make.
 */
const markDigits = d => {
	let i = 0;
	while (i < d.length - 1 && d.charCodeAt(i) === 48) i++;
	const n = d.length - i, t = i ? d.slice(i) : d;
	return (n < 9 ? String.fromCharCode(48 + n) : '9' + String.fromCharCode(48 + Math.min(n - 9, 9))) + t;
};

/**
 * A key that orders like the default comparison but compares with plain
 * `<`: numbers stay numbers, text is folded (case, accents) and its digit runs
 * marked with their length, so "file 9" sorts before "file 10". Sorting on precomputed keys is
 * several times faster than calling a collator for every comparison. Plain
 * ASCII, which is most data, skips the Unicode work.
 */
export function sortKey(v) {
	if (typeof v === 'number') return v;
	if (v == null) return '';
	let s = typeof v === 'string' ? v : String(v);
	if (NON_ASCII.test(s)) s = s.normalize('NFD').replace(/\p{M}/gu, '');
	s = s.toLowerCase();
	return DIGIT.test(s) ? s.replace(/\d+/g, markDigits) : s;
}

export function keyCompare(a, b) {
	if (typeof a === 'number') return typeof b === 'number' ? a - b : -1;
	if (typeof b === 'number') return 1;
	return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Sorts `perm` (positions 0..n-1 in rising order) by the strings in `keys`, rows with the
 * same key staying in order: a three-way radix quicksort, which looks at one character of
 * each string at a time and never at a character twice, where a comparison sort starts
 * every one of its twenty million comparisons from the first character again. Measured on
 * a million keys it takes between a third and four fifths of the time of sort() with a
 * comparison (docs/design.md has the table).
 */
export function sortStrings(perm, keys) {
	const a = perm, stack = [0, a.length, 0];
	while (stack.length) {
		let d = stack.pop();
		const hi = stack.pop(), lo = stack.pop(), m = hi - lo;
		if (m < 2) continue;
		if (m < 16) {
			// Few enough to put in place one by one.
			for (let i = lo + 1; i < hi; i++) {
				const v = a[i], key = keys[v];
				let j = i - 1;
				for (; j >= lo; j--) {
					const w = a[j], other = keys[w];
					if (other < key || (other === key && w < v)) break;
					a[j + 1] = w;
				}
				a[j + 1] = v;
			}
			continue;
		}
		// Split by the character at `d` around the middle one of three: below, the same, above.
		const s0 = keys[a[lo]], s1 = keys[a[lo + (m >> 1)]], s2 = keys[a[hi - 1]];
		const c0 = d < s0.length ? s0.charCodeAt(d) : -1, c1 = d < s1.length ? s1.charCodeAt(d) : -1, c2 = d < s2.length ? s2.charCodeAt(d) : -1;
		const pivot = c0 < c1 ? (c1 < c2 ? c1 : c0 < c2 ? c2 : c0) : (c0 < c2 ? c0 : c1 < c2 ? c2 : c1);
		let lt = lo, gt = hi - 1;
		for (let i = lo; i <= gt; ) {
			const s = keys[a[i]], c = d < s.length ? s.charCodeAt(d) : -1;
			if (c < pivot) { const t = a[lt]; a[lt++] = a[i]; a[i++] = t; }
			else if (c > pivot) { const t = a[i]; a[i] = a[gt]; a[gt--] = t; }
			else i++;
		}
		if (pivot < 0) {
			// These have all ended, so they are equal: back into the order they came in.
			a.subarray(lt, gt + 1).sort();
		} else if (lt === lo && gt === hi - 1) {
			// All of them share this character, and likely more (paths in one folder): find how
			// much with startsWith, which compares at machine speed, and step over it at once.
			const s = keys[a[lo]];
			let end = s.length;
			for (let i = lo + 1; i < hi && end > d + 1; i++) {
				const t = keys[a[i]];
				if (t.startsWith(end === s.length && d === 0 ? s : s.slice(d, end), d)) continue;
				let e = d + 1;
				while (e < end && e < t.length && s.charCodeAt(e) === t.charCodeAt(e)) e++;
				end = e;
			}
			stack.push(lo, hi, end);
			continue;
		} else {
			stack.push(lt, gt + 1, d + 1);
		}
		stack.push(lo, lt, d, gt + 1, hi, d);
	}
	return perm;
}

/**
 * Sorts `perm` (positions 0..n-1 in rising order) by the numbers in `keys`, stably: a
 * radix sort over the bits of the doubles, which is linear and some ten times faster
 * here than a comparison sort calling back into JavaScript twenty million times.
 * NaN sorts last, as in the comparison it replaces.
 */
export function radixSortNumbers(perm, keys, descending) {
	const n = perm.length;
	if (n < 2) return perm;
	// Each double as two words whose unsigned order is the numeric order.
	const copy = new Float64Array(n);
	for (let i = 0; i < n; i++) { const v = keys[i]; copy[i] = v !== v ? Infinity : v + 0; }
	const words = new Uint32Array(copy.buffer), flip = descending ? 0xffffffff : 0;
	for (let i = 0; i < n; i++) {
		let lo = words[2 * i], hi = words[2 * i + 1];
		if (hi & 0x80000000) { hi = ~hi; lo = ~lo; } else hi |= 0x80000000;
		words[2 * i] = (lo ^ flip) >>> 0;
		words[2 * i + 1] = (hi ^ flip) >>> 0;
	}
	let from = perm, to = new Uint32Array(n);
	const counts = new Uint32Array(65536);
	for (let pass = 0; pass < 4; pass++) {
		const word = pass >> 1, shift = (pass & 1) * 16;
		counts.fill(0);
		const first = (words[word] >>> shift) & 0xffff;
		let same = true;
		for (let i = 0; i < n; i++) {
			const d = (words[2 * i + word] >>> shift) & 0xffff;
			counts[d]++;
			if (d !== first) same = false;
		}
		// Whole numbers below two million have nothing in half of their bits.
		if (same) continue;
		for (let d = 0, sum = 0; d < 65536; d++) { const c = counts[d]; counts[d] = sum; sum += c; }
		for (let i = 0; i < n; i++) {
			const p = from[i];
			to[counts[(words[2 * p + word] >>> shift) & 0xffff]++] = p;
		}
		const t = from; from = to; to = t;
	}
	if (from !== perm) perm.set(from);
	return perm;
}

/** Turns a stably sorted order round, keeping rows with equal keys in the order they had. */
export function reverseStable(order, same) {
	const n = order.length;
	order.reverse();
	for (let i = 0; i < n; ) {
		let j = i + 1;
		while (j < n && same(order[i], order[j])) j++;
		if (j - i > 1) order.subarray(i, j).reverse();
		i = j;
	}
}
