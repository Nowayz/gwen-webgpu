import { Colors, CursorType, Pos, clamp } from '../core/types.js';
import { Event } from '../core/Event.js';
import { State } from '../core/State.js';
import { Input } from '../input/Input.js';
import { Base } from './Base.js';
import { Button } from './Button.js';
import { ComboBox } from './ComboBox.js';
import { Label } from './Label.js';
import { SpinBox } from './Inputs.js';

const CHANNELS = { rgba: 'RGBA', rgb: 'RGB', r: 'R', g: 'G', b: 'B', a: 'A', luminance: 'Luma' };

/** Size of mip level `mip` of a texture. */
const mipSize = (t, mip) => [Math.max(1, t.width >> mip), Math.max(1, t.height >> mip)];

class TextureArea extends Base {
	constructor(view) {
		super(view);
		this._view = view;
		this.mouseInputEnabled = true;
		this.cursor = CursorType.SizeAll;
		this._drag = null;
	}

	/** Where the image sits: [x, y, w, h] in this control's space. */
	get imageRect() {
		const v = this._view, t = v.texture;
		if (!t) return [0, 0, 0, 0];
		const [tw, th] = mipSize(t, v.options.mip ?? 0);
		const fit = Math.min(this._w / tw, this._h / th);
		const scale = v.zoom === null ? fit : v.zoom;
		const w = tw * scale, h = th * scale;
		return [(this._w - w) / 2 + v.panX, (this._h - h) / 2 + v.panY, w, h];
	}

	render(skin) {
		const r = skin.renderer, v = this._view, k = skin.colors;
		r.setDrawColor(k.graph.background);
		r.drawFilledRect(0, 0, this._w, this._h);
		const t = v.texture;
		if (!t) {
			const text = 'No texture';
			const size = r.measureText(skin.defaultFont, text);
			r.setDrawColor(k.textDim);
			r.renderText(skin.defaultFont, (this._w - size.x) / 2, (this._h - size.y) / 2, text);
			return;
		}
		const [x, y, w, h] = this.imageRect;
		if (typeof t.createView === 'function') {
			r.setDrawColor(Colors.White);
			r.drawTextureView(t, x, y, w, h, 0, 0, 1, 1, v.options);
		} else {
			// A GWEN Texture (an image loaded through the renderer).
			if (v.options.checker) {
				r.pushClip();
				r.clipTo(x, y, w, h);
				skin.drawChecker(x, y, w, h, 8);
				r.popClip();
			}
			r.setDrawColor(Colors.White);
			r.drawTexturedRect(t, x, y, w, h);
		}
		r.setDrawColor(k.border);
		r.drawLinedRect(Math.round(x) - 1, Math.round(y) - 1, Math.round(w) + 2, Math.round(h) + 2);
	}

	get capturesTouchDrag() { return !!this._drag; }

	onMouseClickLeft(x, y, down) {
		if (down) {
			this._drag = { x, y, px: this._view.panX, py: this._view.panY };
			State.mouseFocus = this;
		} else {
			this._drag = null;
			State.mouseFocus = null;
		}
	}

	onMouseMoved(x, y) {
		const v = this._view;
		if (this._drag) {
			v.panX = this._drag.px + (x - this._drag.x);
			v.panY = this._drag.py + (y - this._drag.y);
			this.redraw();
		}
		v._hoverAt(this.canvasPosToLocal(x, y));
	}

	onCaptureLost() { this._drag = null; }

	onMouseDoubleClickLeft() {
		const v = this._view;
		if (v.zoom === null) v.setZoom(1); else v.fit();
	}

	onMouseWheeled(delta) {
		const v = this._view;
		if (!v.texture) return false;
		const [x, y, w] = this.imageRect, [tw] = mipSize(v.texture, v.options.mip ?? 0);
		const current = w / tw, next = clamp(current * 1.18 ** (delta / 120), 1 / 64, 256);
		// Zoom about the cursor.
		const p = this.canvasPosToLocal(...v._pointer());
		const ix = (p.x - x) / current, iy = (p.y - y) / current;
		v.zoom = next;
		const [nx, ny] = this.imageRect;
		v.panX += p.x - (nx + ix * next);
		v.panY += p.y - (ny + iy * next);
		v._zoomChanged();
		this.redraw();
		return true;
	}
}

/**
 * Shows a GPU texture of the application — a render target, G-buffer, depth
 * or shadow map, a probe atlas — inside the GUI: any float, integer or depth
 * format, one channel or all, with exposure, a value range, mip level and
 * array layer or depth slice. Zoom with the wheel (about the cursor), pan by
 * dragging, double-click for 1:1 or fit.
 *
 * The texture must come from the renderer's GPUDevice and have
 * TEXTURE_BINDING usage. GWEN Textures (images) work too.
 */
export class TextureView extends Base {
	constructor(parent, name) {
		super(parent, name);
		/** @type {GPUTexture|import('../render/Renderer.js').Texture|null} */
		/** @type {any} GPUTexture or GWEN Texture */
		this._texture = null;
		/** @type {import('../render/Renderer.js').TextureViewOptions} */
		this.options = { channels: 'rgba', exposure: 0, mip: 0, layer: 0, checker: true, srgb: false, flipY: false };
		/** Image pixels per texel; null fits the image to the view. */
		this.zoom = null;
		this.panX = 0;
		this.panY = 0;
		this.onOptionsChanged = new Event();
		this._hover = null;

		this._toolbar = new Base(this);
		this._toolbar.dock = Pos.Top;
		this._toolbar.height = 24;
		this._toolbar.padding = [0, 0, 0, 3];
		this._bottom = new Base(this);
		this._bottom.dock = Pos.Bottom;
		this._bottom.height = 24;
		this._bottom.padding = [0, 3, 0, 0];
		this._area = new TextureArea(this);
		this._area.dock = Pos.Fill;
		this._status = new Label(this._bottom);
		this._status.dock = Pos.Fill;
		this._status.alignment = Pos.Left | Pos.CenterV;
		this._status.makeColorBright();
		this.#buildToolbar();
		this.setSize(320, 260);
	}

	get texture() { return this._texture; }
	set texture(t) {
		if (this._texture === t) return;
		this._texture = t;
		const levels = t?.mipLevelCount ?? 1, layers = t?.dimension === '3d' ? t.depthOrArrayLayers : t?.depthOrArrayLayers ?? 1;
		this._mip.max = levels - 1;
		this._layer.max = Math.max(0, layers - 1);
		this._mip.setValue(Math.min(this.options.mip ?? 0, levels - 1), false);
		this._layer.setValue(Math.min(this.options.layer ?? 0, layers - 1), false);
		this.#updateStatus();
		this.redrawImage();
	}

	get showToolbar() { return !this._toolbar.hidden; }
	set showToolbar(b) { this._toolbar.hidden = !b; }

	/** Call when the texture's contents changed (e.g. every frame for a render target). */
	redrawImage() { this._area.redraw(); }

	/** Changes display options: `{ channels, exposure, mip, layer, rangeMin, rangeMax, srgb, checker, flipY }`. */
	setOptions(options) {
		Object.assign(this.options, options);
		this.#syncToolbar();
		this.#updateStatus();
		this._area.redraw();
		this.onOptionsChanged.call(this, { options: this.options });
	}

	fit() {
		this.zoom = null;
		this.panX = this.panY = 0;
		this._zoomChanged();
		this._area.redraw();
	}

	setZoom(z) {
		this.zoom = z;
		this.panX = this.panY = 0;
		this._zoomChanged();
		this._area.redraw();
	}

	_zoomChanged() { this.#updateStatus(); }
	_pointer() { return [Input.mousePosition.x, Input.mousePosition.y]; }

	_hoverAt(p) {
		const t = this._texture;
		if (!t) return;
		const [x, y, w, h] = this._area.imageRect, [tw, th] = mipSize(t, this.options.mip ?? 0);
		const u = (p.x - x) / w, v = (p.y - y) / h;
		const texel = u >= 0 && u < 1 && v >= 0 && v < 1 ? [Math.floor(u * tw), Math.floor((this.options.flipY ? 1 - v : v) * th)] : null;
		if (String(texel) !== String(this._hover)) {
			this._hover = texel;
			this.#updateStatus();
		}
	}

	#buildToolbar() {
		const bar = this._toolbar;
		const add = (control, width) => {
			control.dock = Pos.Left;
			control.margin = [0, 0, 4, 0];
			if (width) control.width = width;
			return control;
		};
		const channels = (this._channels = add(new ComboBox(bar), 64));
		for (const [key, label] of Object.entries(CHANNELS)) channels.addItem(label, key);
		channels.onSelection.add(() => this.setOptions({ channels: channels.value }));

		const spin = (label, width, props, apply) => {
			const l = add(new Label(bar));
			l.text = label;
			l.sizeToContents();
			l.alignment = Pos.Left | Pos.CenterV;
			l.makeColorBright();
			const s = add(new SpinBox(bar), width);
			Object.assign(s, props);
			s.onChange.add((_s, { value }) => apply(value));
			return s;
		};
		this._exposure = spin('EV', 48, { step: 0.1, min: -20, max: 20 }, v => this.setOptions({ exposure: v }));
		this._mip = spin('Mip', 34, { step: 1, min: 0, max: 0 }, v => this.setOptions({ mip: v }));
		this._layer = spin('Layer', 34, { step: 1, min: 0, max: 0 }, v => this.setOptions({ layer: v }));
		this._min = spin('Range', 46, { step: 0.01 }, v => this.setOptions({ rangeMin: v }));
		this._max = add(new SpinBox(bar), 46);
		this._max.step = 0.01;
		this._max.setValue(1, false);
		this._max.onChange.add((_s, { value }) => this.setOptions({ rangeMax: value }));

		const tools = this._bottom;
		const toggle = (text, key) => {
			const b = new Button(tools);
			b.text = text;
			b.isToggle = true;
			b.dock = Pos.Right;
			b.margin = [4, 0, 0, 0];
			b.sizeToContents();
			b.width += 10;
			b.onToggle.add(() => this.setOptions({ [key]: b.toggleState }));
			return b;
		};
		const fitButton = new Button(tools);
		fitButton.text = 'Fit';
		fitButton.dock = Pos.Right;
		fitButton.margin = [4, 0, 0, 0];
		fitButton.width = 34;
		fitButton.onPress.add(() => this.fit());
		this._flip = toggle('Flip Y', 'flipY');
		this._checker = toggle('Checker', 'checker');
		this._srgb = toggle('sRGB', 'srgb');
		this.#syncToolbar();
	}

	#syncToolbar() {
		const o = this.options;
		this._channels?.selectItemByName(o.channels ?? 'rgba', false);
		this._exposure?.setValue(o.exposure ?? 0, false);
		this._mip?.setValue(o.mip ?? 0, false);
		this._layer?.setValue(o.layer ?? 0, false);
		this._min?.setValue(o.rangeMin ?? 0, false);
		if (o.rangeMax !== undefined) this._max?.setValue(o.rangeMax, false);
		if (this._srgb) this._srgb.toggleState = !!o.srgb;
		if (this._checker) this._checker.toggleState = !!o.checker;
		if (this._flip) this._flip.toggleState = !!o.flipY;
	}

	#updateStatus() {
		const t = this._texture;
		if (!t) return this._status.setText('');
		const mip = this.options.mip ?? 0, [w, h] = mipSize(t, mip);
		const parts = [t.format ?? 'image', `${t.width}×${t.height}${t.depthOrArrayLayers > 1 ? `×${t.depthOrArrayLayers}` : ''}`];
		if (mip) parts.push(`mip ${mip}: ${w}×${h}`);
		const [, , iw] = this._area.imageRect;
		if (iw) parts.push(`${Math.round((iw / w) * 100)}%`);
		if (this._hover) parts.push(`texel ${this._hover[0]}, ${this._hover[1]}`);
		this._status.setText(`  ${parts.join('  ·  ')}`);
	}
}
