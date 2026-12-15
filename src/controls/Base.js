import { CursorType, Key, Margin, Point, Pos, Rect, acceleratorKey } from '../core/types.js';
import { Event, Listener } from '../core/Event.js';
import { Platform, State } from '../core/State.js';
import { Anim, AnimHeight, AnimOpacity, AnimWidth } from '../core/Anim.js';
import { ControlList } from '../core/ControlList.js';
import { DragAndDrop, DragPackage } from '../input/DragAndDrop.js';
import { ToolTip } from '../input/ToolTip.js';
import { Input } from '../input/Input.js';

export { acceleratorKey };

const NO_MARGIN = Object.freeze(new Margin());
const NO_CHILDREN = Object.freeze([]);
const MANY = Symbol('many');
const asMargin = v => (Array.isArray(v) ? new Margin(v[0] ?? 0, v[1] ?? 0, v[2] ?? 0, v[3] ?? 0) : typeof v === 'number' ? Margin.all(v) : v);

const KEY_HANDLERS = {
	[Key.Tab]: 'onKeyTab', [Key.Space]: 'onKeySpace', [Key.Home]: 'onKeyHome', [Key.End]: 'onKeyEnd',
	[Key.Return]: 'onKeyReturn', [Key.Backspace]: 'onKeyBackspace', [Key.Delete]: 'onKeyDelete',
	[Key.Right]: 'onKeyRight', [Key.Left]: 'onKeyLeft', [Key.Up]: 'onKeyUp', [Key.Down]: 'onKeyDown',
	[Key.Escape]: 'onKeyEscape', [Key.PageUp]: 'onKeyPageUp', [Key.PageDown]: 'onKeyPageDown',
};

// Sides of the clip rectangle, for Renderer.noteClipped().
const CLIP_LEFT = 1, CLIP_TOP = 2, CLIP_RIGHT = 4, CLIP_BOTTOM = 8, CLIP_ALL = 15;
/** From this many children on, those outside the clip are skipped before they are asked to draw. */
const CULL_FROM = 24;
/** Room, in pixels, for what a control draws outside its own bounds. */
const CULL_MARGIN = 64;

/**
 * The root of the control hierarchy (Gwen::Controls::Base).
 *
 * A control has a rectangle relative to its parent, optional docking, a list
 * of children drawn back to front, and virtual hooks for layout, rendering and
 * input. State is exposed as properties (`x`, `width`, `dock`, `hidden`,
 * `margin`, …); behaviour as methods.
 *
 * Two parents exist, as in GWEN: `parent` is the logical owner, while the
 * control may physically live in that owner's inner panel (`_actualParent`).
 *
 * Change tracking: every control carries a paint stamp. redraw() stamps the
 * control, its whole subtree and its ancestors, so that an unstamped subtree
 * is known to look exactly as it did last frame and the renderer can replay
 * it instead of drawing it again.
 */
export class Base extends Listener {
	/** Installed by Label.js; builds the label used for text tooltips. */
	static createToolTipLabel = null;

	/**
	 * @param {Base|null} parent
	 * @param {string} [name]
	 */
	constructor(parent = null, name = '') {
		super();
		this._parent = null;
		this._actualParent = null;
		this._canvas = null;
		this._innerPanel = null;
		this._skin = null;
		/** Direct children, back to front. Treat as read-only. @type {any[]} */
		this.children = /** @type {any[]} */ (/** @type {unknown} */ (NO_CHILDREN));
		this.name = name;

		this._x = 0;
		this._y = 0;
		this._w = 10;
		this._h = 10;
		this._ix = 0;
		this._iy = 0;
		this._iw = 10;
		this._ih = 10;
		this._renderBounds = null;
		this._innerBoundsObj = null;
		this._padding = NO_MARGIN;
		this._margin = NO_MARGIN;
		/** @type {number} */
		this._dock = Pos.None;
		/** Number of direct children with `_dock !== Pos.None`. */
		this._dockedCount = 0;
		/** Single dirty child when exactly one needs layout, or `MANY` when several do. */
		this._dirtyChild = null;

		this._hidden = false;
		this._disabled = false;
		this._drawBackground = true;
		this._tabable = false;
		this._tabIndex = 0;
		this._opacity = 1;
		this._toolTip = null;
		this._needsLayout = true;
		/** Something below this control needs layout (or this one a visit): see recurseLayout(). */
		this._layoutBelow = true;
		this._paintStamp = ++State.paintStamp;
		/** Stamp of the last redraw(): renderings of anything below made before it are void. */
		this._forceStamp = 0;
		this._cacheToTexture = false;
		this._dragPackage = null;
		this._accelerators = null;
		this._disposed = false;
		/** Renderer-private replay record. */
		this._replay = null;

		/** Keep the control inside its parent when moved with moveTo(). */
		this.restrictToParent = false;
		this.mouseInputEnabled = true;
		this.keyboardInputEnabled = false;
		/** One of CursorType, shown while the pointer is over the control. @type {number} */
		this.cursor = CursorType.Normal;
		/** Counted by childrenSize() / sizeToChildren(). */
		this.includeInSize = true;
		// How a LayoutFlow parent places this control (as `dock` is for docking); see LayoutFlow.
		/** Take the space left over in the row. */
		this.flowStretch = false;
		/** Width needed before stretching; unset, that is 0 when stretching and the control's width otherwise. @type {number|undefined} */
		this.flowBasis = undefined;
		/** Never start a new row between this control and the next. */
		this.flowKeepWithNext = false;
		/** A row to itself, as wide as the flow. */
		this.flowFullRow = false;
		// Made when first used: most controls never have application data or hover listeners,
		// and a thousand rows should not carry a thousand empty maps.
		this._userData = null;
		this._onHoverEnter = null;
		this._onHoverLeave = null;

		this.setParent(parent);
	}

	/** Free-form storage for application data. @returns {Map<any, any>} */
	get userData() { return (this._userData ??= new Map()); }
	set userData(map) { this._userData = map; }
	/** Fired when the pointer comes over the control. @returns {Event} */
	get onHoverEnter() { return (this._onHoverEnter ??= new Event()); }
	set onHoverEnter(event) { this._onHoverEnter = event; }
	/** Fired when the pointer leaves the control. @returns {Event} */
	get onHoverLeave() { return (this._onHoverLeave ??= new Event()); }
	set onHoverLeave(event) { this._onHoverLeave = event; }

	/** Applies several properties at once: `new Button(p).set({ text: 'OK', dock: Pos.Top })`. */
	set(props) {
		Object.assign(this, props);
		return this;
	}

	get typeName() { return this.constructor.name; }

	// ------------------------------------------------------------------------------------------
	// lifetime

	get disposed() { return this._disposed; }

	/** Destroys the control and its children immediately. Prefer delayedDelete() from event handlers. */
	dispose() {
		if (this._disposed) return;
		this._disposed = true;
		this._canvas?._forgetDelayedDelete(this);
		const renderer = this._cacheToTexture ? this.#findSkin()?.renderer : null;
		if (this.children.length) {
			for (const child of this.children.slice()) child.dispose();
			if (this.children !== NO_CHILDREN) this.children.length = 0;
			this.children = /** @type {any} */ (NO_CHILDREN);
		}
		this._dockedCount = 0;
		this._dirtyChild = null;
		this._accelerators = null;
		this.setParent(null);
		if (State.hoveredControl === this) State.hoveredControl = null;
		if (State.keyboardFocus === this) State.keyboardFocus = null;
		if (State.mouseFocus === this) State.mouseFocus = null;
		DragAndDrop.controlDeleted(this);
		ToolTip.controlDeleted(this);
		Anim.cancel(this);
		renderer?.cacheToTexture?.releaseCache(this);
		this._replay = null;
		this.unlinkEvents();
		this.onDispose();
	}

	/** Destroys the control at the start of the next frame. */
	delayedDelete() {
		const canvas = this._canvas;
		if (canvas) canvas.addDelayedDelete(this); else this.dispose();
	}

	/** Hook for releasing resources (textures, …). */
	onDispose() {}

	// ------------------------------------------------------------------------------------------
	// hierarchy

	get parent() { return this._parent; }
	set parent(p) { this.setParent(p); }

	setParent(parent) {
		if (this._parent === parent) return;
		this._parent?._removeChild(this);
		this._parent = parent;
		this._actualParent = null;
		this.#setCanvas(parent ? parent._canvas : null);
		parent?._addChild(this);
	}

	#setCanvas(canvas) {
		if (this._canvas === canvas) return;
		this._canvas = canvas;
		for (const child of this.children) child.#setCanvas(canvas);
	}

	/** The canvas this control lives on, or null. */
	get canvas() { return this._canvas; }

	/** The panel that receives children added to this control, if it has one. */
	get innerPanel() { return this._innerPanel; }

	/** The children a user of this control added (those of the inner panel, when there is one). */
	getChildren() { return this._innerPanel ? this._innerPanel.getChildren() : this.children; }

	get numChildren() { return this.children.length; }
	getChild(i) { return this.children[i] ?? null; }
	isChild(child) { return child._actualParent === this; }

	/** True if `control` is this control or lies anywhere below it. */
	contains(control) {
		for (let c = control; c; c = c._parent) if (c === this) return true;
		return false;
	}

	/** @protected */
	_addChild(child) {
		if (this._innerPanel) return this._innerPanel._addChild(child);
		if (this.children === NO_CHILDREN) this.children = [child];
		else this.children.push(child);
		if (child._dock !== Pos.None) this._dockedCount++;
		child._actualParent = this;
		child.#setCanvas(this._canvas);
		this._touch();
		Base.#flagLayout(this, MANY);
		this.onChildAdded(child);
	}

	/** @protected */
	_removeChild(child) {
		if (this._innerPanel === child) this._innerPanel = null;
		this._innerPanel?._removeChild(child);
		if (this.children !== NO_CHILDREN) {
			const i = this.children.indexOf(child);
			if (i >= 0) {
				this.children.splice(i, 1);
				if (child._dock !== Pos.None) this._dockedCount--;
				if (this.children.length === 0) this.children = /** @type {any} */ (NO_CHILDREN);
			}
		}
		this._touch();
		Base.#flagLayout(this, MANY);
		this.onChildRemoved(child);
		this._markDirty();
	}

	onChildAdded(_child) { this.invalidate(); }
	onChildRemoved(_child) { this.invalidate(); }

	/** Detaches every child without destroying it. */
	removeAllChildren() {
		for (const child of this.children.slice()) child.setParent(null);
	}

	/** Destroys every child. */
	disposeChildren() {
		for (const child of this.children.slice()) child.dispose();
	}

	findChildByName(name, recursive = false) {
		for (const child of this.children) {
			if (child.name && child.name === name) return child;
			if (recursive) {
				const found = child.findChildByName(name, true);
				if (found) return found;
			}
		}
		return null;
	}

	/** @returns {ControlList} */
	getNamedChildren(name, deep = true, list = new ControlList()) {
		for (const child of this.children) {
			if (child.name && child.name === name) list.add(child);
			if (deep) child.getNamedChildren(name, true, list);
		}
		return list;
	}

	/** Visits this control and every descendant depth first; return false from `fn` to skip a subtree. */
	walk(fn) {
		if (fn(this) === false) return;
		for (const child of this.children) child.walk(fn);
	}

	sendToBack() {
		const siblings = this._actualParent?.children;
		if (!siblings || siblings[0] === this) return;
		siblings.splice(siblings.indexOf(this), 1);
		siblings.unshift(this);
		this._touch();
		this.invalidateParent();
		this._actualParent.redraw();
	}

	bringToFront() {
		const siblings = this._actualParent?.children;
		if (!siblings || siblings[siblings.length - 1] === this) return;
		siblings.splice(siblings.indexOf(this), 1);
		siblings.push(this);
		this._touch();
		this.invalidateParent();
		this.redraw();
		this._actualParent._markDirty();
	}

	/** Moves this control next to `sibling` in the z-order (after it when `behind`). */
	bringNextToControl(sibling, behind) {
		const siblings = this._actualParent?.children;
		if (!siblings) return;
		siblings.splice(siblings.indexOf(this), 1);
		let i = siblings.indexOf(sibling);
		if (i < 0 || (behind && ++i >= siblings.length)) siblings.push(this);
		else siblings.splice(i, 0, this);
		this.invalidateParent();
		this.redraw();
		this._touch();
	}

	/** True if this is the front-most of its siblings. */
	get isOnTop() {
		const siblings = this._actualParent?.children;
		return !!siblings && siblings[siblings.length - 1] === this;
	}

	// ------------------------------------------------------------------------------------------
	// geometry

	get x() { return this._x; }
	set x(v) { this.setBounds(v, this._y, this._w, this._h); }
	get y() { return this._y; }
	set y(v) { this.setBounds(this._x, v, this._w, this._h); }
	get width() { return this._w; }
	set width(v) { this.setBounds(this._x, this._y, v, this._h); }
	get height() { return this._h; }
	set height(v) { this.setBounds(this._x, this._y, this._w, v); }
	/** Right / bottom edge including the margin. */
	get right() { return this._x + this._w + this._margin.right; }
	get bottom() { return this._y + this._h + this._margin.bottom; }

	get bounds() { return new Rect(this._x, this._y, this._w, this._h); }
	set bounds(r) { this.setBounds(r.x, r.y, r.w, r.h); }
	/** Bounds in this control's own space: (0, 0, width, height). Do not modify. */
	get renderBounds() {
		const r = this._renderBounds;
		if (r) { r.w = this._w; r.h = this._h; return r; }
		return (this._renderBounds = new Rect(0, 0, this._w, this._h));
	}
	/** The area left for Fill-docked children after padding and docked siblings. Do not modify. */
	get innerBounds() {
		const r = this._innerBoundsObj;
		if (r) { r.x = this._ix; r.y = this._iy; r.w = this._iw; r.h = this._ih; return r; }
		return (this._innerBoundsObj = new Rect(this._ix, this._iy, this._iw, this._ih));
	}
	get pos() { return new Point(this._x, this._y); }
	get size() { return new Point(this._w, this._h); }

	get minimumSize() { return new Point(1, 1); }
	get maximumSize() { return new Point(4096, 4096); }

	setPos(x, y) { return this.setBounds(x, y, this._w, this._h); }
	setSize(w, h = this._h) { return this.setBounds(this._x, this._y, w, h); }

	/** @returns {boolean} true if anything changed */
	setBounds(x, y, w, h) {
		x |= 0; y |= 0; w |= 0; h |= 0;
		const ox = this._x, oy = this._y, ow = this._w, oh = this._h;
		if (ox === x && oy === y && ow === w && oh === h) return false;
		this._x = x; this._y = y; this._w = w; this._h = h;
		// Pure translation of an undocked top-level control (e.g. dragging a WindowControl)
		// cannot affect sibling or canvas layout — skip triggering a full layout pass.
		if (ow !== w || oh !== h || this._dock !== Pos.None || this._actualParent !== this._canvas) {
			this._touch();
		}
		this.onBoundsChanged(ox, oy, ow, oh);
		return true;
	}

	moveBy(dx, dy) { this.moveTo(this._x + dx, this._y + dy); }

	moveTo(x, y) {
		const parent = this._parent;
		if (this.restrictToParent && parent) {
			// Kept inside the parent's rectangle, less this control's own padding (which is how
			// a scroll bar keeps its knob between its buttons). GWEN measured from the parent's
			// margin instead, which is room outside the parent: a slider given a margin could
			// not reach either end. Too large to fit, it stays at the near edge.
			const p = this._padding;
			x = Math.max(p.left, Math.min(x, parent._w - this._w - p.right));
			y = Math.max(p.top, Math.min(y, parent._h - this._h - p.bottom));
		}
		this.setBounds(x, y, this._w, this._h);
	}

	onBoundsChanged(_oldX, _oldY, oldW, oldH) {
		this._parent?.onChildBoundsChanged(this);
		if (this._renderBounds) this._renderBounds.set(0, 0, this._w, this._h);
		if (this._w !== oldW || this._h !== oldH) {
			this.invalidate();
			this.redraw();
		} else {
			// Only moved: what it looks like is unchanged, so its rendering can be reused at
			// the new place (scrolling). What contains it has to be drawn again.
			(this._actualParent ?? this._parent)?._markDirty();
		}
	}

	onChildBoundsChanged(_child) {}

	onScaleChanged() {
		this._paintStamp = ++State.paintStamp;
		for (const child of this.children) child.onScaleChanged();
	}

	/** @returns {Readonly<Margin>} */
	get margin() { return this._margin; }
	/** @param {import('../core/types.js').MarginLike} value */
	set margin(value) {
		const m = asMargin(value);
		if (this._margin === m || this._margin.equals(m)) return;
		this._margin = Object.isFrozen(m) ? m : Object.freeze(m.clone());
		this._touch();
		this.invalidate();
		this.invalidateParent();
	}

	/** @returns {Readonly<Margin>} */
	get padding() { return this._padding; }
	/** @param {import('../core/types.js').MarginLike} value */
	set padding(value) {
		const p = asMargin(value);
		if (this._padding === p || this._padding.equals(p)) return;
		this._padding = Object.isFrozen(p) ? p : Object.freeze(p.clone());
		this._touch();
		this.invalidate();
		this.invalidateParent();
	}

	/** One of Pos.None, Left, Right, Top, Bottom, Fill. */
	get dock() { return this._dock; }
	/** @param {number} value */
	set dock(value) {
		if (this._dock === value) return;
		const wasDocked = this._dock !== Pos.None, nowDocked = value !== Pos.None;
		this._dock = value;
		if (wasDocked !== nowDocked && this._actualParent) {
			this._actualParent._dockedCount += nowDocked ? 1 : -1;
		}
		this._touch();
		this.invalidate();
		this.invalidateParent();
	}

	/** Aligns this control inside its parent's inner bounds according to `Pos` flags. */
	position(pos, xPadding = 0, yPadding = 0) {
		const p = this._parent, bx = p._ix, by = p._iy, bw = p._iw, bh = p._ih, m = this._margin;
		let x = this._x, y = this._y;
		if (pos & Pos.Left) x = bx + xPadding + m.left;
		if (pos & Pos.Right) x = bx + (bw - this._w - xPadding - m.right);
		if (pos & Pos.CenterH) x = bx + (bw - this._w) * 0.5;
		if (pos & Pos.Top) y = by + yPadding;
		if (pos & Pos.Bottom) y = by + (bh - this._h - yPadding);
		if (pos & Pos.CenterV) y = by + (bh - this._h) * 0.5;
		this.setPos(x, y);
	}

	/** Converts a point in this control's space to canvas space. */
	localPosToCanvas(x = 0, y = 0) {
		for (let c = this; c._actualParent; c = c._actualParent) { x += c._x; y += c._y; }
		return new Point(x, y);
	}

	/** Converts a canvas-space point to this control's space. */
	canvasPosToLocal(x, y) {
		for (let c = this; c._actualParent; c = c._actualParent) { x -= c._x; y -= c._y; }
		return new Point(x, y);
	}

	/** The front-most control containing the point (given in this control's space). */
	getControlAt(x, y, onlyIfMouseEnabled = true) {
		if (this._hidden || x < 0 || y < 0 || x >= this._w || y >= this._h) return null;
		const kids = this.children, defaultHit = Base.prototype.getControlAt;
		for (let i = kids.length - 1; i >= 0; i--) {
			const child = kids[i];
			if (child._hidden) continue;
			const cy = y - child._y, cx = x - child._x;
			// The test every control starts with, made here for the ones that have not changed it:
			// among thousands of children, the point is in very few.
			if ((cy < 0 || cy >= child._h || cx < 0 || cx >= child._w) && child.getControlAt === defaultHit) continue;
			const found = child.getControlAt(cx, cy, onlyIfMouseEnabled);
			if (found) return found;
		}
		return onlyIfMouseEnabled && !this.mouseInputEnabled ? null : this;
	}

	/** Size needed to enclose the visible children. */
	childrenSize() {
		let w = 0, h = 0;
		for (const child of this.children) {
			if (child._hidden || !child.includeInSize) continue;
			w = Math.max(w, child.right);
			h = Math.max(h, child.bottom);
		}
		return new Point(w, h);
	}

	sizeToChildren(width = true, height = true) {
		const size = this.childrenSize();
		return this.setSize(width ? size.x + this._padding.right : this._w, height ? size.y + this._padding.bottom : this._h);
	}

	/** Scrolls every scrolling ancestor so that this control is visible. */
	scrollIntoView() {
		for (let c = this._parent; c; c = c._parent) c.ensureVisible?.(this);
	}

	// ------------------------------------------------------------------------------------------
	// layout

	get needsLayout() { return this._needsLayout; }

	/**
	 * @protected Something that affects layout changed: the canvas must lay out again.
	 * Nothing is laid out or drawn of a hidden control (or of anything inside one), so
	 * its changes wait until it shows: a graph that is fed every frame in a hidden tab
	 * costs no frames.
	 */
	_touch() {
		// What contains it may arrange itself by where its children are and how big.
		Base.#flagLayout(this._actualParent ?? this._parent, this);
		const canvas = this._canvas;
		if (canvas && !canvas._layoutWanted && this.visible) canvas._layoutWanted = true;
	}

	/**
	 * Marks `from` and everything above it as having something for the next layout pass to
	 * visit, remembering when only a single direct child is dirty so `recurseLayout()` can
	 * jump straight to it in O(1) instead of scanning thousands of siblings.
	 * @param {Base|null} from
	 * @param {Base|symbol} [child]
	 */
	static #flagLayout(from, child = MANY) {
		for (let c = from, src = child; c; src = c, c = c._actualParent ?? c._parent) {
			if (!c._layoutBelow) {
				c._layoutBelow = true;
				c._dirtyChild = src;
			} else if (c._dirtyChild !== src) {
				c._dirtyChild = MANY;
				break;
			} else {
				break;
			}
		}
	}

	/** Asks for layout() to run again on this control. */
	invalidate() {
		this._needsLayout = true;
		Base.#flagLayout(this._actualParent ?? this._parent, this);
		this._markDirty();
		// Routine invalidations issued from inside a layout pass only take effect
		// if something really changes (see _touch), which keeps layout from looping.
		const canvas = this._canvas;
		if (canvas && !canvas._inLayout && !canvas._layoutWanted && this.visible) canvas._layoutWanted = true;
	}

	invalidateParent() { this._parent?.invalidate(); }

	invalidateChildren(recursive = false) {
		for (const child of this.children) {
			child.invalidate();
			if (recursive) child.invalidateChildren(true);
		}
	}

	/** Called when the control was invalidated, before its children are docked. */
	layout(_skin) {}
	/** Called on every layout pass, after the children were docked and laid out. */
	postLayout(_skin) {}

	/**
	 * Works out the inner bounds as docking is about to leave them, without moving anything.
	 * layout() runs before the children are docked, and what it places against the inner
	 * bounds (position()) would otherwise go by the room there was at the previous pass: a
	 * control resized in the last pass of a frame kept such children where the old size put them.
	 */
	#setInnerBounds(x, y, w, h) {
		this._ix = x; this._iy = y; this._iw = w; this._ih = h;
		if (this._innerBoundsObj) this._innerBoundsObj.set(x, y, w, h);
	}

	#measureInner() {
		const pad = this._padding;
		let x = pad.left, y = pad.top, w = this._w - pad.left - pad.right, h = this._h - pad.top - pad.bottom;
		if (this._dockedCount) {
			const kids = this.children;
			for (let i = 0; i < kids.length; i++) {
				const child = kids[i], dock = child._dock;
				if (child._hidden || !dock || dock & Pos.Fill) continue;
				const m = child._margin;
				if (dock & Pos.Top) { const used = m.top + m.bottom + child._h; y += used; h -= used; }
				if (dock & Pos.Left) { const used = m.left + m.right + child._w; x += used; w -= used; }
				if (dock & Pos.Right) w -= m.left + m.right + child._w;
				if (dock & Pos.Bottom) h -= m.top + m.bottom + child._h;
			}
		}
		this.#setInnerBounds(x, y, w, h);
	}

	/**
	 * One layout pass over this control and what is in it.
	 *
	 * Only what has reason to change is visited: a control that was invalidated, one with
	 * something invalidated inside it, and the children of a control whose own layout() ran
	 * (`forced`). The rest, which is nearly everything in a large interface where one label
	 * changed, is left exactly as it is: its layout depends on its own size and contents,
	 * and a control that reads anything else in layout must be invalidated when that changes.
	 * @param {import('../skin/Skin.js').Skin} skin
	 * @param {boolean} [forced] the parent's layout() ran in this pass
	 */
	recurseLayout(skin, forced = false) {
		if (this._skin) skin = this._skin;
		if (this._hidden) return;
		const ran = this._needsLayout;
		if (!ran && !forced && !this._layoutBelow && !State.fullLayout) return;
		// Cleared before anything runs: what is invalidated from here on sets it again.
		const dirty = this._dirtyChild;
		this._layoutBelow = false;
		this._dirtyChild = null;
		if (ran) {
			this._needsLayout = false;
			this.#measureInner();
			this.layout(skin);
		}
		const visit = ran || State.fullLayout;

		// Fast O(1) path: no docked children, own layout didn't run, and at most one dirty child.
		if (!visit && !this._dockedCount && dirty !== MANY) {
			if (dirty && !dirty._hidden && dirty._actualParent === this) dirty.recurseLayout(skin, false);
			if (this.postLayout !== Base.prototype.postLayout) this.postLayout(skin);
			return;
		}

		const pad = this._padding, kids = this.children;
		let bx = pad.left, by = pad.top;
		let bw = this._w - pad.left - pad.right, bh = this._h - pad.top - pad.bottom;
		let fill = false;

		for (let i = 0; i < kids.length; i++) {
			const child = kids[i];
			if (child._hidden) continue;
			const dock = child._dock;
			if (dock & Pos.Fill) { fill = true; continue; }
			// Placed by hand and with nothing to lay out: among thousands of children, most.
			if (!dock && !visit && !child._needsLayout && !child._layoutBelow) continue;
			const m = child._margin;
			if (dock & Pos.Top) {
				child.setBounds(bx + m.left, by + m.top, bw - m.left - m.right, child._h);
				const used = m.top + m.bottom + child._h;
				by += used;
				bh -= used;
			}
			if (dock & Pos.Left) {
				child.setBounds(bx + m.left, by + m.top, child._w, bh - m.top - m.bottom);
				const used = m.left + m.right + child._w;
				bx += used;
				bw -= used;
			}
			if (dock & Pos.Right) {
				child.setBounds(bx + bw - child._w - m.right, by + m.top, child._w, bh - m.top - m.bottom);
				bw -= m.left + m.right + child._w;
			}
			if (dock & Pos.Bottom) {
				child.setBounds(bx + m.left, by + bh - child._h - m.bottom, bw - m.left - m.right, child._h);
				bh -= child._h + m.bottom + m.top;
			}
			child.recurseLayout(skin, visit);
		}

		this.#setInnerBounds(bx, by, bw, bh);

		if (fill) {
			for (let i = 0; i < kids.length; i++) {
				const child = kids[i];
				if (!(child._dock & Pos.Fill) || child._hidden) continue;
				const m = child._margin;
				child.setBounds(bx + m.left, by + m.top, bw - m.left - m.right, bh - m.top - m.bottom);
				child.recurseLayout(skin, visit);
			}
		}

		this.postLayout(skin);
	}

	// ------------------------------------------------------------------------------------------
	// rendering

	/** Children are clipped to the control's bounds unless this returns false. */
	get shouldClip() { return true; }

	/**
	 * Called before render() whenever the control is drawn. A control whose
	 * subtree is replayed from the cache is not drawn, so think() does not run
	 * for it; use an Animation for work that must happen every frame.
	 */
	think() {}
	render(_skin) {}
	/** Drawn before the control and outside its clip rectangle (shadows). */
	renderUnder(_skin) {}
	/** Drawn after the children, outside the clip rectangle. */
	renderOver(_skin) {}

	renderFocus(skin) {
		if (State.keyboardFocus !== this || !this._tabable) return;
		skin.drawKeyboardHighlight(this, 0, 0, this._w, this._h, 3);
	}

	doRender(skin) {
		if (this._skin) skin = this._skin;
		if (this._opacity <= 0) return;
		const r = skin.renderer;
		// Nothing below this control changed since last frame: copy last frame's output.
		if (r.replay?.(this)) return;
		const forced = State.forced;
		if (this._forceStamp > forced) State.forced = this._forceStamp;
		const token = r.beginRecord?.(this);
		this.think();
		if (this._cacheToTexture && r.cacheToTexture) this.#renderCached(skin, r);
		else this.renderRecursive(skin, r);
		if (token) r.endRecord(this, token);
		State.forced = forced;
	}

	renderRecursive(skin, r = skin.renderer) {
		const ox = r.offsetX, oy = r.offsetY;
		const fade = this._opacity < 1;
		if (fade) r.pushOpacity(this._opacity);
		r.addRenderOffset(this._x, this._y);
		this.renderUnder(skin);
		r.pushClip();
		if (this.shouldClip) r.addClipRegion(this._w, this._h);
		if (r.clipRegionVisible) {
			this.render(skin);
			this.#renderChildrenInset(skin, r);
			r.popClip();
			this.renderOver(skin);
			this.renderFocus(skin);
		} else {
			r.popClip();
			// Nothing of it was drawn because of where the clip is.
			r.noteClipped(CLIP_ALL);
		}
		r.setRenderOffset(ox, oy);
		if (fade) r.popOpacity();
	}

	/**
	 * How far inside the control's edges its children are clipped: the width of
	 * a frame that render() draws, which the contents must not cover.
	 */
	get childClipInset() { return 0; }

	#renderChildrenInset(skin, r) {
		const inset = this.childClipInset;
		if (!inset) return this._renderChildren(skin);
		const f = (r.scale * r.pixelRatio) || 1;
		r.pushClip();
		if (f === 1) {
			r.clipTo(inset, inset, this._w - inset * 2, this._h - inset * 2);
		} else {
			// Match the border's exact device-pixel thickness BW = round(inset * f) on all four sides.
			const inv = 1 / f, di = Math.max(1, Math.round(inset * f));
			const x0 = Math.round(r.offsetX * f) + di, y0 = Math.round(r.offsetY * f) + di;
			const x1 = Math.round((r.offsetX + this._w) * f) - di, y1 = Math.round((r.offsetY + this._h) * f) - di;
			r.clipTo(x0 * inv - r.offsetX, y0 * inv - r.offsetY, Math.max(0, x1 - x0) * inv, Math.max(0, y1 - y0) * inv);
		}
		if (r.clipRegionVisible) this._renderChildren(skin);
		r.popClip();
	}

	/** @protected */
	_renderChildren(skin) {
		const kids = this.children, n = kids.length;
		if (n < CULL_FROM) {
			for (let i = 0; i < n; i++) if (!kids[i]._hidden) kids[i].doRender(skin);
			return;
		}
		// Many children (the content of a scroll area): those outside the clip are passed over
		// here, without the calls it takes for each to find that out for itself. The margin is
		// for what a control draws outside its bounds: shadows, focus rings.
		const r = skin.renderer;
		const x0 = r.clipX - r.offsetX - CULL_MARGIN, y0 = r.clipY - r.offsetY - CULL_MARGIN;
		const x1 = x0 + r.clipW + CULL_MARGIN * 2, y1 = y0 + r.clipH + CULL_MARGIN * 2;
		let sides = 0;
		for (let i = 0; i < n; i++) {
			const c = kids[i];
			if (c._hidden) continue;
			if (c.shouldClip) {
				const side = (c._x + c._w <= x0 ? CLIP_LEFT : 0) | (c._y + c._h <= y0 ? CLIP_TOP : 0) | (c._x >= x1 ? CLIP_RIGHT : 0) | (c._y >= y1 ? CLIP_BOTTOM : 0);
				if (side) { sides |= side; continue; }
			}
			c.doRender(skin);
		}
		if (sides) r.noteClipped(sides);
	}

	/** Re-renders the cached image only when something inside changed, then draws it as one quad. */
	#renderCached(skin, r) {
		const cache = r.cacheToTexture;
		if (!cache.cacheValid(this)) {
			cache.beginCache(this);
			this.render(skin);
			this.#renderChildrenInset(skin, r);
			cache.endCache(this);
		}
		const ox = r.offsetX, oy = r.offsetY;
		const fade = this._opacity < 1;
		if (fade) r.pushOpacity(this._opacity);
		r.addRenderOffset(this._x, this._y);
		this.renderUnder(skin);
		r.pushClip();
		if (this.shouldClip) r.addClipRegion(this._w, this._h);
		if (r.clipRegionVisible) cache.drawCache(this);
		r.popClip();
		this.renderOver(skin);
		this.renderFocus(skin);
		r.setRenderOffset(ox, oy);
		if (fade) r.popOpacity();
	}

	/**
	 * Requests a repaint of this control and everything in it. The cost does not depend on
	 * how much is in it: the control records the request, and what is inside finds it there
	 * when it is next drawn (State.forced).
	 */
	redraw() {
		this.updateColours();
		const stamp = ++State.paintStamp;
		this._paintStamp = stamp;
		this._forceStamp = stamp;
		// While hidden nothing of it is on screen: the rest of the canvas is unchanged.
		if (this.visible) this.#stampAncestors(stamp);
	}

	// The physical chain (_actualParent) includes inner panels, which the logical one skips.
	#stampAncestors(stamp) {
		for (let p = this._actualParent ?? this._parent; p; p = p._actualParent ?? p._parent) {
			p._paintStamp = stamp;
			p.updateColours();
		}
		const canvas = this._canvas;
		if (canvas) canvas._needsRedraw = true;
	}

	/** @protected Marks this control (not its children) and its ancestors as changed. */
	_markDirty() {
		const stamp = ++State.paintStamp;
		this._paintStamp = stamp;
		if (!this.visible) return;
		for (let p = this._actualParent ?? this._parent; p; p = p._actualParent ?? p._parent) p._paintStamp = stamp;
		const canvas = this._canvas;
		if (canvas) canvas._needsRedraw = true;
	}

	updateColours() {}

	/** Render this control and its children into a texture that is re-used until redraw(). */
	get cacheToTexture() { return this._cacheToTexture; }
	set cacheToTexture(v) { this._cacheToTexture = !!v; this.redraw(); }

	/** 0 (invisible) to 1 (opaque); multiplies with the opacity of the parents. */
	get opacity() { return this._opacity; }
	set opacity(v) {
		v = Math.min(1, Math.max(0, Number(v) || 0));
		if (this._opacity === v) return;
		this._opacity = v;
		this.redraw();
	}

	/** Shows the control and fades it in. */
	fadeIn(seconds = 0.2, delay = 0) {
		Anim.stop(this, AnimOpacity);
		this.show();
		Anim.add(this, new AnimOpacity(this._opacity < 1 ? this._opacity : 0, 1, seconds, false, delay));
	}

	/** Fades the control out, then hides it (or deletes it). */
	fadeOut(seconds = 0.2, { remove = false, delay = 0 } = {}) {
		Anim.stop(this, AnimOpacity);
		const anim = Anim.add(this, new AnimOpacity(this._opacity, 0, seconds, true, delay));
		anim.onFinish = () => {
			if (remove) return this.delayedDelete();
			// Hidden, not left transparent: show() brings the control back as it was.
			this.hidden = true;
			this.opacity = 1;
		};
	}

	// ------------------------------------------------------------------------------------------
	// visibility, skin, state

	get hidden() { return this._hidden; }
	set hidden(v) { this.setHidden(v); }
	setHidden(hidden) {
		hidden = !!hidden;
		if (this._hidden === hidden) return;
		this._hidden = hidden;
		this._needsLayout = true;
		Base.#flagLayout(this._actualParent ?? this._parent, this);
		this.redraw();
		// Showing or hiding changes what surrounds the control, whichever way it went.
		const parent = this._actualParent ?? this._parent, canvas = this._canvas;
		if (!parent || parent.visible) {
			parent?._markDirty();
			if (canvas) canvas._layoutWanted = canvas._needsRedraw = true;
		}
		if (hidden && this.contains(State.mouseFocus)) Input.cancelCapture();
	}
	hide() { this.setHidden(true); }
	show() { this.setHidden(false); }

	/** False if this control or any ancestor is hidden. */
	get visible() {
		for (let c = this; c; c = c._parent) if (c._hidden) return false;
		return true;
	}

	/**
	 * A disabled control takes no input, and neither does anything inside it: clicks are
	 * swallowed, it cannot have the keyboard and its shortcuts do not fire. Reading the
	 * property tells whether the control or any of its ancestors is disabled.
	 */
	get disabled() {
		for (let c = this; c; c = c._parent) if (c._disabled) return true;
		return false;
	}
	set disabled(v) {
		v = !!v;
		if (this._disabled === v) return;
		this._disabled = v;
		this._touch();
		// Everything inside looks disabled (or enabled) with it.
		if (this._canvas) this.walk(c => { if (c !== this) c.updateColours(); });
		this.redraw();
		if (!v) return;
		if (this.contains(State.keyboardFocus)) State.keyboardFocus.blur();
		if (this.contains(State.mouseFocus)) Input.cancelCapture();
	}

	get tabable() { return this._tabable; }
	set tabable(v) {
		if (this._tabable === !!v) return;
		this._tabable = !!v;
		this._touch();
	}

	/**
	 * Position in the Tab order. As in HTML: controls with a positive index come
	 * first, in ascending order; the rest (0, the default) follow in layout order.
	 */
	get tabIndex() { return this._tabIndex; }
	set tabIndex(i) {
		this._tabIndex = i | 0;
		this._touch();
	}

	get shouldDrawBackground() { return this._drawBackground; }
	set shouldDrawBackground(v) {
		if (this._drawBackground === !!v) return;
		this._drawBackground = !!v;
		this.redraw();
	}

	#findSkin() {
		for (let c = this; c; c = c._parent) if (c._skin) return c._skin;
		return null;
	}

	/** The skin in effect for this control (its own or the nearest ancestor's). */
	get skin() {
		const skin = this.#findSkin();
		if (!skin) throw new Error(`${this.typeName} has no skin; controls must be created under a Canvas.`);
		return skin;
	}
	set skin(skin) { this.setSkin(skin); }

	setSkin(skin, doChildren = false) {
		if (this._skin !== skin) {
			this._skin = skin;
			this.invalidate();
			this.invalidateChildren(true);
			this.redraw();
			this.onSkinChanged(skin);
		}
		if (doChildren) for (const child of this.children) child.setSkin(skin, true);
	}

	onSkinChanged(_skin) {}

	// ------------------------------------------------------------------------------------------
	// mouse

	onMouseMoved(_x, _y, _deltaX, _deltaY) {}
	/**
	 * @param delta vertical wheel movement, positive away from the user (120 per notch)
	 * @param deltaX horizontal movement, positive towards the left (like `delta`, towards the start)
	 */
	onMouseWheeled(delta, deltaX = 0) { return this._actualParent ? this._actualParent.onMouseWheeled(delta, deltaX) : false; }
	onMouseClickLeft(_x, _y, _down) {}
	onMouseClickRight(_x, _y, _down) {}
	onMouseDoubleClickLeft(x, y) { this.onMouseClickLeft(x, y, true); }
	onMouseDoubleClickRight(x, y) { this.onMouseClickRight(x, y, true); }

	/**
	 * Called when this control held the mouse capture and lost it without a
	 * button release, e.g. when a touch turned into a scroll gesture.
	 */
	onCaptureLost() {}

	/** True for controls that are dragged by touch (sliders, splitters, …) rather than scrolled. */
	get capturesTouchDrag() { return false; }

	onMouseEnter() {
		this._onHoverEnter?.call(this);
		this.redraw();
	}

	onMouseLeave() {
		this._onHoverLeave?.call(this);
		this.redraw();
	}

	get isHovered() {
		if (State.hoveredControl !== this) return false;
		// While this control holds mouse capture, Input keeps hoveredControl pinned here
		// so drag moves still route to it; only report hovered while the pointer is over it.
		return State.mouseFocus !== this || this.containsCanvasPoint(Input.mousePosition.x, Input.mousePosition.y);
	}
	/** True if the canvas-space point lies inside this control's rectangle. */
	containsCanvasPoint(x, y) {
		const p = this.canvasPosToLocal(x, y);
		return p.x >= 0 && p.y >= 0 && p.x < this._w && p.y < this._h;
	}
	/** Hover is only shown while no other control has captured the mouse. */
	get shouldDrawHover() { return State.mouseFocus === this || State.mouseFocus === null; }

	/** Called when the control is clicked; bubbles so that windows can come to the front. */
	touch() { this._parent?.onChildTouched(this); }
	onChildTouched(_child) { this.touch(); }

	updateCursor() { Platform.setCursor(this.disabled ? CursorType.Normal : this.cursor); }

	get toolTip() { return this._toolTip; }
	set toolTip(v) { this.setToolTip(v); }
	/**
	 * A tooltip shows while the pointer rests on the control or on anything inside it. The
	 * control need not take mouse input: a plain label can have one.
	 * @param {string|Base|null} tip text, or a control to show as the tooltip
	 */
	setToolTip(tip) {
		const control = typeof tip === 'string' ? Base.createToolTipLabel(this, tip) : tip;
		this._toolTip?.dispose();
		this._toolTip = control ?? null;
		if (control) {
			control.setParent(this);
			control.hidden = true;
		}
	}

	get isMenuComponent() { return this._parent ? this._parent.isMenuComponent : false; }
	closeMenus() {
		for (const child of this.children.slice()) child.closeMenus();
	}

	// ------------------------------------------------------------------------------------------
	// keyboard

	get hasFocus() { return State.keyboardFocus === this; }
	/** True if the keyboard focus is this control or one of its descendants. */
	get containsFocus() { return this.contains(State.keyboardFocus); }

	focus() {
		if (State.keyboardFocus === this || this.disabled) return;
		const previous = State.keyboardFocus;
		State.keyboardFocus = this;
		previous?.onLostKeyboardFocus();
		previous?.redraw();
		previous?._touch();
		this.onKeyboardFocus();
		this._touch();
		this.redraw();
	}

	blur() {
		if (State.keyboardFocus !== this) return;
		State.keyboardFocus = null;
		this.onLostKeyboardFocus();
		this._touch();
		this.redraw();
	}

	onKeyboardFocus() {}
	onLostKeyboardFocus() {}

	get needsInputChars() { return false; }
	onChar(_char) { return false; }

	/** Dispatches to the onKey* handler; unhandled keys bubble to the parent. */
	onKeyPress(key, press = true) {
		const handler = KEY_HANDLERS[key];
		let handled = handler ? this[handler](press) : false;
		if (!handled && this._parent) handled = this._parent.onKeyPress(key, press);
		return handled;
	}
	onKeyRelease(key) { return this.onKeyPress(key, false); }

	/**
	 * Whether holding `key` down repeats it. Keys that act (Space, Return, Escape) work once
	 * per press, so that holding one does not press a button or flip a folder many times a
	 * second; a text editor overrides this to let Return repeat.
	 */
	keyRepeats(key) { return key !== Key.Space && key !== Key.Return && key !== Key.Escape; }

	onKeyTab(down) {
		if (down) this._canvas?.focusNext(Input.isShiftDown);
		return true;
	}
	onKeySpace(_down) { return false; }
	onKeyReturn(_down) { return false; }
	onKeyBackspace(_down) { return false; }
	onKeyDelete(_down) { return false; }
	onKeyRight(_down) { return false; }
	onKeyLeft(_down) { return false; }
	onKeyHome(_down) { return false; }
	onKeyEnd(_down) { return false; }
	onKeyUp(_down) { return false; }
	onKeyDown(_down) { return false; }
	onKeyEscape(_down) { return false; }
	onKeyPageUp(_down) { return false; }
	onKeyPageDown(_down) { return false; }

	onPaste(_from) {}
	onCopy(_from) {}
	onCut(_from) {}
	onSelectAll(_from) {}

	/** Default action of an accelerator registered without a handler. */
	acceleratePressed() {}
	/** When true, this control's accelerators only fire while it has keyboard focus. */
	get accelOnlyFocus() { return false; }

	/**
	 * Registers a keyboard shortcut such as "Ctrl + S", "Alt + F" or "F5".
	 * @param {string} accelerator
	 * @param {(control: Base) => void} [fn] defaults to acceleratePressed()
	 * @param {object} [owner] `this` for the call
	 */
	addAccelerator(accelerator, fn = this.acceleratePressed, owner = this) {
		(this._accelerators ??= new Map()).set(acceleratorKey(accelerator), { fn, owner });
	}

	removeAccelerator(accelerator) { this._accelerators?.delete(acceleratorKey(accelerator)); }

	handleAccelerator(accelerator) {
		// A disabled control's shortcuts are off, along with those of everything inside it.
		if (this._disabled) return false;
		// Hidden controls still take part: menu items live in menus that are hidden until opened.
		if (State.keyboardFocus === this || !this.accelOnlyFocus) {
			const entry = this._accelerators?.get(accelerator);
			if (entry) {
				entry.fn.call(entry.owner, this);
				return true;
			}
		}
		for (const child of this.children) if (child.handleAccelerator(accelerator)) return true;
		return false;
	}

	// ------------------------------------------------------------------------------------------
	// drag and drop

	/** Makes the control draggable (or not) and names what it carries. */
	dragSetPackage(draggable, name = '', userData = null) {
		const p = (this._dragPackage ??= new DragPackage());
		p.draggable = draggable;
		p.name = name;
		p.userData = userData;
	}
	get dragDraggable() { return !!this._dragPackage?.draggable; }
	dragGetPackage(_x, _y) { return this._dragPackage; }
	dragShouldStart() { return true; }
	dragStart(pkg, x, y) {
		pkg.holdOffset = this.canvasPosToLocal(x, y);
		pkg.drawControl = this;
	}
	dragEnd(_success, _x, _y) {}

	dropCanAccept(_pkg) { return false; }
	dropHoverEnter(_pkg, _x, _y) {}
	dropHoverLeave(_pkg) {}
	dropHover(_pkg, _x, _y) {}
	dropHandle(_pkg, _x, _y) {
		DragAndDrop.sourceControl.setParent(this);
		return true;
	}

	// ------------------------------------------------------------------------------------------
	// animation helpers

	animWidthIn(length, delay = 0, ease = 1) {
		Anim.add(this, new AnimWidth(0, this._w, length, false, delay, ease));
		this.width = 0;
	}
	animHeightIn(length, delay = 0, ease = 1) {
		Anim.add(this, new AnimHeight(0, this._h, length, false, delay, ease));
		this.height = 0;
	}
	animWidthOut(length, hide = true, delay = 0, ease = 1) { Anim.add(this, new AnimWidth(this._w, 0, length, hide, delay, ease)); }
	animHeightOut(length, hide = true, delay = 0, ease = 1) { Anim.add(this, new AnimHeight(this._h, 0, length, hide, delay, ease)); }

	// ------------------------------------------------------------------------------------------
	// generic value / action interface (used by ControlList and the control factory)

	/**
	 * The control's value, in whatever type suits it (text, number, boolean, Date…).
	 * @returns {any}
	 */
	get value() { return ''; }
	/** @param {any} _v */
	set value(_v) {}
	getChildValue(name) { return this.findChildByName(name, true)?.value ?? ''; }
	doAction() {}
	setAction(_fn, _owner, _data) {}

	/** Hook for the declarative builder: adopt a child described by `spec` (see util/Builder.js). */
	addBuiltChild(child, _spec) { child.setParent(this); }
}
