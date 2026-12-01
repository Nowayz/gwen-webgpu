import { Color, Colors, Pos, clamp } from '../core/types.js';
import { Event } from '../core/Event.js';
import { State } from '../core/State.js';
import { Base } from './Base.js';
import { Popup } from './Popup.js';
import { TextBox } from './TextBox.js';

const HUE_STOPS = [0, 60, 120, 180, 240, 300, 360].map(h => Color.fromHSV(h, 1, 1));
const STRIP = 14;
const GAP = 8;
/** Room around the square and strips, so their cursors show whole at the ends. */
const INSET = 6;

/**
 * A compact colour editor with alpha: a saturation/value square, hue and
 * alpha strips, before/after swatches and a hex field (#rrggbb or
 * #rrggbbaa). It keeps hue and saturation while the colour passes through
 * grey or black, so dragging never makes the hue jump.
 */
export class ColorEditor extends Base {
	constructor(parent, name) {
		super(parent, name);
		this._hue = 0;
		this._sat = 1;
		this._val = 1;
		this._alpha = 1;
		this._before = Colors.White;
		/** Show the alpha strip and accept alpha in the hex field. */
		this._alphaEnabled = true;
		this._drag = null;
		this.onChange = new Event();
		this.onFinishChange = new Event();
		this.mouseInputEnabled = true;

		const hex = (this._hex = new TextBox(this));
		hex.onReturnPressed.add(() => this.#typed(true));
		hex.onLostKeyboardFocus = () => this.#typed(true);
		this.setSize(216, 202);
		this.setColor(new Color(255, 128, 0), true);
	}

	get alpha() { return this._alphaEnabled; }
	set alpha(b) {
		this._alphaEnabled = !!b;
		if (!b) this._alpha = 1;
		this.invalidate();
		this.#sync();
	}

	get color() { return Color.fromHSV(this._hue, this._sat, this._val, Math.round(this._alpha * 255)); }
	set color(c) { this.setColor(c); }

	/** @param reset also make it the "before" colour */
	setColor(color, reset = false) {
		color = Color.from(color);
		const hsv = color.toHSV();
		if (hsv.v > 0 && hsv.s > 0) this._hue = hsv.h;
		if (hsv.v > 0) this._sat = hsv.s;
		this._val = hsv.v;
		this._alpha = this._alphaEnabled ? color.a / 255 : 1;
		if (reset) this._before = color;
		this.#sync();
	}

	#sync() {
		if (!this._hex.hasFocus) this._hex.setText(this.color.toHex(this._alphaEnabled && this._alpha < 1), false);
		this.redraw();
	}

	#typed(finish) {
		const text = this._hex.text.trim();
		const c = Color.from(text.startsWith('#') ? text : `#${text}`, null);
		if (c) {
			this.setColor(c);
			this.onChange.call(this, { color: this.color });
			if (finish) this.onFinishChange.call(this, { color: this.color });
		}
		this.#sync();
	}

	// --- geometry ------------------------------------------------------------------------------

	get #square() {
		const strips = this._alphaEnabled ? 2 : 1;
		const s = Math.max(40, Math.min(this._w - INSET * 2 - strips * (STRIP + GAP), this._h - INSET * 2 - 30));
		return { x: INSET, y: INSET, w: s, h: s };
	}
	get #hueStrip() { const q = this.#square; return { x: q.x + q.w + GAP, y: q.y, w: STRIP, h: q.h }; }
	get #alphaStrip() { const q = this.#square; return { x: q.x + q.w + GAP * 2 + STRIP, y: q.y, w: STRIP, h: q.h }; }

	layout(skin) {
		super.layout(skin);
		const q = this.#square;
		this._hex.setBounds(q.x + 52, q.y + q.h + 8, Math.max(60, this._w - q.x - 52 - INSET), 22);
	}

	render(skin) {
		const r = skin.renderer, k = skin.colors, q = this.#square;
		// Saturation/value: one bilinear quad is exact (see ColorLerpBox).
		r.drawGradientRect(q.x, q.y, q.w, q.h, Colors.White, Color.fromHSV(this._hue, 1, 1), Colors.Black, Colors.Black);
		r.setDrawColor(k.border);
		r.drawLinedRect(q.x, q.y, q.w, q.h);
		const cx = q.x + this._sat * q.w, cy = q.y + (1 - this._val) * q.h;
		r.drawCircle(cx, cy, 5, null, Colors.Black, 1);
		r.drawCircle(cx, cy, 4, null, Colors.White, 1.5);

		const hs = this.#hueStrip, seg = hs.h / 6;
		for (let i = 0; i < 6; i++) r.drawGradientRect(hs.x, hs.y + i * seg, hs.w, seg, HUE_STOPS[i], HUE_STOPS[i], HUE_STOPS[i + 1], HUE_STOPS[i + 1]);
		this.#marker(r, hs, this._hue / 360);

		const opaque = Color.fromHSV(this._hue, this._sat, this._val);
		if (this._alphaEnabled) {
			const as = this.#alphaStrip;
			r.pushClip();
			r.clipTo(as.x, as.y, as.w, as.h);
			skin.drawChecker(as.x, as.y, as.w, as.h, 5);
			r.popClip();
			r.drawGradientRect(as.x, as.y, as.w, as.h, opaque, opaque, opaque.withAlpha(0), opaque.withAlpha(0));
			this.#marker(r, as, 1 - this._alpha);
		}

		// Before (left) and after (right) swatches.
		const x = q.x, y = q.y + q.h + 8, sw = 22;
		r.pushClip();
		r.clipTo(x, y, sw * 2, 22);
		skin.drawChecker(x, y, sw * 2, 22, 5);
		r.popClip();
		r.setDrawColor(this._before);
		r.drawFilledRect(x, y, sw, 22);
		r.setDrawColor(this.color);
		r.drawFilledRect(x + sw, y, sw, 22);
		r.setDrawColor(k.border);
		r.drawLinedRect(x, y, sw * 2, 22);
	}

	#marker(r, strip, f) {
		const y = strip.y + f * strip.h;
		r.drawRoundedRect(strip.x - 2, y - 3, strip.w + 4, 6, 2, null, Colors.Black, 1);
		r.drawRoundedRect(strip.x - 1, y - 2, strip.w + 2, 4, 1.5, null, Colors.White, 1);
	}

	// --- input -----------------------------------------------------------------------------------

	get capturesTouchDrag() { return !!this._drag; }

	onMouseClickLeft(x, y, down) {
		if (down) {
			const p = this.canvasPosToLocal(x, y), inside = (b, m = 3) => p.x >= b.x - m && p.x <= b.x + b.w + m && p.y >= b.y - m && p.y <= b.y + b.h + m;
			this._drag = inside(this.#square, INSET) ? 'sv' : inside(this.#hueStrip) ? 'hue' : this._alphaEnabled && inside(this.#alphaStrip) ? 'alpha' : null;
			if (!this._drag) return;
			State.mouseFocus = this;
			this.onMouseMoved(x, y);
		} else if (this._drag) {
			this._drag = null;
			State.mouseFocus = null;
			this.onFinishChange.call(this, { color: this.color });
		}
	}

	onMouseMoved(x, y) {
		if (!this._drag) return;
		const p = this.canvasPosToLocal(x, y), q = this.#square;
		if (this._drag === 'sv') {
			this._sat = clamp((p.x - q.x) / q.w, 0, 1);
			this._val = clamp(1 - (p.y - q.y) / q.h, 0, 1);
		} else if (this._drag === 'hue') {
			this._hue = clamp((p.y - q.y) / q.h, 0, 1) * 360;
		} else {
			this._alpha = clamp(1 - (p.y - q.y) / q.h, 0, 1);
		}
		this.#sync();
		this.onChange.call(this, { color: this.color });
	}

	onCaptureLost() { this._drag = null; }
}

/**
 * Opens a ColorEditor in a popup next to `anchor`.
 * @param {Base} anchor the control to open next to
 * @param {Color|string} color
 * @param {{ alpha?: boolean, onChange?: (c: Color) => void, onFinishChange?: (c: Color) => void }} [options]
 * @returns {ColorEditor}
 */
export function openColorPopup(anchor, color, { alpha = true, onChange = null, onFinishChange = null } = {}) {
	const canvas = anchor.canvas;
	canvas.closeMenus();
	const popup = new Popup(canvas);
	// The editor keeps its own margin round the square, so the popup adds none.
	popup.set({ padding: [0, 0, 0, 0] });
	const editor = new ColorEditor(popup);
	editor.dock = Pos.Fill;
	editor.alpha = alpha;
	editor.setColor(color, true);
	popup.setSize(editor.width, editor.height);
	if (onChange) editor.onChange.add((_e, { color: c }) => onChange(c));
	if (onFinishChange) editor.onFinishChange.add((_e, { color: c }) => onFinishChange(c));
	popup.onClose.add(() => popup.delayedDelete());
	popup.open(anchor);
	return editor;
}
