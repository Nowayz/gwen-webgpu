import { Color, Colors, Point } from '../core/types.js';
import { Event } from '../core/Event.js';

/** An image the renderer can draw. Loading is asynchronous; `onLoad` fires either way. */
export class Texture {
	constructor(name = '') {
		this.name = name;
		this.width = 0;
		this.height = 0;
		this.loaded = false;
		this.failed = false;
		/** Fires once, when loading succeeded or failed. */
		this.onLoad = new Event();
		/** Resolves with this texture once loading has settled. */
		this.ready = Promise.resolve(this);
		/** RGBA pixels, only kept when the texture was loaded as `readable`. */
		this.pixels = null;
		/** Renderer-private. */
		this.data = null;
		/** Why loading failed, when it did. @type {Error|null} */
		this.error = null;
		this.refs = 1;
	}
}

/**
 * How a GPU texture is shown by drawTextureView(). All fields are optional.
 * @typedef {object} TextureViewOptions
 * @property {number} [mip] mip level to show
 * @property {number} [layer] array layer (or cube face) to show
 * @property {'rgba'|'rgb'|'r'|'g'|'b'|'a'|'luminance'} [channels]
 * @property {number} [exposure] stops; colours are multiplied by 2^exposure
 * @property {number} [rangeMin] values mapped to black (depth and integer textures)
 * @property {number} [rangeMax] values mapped to white
 * @property {boolean} [srgb] encode linear values to sRGB for display
 * @property {boolean} [flipY]
 * @property {boolean} [checker] draw a checkerboard under transparent texels
 */

/**
 * Renderer interface plus everything that can be expressed in terms of it:
 * the render offset, the clip stack, opacity and the derived primitives.
 *
 * Coordinates are logical (unscaled) control space. Rectangles are passed as
 * numbers so that drawing does not allocate.
 *
 * The base class is a complete "null" renderer: it draws nothing and measures
 * text with a fixed-pitch estimate, which is what headless tests run against.
 */
export class Renderer {
	/** GUI scale, set by the canvas each frame. */
	scale = 1;
	/** Device pixels per logical pixel, set by the host. */
	pixelRatio = 1;

	offsetX = 0;
	offsetY = 0;

	clipX = 0;
	clipY = 0;
	clipW = 0;
	clipH = 0;
	#clipStack = [];

	color = Colors.White;

	/** Product of the opacity stack; multiplies the alpha of everything drawn. */
	opacity = 1;
	#opacityStack = [];

	/**
	 * Optional texture-space rectangle [u0, v0, u1, v1] that textured draws may not
	 * sample outside of. Skins set it around nine-slice sprites so that filtering at
	 * fractional scales cannot pick up neighbouring sprites on the sheet.
	 */
	uvClamp = null;

	/** Set by renderers that implement cacheValid / beginCache / endCache / drawCache / releaseCache. */
	cacheToTexture = null;

	begin() {}
	end() {}

	setDrawColor(color) { this.color = color; }

	pushOpacity(alpha) {
		this.#opacityStack.push(this.opacity);
		this.opacity *= alpha;
	}
	popOpacity() { this.opacity = this.#opacityStack.pop() ?? 1; }

	// --- primitives a concrete renderer implements -----------------------------------------

	drawFilledRect(_x, _y, _w, _h) {}
	/** Bilinear gradient between four corner colours (top-left, top-right, bottom-left, bottom-right). */
	drawGradientRect(x, y, w, h, _c00, _c10, _c01, _c11) { this.drawFilledRect(x, y, w, h); }
	drawTexturedRect(_texture, _x, _y, _w, _h, _u1 = 0, _v1 = 0, _u2 = 1, _v2 = 1) {}
	renderText(_font, _x, _y, _text) {}

	/**
	 * Anti-aliased rounded rectangle.
	 * @param {number} radius corner radius (clamped to half the shorter side)
	 * @param {Color|null} fill fill colour, or null for an outline only
	 * @param {Color|null} [border] outline colour
	 * @param {number} [borderWidth] outline width, drawn inside the rectangle
	 * @param {Color|null} [fillBottom] when given, the fill is a vertical gradient from `fill` to this
	 */
	drawRoundedRect(x, y, w, h, radius, fill, border = null, borderWidth = 0, fillBottom = null) {
		if (fill) {
			this.setDrawColor(fill);
			this.drawFilledRect(x, y, w, h);
		}
	}

	/** Soft drop shadow of a rounded rectangle; `blur` is the shadow's spread in pixels. */
	drawShadow(_x, _y, _w, _h, _radius, _blur, _color) {}

	/** Anti-aliased line with round caps. */
	drawLine(_x0, _y0, _x1, _y1, _width, _color) {}

	// --- derived primitives ----------------------------------------------------------------

	drawCircle(cx, cy, radius, fill, border = null, borderWidth = 0) {
		this.drawRoundedRect(cx - radius, cy - radius, radius * 2, radius * 2, radius, fill, border, borderWidth);
	}

	/** Connected line segments through `points` = [x0, y0, x1, y1, …]. */
	drawPolyline(points, width, color) {
		for (let i = 2; i < points.length; i += 2) this.drawLine(points[i - 2], points[i - 1], points[i], points[i + 1], width, color);
	}

	/**
	 * Anti-aliased closed polygon through `points` = [x0, y0, x1, y1, …].
	 * @param {number[]} points interleaved vertex coordinates (at least 3 vertices / 6 numbers)
	 * @param {Color|null} fill fill colour, or null for an outline only
	 * @param {Color|null} [border] outline colour
	 * @param {number} [borderWidth] outline width
	 * @param {Color|null} [fillBottom] when given, the fill is a vertical gradient from `fill` to this
	 */
	drawPolygon(points, fill, border = null, borderWidth = 0, fillBottom = null) {
		void fillBottom;
		if (!points || points.length < 6) return;
		let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
		for (let i = 0; i < points.length; i += 2) {
			const x = points[i], y = points[i + 1];
			if (x < minX) minX = x;
			if (y < minY) minY = y;
			if (x > maxX) maxX = x;
			if (y > maxY) maxY = y;
		}
		if (fill) {
			this.setDrawColor(fill);
			this.drawFilledRect(minX, minY, maxX - minX, maxY - minY);
		}
		if (border && borderWidth > 0) {
			for (let i = 0; i < points.length; i += 2) {
				const j = (i + 2) % points.length;
				this.drawLine(points[i], points[i + 1], points[j], points[j + 1], borderWidth, border);
			}
		}
	}

	/** Circular arc from angle `a0` to `a1` (radians, 0 = right, clockwise in screen space). */
	drawArc(cx, cy, radius, a0, a1, width, color) {
		const steps = Math.max(2, Math.ceil((Math.abs(a1 - a0) * radius) / 4));
		const pts = new Array((steps + 1) * 2);
		for (let i = 0; i <= steps; i++) {
			const a = a0 + ((a1 - a0) * i) / steps;
			pts[i * 2] = cx + Math.cos(a) * radius;
			pts[i * 2 + 1] = cy + Math.sin(a) * radius;
		}
		this.drawPolyline(pts, width, color);
	}

	/**
	 * Draws a GPUTexture (or GPUTextureView) owned by the application, e.g. a
	 * render target. Renderers without GPU access draw a placeholder.
	 * @param {TextureViewOptions} [_options]
	 */
	drawTextureView(_texture, x, y, w, h, _u1 = 0, _v1 = 0, _u2 = 1, _v2 = 1, _options = {}) {
		this.drawMissingImage(x, y, w, h);
	}

	/** Returns a Point holding the logical width and height of `text`. */
	measureText(font, text) {
		return new Point(Math.ceil(font.size * this.scale * text.length * 0.4), Math.ceil(font.size * this.scale));
	}

	/**
	 * Prefix widths: result[i] is the x of the caret before character i, so the
	 * array has text.length + 1 entries. One call replaces the per-character
	 * MeasureText loop GWEN used for carets and hit testing.
	 */
	textOffsets(font, text) {
		const out = new Float32Array(text.length + 1);
		const advance = font.size * this.scale * 0.4;
		for (let i = 1; i <= text.length; i++) out[i] = i * advance;
		return out;
	}

	/**
	 * @param source a URL, an image, a Blob or ImageData
	 * @param {{ readable?: boolean, atlas?: boolean, filter?: ((pixels: ImageData) => void)|null }} [_options]
	 *   `readable` keeps the pixels for pixelColour(); `atlas: false` gives the texture a page of its own;
	 *   `filter` changes the pixels in place before the texture is made of them (a skin sheet in gray)
	 * @returns {Texture} immediately; see Texture.ready / Texture.onLoad
	 */
	loadTexture(source, _options) {
		const texture = new Texture(typeof source === 'string' ? source : '');
		texture.failed = true;
		return texture;
	}
	freeTexture(_texture) {}

	pixelColour(texture, x, y, fallback = Colors.White) {
		const p = texture?.pixels;
		if (!p || x < 0 || y < 0 || x >= p.width || y >= p.height) return fallback;
		const i = (y * p.width + x) * 4;
		return new Color(p.data[i], p.data[i + 1], p.data[i + 2], p.data[i + 3]);
	}

	drawLinedRect(x, y, w, h) {
		this.drawFilledRect(x, y, w, 1);
		this.drawFilledRect(x, y + h - 1, w, 1);
		this.drawFilledRect(x, y, 1, h);
		this.drawFilledRect(x + w - 1, y, 1, h);
	}

	drawPixel(x, y) { this.drawFilledRect(x, y, 1, 1); }

	drawShavedCornerRect(x, y, w, h, slight = false) {
		w -= 1;
		h -= 1;
		if (slight) {
			this.drawFilledRect(x + 1, y, w - 1, 1);
			this.drawFilledRect(x + 1, y + h, w - 1, 1);
			this.drawFilledRect(x, y + 1, 1, h - 1);
			this.drawFilledRect(x + w, y + 1, 1, h - 1);
			return;
		}
		this.drawPixel(x + 1, y + 1);
		this.drawPixel(x + w - 1, y + 1);
		this.drawPixel(x + 1, y + h - 1);
		this.drawPixel(x + w - 1, y + h - 1);
		this.drawFilledRect(x + 2, y, w - 3, 1);
		this.drawFilledRect(x + 2, y + h, w - 3, 1);
		this.drawFilledRect(x, y + 2, 1, h - 3);
		this.drawFilledRect(x + w, y + 2, 1, h - 3);
	}

	/** One-pixel dotted outline (the keyboard focus rectangle). */
	drawDottedRect(x, y, w, h) {
		for (let i = 1; i < w * 0.5; i++) {
			this.drawPixel(x + i * 2, y);
			this.drawPixel(x + i * 2, y + h - 1);
		}
		for (let i = 0; i < h * 0.5; i++) {
			this.drawPixel(x, y + i * 2);
			this.drawPixel(x + w - 1, y + i * 2);
		}
	}

	drawMissingImage(x, y, w, h) {
		this.setDrawColor(Colors.Red);
		this.drawFilledRect(x, y, w, h);
	}

	// --- render offset & clipping ----------------------------------------------------------

	setRenderOffset(x, y) { this.offsetX = x; this.offsetY = y; }
	addRenderOffset(x, y) { this.offsetX += x; this.offsetY += y; }

	setClipRegion(x, y, w, h) { this.clipX = x; this.clipY = y; this.clipW = w; this.clipH = h; }

	/** Intersects the clip region with a w×h rectangle at the current render offset. */
	addClipRegion(w, h) {
		const x0 = Math.max(this.offsetX, this.clipX);
		const y0 = Math.max(this.offsetY, this.clipY);
		const x1 = Math.min(this.offsetX + w, this.clipX + this.clipW);
		const y1 = Math.min(this.offsetY + h, this.clipY + this.clipH);
		this.clipX = x0;
		this.clipY = y0;
		this.clipW = x1 - x0;
		this.clipH = y1 - y0;
	}

	/** Intersects the clip region with a rectangle given relative to the render offset. */
	clipTo(x, y, w, h) {
		const x0 = Math.max(this.offsetX + x, this.clipX);
		const y0 = Math.max(this.offsetY + y, this.clipY);
		const x1 = Math.min(this.offsetX + x + w, this.clipX + this.clipW);
		const y1 = Math.min(this.offsetY + y + h, this.clipY + this.clipH);
		this.clipX = x0;
		this.clipY = y0;
		this.clipW = Math.max(0, x1 - x0);
		this.clipH = Math.max(0, y1 - y0);
	}

	get clipRegionVisible() { return this.clipW > 0 && this.clipH > 0; }

	/**
	 * Tells the renderer that something was left undrawn because it lies beyond the given
	 * sides of the current clip rectangle (1 left, 2 top, 4 right, 8 bottom). Drawing code
	 * that skips what is out of sight must call this: a renderer that reuses last frame's
	 * output for content that has only moved needs to know that the content was incomplete.
	 */
	noteClipped(_sides) {}

	pushClip() { this.#clipStack.push(this.clipX, this.clipY, this.clipW, this.clipH); }
	popClip() {
		const s = this.#clipStack;
		this.clipH = s.pop();
		this.clipW = s.pop();
		this.clipY = s.pop();
		this.clipX = s.pop();
	}
}
