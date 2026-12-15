import { Pos } from '../core/types.js';
import { Base } from './Base.js';
import { HorizontalScrollBar, VerticalScrollBar } from './ScrollBar.js';

/**
 * A viewport onto an inner panel larger than itself, with scroll bars that
 * appear as needed (Gwen::Controls::ScrollControl). Children added to the
 * control land in the inner panel.
 */
export class ScrollControl extends Base {
	/**
	 * The largest the inner panel is made, in pixels per axis. Content larger than this (a
	 * list of millions of rows) is scrolled by position rather than by moving the panel.
	 */
	static MAX_EXTENT = 1 << 24;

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
		/**
		 * Stay at the bottom as the content grows, for as long as the bottom is where the user
		 * left it: a log that shows its newest lines until someone scrolls up to read, and
		 * again once they scroll back down.
		 */
		this.followEnd = false;
		this.mouseInputEnabled = false;
		// The content changed since the bars were worked out (see #sync).
		this._stale = true;
		// How far the content scrolls, in its own pixels; set by updateScrollBars().
		this._rangeX = 0;
		this._rangeY = 0;
		// Size of the content at the last update; larger than the inner panel when it is scaled.
		this._extentW = 0;
		this._extentH = 0;
		this._extentValid = false;
		this._cachedExtentW = 0;
		this._cachedExtentH = 0;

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
		this._stale = true;
	}

	setInnerSize(w, h) { this._innerPanel.setSize(w, h); }

	onChildBoundsChanged(child) {
		// The bars and the inner panel are moved by updateScrollBars() itself.
		if (child !== this._innerPanel && child !== this._vbar && child !== this._hbar) this._stale = true;
		this.invalidate();
	}

	onChildAdded(child) {
		this._stale = true;
		super.onChildAdded(child);
	}

	onChildRemoved(child) {
		this._stale = true;
		super.onChildRemoved(child);
	}

	onBoundsChanged(ox, oy, ow, oh) {
		super.onBoundsChanged(ox, oy, ow, oh);
		if (this._w !== ow || this._h !== oh) this._stale = true;
	}

	/**
	 * Works the bars out again if the content changed since they were. A change only marks
	 * them stale: the work is done once, by the next layout or by whoever asks for the scroll
	 * position first, however many children changed in between. (Done on every change, as
	 * it used to be, filling a list was quadratic.)
	 */
	#sync() {
		if (this._stale && this._innerPanel) this.updateScrollBars();
	}

	layout(skin) {
		this.updateScrollBars();
		super.layout(skin);
	}

	/** @protected Clips scrolled content to the viewport so it never bleeds behind semi-transparent scroll bars. */
	_renderChildren(skin) {
		const barW = !this._vbar.hidden, barH = !this._hbar.hidden;
		if (!barW && !barH) return super._renderChildren(skin);
		const r = skin.renderer, kids = this.children;
		const clipW = barW ? this._vbar._x : this._w;
		const clipH = barH ? this._hbar._y : this._h;
		for (let i = 0; i < kids.length; i++) {
			const c = kids[i];
			if (c._hidden) continue;
			if (c === this._innerPanel) {
				r.pushClip();
				r.clipTo(0, 0, Math.max(0, clipW), Math.max(0, clipH));
				if (r.clipRegionVisible) c.doRender(skin);
				r.popClip();
			} else {
				c.doRender(skin);
			}
		}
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
		this.#sync();
		return [this._rangeX, this._rangeY];
	}

	/** Size of the visible part of the content: [width, height]. */
	get viewSize() {
		this.#sync();
		const [W, H] = this.#area;
		return [W - (this._vbar.hidden ? 0 : this._vbar.width), H - (this._hbar.hidden ? 0 : this._hbar.height)];
	}

	/**
	 * Where the inner panel's own origin lies in the content: [x, y]. Zero unless the content
	 * is larger than the inner panel can be (MAX_EXTENT): then the panel is a window that
	 * travels over the content, and what is placed in it goes at its content position less this.
	 */
	get contentOrigin() {
		this.#sync();
		const inner = this._innerPanel, f = this._frame;
		const ox = this._extentW > inner.width ? Math.round(this.scrollX) + (inner.x - f) : 0;
		const oy = this._extentH > inner.height ? Math.round(this.scrollY) + (inner.y - f) : 0;
		return [ox, oy];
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
		const inner = this._innerPanel;
		return !!inner && inner._dockedCount === inner.children.length;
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
		const kids = this._innerPanel.children;
		for (let i = 0; i < kids.length; i++) {
			const child = kids[i];
			if (child._hidden) continue;
			const dock = child._dock, m = child._margin;
			if (dock === Pos.None) {
				const r = child._x + child._w + m.right, b = child._y + child._h + m.bottom;
				if (r > w) w = r;
				if (b > h) h = b;
			} else if (dock === Pos.Top) {
				const b = child._y + child._h + m.bottom;
				if (b > h) h = b;
			} else if (dock === Pos.Left) {
				const r = child._x + child._w + m.right;
				if (r > w) w = r;
			}
			// Docked to the far edges, a child is placed from the panel's size: only its own size is known.
			else if (dock === Pos.Bottom) farH += child._h + m.top + m.bottom;
			else if (dock === Pos.Right) farW += child._w + m.left + m.right;
		}
		return [w + farW, h + farH];
	}

	updateScrollBars() {
		const inner = this._innerPanel, vbar = this._vbar, hbar = this._hbar;
		if (!inner) return;
		const wasStale = this._stale;
		this._stale = false;
		const f = this._frame, W = this._w - f * 2, H = this._h - f * 2;
		if (this.contentsAreDocked) {
			vbar.hidden = true;
			hbar.hidden = true;
			this._rangeX = this._rangeY = 0;
			this._extentW = this._extentH = 0;
			this._extentValid = false;
			inner.setBounds(f, f, W, H);
			return;
		}

		let contentW, contentH;
		if (!wasStale && this._extentValid && !inner._layoutBelow && !inner._needsLayout && this.contentExtent === ScrollControl.prototype.contentExtent) {
			contentW = this._cachedExtentW;
			contentH = this._cachedExtentH;
		} else {
			[contentW, contentH] = this.contentExtent();
			this._cachedExtentW = contentW;
			this._cachedExtentH = contentH;
			this._extentValid = true;
		}
		this._extentW = contentW;
		this._extentH = contentH;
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

		// The inner panel is as large as the content, up to a limit: sizes are 32-bit integers
		// and quads 32-bit floats. Beyond it the panel stays at the limit and the bar's
		// position is spread over the whole content (see contentOrigin).
		const max = ScrollControl.MAX_EXTENT;
		const barW = vbar.hidden ? 0 : vbar.width, barH = hbar.hidden ? 0 : hbar.height;
		if (canH) inner.setSize(Math.max(W, Math.min(contentW, max)), Math.max(H, Math.min(contentH, max)));
		else inner.setSize(Math.max(0, W - barW), Math.max(H, Math.min(contentH, max)));
		if (this.fitWidth) {
			// The content's height follows from its width, so this settles over the layout passes.
			for (const child of inner.children) {
				if (child.hidden || child.dock !== Pos.None) continue;
				const width = Math.max(1, W - barW - child.x - child.margin.right);
				if (child.width !== width) child.width = width;
			}
			this._stale = false;
		}

		const fullW = Math.max(inner.width, contentW), fullH = Math.max(inner.height, contentH);
		vbar.contentSize = fullH;
		vbar.viewableContentSize = H - barH;
		hbar.contentSize = fullW;
		hbar.viewableContentSize = W - barW;

		const scrollsH = canH && !hbar.hidden, scrollsV = canV && !vbar.hidden;
		const rangeX = this._rangeX = scrollsH ? Math.max(0, fullW - W + barW) : 0;
		const rangeY = this._rangeY = scrollsV ? Math.max(0, fullH - H + barH) : 0;
		this.#anchor(hbar, this._anchorX, rangeX, false);
		this.#anchor(vbar, this._anchorY, rangeY, this.followEnd);
		const panX = scrollsH ? Math.max(0, inner.width - W + barW) : 0, panY = scrollsV ? Math.max(0, inner.height - H + barH) : 0;
		inner.setPos(f - Math.round(panX * hbar.scrolledAmount), f - Math.round(panY * vbar.scrolledAmount));
	}

	/** Keeps the scroll position, in pixels, across a change of the scrollable range. */
	#anchor(bar, anchor, range, follow) {
		const moved = bar.scrolledAmount !== anchor.amount;
		if (moved) {
			// Scrolled since the last update: that is the position to keep from now on.
			anchor.px = bar.scrolledAmount * (anchor.range > 0 ? anchor.range : range);
			anchor.end = false;
		}
		// At the end of what there was (or nothing to scroll yet): the end is what to keep.
		if (follow && anchor.px >= anchor.range - 1) anchor.end = true;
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
