// Finds controls that are drawn only in part: text wider than the label that shows it, and
// controls (or text) that stick out of the rectangle an ancestor clips them to. What a scroll
// area can bring into view by scrolling is not counted.
//
// Loaded into a demo page by tools/browser_test.py; `clipAudit(canvas, G)` returns a list of findings.
globalThis.clipAudit = (canvas, G) => {
	const out = [];
	const path = c => {
		const names = [];
		for (let p = c; p && p !== canvas; p = p.parent) names.unshift(p.constructor.name + (p.name ? `#${p.name}` : ''));
		return names.slice(-4).join(' > ');
	};
	const textOf = c => (typeof c.text === 'string' ? c.text : c._string ?? '').slice(0, 28);
	const visit = (c, ox, oy, clip, scrolled) => {
		if (c.hidden || c.opacity <= 0) return;
		const x = ox + c.x, y = oy + c.y, w = c.width, h = c.height;
		const visible = x < clip[2] && y < clip[3] && x + w > clip[0] && y + h > clip[1];
		const cut = [clip[0] - x, clip[1] - y, x + w - clip[2], y + h - clip[3]].map(v => Math.max(0, Math.round(v)));
		const isText = c instanceof G.Text;
		// Text with nothing in it shows nothing, whatever room is kept for it.
		if (isText && !textOf(c)) return;
		// Text shortened to end in an ellipsis is drawn whole, as far as it goes.
		if (isText && c.truncated) return;
		if (!scrolled && visible && w > 0 && h > 0 && cut.some(v => v > 1)) {
			// Text is taller than it looks (line box); only its width matters.
			const amount = isText ? [cut[0], 0, cut[2], 0] : cut;
			if (amount.some(v => v > 1)) out.push({ what: isText ? 'text' : 'control', path: path(c), text: textOf(isText ? c : c), cut: amount, at: [Math.round(x), Math.round(y), w, h] });
		}
		if (!visible) {
			// Laid out, but entirely outside what its ancestors show.
			if (!scrolled && w > 0 && h > 0 && !isText) out.push({ what: 'unseen', path: path(c), text: textOf(c), cut: [0, 0, 0, 0], at: [Math.round(x), Math.round(y), w, h] });
			return;
		}
		let inner = clip;
		if (c.shouldClip) inner = [Math.max(clip[0], x), Math.max(clip[1], y), Math.min(clip[2], x + w), Math.min(clip[3], y + h)];
		const scrolls = c instanceof G.ScrollControl && !c.contentsAreDocked;
		for (const child of c.children) {
			// The bars of a scroll area are not scrolled; what is in its inner panel is, and
			// can be brought into view in the directions the area scrolls in. Clipping by
			// anything further in still counts.
			let within = inner;
			if (scrolls && child === c.innerPanel) {
				within = inner.slice();
				if (c._canScrollH) { within[0] = -Infinity; within[2] = Infinity; }
				if (c._canScrollV) { within[1] = -Infinity; within[3] = Infinity; }
			} else if (c instanceof G.TabControl && child === c.tabStrip && c._scroll?.some(b => !b.hidden)) {
				// Tabs that do not fit scroll sideways, by the two arrows that show then.
				within = [-Infinity, inner[1], Infinity, inner[3]];
			}
			visit(child, x, y, within, scrolled || (c instanceof G.TextBox && isChildText(child)));
		}
	};
	const isChildText = c => c instanceof G.Text;
	visit(canvas, -canvas.x, -canvas.y, [0, 0, canvas.width, canvas.height], false);
	return out;
};
