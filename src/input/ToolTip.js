import { Rect } from '../core/types.js';
import { Platform } from '../core/State.js';
import { Input } from './Input.js';

/**
 * Tracks which control's tooltip is pending or showing and draws it next to
 * the cursor. A tooltip appears after the pointer rested on its control for
 * `delay` seconds and fades in over `fade` seconds.
 */
export const ToolTip = {
	/** The control whose tooltip is pending or showing (not the tooltip itself). */
	owner: null,
	delay: 0.5,
	fade: 0.12,
	_since: 0,

	/** True once the tooltip is visible. */
	get active() { return this.owner !== null && Platform.now() - this._since >= this.delay; },
	/** True while waiting for the delay to pass or while fading in: the canvas keeps redrawing. */
	get animating() {
		if (!this.owner) return false;
		const t = Platform.now() - this._since;
		return t < this.delay + this.fade;
	},

	enable(control) {
		if (!control.toolTip || this.owner === control) return;
		this.owner = control;
		this._since = Platform.now();
	},
	disable(control) { if (this.owner === control) this.owner = null; },
	controlDeleted(control) { this.disable(control); },

	/**
	 * Called as the pointer moves: finds the tooltip for what is under it. That is the
	 * nearest control with a tooltip, from the hovered control upwards; failing that, from
	 * whatever is drawn under the pointer inside the hovered control, so that controls
	 * which let the mouse through (labels, images) can have tooltips too.
	 */
	track(canvas, hovered, x, y) {
		let owner = null;
		for (let c = hovered; c && !owner; c = c.parent) if (c.toolTip) owner = c;
		if (!owner && hovered) {
			for (let c = canvas.getControlAt(x, y, false); c && c !== hovered && !owner; c = c.parent) if (c.toolTip) owner = c;
			if (owner && !hovered.contains(owner)) owner = null;
		}
		if (owner === this.owner) return;
		if (this.owner?.canvas === canvas) this.owner = null;
		if (owner) this.enable(owner);
	},

	render(skin, canvas) {
		const owner = this.owner, tip = owner?.toolTip;
		if (!tip || owner.canvas !== canvas) return;
		const shown = Platform.now() - this._since - this.delay;
		if (shown < 0) return;
		const r = skin.renderer, ox = r.offsetX, oy = r.offsetY;
		const mouse = Input.mousePosition;
		// Above the pointer; below it where there is no room above, rather than on top of it.
		const above = mouse.y - tip.height - 10;
		const at = new Rect(mouse.x - tip.width * 0.5, above >= 0 ? above : mouse.y + 22, tip.width, tip.height)
			.clampInside(new Rect(0, 0, canvas.width, canvas.height));
		// Tooltips are not clipped by the control they belong to.
		r.pushClip();
		r.pushOpacity(Math.min(1, shown / this.fade));
		r.setClipRegion(0, 0, canvas.width, canvas.height);
		r.setRenderOffset(ox + Math.trunc(at.x), oy + Math.trunc(at.y));
		skin.drawToolTip(tip);
		// doRender() adds the tip's own position again; cancel it so both land on the same spot.
		r.addRenderOffset(-tip.x, -tip.y);
		tip.doRender(skin);
		r.popOpacity();
		r.popClip();
		r.setRenderOffset(ox, oy);
	},
};
