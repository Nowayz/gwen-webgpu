// Sorting for the data controls: keys that put text in natural order, and sorts that go over
// the keys in linear time where a comparison sort would call back into JavaScript for every
// pair. docs/design.md has the measurements behind each.

/** Scratch buffer for flat single-byte ASCII sortKey() encoding (avoids ConsString trees). */
let keyCodes = new Int32Array(256);

function growKeyCodes(need) {
	let cap = keyCodes.length;
	while (cap < need) cap *= 2;
	keyCodes = new Int32Array(cap);
}

/**
 * Encodes digit runs in an already-lowercased string (may contain non-ASCII characters).
 * Each run is prefixed by its stripped length (1..8, 90..98, 99) so longer numbers sort
 * after shorter ones while keeping digits ordered relative to letters and signs.
 */
function markDigitsUnicode(s) {
	const n = s.length;
	let first = -1;
	for (let i = 0; i < n; i++) {
		const c = s.charCodeAt(i);
		if (c >= 48 && c <= 57) { first = i; break; }
	}
	if (first < 0) return s;
	if (n * 2 + 4 > keyCodes.length) growKeyCodes(n * 2 + 4);
	const out = keyCodes;
	let w = 0;
	for (let i = 0; i < first; i++) out[w++] = s.charCodeAt(i);
	for (let i = first; i < n; ) {
		const c = s.charCodeAt(i);
		if (c >= 48 && c <= 57) {
			let j = i + 1;
			while (j < n) { const cj = s.charCodeAt(j); if (cj < 48 || cj > 57) break; j++; }
			let k = i;
			while (k < j - 1 && s.charCodeAt(k) === 48) k++;
			const len = j - k;
			if (len < 9) out[w++] = 48 + len;
			else { out[w++] = 57; out[w++] = 48 + Math.min(len - 9, 9); }
			for (; k < j; k++) out[w++] = s.charCodeAt(k);
			i = j;
		} else {
			out[w++] = c;
			i++;
		}
	}
	return fromCharCodes(out, w);
}

/** Converts `codes[0..len)` into a flat JS string in safe argument chunks. */
function fromCharCodes(codes, len) {
	if (len <= 16384) return String.fromCharCode.apply(null, /** @type {any} */ (codes.subarray(0, len)));
	let res = '';
	for (let i = 0; i < len; i += 16384) {
		res += String.fromCharCode.apply(null, /** @type {any} */ (codes.subarray(i, Math.min(len, i + 16384))));
	}
	return res;
}

/**
 * A key that orders like the default comparison but compares with plain
 * `<`: numbers stay numbers, text is folded (case, accents) and its digit runs
 * marked with their length, so "file 9" sorts before "file 10". Sorting on precomputed keys is
 * several times faster than calling a collator for every comparison. Plain
 * ASCII, which is most data, skips the Unicode work and builds a flat string in one pass.
 */
export function sortKey(v) {
	if (typeof v === 'number') return v;
	if (v == null) return '';
	const s = typeof v === 'string' ? v : String(v);
	const n = s.length;
	if (!n) return '';
	if (n * 2 + 4 > keyCodes.length) growKeyCodes(n * 2 + 4);
	const out = keyCodes;
	let w = 0, dirty = false;
	for (let i = 0; i < n; ) {
		const c = s.charCodeAt(i);
		if (c >= 128) return markDigitsUnicode(s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase());
		if (c >= 48 && c <= 57) {
			dirty = true;
			let j = i + 1;
			while (j < n) { const cj = s.charCodeAt(j); if (cj < 48 || cj > 57) break; j++; }
			let k = i;
			while (k < j - 1 && s.charCodeAt(k) === 48) k++;
			const len = j - k;
			if (len < 9) out[w++] = 48 + len;
			else { out[w++] = 57; out[w++] = 48 + Math.min(len - 9, 9); }
			for (; k < j; k++) out[w++] = s.charCodeAt(k);
			i = j;
		} else if (c >= 65 && c <= 90) {
			dirty = true;
			out[w++] = c + 32;
			i++;
		} else {
			out[w++] = c;
			i++;
		}
	}
	return dirty ? fromCharCodes(out, w) : s;
}

export function keyCompare(a, b) {
	if (typeof a === 'number') return typeof b === 'number' ? a - b : -1;
	if (typeof b === 'number') return 1;
	return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Sorts `perm` (positions 0..n-1 in rising order) by the strings in `keys`, rows with the
 * same key staying in order: an ASCII MSD counting radix pass for large ranges (splitting
 * up to 128 buckets in one linear pass) combined with three-way radix quicksort for small
 * ranges and non-ASCII characters, and insertion sort below 24 items.
 */
export function sortStrings(perm, keys) {
	const a = perm, n = a.length;
	if (n < 2) return perm;
	const aux = n >= 128 ? new Uint32Array(n) : null;
	const counts = n >= 128 ? new Int32Array(130) : null;
	const offsets = n >= 128 ? new Int32Array(130) : null;
	const stack = [0, n, 0];
	while (stack.length) {
		const d = stack.pop(), hi = stack.pop(), lo = stack.pop(), m = hi - lo;
		if (m < 2) continue;
		if (m < 24) {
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
		if (m >= 128) {
			counts.fill(0);
			let nonEmpty = 0, onlyBucket = -1;
			for (let i = lo; i < hi; i++) {
				const s = keys[a[i]];
				let b = 0;
				if (d < s.length) { const c = s.charCodeAt(d); b = c < 128 ? c + 1 : 129; }
				if (counts[b]++ === 0) { nonEmpty++; onlyBucket = b; }
			}
			if (nonEmpty === 1) {
				if (onlyBucket === 0) {
					a.subarray(lo, hi).sort();
					continue;
				}
				if (onlyBucket < 129) {
					// All share this ASCII character: skip the entire common prefix at once.
					const s = keys[a[lo]];
					let end = s.length, prefix = d === 0 ? s : s.slice(d, end);
					for (let i = lo + 1; i < hi && end > d + 1; i++) {
						const t = keys[a[i]];
						if (t.startsWith(prefix, d)) continue;
						let e = d + 1;
						while (e < end && e < t.length && s.charCodeAt(e) === t.charCodeAt(e)) e++;
						end = e;
						prefix = s.slice(d, end);
					}
					stack.push(lo, hi, end);
					continue;
				}
				// All non-ASCII: fall through to 3-way quicksort at depth d.
			} else {
				let sum = 0;
				for (let b = 0; b < 130; b++) { offsets[b] = sum; sum += counts[b]; }
				for (let i = lo; i < hi; i++) {
					const idx = a[i], s = keys[idx];
					let b = 0;
					if (d < s.length) { const c = s.charCodeAt(d); b = c < 128 ? c + 1 : 129; }
					aux[offsets[b]++] = idx;
				}
				a.set(aux.subarray(0, m), lo);
				let start = lo;
				for (let b = 0; b < 130; b++) {
					const c = counts[b];
					if (c > 1) {
						if (b === 0) a.subarray(start, start + c).sort();
						else if (b < 129) stack.push(start, start + c, d + 1);
						else stack.push(start, start + c, d);
					}
					start += c;
				}
				continue;
			}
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
			const s = keys[a[lo]];
			let end = s.length, prefix = d === 0 ? s : s.slice(d, end);
			for (let i = lo + 1; i < hi && end > d + 1; i++) {
				const t = keys[a[i]];
				if (t.startsWith(prefix, d)) continue;
				let e = d + 1;
				while (e < end && e < t.length && s.charCodeAt(e) === t.charCodeAt(e)) e++;
				end = e;
				prefix = s.slice(d, end);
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
 * Packed flat-byte storage for pure-ASCII natural sort keys (`buf` + `off[0..count]`).
 * Avoids allocating millions of separate V8 heap strings and pointer-chasing during sorting.
 * @typedef {{ buf: Uint8Array, off: Uint32Array, used: number, count: number }} PackedAsciiKeys
 */

/** @returns {PackedAsciiKeys} */
export function createPackedAscii(count, initialBytes) {
	return {
		buf: new Uint8Array(Math.max(256, initialBytes)),
		off: new Uint32Array(count + 1),
		used: 0,
		count: 0,
	};
}

/**
 * Appends the natural ASCII sort key for `s` into `packed` at slot `packed.count`.
 * Returns false (leaving `packed` unchanged) if `s` contains any non-ASCII code unit.
 * @param {PackedAsciiKeys} packed
 * @param {string} s
 */
export function appendPackedAscii(packed, s) {
	const len = s.length;
	const p = packed.count;
	if (p + 1 >= packed.off.length) {
		const nextOff = new Uint32Array(Math.max(p + 2, Math.ceil(packed.off.length * 1.5) + 16));
		nextOff.set(packed.off);
		packed.off = nextOff;
	}
	const start = packed.used;
	const need = start + len * 2 + 4;
	if (need > packed.buf.length) {
		const nextBuf = new Uint8Array(Math.max(need, packed.buf.length * 2));
		nextBuf.set(packed.buf.subarray(0, start));
		packed.buf = nextBuf;
	}
	const buf = packed.buf;
	let w = start;
	for (let i = 0; i < len; ) {
		const c = s.charCodeAt(i);
		if (c >= 128) return false;
		if (c >= 48 && c <= 57) {
			let j = i + 1;
			while (j < len) { const cj = s.charCodeAt(j); if (cj < 48 || cj > 57) break; j++; }
			let k = i;
			while (k < j - 1 && s.charCodeAt(k) === 48) k++;
			const dl = j - k;
			if (dl < 9) buf[w++] = 48 + dl;
			else { buf[w++] = 57; buf[w++] = 48 + Math.min(dl - 9, 9); }
			for (; k < j; k++) buf[w++] = s.charCodeAt(k);
			i = j;
		} else if (c >= 65 && c <= 90) {
			buf[w++] = c + 32;
			i++;
		} else {
			buf[w++] = c;
			i++;
		}
	}
	packed.off[p] = start;
	packed.off[p + 1] = w;
	packed.used = w;
	packed.count = p + 1;
	return true;
}

/**
 * Materialises already-packed ASCII keys `0..packed.count-1` into a JS array (preserving
 * progress if a non-ASCII string or number turns up partway through a column).
 * @param {PackedAsciiKeys} packed
 * @param {number} total
 */
export function unpackAsciiKeys(packed, total) {
	const out = new Array(total);
	const buf = packed.buf, off = packed.off, n = packed.count;
	for (let i = 0; i < n; i++) {
		const a = off[i], b = off[i + 1], len = b - a;
		if (!len) { out[i] = ''; continue; }
		if (len <= 16384) {
			out[i] = String.fromCharCode.apply(null, /** @type {any} */ (buf.subarray(a, b)));
		} else {
			let s = '';
			for (let k = a; k < b; k += 16384) s += String.fromCharCode.apply(null, /** @type {any} */ (buf.subarray(k, Math.min(b, k + 16384))));
			out[i] = s;
		}
	}
	return out;
}

/** @param {PackedAsciiKeys} packed @param {number} a @param {number} b */
export function equalPackedAscii(packed, a, b) {
	const buf = packed.buf, off = packed.off;
	const a0 = off[a], a1 = off[a + 1], b0 = off[b], b1 = off[b + 1];
	const len = a1 - a0;
	if (len !== b1 - b0) return false;
	for (let k = 0; k < len; k++) if (buf[a0 + k] !== buf[b0 + k]) return false;
	return true;
}

/** Compares packed ASCII key `idx` against JS string key `str` (for sorted append bisection). */
export function comparePackedToString(packed, idx, str) {
	const buf = packed.buf, a0 = packed.off[idx], al = packed.off[idx + 1] - a0, bl = str.length;
	const m = al < bl ? al : bl;
	for (let k = 0; k < m; k++) {
		const diff = buf[a0 + k] - str.charCodeAt(k);
		if (diff !== 0) return diff;
	}
	return al - bl;
}

/**
 * Sorts `perm` (positions 0..n-1) stably by the packed ASCII byte keys in `packed`.
 * @param {Uint32Array} perm
 * @param {PackedAsciiKeys} packed
 * @param {boolean} [isIdentity]
 */
export function sortPackedAscii(perm, packed, isIdentity = false) {
	const a = perm, n = a.length;
	if (isIdentity) for (let i = 0; i < n; i++) a[i] = i;
	if (n < 2) return perm;
	const buf = packed.buf, off = packed.off;
	const aux = n >= 96 ? new Uint32Array(n) : null;
	const counts = n >= 96 ? new Int32Array(129) : null;
	const offsets = n >= 96 ? new Int32Array(129) : null;
	const stack = [0, n, 0];

	while (stack.length) {
		const d = stack.pop(), hi = stack.pop(), lo = stack.pop(), m = hi - lo;
		if (m < 2) continue;
		if (m < 24) {
			for (let i = lo + 1; i < hi; i++) {
				const v = a[i], b0 = off[v] + d, bl = off[v + 1] - b0;
				let j = i - 1;
				for (; j >= lo; j--) {
					const w = a[j], a0 = off[w] + d, al = off[w + 1] - a0;
					const ml = al < bl ? al : bl;
					let cmp = 0;
					for (let k = 0; k < ml; k++) {
						cmp = buf[a0 + k] - buf[b0 + k];
						if (cmp !== 0) break;
					}
					if (cmp === 0) cmp = al - bl || w - v;
					if (cmp <= 0) break;
					a[j + 1] = w;
				}
				a[j + 1] = v;
			}
			continue;
		}
		if (m >= 96) {
			counts.fill(0);
			let nonEmpty = 0, onlyBucket = -1;
			for (let i = lo; i < hi; i++) {
				const idx = a[i], p0 = off[idx] + d;
				const b = p0 >= off[idx + 1] ? 0 : buf[p0] + 1;
				if (counts[b]++ === 0) { nonEmpty++; onlyBucket = b; }
			}
			if (nonEmpty === 1) {
				if (onlyBucket === 0) { a.subarray(lo, hi).sort(); continue; }
				const idx0 = a[lo], base0 = off[idx0];
				let maxLen = off[idx0 + 1] - base0;
				for (let i = lo + 1; i < hi && maxLen > d + 1; i++) {
					const idx = a[i], bi = off[idx], li = off[idx + 1] - bi;
					if (li < maxLen) maxLen = li;
					for (let k = d + 1; k < maxLen; k++) {
						if (buf[base0 + k] !== buf[bi + k]) { maxLen = k; break; }
					}
				}
				stack.push(lo, hi, maxLen);
				continue;
			}
			let sum = 0;
			for (let b = 0; b < 129; b++) { offsets[b] = sum; sum += counts[b]; }
			for (let i = lo; i < hi; i++) {
				const idx = a[i], p0 = off[idx] + d;
				const b = p0 >= off[idx + 1] ? 0 : buf[p0] + 1;
				aux[offsets[b]++] = idx;
			}
			a.set(aux.subarray(0, m), lo);
			let start = lo;
			for (let b = 0; b < 129; b++) {
				const c = counts[b];
				if (c > 1) {
					if (b === 0) a.subarray(start, start + c).sort();
					else stack.push(start, start + c, d + 1);
				}
				start += c;
			}
			continue;
		}
		// 3-way quicksort for 24..95 items.
		const i0 = a[lo], i1 = a[lo + (m >> 1)], i2 = a[hi - 1];
		const c0 = off[i0] + d < off[i0 + 1] ? buf[off[i0] + d] : -1;
		const c1 = off[i1] + d < off[i1 + 1] ? buf[off[i1] + d] : -1;
		const c2 = off[i2] + d < off[i2 + 1] ? buf[off[i2] + d] : -1;
		const pivot = c0 < c1 ? (c1 < c2 ? c1 : c0 < c2 ? c2 : c0) : (c0 < c2 ? c0 : c1 < c2 ? c2 : c1);
		let lt = lo, gt = hi - 1;
		for (let i = lo; i <= gt; ) {
			const idx = a[i], p0 = off[idx] + d;
			const c = p0 < off[idx + 1] ? buf[p0] : -1;
			if (c < pivot) { const t = a[lt]; a[lt++] = idx; a[i++] = t; }
			else if (c > pivot) { a[i] = a[gt]; a[gt--] = idx; }
			else i++;
		}
		if (pivot < 0) {
			a.subarray(lt, gt + 1).sort();
		} else if (lt === lo && gt === hi - 1) {
			stack.push(lo, hi, d + 1);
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
 * When `isIdentity` is true, `perm` need not be pre-filled with `0..n-1`.
 */
export function radixSortNumbers(perm, keys, descending, isIdentity = false) {
	const n = perm.length;
	if (n < 2) {
		if (isIdentity && n === 1) perm[0] = 0;
		return perm;
	}
	// Convert each double to two unsigned words whose order matches numeric order,
	// chunked in L1-sized slices while tracking which 16-bit digits are constant.
	const copy = new Float64Array(n);
	const words = new Uint32Array(copy.buffer), flip = descending ? 0xffffffff : 0;
	let same0 = true, same1 = true, same2 = true, same3 = true;
	let f0 = 0, f1 = 0, f2 = 0, f3 = 0;
	for (let base = 0; base < n; base += 1024) {
		const end = Math.min(n, base + 1024);
		for (let i = base; i < end; i++) { const v = keys[i]; copy[i] = v !== v ? Infinity : v + 0; }
		if (base === 0) {
			let lo = words[0], hi = words[1];
			if (hi & 0x80000000) { hi = ~hi; lo = ~lo; } else hi |= 0x80000000;
			lo = (lo ^ flip) >>> 0; hi = (hi ^ flip) >>> 0;
			f0 = lo & 0xffff; f1 = lo >>> 16; f2 = hi & 0xffff; f3 = hi >>> 16;
		}
		for (let i = base; i < end; i++) {
			let lo = words[i * 2], hi = words[i * 2 + 1];
			if (hi & 0x80000000) { hi = ~hi; lo = ~lo; } else hi |= 0x80000000;
			lo = (lo ^ flip) >>> 0; hi = (hi ^ flip) >>> 0;
			words[i * 2] = lo; words[i * 2 + 1] = hi;
			if ((lo & 0xffff) !== f0) same0 = false;
			if ((lo >>> 16) !== f1) same1 = false;
			if ((hi & 0xffff) !== f2) same2 = false;
			if ((hi >>> 16) !== f3) same3 = false;
		}
	}
	const sames = [same0, same1, same2, same3];
	let from = perm, to = new Uint32Array(n), useIdentity = isIdentity;
	const counts = new Uint32Array(65536);
	for (let pass = 0; pass < 4; pass++) {
		// Whole numbers below two million have nothing in half of their bits.
		if (sames[pass]) continue;
		const word = pass >> 1, shift = (pass & 1) * 16;
		counts.fill(0);
		if (shift === 0) {
			for (let i = 0; i < n; i++) counts[words[i * 2 + word] & 0xffff]++;
		} else {
			for (let i = 0; i < n; i++) counts[words[i * 2 + word] >>> 16]++;
		}
		for (let d = 0, sum = 0; d < 65536; d++) { const c = counts[d]; counts[d] = sum; sum += c; }
		if (useIdentity) {
			if (shift === 0) {
				for (let i = 0; i < n; i++) to[counts[words[i * 2 + word] & 0xffff]++] = i;
			} else {
				for (let i = 0; i < n; i++) to[counts[words[i * 2 + word] >>> 16]++] = i;
			}
			useIdentity = false;
		} else if (shift === 0) {
			for (let i = 0; i < n; i++) { const p = from[i]; to[counts[words[p * 2 + word] & 0xffff]++] = p; }
		} else {
			for (let i = 0; i < n; i++) { const p = from[i]; to[counts[words[p * 2 + word] >>> 16]++] = p; }
		}
		const t = from; from = to; to = t;
	}
	if (useIdentity) { for (let i = 0; i < n; i++) perm[i] = i; }
	else if (from !== perm) perm.set(from);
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
