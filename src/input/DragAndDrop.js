import { CursorType, Point } from '../core/types.js';
import { Platform, State } from '../core/State.js';

/** What a dragged control carries (Gwen::DragAndDrop::Package). */
export class DragPackage {
	name = '';
	userData = null;
	draggable = false;
	/** Control drawn under the cursor while dragging. */
	drawControl = null;
	holdOffset = new Point();
}

const DRAG_THRESHOLD = 5;

/** Drag and drop state machine. One drag can be in flight at a time. */
export const DragAndDrop = {
	currentPackage: null,
	/** Control that would receive a drop right now. */
	hoveredControl: null,
	sourceControl: null,

	_lastPressed: null,
	_pressX: 0,
	_pressY: 0,
	_mouseX: 0,
	_mouseY: 0,

	controlDeleted(control) {
		if (this.sourceControl === control) {
			this.sourceControl = null;
			this.currentPackage = null;
			this.hoveredControl = null;
			this._lastPressed = null;
		}
		if (this._lastPressed === control) this._lastPressed = null;
		if (this.hoveredControl === control) this.hoveredControl = null;
	},

	/** Starts a drag programmatically. */
	start(control, pkg) {
		if (this.currentPackage) return false;
		this.currentPackage = pkg;
		this.sourceControl = control;
		return true;
	},

	/** @returns true if the button event was consumed by a drop */
	onMouseButton(hovered, x, y, down) {
		if (!down) {
			this._lastPressed = null;
			if (!this.currentPackage) return false;
			this._drop(x, y);
			return true;
		}
		if (!hovered?.dragDraggable) return false;
		this._pressX = x;
		this._pressY = y;
		this._lastPressed = hovered;
		return false;
	},

	/** Aborts an in-flight or pending drag without completing a drop (e.g. blur, pointercancel, touch pan). */
	cancel() {
		this._lastPressed = null;
		const pkg = this.currentPackage, source = this.sourceControl, target = this.hoveredControl;
		this.currentPackage = null;
		this.sourceControl = null;
		this.hoveredControl = null;
		if (target && pkg) target.dropHoverLeave(pkg);
		if (source && pkg) {
			source.dragEnd(false, this._mouseX, this._mouseY);
			source.redraw();
		}
	},

	_drop(x, y) {
		const pkg = this.currentPackage, source = this.sourceControl, target = this.hoveredControl;
		let success = false;
		if (target) {
			target.dropHoverLeave(pkg);
			success = target.dropHandle(pkg, x, y);
		}
		source?.dragEnd(success, x, y);
		source?.redraw();
		this.currentPackage = null;
		this.sourceControl = null;
		this.hoveredControl = null;
	},

	_shouldStartDragging(x, y) {
		const pressed = this._lastPressed;
		if (!pressed) return false;
		if (Math.abs(x - this._pressX) + Math.abs(y - this._pressY) < DRAG_THRESHOLD) return false;
		this._lastPressed = null;
		const pkg = pressed.dragGetPackage(this._pressX, this._pressY);
		if (!pkg || !pressed.dragShouldStart()) return false;
		this.currentPackage = pkg;
		this.sourceControl = pressed;
		const captor = State.mouseFocus;
		if (captor) {
			State.mouseFocus = null;
			captor.onCaptureLost();
			captor.redraw();
		}
		pkg.drawControl = null;
		// A control may redirect the drag to another source (see TabTitleBar).
		this.sourceControl.dragStart(pkg, this._pressX, this._pressY);
		return true;
	},

	_updateHovered(control, x, y) {
		if (this.hoveredControl === control) return;
		const pkg = this.currentPackage;
		this.hoveredControl?.dropHoverLeave(pkg);
		// Walk up to the nearest ancestor willing to take the package.
		let target = control === this.sourceControl ? null : control;
		while (target && !target.dropCanAccept(pkg)) target = target.parent;
		this.hoveredControl = target;
		if (target) target.dropHoverEnter(pkg, x, y);
		else Platform.setCursor(CursorType.No);
	},

	onMouseMoved(hovered, x, y) {
		this._mouseX = x;
		this._mouseY = y;
		if (!this.currentPackage) {
			if (!this._shouldStartDragging(x, y)) return;
			// Capture just cleared and the source may have hidden itself: hit-test again so the
			// first drag frame targets what is under the pointer rather than the stale source.
			const canvas = this.sourceControl?.canvas;
			if (canvas) {
				hovered = canvas.getControlAt(x, y);
				if (hovered === canvas) hovered = null;
			}
		}
		// The dragged control follows the pointer (it may be hidden where it came from, and is
		// drawn by the canvas, not by its parent).
		this.currentPackage.drawControl?.redraw();
		this.sourceControl?.canvas?.redraw();
		this._updateHovered(hovered, x, y);
		if (!this.hoveredControl) return;
		this.hoveredControl.dropHover(this.currentPackage, x, y);
		Platform.setCursor(CursorType.Normal);
		hovered?.redraw();
	},

	/** Draws the dragged control under the cursor. */
	renderOverlay(canvas, skin) {
		const pkg = this.currentPackage, draw = pkg?.drawControl;
		if (!draw || draw.canvas !== canvas) return;
		const r = skin.renderer, ox = r.offsetX, oy = r.offsetY;
		r.addRenderOffset(this._mouseX - draw.x - pkg.holdOffset.x, this._mouseY - draw.y - pkg.holdOffset.y);
		draw.doRender(skin);
		r.setRenderOffset(ox, oy);
	},
};
