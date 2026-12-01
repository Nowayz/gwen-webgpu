import { Colors } from '../core/types.js';
import { Event } from '../core/Event.js';
import { Base } from './Base.js';

/** Displays an image (Gwen::Controls::ImagePanel). Images load asynchronously. */
export class ImagePanel extends Base {
	constructor(parent, name) {
		super(parent, name);
		this._texture = null;
		/** @type {import('../render/Renderer.js').Renderer|null} */
		this._renderer = null;
		this._autoSize = false;
		this._uv = [0, 0, 1, 1];
		this.drawColor = Colors.White;
		/** Stretch the image over the control (true) or draw it at natural size (false). */
		this.stretch = true;
		this.mouseInputEnabled = false;
		/** Fires when the image finished loading (or failed). */
		this.onImageLoaded = new Event();
	}

	setUV(u1, v1, u2, v2) { this._uv = [u1, v1, u2, v2]; this.redraw(); }

	get image() { return this._texture?.name ?? ''; }
	set image(source) { this.setImage(source); }

	/** @param source URL, or any image object the renderer accepts */
	setImage(source) {
		const renderer = (this._renderer ??= this.skin.renderer);
		if (this._texture) {
			this._texture.onLoad.removeOwner(this);
			renderer.freeTexture(this._texture);
		}
		this._texture = source ? renderer.loadTexture(source) : null;
		const t = this._texture;
		if (!t) return this.redraw();
		if (t.loaded || t.failed) this.#loaded(); else t.onLoad.add(this.#loaded, this);
	}

	#loaded() {
		if (this._autoSize) this.sizeToContents();
		this.invalidateParent();
		this.redraw();
		this.onImageLoaded.call(this);
	}

	get imageName() { return this.image; }
	get textureWidth() { return this._texture?.width ?? 0; }
	get textureHeight() { return this._texture?.height ?? 0; }
	get failedToLoad() { return !!this._texture?.failed; }

	/** Sizes the control to the image, now and again once the image has loaded. */
	sizeToContents() {
		this._autoSize = true;
		if (this._texture?.loaded) this.setSize(this._texture.width, this._texture.height);
	}

	render(skin) {
		const t = this._texture;
		if (!t) return;
		const r = skin.renderer;
		r.setDrawColor(this.drawColor);
		if (this.stretch) r.drawTexturedRect(t, 0, 0, this._w, this._h, ...this._uv);
		else r.drawTexturedRect(t, 0, 0, t.width, t.height, ...this._uv);
	}

	onDispose() {
		if (this._texture) this._renderer.freeTexture(this._texture);
		this._texture = null;
	}
}
