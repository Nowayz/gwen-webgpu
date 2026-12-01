import { Pos } from '../core/types.js';
import { Base } from './Base.js';
import { HorizontalScrollBar, VerticalScrollBar } from './ScrollBar.js';

/**
 * A viewport onto an inner panel larger than itself, with scroll bars that
 * appear as needed (Gwen::Controls::ScrollControl). Children added to the
 * control land in the inner panel.
 */
export class ScrollControl extends Base {
	constructor(parent, name) {
		super(parent, name);
		this._canScrollH = true;
		this._canScrollV = true;
		this._frame = 0;
		/**
		 * Where the content is scrolled to, in pixels, per axis. The bars store a fraction of
		 * the range; anchoring the position in pixels keeps the content still when that range
		 * changes (rows added, a node expanded, the control resized).
		 */
		this._anchorX = { amount: 0, range: 0, px: 0, end: false };
		this._anchorY = { amount: 0, range: 0, px: 0, end: false };
		/** Hide scroll bars when the content fits (otherwise they are shown disabled). */
		this.autoHideBars = true;
		/**
		 * Give the undocked content the width of the view, for content that wraps to the width
		 * it is given (text, a LayoutFlow) and scrolls up and down only. Use with setScroll(false, true).
		 */
		this.fitWidth = false;
		this.mouseInputEnabled = false;

		this._vbar = new VerticalScrollBar(this);
		this._vbar.dock = Pos.Right;
		this._vbar.nudgeDistance = 30;
		this._vbar.onBarMoved.add(this.invalidate, this);

		this._hbar = new HorizontalScrollBar(this);
		this._hbar.dock = Pos.Bottom;
		this._hbar.nudgeDistance = 30;
		this._hbar.onBarMoved.add(this.invalidate, this);

		const inner = new Base(this);
		inner.setPos(0, 0);
		inner.margin = [5, 5, 5, 5];
		inner.sendToBack();
		inner.mouseInputEnabled = true;
		this._innerPanel = inner;
	}

	/**
	 * Width of a border that render() draws around the control. The contents and
	 * the scroll bars stay inside it, and are clipped to it while scrolling.
	 */
	get frame() { return this._frame; }
	set frame(width) {
		this._frame = Math.max(0, width);
		this.set({ padding: [this._frame, this._frame, this._frame, this._frame] });
		this.invalidate();
	}
	get childClipInset() { return this._frame; }

	/** Size of the area inside the frame. */
	get #area() { return [this._w - this._frame * 2, this._h - this._frame * 2]; }

	get verticalScrollBar() { return this._vbar; }
	get horizontalScrollBar() { return this._hbar; }
	get canScrollH() { return this._canScrollH; }
	get canScrollV() { return this._canScrollV; }

	/** Chooses which directions may scroll. */
	setScroll(horizontal, vertical) {
		this._canScrollH = horizontal;
		this._canScrollV = vertical;
		this._vbar.hidden = !vertical;
		this._hbar.hidden = !horizontal;
	}

	setInnerSize(w, h) { this._innerPanel.setSize(w, h); }

	onChildBoundsChanged(_child) {
		this.updateScrollBars();
		this.invalidate();
	}

	layout(skin) {
		this.updateScrollBars();
		super.layout(skin);
	}

	/**
	 * @param delta vertical wheel movement, 120 per notch, positive towards the top
	 * @param deltaX horizontal movement (trackpads, tilting wheels, Shift+wheel), positive towards the left
	 */
	onMouseWheeled(delta, deltaX = 0) {
		const v = this._canScrollV && this._vbar.visible, h = this._canScrollH && this._hbar.visible;
		// A plain wheel scrolls sideways when there is nothing to scroll vertically.
		const dy = v ? delta : 0, dx = deltaX + (v ? 0 : delta);
		let moved = false;
		if (dy && this.scrollBy(0, -this._vbar.nudgeDistance * (dy / 60))) moved = true;
		if (dx && h && this.scrollBy(-this._hbar.nudgeDistance * (dx / 60), 0)) moved = true;
		// At the end of its range the wheel passes on to outer scrollers, as in browsers.
		return moved || super.onMouseWheeled(delta, deltaX);
	}

	// --- scrolling in pixels -------------------------------------------------------------------

	/** How far the content can scroll, in pixels: [x, y]. */
	get scrollRange() {
		const inner = this._innerPanel, [W, H] = this.#area;
		const barW = this._vbar.hidden ? 0 : this._vbar.width, barH = this._hbar.hidden ? 0 : this._hbar.height;
		const x = this._canScrollH && !this._hbar.hidden ? Math.max(0, inner.width - W + barW) : 0;
		const y = this._canScrollV && !this._vbar.hidden ? Math.max(0, inner.height - H + barH) : 0;
		return [x, y];
	}

	/** Size of the visible part of the content: [width, height]. */
	get viewSize() {
		const [W, H] = this.#area;
		return [W - (this._vbar.hidden ? 0 : this._vbar.width), H - (this._hbar.hidden ? 0 : this._hbar.height)];
	}

	/** Horizontal scroll position in pixels. */
	get scrollX() { return this._hbar.scrolledAmount * this.scrollRange[0]; }
	set scrollX(px) {
		const max = this.scrollRange[0];
		if (max > 0) this._hbar.setScrolledAmount(px / max, true);
	}
	/** Vertical scroll position in pixels. */
	get scrollY() { return this._vbar.scrolledAmount * this.scrollRange[1]; }
	set scrollY(px) {
		const max = this.scrollRange[1];
		if (max > 0) this._vbar.setScrolledAmount(px / max, true);
	}

	/** True when scrolling by (dx, dy) along the gesture's main axis would move the content. */
	canScrollBy(dx, dy) {
		const [mx, my] = this.scrollRange;
		if (Math.abs(dx) > Math.abs(dy)) return mx > 0 && (dx > 0 ? this.scrollX < mx - 0.5 : this.scrollX > 0.5);
		return my > 0 && (dy > 0 ? this.scrollY < my - 0.5 : this.scrollY > 0.5);
	}

	/** Scrolls by a number of pixels; returns true if the content moved. */
	scrollBy(dx, dy) {
		const x = this.scrollX, y = this.scrollY;
		if (dx) this.scrollX = x + dx;
		if (dy) this.scrollY = y + dy;
		return this.scrollX !== x || this.scrollY !== y;
	}

	/** Scrolls the least distance that brings `control` (a descendant) into view. */
	ensureVisible(control) {
		const inner = this._innerPanel;
		let x = 0, y = 0, c = control;
		for (; c && c !== inner; c = c._actualParent) { x += c.x; y += c.y; }
		if (c !== inner) return;
		this.updateScrollBars();
		const [vw, vh] = this.viewSize, sx = this.scrollX, sy = this.scrollY;
		const w = Math.min(control.width, vw), h = Math.min(control.height, vh);
		if (x < sx) this.scrollX = x; else if (x + w > sx + vw) this.scrollX = x + w - vw;
		if (y < sy) this.scrollY = y; else if (y + h > sy + vh) this.scrollY = y + h - vh;
	}

	/** True when every child is docked, in which case the inner panel simply fills the control. */
	get contentsAreDocked() {
		return !!this._innerPanel && this._innerPanel.children.every(child => child.dock !== Pos.None);
	}

	/**
	 * Size of the scrolled content, [width, height]: by default the extent of the visible
	 * children. Override it when the size is known without measuring them.
	 *
	 * A docked child counts only in the direction it does not stretch in. Its size in the
	 * other one is that of the inner panel, and a panel measured by what follows it would
	 * never get smaller again.
	 */
	contentExtent() {
		let w = 0, h = 0, farW = 0, farH = 0;
		for (const child of this._innerPanel.children) {
			if (child.hidden) continue;
			const dock = child.dock, m = child.margin;
			if (dock === Pos.None) {
				w = Math.max(w, child.right);
				h = Math.max(h, child.bottom);
			} else if (dock === Pos.Top) h = Math.max(h, child.bottom);
			else if (dock === Pos.Left) w = Math.max(w, child.right);
			// Docked to the far edges, a child is placed from the panel's size: only its own size is known.
			else if (dock === Pos.Bottom) farH += child.height + m.top + m.bottom;
			else if (dock === Pos.Right) farW += child.width + m.left + m.right;
		}
		return [w + farW, h + farH];
	}

	updateScrollBars() {
		const inner = this._innerPanel, vbar = this._vbar, hbar = this._hbar;
		if (!inner) return;
		const f = this._frame, [W, H] = this.#area;
		if (this.contentsAreDocked) {
			vbar.hidden = true;
			hbar.hidden = true;
			inner.setBounds(f, f, W, H);
			return;
		}

		const [contentW, contentH] = this.contentExtent();
		const canV = this._canScrollV, canH = this._canScrollH;
		// Which bars are needed is worked out afresh every time. A bar takes room from the
		// other direction, so going by the bars as they are would keep both of them once
		// they showed, even after the content shrank to fit.
		const keepV = canV && !this.autoHideBars, keepH = canH && !this.autoHideBars;
		let needV = canV && contentH > H - (keepH ? hbar.height : 0);
		let needH = canH && contentW > W - (keepV ? vbar.width : 0);
		if (needV && !needH && !keepV) needH = canH && contentW > W - vbar.width;
		if (needH && !needV && !keepH) needV = canV && contentH > H - hbar.height;
		if (canV) this.#setBarNeeded(vbar, needV); else vbar.hidden = true;
		if (canH) this.#setBarNeeded(hbar, needH); else hbar.hidden = true;

		const barW = vbar.hidden ? 0 : vbar.width, barH = hbar.hidden ? 0 : hbar.height;
		if (canH) inner.setSize(Math.max(W, contentW), Math.max(H, contentH));
		else inner.setSize(W - (barW ? barW - 1 : 0), Math.max(H, contentH));
		if (this.fitWidth) {
			// The content's height follows from its width, so this settles over the layout passes.
			for (const child of inner.children) {
				if (child.hidden || child.dock !== Pos.None) continue;
				const width = Math.max(1, W - barW - child.x - child.margin.right);
				if (child.width !== width) child.width = width;
			}
		}

		vbar.contentSize = inner.height;
		vbar.viewableContentSize = H - barH;
		hbar.contentSize = inner.width;
		hbar.viewableContentSize = W - barW;

		const rangeX = canH && !hbar.hidden ? Math.max(0, inner.width - W + barW) : 0;
		const rangeY = canV && !vbar.hidden ? Math.max(0, inner.height - H + barH) : 0;
		this.#anchor(hbar, this._anchorX, rangeX);
		this.#anchor(vbar, this._anchorY, rangeY);
		inner.setPos(f - Math.round(rangeX * hbar.scrolledAmount), f - Math.round(rangeY * vbar.scrolledAmount));
	}

	/** Keeps the scroll position, in pixels, across a change of the scrollable range. */
	#anchor(bar, anchor, range) {
		const moved = bar.scrolledAmount !== anchor.amount;
		if (moved) {
			// Scrolled since the last update: that is the position to keep from now on.
			anchor.px = bar.scrolledAmount * (anchor.range > 0 ? anchor.range : range);
			anchor.end = false;
		}
		if (range !== anchor.range && range > 0 && (anchor.range > 0 || !moved)) {
			// The wanted position is kept even while it is out of range, so that content
			// which shrinks and grows back during one layout ends up where it was.
			bar.setScrolledAmount(anchor.end ? 1 : Math.min(1, anchor.px / range), true);
		}
		if (anchor.end) anchor.px = range;
		anchor.amount = bar.scrolledAmount;
		anchor.range = range;
	}

	/** Scrolls to the end of an axis and stays there while the content grows, until scrolled elsewhere. */
	#pinEnd(bar, anchor) {
		this.updateScrollBars();
		bar.scrollToEnd();
		anchor.amount = bar.scrolledAmount;
		anchor.px = anchor.range;
		anchor.end = true;
		this.invalidate();
	}

	#setBarNeeded(bar, needed) {
		if (needed) {
			bar.hidden = false;
			bar.disabled = false;
		} else {
			bar.setScrolledAmount(0, true);
			bar.disabled = true;
			bar.hidden = this.autoHideBars;
		}
	}

	scrollToTop() { if (this._canScrollV) { this.updateScrollBars(); this._vbar.scrollToTop(); } }
	/** Shows the end of the content, and keeps showing it while the content grows, until the user scrolls. */
	scrollToBottom() { if (this._canScrollV) this.#pinEnd(this._vbar, this._anchorY); }
	scrollToLeft() { if (this._canScrollH) { this.updateScrollBars(); this._hbar.scrollToLeft(); } }
	scrollToRight() { if (this._canScrollH) this.#pinEnd(this._hbar, this._anchorX); }

	/** Destroys the scrolled content. */
	clear() { this._innerPanel.disposeChildren(); }
}
