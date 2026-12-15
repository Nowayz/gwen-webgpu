import { Color, Key, Pos, acceleratorKey } from '../core/types.js';
import { State } from '../core/State.js';
import { Anim } from '../core/Anim.js';
import { Input } from '../input/Input.js';
import { DragAndDrop } from '../input/DragAndDrop.js';
import { ToolTip } from '../input/ToolTip.js';
import { Base } from './Base.js';

const MAX_LAYOUT_PASSES = 4;

/**
 * The root control. It owns the skin, receives raw input from the host and
 * drives layout and rendering (Gwen::Controls::Canvas).
 *
 * Per frame a host calls `doThink()` and then, if `needsRedraw` is set,
 * `renderCanvas()`. Both are cheap when nothing happened: layout only runs
 * after something on *this* canvas asked for it, an unchanged canvas need not
 * be redrawn, and an unchanged subtree is replayed rather than drawn again.
 */
export class Canvas extends Base {
	/** @param {import('../skin/Skin.js').Skin} skin */
	constructor(skin) {
		super(null);
		this._canvas = this;
		this._needsRedraw = true;
		this._layoutWanted = true;
		this._inLayout = false;
		this._scale = 1;
		this._deleteSet = new Set();
		this._menuReturnFocus = null;
		this.backgroundColor = new Color(255, 255, 255, 255);
		this.drawBackground = false;
		/** Layout passes run by the last doThink(), for diagnostics. */
		this.layoutPasses = 0;
		/**
		 * Functions `(skin, renderer, canvas) => void` drawn above everything else,
		 * after tooltips (debug overlays, the inspector's highlight, …).
		 */
		this.overlays = [];
		this.setBounds(0, 0, 10000, 10000);
		if (skin) this.setSkin(skin);
	}

	dispose() {
		super.dispose();
		this._deleteSet.clear();
	}

	// ------------------------------------------------------------------------------------------
	// frame

	get needsRedraw() { return this._needsRedraw; }

	/** Requests a new frame. Use redrawAll() to also discard every cached subtree. */
	redraw() {
		this.updateColours();
		this._needsRedraw = true;
	}

	/** Marks every control as changed, e.g. after a skin or theme change. */
	#skinRevision = -1;
	/** Re-measures and redraws everything after the skin's theme or font changed. */
	#watchSkin() {
		const skin = this._skin;
		if (!skin || skin.revision === this.#skinRevision) return;
		const first = this.#skinRevision < 0;
		this.#skinRevision = skin.revision;
		if (first) return;
		this.onScaleChanged();
		this.invalidateChildren(true);
		this.redrawAll();
	}

	redrawAll() {
		const stamp = ++State.paintStamp;
		this.walk(c => { c._paintStamp = stamp; c.updateColours(); });
		this._needsRedraw = true;
	}

	setSkin(skin, doChildren = false) {
		super.setSkin(skin, doChildren);
		this.redrawAll();
	}

	get scale() { return this._scale; }
	set scale(f) {
		if (this._scale === f) return;
		this._scale = f;
		if (this._skin?.renderer) this._skin.renderer.scale = f;
		// Open menus and popups were placed next to controls that are about to move.
		this.closeMenus();
		this.onScaleChanged();
		this.invalidateChildren(true);
		this.redraw();
	}

	onBoundsChanged(ox, oy, ow, oh) {
		super.onBoundsChanged(ox, oy, ow, oh);
		// Open menus and popups were placed next to controls that are about to move, the way a
		// desktop closes its menus when the window is resized.
		if (ow !== this._w || oh !== this._h) this.closeMenus();
		this.invalidateChildren(true);
	}

	/** Advances animations, deferred deletes, layout and key repeat. Call once per frame. */
	doThink() {
		this.processDelayedDeletes();
		if (this._hidden) return;
		this.#watchSkin();
		Anim.think();
		this.processDelayedDeletes();
		this.doLayout();
		Input.onCanvasThink(this);
		if (ToolTip.animating && ToolTip.owner?.canvas === this) this._needsRedraw = true;
	}

	/** Runs layout passes until the tree is stable (bounded per frame). */
	doLayout() {
		this.layoutPasses = 0;
		const renderer = this._skin.renderer;
		renderer.scale = this._scale;
		while (this._layoutWanted && this.layoutPasses < MAX_LAYOUT_PASSES) {
			this._layoutWanted = false;
			this.layoutPasses++;
			this._inLayout = true;
			try {
				this.recurseLayout(this._skin, true);
			} finally {
				this._inLayout = false;
			}
			// Whatever asked for layout may have moved pixels.
			this._needsRedraw = true;
		}
		// Content moved under a resting pointer (scrolling, a list refilling): hover follows it.
		const p = Input.mousePosition;
		if (this.layoutPasses && p.x >= 0 && Input.pointerType !== 'touch' && (!State.hoveredControl || State.hoveredControl.canvas === this)) {
			Input._updateHovered(this);
		}
	}

	/** Draws the whole canvas through the skin's renderer. */
	renderCanvas() {
		const skin = this._skin, r = skin.renderer;
		this._needsRedraw = false;
		r.scale = this._scale;
		State.forced = 0;
		r.begin();
		this.doLayout();
		r.setClipRegion(0, 0, this._w, this._h);
		r.setRenderOffset(0, 0);
		if (this.drawBackground) {
			r.setDrawColor(this.backgroundColor);
			r.drawFilledRect(0, 0, this._w, this._h);
		}
		this.doRender(skin);
		DragAndDrop.renderOverlay(this, skin);
		ToolTip.render(skin, this);
		for (const overlay of this.overlays) {
			r.setClipRegion(0, 0, this._w, this._h);
			r.setRenderOffset(0, 0);
			overlay(skin, r, this);
		}
		r.end();
	}

	// ------------------------------------------------------------------------------------------
	// deferred deletion

	addDelayedDelete(control) { this._deleteSet.add(control); }

	/** @internal */
	_forgetDelayedDelete(control) { this._deleteSet.delete(control); }

	processDelayedDeletes() {
		while (this._deleteSet.size) {
			const doomed = [...this._deleteSet];
			this._deleteSet.clear();
			for (const control of doomed) control.dispose();
			this.redraw();
		}
	}

	/** Destroys every child control. */
	releaseChildren() { this.disposeChildren(); }

	// ------------------------------------------------------------------------------------------
	// keyboard navigation

	/** The backdrop of the front-most modal window, or null: everything outside it is out of reach. */
	get modalControl() { return this.children.findLast(c => c.isModal && !c.hidden) ?? null; }

	/** Tabable controls in Tab order: positive tabIndex ascending first, then the rest in layout order. */
	get tabOrder() {
		// A modal window (or an open popup) keeps the keyboard to itself.
		const modal = this.children.findLast(c => (c.isModal || c.isPopup) && !c.hidden);
		const list = this.#tabables(modal ?? this, []).filter(c => !c.disabled);
		const ranked = list.filter(c => c.tabIndex > 0).sort((a, b) => a.tabIndex - b.tabIndex);
		return [...ranked, ...list.filter(c => c.tabIndex <= 0)];
	}

	/**
	 * Tabable controls in `root` that show, in the order layout visits them: a control before
	 * its children, and children that fill their parent after its other children. Gathered
	 * when Tab is pressed, not kept up to date by every layout pass.
	 */
	#tabables(root, out) {
		if (root._hidden) return out;
		if (root._tabable && !root._disabled) out.push(root);
		const kids = root.children;
		let fill = false;
		for (const child of kids) {
			if (child._dock & Pos.Fill) fill = true; else this.#tabables(child, out);
		}
		if (fill) for (const child of kids) if (child._dock & Pos.Fill) this.#tabables(child, out);
		return out;
	}

	/** The control Tab would move to. */
	get nextTab() { return this.#neighbour(false); }

	#neighbour(reverse) {
		const order = this.tabOrder;
		if (!order.length) return null;
		const i = order.indexOf(State.keyboardFocus);
		if (i < 0) return reverse ? order.at(-1) : order[0];
		return order[(i + (reverse ? -1 : 1) + order.length) % order.length];
	}

	/** Moves the keyboard focus to the next (or previous) control in Tab order and scrolls it into view. */
	focusNext(reverse = false) {
		const next = this.#neighbour(reverse);
		if (!next) return false;
		next.focus();
		next.scrollIntoView();
		return true;
	}

	/** Gives the keyboard to the first visible menu strip (Alt or F10). */
	activateMenuBar() {
		let strip = null;
		// Under a modal window only a menu bar inside that window can be reached.
		(this.modalControl ?? this).walk(c => {
			if (strip || c.hidden) return false;
			if (c.activateFromKeyboard && c.isMenuStrip) { strip = c; return false; }
		});
		if (!strip) return false;
		strip.activateFromKeyboard();
		return true;
	}

	/** @internal Remembers where the keyboard was before a menu took it. */
	_menuTookFocus() {
		const focus = State.keyboardFocus;
		if (!focus?.isMenu) this._menuReturnFocus = focus;
	}

	closeMenus() {
		super.closeMenus();
		// A menu (or the menu bar, or a control in a popup) had the keyboard: give it back
		// to whatever had it before.
		const focus = State.keyboardFocus;
		if (focus?.canvas === this && (focus.isMenu || (focus.isMenuComponent && !focus.visible))) this.#returnFocus();
	}

	#returnFocus() {
		const back = this._menuReturnFocus;
		this._menuReturnFocus = null;
		if (back && !back.disposed && back.visible) back.focus();
		else State.keyboardFocus?.blur();
	}

	onKeyPress(key, press = true) {
		if (key === Key.F10 && press) return this.activateMenuBar();
		return super.onKeyPress(key, press);
	}

	/** Escape that no control used: close menus, else the front-most closable modal window. */
	onKeyEscape(down) {
		if (!down) return true;
		if (this.children.some(c => c.isMenu && !c.isMenuStrip && !c.hidden)) {
			this.closeMenus();
			return true;
		}
		for (let i = this.children.length - 1; i >= 0; i--) {
			const modal = this.children[i];
			if (modal.hidden || !modal.isModal) continue;
			const win = [...modal.children].reverse().find(c => c.closeButtonPressed && c.closable && !c.hidden);
			if (win) { win.closeButtonPressed(); return true; }
			break;
		}
		return false;
	}

	// ------------------------------------------------------------------------------------------
	// input (coordinates in canvas space; each returns true if the GUI used the event)

	inputMouseMoved(x, y, deltaX = 0, deltaY = 0) {
		if (this._hidden) return false;
		if (ToolTip.owner) this.redraw();
		if (Input.onMouseMoved(this, x, y)) return true;
		const hovered = State.hoveredControl;
		if (!hovered || hovered === this || hovered.canvas !== this) {
			if (DragAndDrop.currentPackage || DragAndDrop._lastPressed) DragAndDrop.onMouseMoved(null, x, y);
			return !!DragAndDrop.currentPackage;
		}
		if (!hovered.disabled) hovered.onMouseMoved(x, y, deltaX, deltaY);
		hovered.updateCursor();
		DragAndDrop.onMouseMoved(hovered, x, y);
		return true;
	}

	/**
	 * @param button 0 = left, 1 = right, 2 = middle
	 * @param pointerType "mouse", "touch" or "pen"; touch enables scroll gestures and long press
	 */
	inputMouseButton(button, down, pointerType = 'mouse') {
		if (this._hidden) return false;
		return Input.onMouseClicked(this, button, down, pointerType);
	}

	/**
	 * @param key one of `Key`
	 * @param repeat the system's key repeat for a key that is still down; only hosts that turned
	 *   Input.generateKeyRepeat off pass it
	 */
	inputKey(key, down, repeat = false) {
		if (this._hidden || key <= Key.Invalid || key >= Key.Count) return false;
		return Input.onKeyEvent(this, key, down, repeat);
	}

	/**
	 * @param char a single printable character. While Ctrl or Alt is held it fires the matching
	 *   accelerator; otherwise it is typed into the focused control, and where nothing takes it as
	 *   text it fires an accelerator registered for the bare key ("F", "Shift + F", "?").
	 * @param asText type the character even with modifiers held (AltGr, macOS Option characters)
	 */
	inputCharacter(char, asText = false) {
		if (this._hidden || !char || char < ' ') return false;
		// Alt held for a shortcut is not Alt tapped for the menu bar.
		Input._altTap = false;
		const modified = !asText && (Input.isControlDown || Input.isAltDown);
		if (modified) return Input.handleAccelerator(this, Input.acceleratorFor(char));
		const focus = State.keyboardFocus;
		if (focus && focus.canvas === this && focus.visible && !focus.disabled && focus.onChar(char)) return true;
		// Space reaches its shortcuts as a key (see inputKey), not as a character.
		if (asText || char === ' ') return false;
		// Shift is part of how a symbol is typed ("?"), but of the shortcut for a letter ("Shift + F").
		const letter = char.toLowerCase() !== char.toUpperCase();
		return Input.handleAccelerator(this, letter ? Input.acceleratorFor(char) : acceleratorKey(char));
	}

	/**
	 * Fires the keyboard shortcut `accelerator` ("Ctrl + S", "Alt+F", "F5", …).
	 * Hosts call this for key combinations that produce no character.
	 */
	inputAccelerator(accelerator) {
		if (this._hidden) return false;
		Input._altTap = false;
		return Input.handleAccelerator(this, acceleratorKey(accelerator));
	}

	/**
	 * @param delta vertical wheel movement, positive away from the user (120 per notch)
	 * @param deltaX horizontal wheel movement, positive towards the left (like `delta`, towards the start)
	 */
	inputMouseWheel(delta, deltaX = 0) {
		if (this._hidden) return false;
		Input._altTap = false;
		const hovered = State.hoveredControl;
		if (!hovered || hovered === this || hovered.canvas !== this) return false;
		// Over something disabled the wheel goes to what contains it, so the list a disabled
		// row sits in still scrolls.
		let target = hovered;
		while (target && target.disabled) target = target._actualParent;
		return target ? target.onMouseWheeled(delta, deltaX) : false;
	}

	/** True when the pointer is over a control (rather than empty canvas) or a control has captured it. */
	get wantsPointer() {
		const hovered = State.hoveredControl;
		return !!State.mouseFocus || !!DragAndDrop.currentPackage || !!(hovered && hovered !== this && hovered.canvas === this);
	}

	/** True when a control on this canvas has the keyboard. */
	get wantsKeyboard() { return State.keyboardFocus?.canvas === this; }

	/** The host is closing. */
	inputQuit() { return true; }
}
