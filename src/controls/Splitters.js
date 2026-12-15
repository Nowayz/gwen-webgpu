import { CursorType, Pos } from '../core/types.js';
import { Event } from '../core/Event.js';
import { Base } from './Base.js';
import { SplitterBar } from './Dragger.js';

/** Four panels separated by a draggable cross (Gwen::Controls::CrossSplitter). */
export class CrossSplitter extends Base {
	constructor(parent, name) {
		super(parent, name);
		this._hVal = 0.5;
		this._vVal = 0.5;
		this._zoomed = -1;
		this._sections = [null, null, null, null];
		/** Thickness of the bars. */
		this.splitterSize = 5;
		this.onZoomed = new Event();
		this.onUnZoomed = new Event();
		this.onZoomChange = new Event();

		const bar = (x, y, cursor, moved) => {
			const b = new SplitterBar(this);
			b.setPos(x, y);
			b.cursor = cursor;
			b.onDragged.add(() => { moved(); this.invalidate(); });
			return b;
		};
		const ratio = (pos, size, barSize) => (size > barSize ? pos / (size - barSize) : 0);
		this._vSplitter = bar(0, 128, CursorType.SizeNS, () => { this._vVal = ratio(this._vSplitter.y, this._h, this._vSplitter.height); });
		this._hSplitter = bar(128, 0, CursorType.SizeWE, () => { this._hVal = ratio(this._hSplitter.x, this._w, this._hSplitter.width); });
		this._cSplitter = bar(128, 128, CursorType.SizeAll, () => {
			this._hVal = ratio(this._cSplitter.x, this._w, this._cSplitter.width);
			this._vVal = ratio(this._cSplitter.y, this._h, this._cSplitter.height);
		});
	}

	/** @param i 0 top-left, 1 top-right, 2 bottom-left, 3 bottom-right */
	setPanel(i, panel) {
		if (i < 0 || i > 3) throw new RangeError('CrossSplitter.setPanel: index out of range');
		this._sections[i] = panel;
		if (panel) {
			panel.dock = Pos.None;
			panel.setParent(this);
		}
		this.invalidate();
	}
	getPanel(i) { return this._sections[i]; }

	centerPanels() {
		this._hVal = this._vVal = 0.5;
		this.invalidate();
	}

	get isZoomed() { return this._zoomed !== -1; }

	/** Lets one panel take the whole control. */
	zoom(section) {
		this.unZoom();
		if (!this._sections[section]) return;
		this._sections.forEach((panel, i) => { if (panel && i !== section) panel.hidden = true; });
		this._zoomed = section;
		this.invalidate();
		this.#zoomChanged();
	}

	unZoom() {
		this._zoomed = -1;
		for (const panel of this._sections) if (panel) panel.hidden = false;
		this.invalidate();
		this.#zoomChanged();
	}

	#zoomChanged() {
		this.onZoomChange.call(this);
		(this.isZoomed ? this.onZoomed : this.onUnZoomed).call(this);
	}

	layout(_skin) {
		const w = this._w, h = this._h, bar = this.splitterSize;
		const v = this._vSplitter, hz = this._hSplitter, c = this._cSplitter;
		v.setSize(w, bar);
		hz.setSize(bar, h);
		c.setSize(bar, bar);
		v.moveTo(v.x, (h - bar) * this._vVal);
		hz.moveTo((w - bar) * this._hVal, hz.y);
		c.moveTo((w - bar) * this._hVal, (h - bar) * this._vVal);
		const zoomed = this.isZoomed;
		v.hidden = hz.hidden = c.hidden = zoomed;

		if (zoomed) {
			this._sections[this._zoomed].setBounds(0, 0, w, h);
			return;
		}
		const x = hz.x, y = v.y, [a, b, d, e] = this._sections;
		a?.setBounds(0, 0, x, y);
		b?.setBounds(x + bar, 0, w - (x + bar), y);
		d?.setBounds(0, y + bar, x, h - (y + bar));
		e?.setBounds(x + bar, y + bar, w - (x + bar), h - (y + bar));
	}
}

/**
 * Two panels, one above the other, separated by a draggable bar
 * (Gwen::Controls::SplitterVertical). One panel keeps a fixed size.
 */
export class SplitterVertical extends Base {
	constructor(parent, name, vertical = true) {
		super(parent, name);
		this._vertical = vertical;
		this._panels = [new Base(this), new Base(this)];
		this._splitter = new SplitterBar(this);
		this._splitter.setPos(vertical ? 0 : 100, vertical ? 100 : 0);
		this._splitter.cursor = vertical ? CursorType.SizeNS : CursorType.SizeWE;
		this._splitter.onDragged.add(this.#splitterMoved, this);
		this.splitterSize = 6;
		this.setScaling(false, 100);
	}

	/** Parents `a` and `b` to the first and second panel (defaulting undocked panels to `Pos.Fill`). */
	setPanels(a, b) {
		if (a) {
			a.setParent(this._panels[0]);
			if (a.dock === Pos.None) a.dock = Pos.Fill;
		}
		if (b) {
			b.setParent(this._panels[1]);
			if (b.dock === Pos.None) b.dock = Pos.Fill;
		}
	}
	getPanel(i) { return this._panels[i]; }

	/**
	 * @param fromEnd measure `size` from the bottom/right edge instead of the top/left
	 * @param size fixed size of the first (or, with fromEnd, the second) panel
	 */
	setScaling(fromEnd, size) {
		this._fromEnd = fromEnd;
		this._size = size;
		this.invalidate();
	}

	get splitterPos() { return this._vertical ? this._splitter.y : this._splitter.x; }

	postLayout(_skin) { this.refreshContainers(); }

	refreshContainers() {
		const b = this.innerBounds, bar = this.splitterSize, [first, second] = this._panels;
		const extent = this._vertical ? this._h : this._w;
		const offset = this._fromEnd ? extent - this._size : this._size;
		if (this._vertical) {
			this._splitter.setBounds(0, offset, b.w, bar);
			first.setBounds(b.x, b.y, b.w, offset);
			second.setBounds(b.x, offset + bar, b.w, b.y + b.h - (offset + bar));
		} else {
			this._splitter.setBounds(offset, 0, bar, b.h);
			first.setBounds(b.x, b.y, offset, b.h);
			second.setBounds(offset + bar, b.y, b.x + b.w - (offset + bar), b.h);
		}
	}

	#splitterMoved() {
		const extent = this._vertical ? this._h : this._w;
		this._size = this._fromEnd ? extent - this.splitterPos : this.splitterPos;
		this.refreshContainers();
		this.invalidate();
	}
}

/** Two panels side by side (Gwen::Controls::SplitterHorizontal). */
export class SplitterHorizontal extends SplitterVertical {
	constructor(parent, name) { super(parent, name, false); }
}
