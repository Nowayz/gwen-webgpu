import {
	GlyphShaderFlags,
	OpenSlugRenderer,
	SLUG_VERTEX_STRIDE,
	SLUG_VERTEX_WORDS,
	ShaderFlags,
	SlugMeshBuilder,
	buildAlbumMesh,
	layoutText,
	mat4Ortho,
} from 'openslug';
import { Colors, Point } from '../core/types.js';
import { State } from '../core/State.js';
import { Renderer, Texture } from './Renderer.js';
import { SlugFontRegistry, loadSlugFontSource } from './SlugFonts.js';
import { SlugShapeCache } from './SlugShapes.js';

/**
 * WebGPU renderer powered exclusively by OpenSlug for font glyph and applicable
 * vector shape rendering.
 *
 * Design:
 *  - Font glyphs, rounded rectangles, rounded borders, circles, rings, lines,
 *    polylines, circular arcs, flat fills and 1D gradients are rendered
 *    exclusively with OpenSlug's resolution-independent quadratic Bézier GPU
 *    pipelines (`OpenSlugRenderer` + `OPENSLUG_WGSL`).
 *  - Non-applicable raster operations — bitmap images/sprites (`drawTexturedRect`),
 *    cached control textures (`drawCache`), soft multi-pixel blurred drop shadows
 *    (`drawShadow`), 4-corner bilinear gradients (HSV square), and application
 *    GPU textures (`drawTextureView`) — render through a minimal instanced quad
 *    pipeline interleaved with OpenSlug batches in strict painter's order inside
 *    the same `GPURenderPassEncoder`.
 *  - Clipping is performed on the CPU for axis-aligned quads, solid rects, glyphs
 *    and axis-aligned vector shapes (using OpenSlug's em-space clipBox + edge
 *    dilation masking); rotated lines, arcs and direct-stroke polylines that
 *    straddle a clip edge use hardware scissor rectangles automatically.
 *  - Replay: each control's quad instances and OpenSlug vertices/indices are
 *    recorded. When a control and its subtree have not changed since the previous
 *    frame and are drawn at the same place (or shifted by whole device pixels
 *    when scrolling/dragging), both streams are copied and shifted in place.
 *  - Controls flagged `cacheToTexture` render into offscreen targets that are
 *    re-used until the control is redrawn.
 *  - A lost device is replaced and every resource rebuilt (see `setDevice`).
 */

const W = 24; // 32-bit words per non-Slug quad instance
const INSTANCE_BYTES = W * 4;
const KIND_TEX = 0, KIND_SHADOW = 1;
const ATLAS_SIZE = 2048;
const ATLAS_MAX_ITEM = 1024;
const CACHE_FORMAT = 'rgba8unorm';
const MAIN = 'main';
const SHAPE_ATLAS = Symbol('shapeAtlas');

const VIEW_STRUCT = /* wgsl */ `struct View { size : vec2f, linearOut : f32, pad : f32 }
@group(0) @binding(0) var<uniform> view : View;
fn toLinear(c : vec3f) -> vec3f { return select(pow((c + 0.055) / 1.055, vec3f(2.4)), c / 12.92, c <= vec3f(0.04045)); }
fn toSrgb(c : vec3f) -> vec3f { return select(1.055 * pow(c, vec3f(1.0 / 2.4)) - 0.055, c * 12.92, c <= vec3f(0.0031308)); }
fn finish(c : vec4f) -> vec4f {
	if (view.linearOut < 0.5 || c.a <= 0.0) { return c; }
	return vec4f(toLinear(c.rgb / c.a) * c.a, c.a);
}`;

/** Minimal quad shader for raster textures, 4-corner bilinear gradients, and soft blurred shadows. */
const SHADER = /* wgsl */ `${VIEW_STRUCT}
@group(1) @binding(0) var tex : texture_2d<f32>;
@group(1) @binding(1) var smp : sampler;

struct VOut {
	@builtin(position) position : vec4f,
	@location(0) uv : vec2f,
	@location(1) t : vec2f,
	@location(2) @interpolate(flat) c00 : vec4f,
	@location(3) @interpolate(flat) c10 : vec4f,
	@location(4) @interpolate(flat) c01 : vec4f,
	@location(5) @interpolate(flat) c11 : vec4f,
	@location(6) @interpolate(flat) a : vec4f,
	@location(7) @interpolate(flat) b : vec4f,
	@location(8) @interpolate(flat) kind : u32,
}

@vertex fn vs(
	@builtin(vertex_index) index : u32,
	@location(0) rect : vec4f, @location(1) uvRect : vec4f,
	@location(2) c00 : vec4f, @location(3) c10 : vec4f, @location(4) c01 : vec4f, @location(5) c11 : vec4f,
	@location(6) a : vec4f, @location(7) b : vec4f, @location(8) misc : vec2u,
) -> VOut {
	let t = vec2f(f32(index & 1u), f32(index >> 1u));
	let p = mix(rect.xy, rect.zw, t);
	var out : VOut;
	out.position = vec4f(p / view.size * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0), 0.0, 1.0);
	out.uv = mix(uvRect.xy, uvRect.zw, t);
	out.t = t;
	out.c00 = c00; out.c10 = c10; out.c01 = c01; out.c11 = c11;
	out.a = a; out.b = b;
	out.kind = misc.x;
	return out;
}

fn roundBox(p : vec2f, half : vec2f, r : f32) -> f32 {
	let q = abs(p) - half + vec2f(r);
	return length(max(q, vec2f(0.0))) + min(max(q.x, q.y), 0.0) - r;
}

@fragment fn fs(in : VOut) -> @location(0) vec4f {
	let c = mix(mix(in.c00, in.c10, in.t.x), mix(in.c01, in.c11, in.t.x), in.t.y);
	// Sampled unconditionally: texture sampling has to stay in uniform control flow.
	let s = textureSample(tex, smp, clamp(in.uv, in.a.xy, in.a.zw));
	if (in.kind == 0u) {
		return finish(vec4f(s.rgb * c.rgb, s.a) * c.a);
	}
	// Soft blurred drop shadow (KIND_SHADOW).
	let d = roundBox(in.uv - in.a.xy, in.a.zw, in.b.x);
	let coverage = 1.0 - smoothstep(-in.b.z, in.b.z, d);
	return finish(vec4f(c.rgb * c.a, c.a) * coverage);
}`;

/** WGSL pieces for each kind of application texture drawTextureView() can show. */
const VIEWER_TYPES = {
	'float-2d': ['texture_2d<f32>', 'textureDimensions(tex, 0)', 'textureLoad(tex, p, 0)'],
	'float-3d': ['texture_3d<f32>', 'textureDimensions(tex, 0).xy', 'textureLoad(tex, vec3i(p, i32(o.slice)), 0)'],
	'float-ms': ['texture_multisampled_2d<f32>', 'textureDimensions(tex)', 'textureLoad(tex, p, 0)'],
	'depth-2d': ['texture_depth_2d', 'textureDimensions(tex, 0)', 'vec4f(vec3f(textureLoad(tex, p, 0)), 1.0)'],
	'depth-ms': ['texture_depth_multisampled_2d', 'textureDimensions(tex)', 'vec4f(vec3f(textureLoad(tex, p, 0)), 1.0)'],
	'uint-2d': ['texture_2d<u32>', 'textureDimensions(tex, 0)', 'vec4f(textureLoad(tex, p, 0))'],
	'uint-3d': ['texture_3d<u32>', 'textureDimensions(tex, 0).xy', 'vec4f(textureLoad(tex, vec3i(p, i32(o.slice)), 0))'],
	'uint-ms': ['texture_multisampled_2d<u32>', 'textureDimensions(tex)', 'vec4f(textureLoad(tex, p, 0))'],
	'sint-2d': ['texture_2d<i32>', 'textureDimensions(tex, 0)', 'vec4f(textureLoad(tex, p, 0))'],
	'sint-3d': ['texture_3d<i32>', 'textureDimensions(tex, 0).xy', 'vec4f(textureLoad(tex, vec3i(p, i32(o.slice)), 0))'],
	'sint-ms': ['texture_multisampled_2d<i32>', 'textureDimensions(tex)', 'vec4f(textureLoad(tex, p, 0))'],
};
const SAMPLE_TYPES = { float: 'unfilterable-float', depth: 'depth', uint: 'uint', sint: 'sint' };
const CHANNELS = { rgba: 0, rgb: 1, r: 2, g: 3, b: 4, a: 5, luminance: 6 };

const viewerShader = ([type, dims, load]) => /* wgsl */ `${VIEW_STRUCT}
struct Opts { channels : u32, srgb : u32, checker : u32, slice : u32, exposure : f32, rangeMin : f32, rangeMax : f32, pad : f32 }
@group(1) @binding(0) var tex : ${type};
@group(1) @binding(1) var<uniform> o : Opts;

struct VOut { @builtin(position) position : vec4f, @location(0) uv : vec2f, @location(1) @interpolate(flat) tint : vec4f }

@vertex fn vs(@builtin(vertex_index) index : u32, @location(0) rect : vec4f, @location(1) uvRect : vec4f, @location(2) tint : vec4f) -> VOut {
	let t = vec2f(f32(index & 1u), f32(index >> 1u));
	var out : VOut;
	out.position = vec4f(mix(rect.xy, rect.zw, t) / view.size * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0), 0.0, 1.0);
	out.uv = mix(uvRect.xy, uvRect.zw, t);
	out.tint = tint;
	return out;
}

@fragment fn fs(in : VOut) -> @location(0) vec4f {
	let dims = vec2f(${dims});
	let p = vec2i(clamp(floor(in.uv * dims), vec2f(0.0), dims - vec2f(1.0)));
	let v = ${load};
	var rgb = (v.rgb - vec3f(o.rangeMin)) / max(o.rangeMax - o.rangeMin, 1e-20) * exp2(o.exposure);
	var a = v.a;
	switch o.channels {
		case 1u: { a = 1.0; }
		case 2u: { rgb = vec3f(rgb.r); a = 1.0; }
		case 3u: { rgb = vec3f(rgb.g); a = 1.0; }
		case 4u: { rgb = vec3f(rgb.b); a = 1.0; }
		case 5u: { rgb = vec3f(v.a); a = 1.0; }
		case 6u: { rgb = vec3f(dot(rgb, vec3f(0.2126, 0.7152, 0.0722))); a = 1.0; }
		default: {}
	}
	rgb = clamp(rgb, vec3f(0.0), vec3f(1.0));
	if (o.srgb == 1u) { rgb = toSrgb(rgb); }
	a = clamp(a, 0.0, 1.0);
	if (o.checker == 1u) {
		let cell = (u32(in.position.x) / 8u + u32(in.position.y) / 8u) & 1u;
		rgb = mix(vec3f(select(0.62, 0.78, cell == 1u)), rgb, a);
		a = 1.0;
	}
	let alpha = a * in.tint.a;
	return finish(vec4f(rgb * in.tint.rgb * alpha, alpha));
}`;

/** Shelf packer over one raster image atlas texture (skin sheets and small images). */
class AtlasPage {
	#shelves = [];
	#nextY = 0;

	constructor(renderer) {
		this.size = ATLAS_SIZE;
		this.texture = renderer.device.createTexture({
			label: 'gwen-atlas',
			size: [ATLAS_SIZE, ATLAS_SIZE],
			format: 'rgba8unorm',
			usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
		});
		this.bindGroup = renderer._textureBindGroup(this.texture.createView());
	}

	/** Reserves w×h plus a one pixel gutter; returns the top-left corner or null. */
	alloc(w, h) {
		const pw = w + 2, ph = h + 2;
		let best = null;
		for (const shelf of this.#shelves) {
			if (shelf.h >= ph && shelf.x + pw <= this.size && (!best || shelf.h < best.h)) best = shelf;
		}
		if (!best || best.h > ph * 1.5) {
			if (this.#nextY + ph <= this.size) {
				best = { x: 0, y: this.#nextY, h: ph };
				this.#nextY += ph;
				this.#shelves.push(best);
			} else if (!best) {
				return null;
			}
		}
		const spot = { x: best.x + 1, y: best.y + 1, shelfY: best.y, shelfH: best.h };
		best.x += pw;
		return spot;
	}
}

/** Where a drawable raster image lives: a bind group plus its uv rectangle. */
class Region {
	constructor(bindGroup, u0, v0, u1, v1, texelU, texelV, own = null) {
		this.bindGroup = bindGroup;
		this.u0 = u0; this.v0 = v0; this.u1 = u1; this.v1 = v1;
		/** Size of one texel of the underlying GPU texture in uv units. */
		this.texelU = texelU; this.texelV = texelV;
		/** GPUTexture owned exclusively by this region, if any. */
		this.own = own;
	}
}

/** An offscreen target holding the cached rendering of one control. */
class CacheTarget {
	constructor(renderer, width, height) {
		this.width = width;
		this.height = height;
		this.stamp = 0;
		this.texture = renderer.device.createTexture({
			label: 'gwen-cache',
			size: [width, height],
			format: CACHE_FORMAT,
			usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT,
		});
		this.view = this.texture.createView();
		this.bindGroup = renderer._textureBindGroup(this.view);
		this.u0 = 0; this.v0 = 0; this.u1 = 1; this.v1 = 1;
		this.viewBinding = renderer._viewBinding(width, height);
		this.batches = [];
	}
	destroy() {
		this.texture.destroy();
		this.viewBinding.buffer.destroy();
	}
}

/** Non-Slug quad instance storage for one frame. */
class InstanceBuffer {
	constructor(capacity) {
		this.resize(capacity);
	}
	resize(capacity, keep = 0) {
		const buffer = new ArrayBuffer(capacity * INSTANCE_BYTES);
		const f32 = new Float32Array(buffer);
		if (keep && this.f32) f32.set(this.f32.subarray(0, keep * W));
		this.f32 = f32;
		this.u32 = new Uint32Array(buffer);
		this.capacity = capacity;
	}
}

/** OpenSlug 68-byte vertex + uint32 index stream storage for one frame (supports replay). */
class SlugStreamBuffer {
	constructor(vCap = 4096, iCap = 8192) {
		this.vCap = 0;
		this.iCap = 0;
		this.resizeVerts(vCap, 0);
		this.resizeIndices(iCap, 0);
	}
	resizeVerts(capacity, keep = 0) {
		const buf = new ArrayBuffer(capacity * SLUG_VERTEX_STRIDE);
		const u8 = new Uint8Array(buf);
		if (keep && this.u8) u8.set(this.u8.subarray(0, keep * SLUG_VERTEX_STRIDE));
		this.buf = buf;
		this.u8 = u8;
		this.f32 = new Float32Array(buf);
		this.u32 = new Uint32Array(buf);
		this.vCap = capacity;
	}
	resizeIndices(capacity, keep = 0) {
		const idx = new Uint32Array(capacity);
		if (keep && this.idx) idx.set(this.idx.subarray(0, keep));
		this.idx = idx;
		this.iCap = capacity;
	}
}

const mulAlpha = (c, o) => ((c & 0x00ffffff) | (Math.round((c >>> 24) * o) << 24)) >>> 0;
const rgbaToColorRGBA = c => ({
	r: (c & 255) / 255,
	g: ((c >>> 8) & 255) / 255,
	b: ((c >>> 16) & 255) / 255,
	a: ((c >>> 24) & 255) / 255,
});
const scissorEqual = (a, b) => a === b || (!!a && !!b && a[0] === b[0] && a[1] === b[1] && a[2] === b[2] && a[3] === b[3]);

/**
 * @typedef {import('openslug').SlugFontData | string | URL | ArrayBuffer | Uint8Array} FontSource
 */

export class WebGPURenderer extends Renderer {
	/**
	 * Requests a device, configures `element` for it, and loads the bundled default
	 * OpenSlug `.slug` fonts (unless `defaultFonts: false` is passed).
	 * @param {HTMLCanvasElement|OffscreenCanvas} element
	 * @param {{ device?: GPUDevice, alphaMode?: GPUCanvasAlphaMode, powerPreference?: GPUPowerPreference,
	 *           colorSpace?: 'auto'|'srgb'|'linear', defaultFonts?: boolean, fontBaseUrl?: string|URL,
	 *           fonts?: Record<string, FontSource>, fallbackFonts?: FontSource[],
	 *           slugWeight?: boolean|'auto', slugSupersample?: boolean }} [options]
	 */
	static async create(element, options = {}) {
		if (!globalThis.navigator?.gpu) throw new Error('WebGPU is not available in this browser.');
		let device = options.device, owns = false;
		if (!device) {
			device = await WebGPURenderer.requestDevice(options);
			owns = true;
		}
		const format = navigator.gpu.getPreferredCanvasFormat();
		const context = element.getContext('webgpu');
		const alphaMode = options.alphaMode ?? 'premultiplied';
		context.configure({ device, format, alphaMode });
		const renderer = new WebGPURenderer(device, {
			context,
			format,
			colorSpace: options.colorSpace,
			slugWeight: options.slugWeight,
			slugSupersample: options.slugSupersample,
		});
		renderer.#contextConfig = { format, alphaMode };
		if (owns) renderer.#deviceOptions = { powerPreference: options.powerPreference };
		if (options.defaultFonts !== false) await renderer.loadDefaultFonts(options.fontBaseUrl);
		if (options.fonts) {
			for (const [name, src] of Object.entries(options.fonts)) {
				const bold = /\bbold\b/i.test(name);
				const base = name.replace(/\s+bold$/i, '');
				await renderer.loadFont(base, src, { bold });
			}
		}
		if (options.fallbackFonts) {
			for (const src of options.fallbackFonts) {
				renderer.addFallbackFont(await loadSlugFontSource(src));
			}
		}
		return renderer;
	}

	/** Requests a device, with timestamp queries when the adapter has them (for GpuTimer). */
	/** @param {{ powerPreference?: GPUPowerPreference }} [options] */
	static async requestDevice({ powerPreference } = {}) {
		const adapter = await navigator.gpu.requestAdapter({ powerPreference });
		if (!adapter) throw new Error('No WebGPU adapter found.');
		/** @type {GPUFeatureName[]} */
		const requiredFeatures = adapter.features.has('timestamp-query') ? ['timestamp-query'] : [];
		return adapter.requestDevice({ requiredFeatures });
	}

	/**
	 * @param {GPUDevice} device
	 * @param {{ context?: GPUCanvasContext, format?: GPUTextureFormat, colorSpace?: 'auto'|'srgb'|'linear',
	 *           slugWeight?: boolean|'auto', slugSupersample?: boolean }} [options]
	 */
	constructor(device, { context = null, format = 'bgra8unorm', colorSpace = 'auto', slugWeight = 'auto', slugSupersample = false } = {}) {
		super();
		this.device = device;
		this.context = context;
		this.format = format;
		this.cacheToTexture = this;

		/**
		 * How colours are written. "srgb" writes them unchanged (right for 8-bit
		 * canvases and for float canvases in the sRGB colour space); "linear"
		 * converts to linear light (right for `*-srgb` targets and for HDR
		 * float targets that are tone-mapped later); "auto" picks "linear" for
		 * `*-srgb` formats and "srgb" otherwise.
		 */
		this.colorSpace = colorSpace ?? 'auto';
		/**
		 * OpenSlug optical weight boost (`ShaderFlags.Weight`, `coverage = sqrt(coverage)`).
		 * `'auto'` enables it on linear-light targets and whenever a font/heading sets
		 * `opticalWeight: true`; set `true` to force it on all text or `false` to restrict
		 * it to explicit `font.opticalWeight` headings.
		 * @type {boolean|'auto'}
		 */
		this.slugWeight = slugWeight;
		/**
		 * OpenSlug adaptive up-to-4×4 supersampling (`ShaderFlags.Super`) for vector shapes.
		 * GWEN text always enables `ShaderFlags.Super`.
		 */
		this.slugSupersample = !!slugSupersample;
		/**
		 * Where the next frame goes. Leave null to draw to `context`. To composite
		 * the GUI over your own frame set
		 * `{ view, width, height, format?, encoder?, clearColor? }`: with an
		 * `encoder` the passes are recorded into it and not submitted; with
		 * `clearColor: null` the existing contents are kept.
		 */
		this.output = null;
		/** Background used when the renderer clears its own context. */
		this.clearColor = { r: 0, g: 0, b: 0, a: 0 };
		/** Replay unchanged subtrees from the previous frame (see Base.doRender). */
		this.replayEnabled = true;
		/** Counters for the last finished frame; gpuMs needs a gpuTimer. */
		this.stats = { quads: 0, drawCalls: 0, passes: 0, replayed: 0, bytes: 0, gpuMs: NaN, slugVertices: 0, slugTriangles: 0, slugDrawCalls: 0, slugShaderFlags: 0 };
		/**
		 * A GpuTimer measuring the GUI's passes (as 'gui') when the renderer
		 * submits its own work. Assign `new GpuTimer(renderer.device)`.
		 * @type {import('./GpuTimer.js').GpuTimer|null}
		 */
		this.gpuTimer = null;
		/** Called with the GPUDeviceLostInfo when the device is lost. */
		this.onDeviceLost = null;
		/** Called after the renderer switched to a new device. */
		this.onDeviceRestored = null;
		/** Called whenever a new OpenSlug font finishes loading. */
		this.onFontLoaded = null;

		this.#cur = new InstanceBuffer(256);
		this.#prev = new InstanceBuffer(256);
		this.#slugCur = new SlugStreamBuffer(4096, 8192);
		this.#slugPrev = new SlugStreamBuffer(4096, 8192);
		this.#meshBuilder = new SlugMeshBuilder(64, 96);
		this.#fonts = new SlugFontRegistry();
		this.#shapeCache = new SlugShapeCache();
		this.#init();
	}

	#contextConfig = null;
	#deviceOptions = null;
	#lost = false;
	#destroyed = false;
	/** @type {OpenSlugRenderer} */
	#slug;
	/** @type {SlugFontRegistry} */
	#fonts;
	/** @type {SlugShapeCache} */
	#shapeCache;
	/** @type {SlugMeshBuilder} */
	#meshBuilder;

	/** The underlying `OpenSlugRenderer` instance powering vector glyphs and shapes. */
	get openSlug() { return this.#slug; }

	#init() {
		this.#lost = false;
		this.#initPipelineState();
		this.#initAtlas();
		this.#slug = new OpenSlugRenderer(this.device, {
			format: this.format,
			linearVertexColor: this.#useLinear(this.format),
		});
		this.#watchDevice(this.device);
	}

	#watchDevice(device) {
		device.lost.then(info => {
			if (this.#destroyed || device !== this.device) return;
			this.#lost = true;
			this.onDeviceLost?.(info);
			if (this.#deviceOptions) {
				WebGPURenderer.requestDevice(this.#deviceOptions).then(d => this.setDevice(d), error => console.error('GWEN: could not replace the lost GPU device', error));
			}
		});
	}

	/** True between a device loss and setDevice(). Frames are skipped meanwhile. */
	get deviceLost() { return this.#lost; }

	/**
	 * Moves every resource to `device`: quad pipelines, OpenSlug renderer, raster
	 * image atlas, OpenSlug font/shape textures, and canvas configuration.
	 */
	setDevice(device) {
		this.device = device;
		for (const target of this.#caches.values()) target.destroy?.();
		this.#caches.clear();
		this.#viewers = new WeakMap();
		this.#pipelines.clear();
		this.#gpuBuffer = null;
		this.#shapeCache.onDeviceLost();
		this.#generation++;
		this.#init();
		for (const texture of this.#ownTextures) {
			if (texture.source) Object.assign(texture.data, this.#ownRegion(texture.source, texture.width, texture.height));
		}
		for (const texture of this.#atlasTextures) {
			Object.assign(texture.data, this.#atlasRegion(texture.source, texture.width, texture.height));
		}
		if (this.context && this.#contextConfig) this.context.configure({ device, ...this.#contextConfig });
		this.onDeviceRestored?.(device);
	}

	// ------------------------------------------------------------------------------------------
	// OpenSlug font API

	/**
	 * Loads the bundled default OpenSlug `.slug` fonts (sans regular/bold, serif, mono).
	 * @param {string | URL} [baseUrl]
	 */
	async loadDefaultFonts(baseUrl) {
		await this.#fonts.loadDefaults(baseUrl);
		this.#generation++;
		this.onFontLoaded?.();
	}

	/**
	 * Loads a `.slug`, `.ttf`, `.otf`, or `.ttc` font (from URL, ArrayBuffer, Uint8Array,
	 * or `SlugFontData`) and registers it with OpenSlug under `name`.
	 * @param {string} name family name or slot (`'sans'`, `'serif'`, `'mono'`, or custom)
	 * @param {FontSource} source
	 * @param {{ bold?: boolean, fallback?: boolean }} [options]
	 */
	async loadFont(name, source, options = {}) {
		const slugFont = await loadSlugFontSource(source);
		this.registerFont(name, slugFont, options);
		return slugFont;
	}

	/**
	 * Synchronously registers an already-parsed/compiled OpenSlug `SlugFontData`.
	 * @param {string} name
	 * @param {import('openslug').SlugFontData} slugFont
	 * @param {{ bold?: boolean, fallback?: boolean }} [options]
	 */
	registerFont(name, slugFont, options = {}) {
		this.#fonts.register(name, slugFont, options);
		this.#generation++;
		this.onFontLoaded?.();
	}

	/**
	 * Appends an OpenSlug `SlugFontData` to the fallback font chain for missing code points
	 * (e.g. CJK, Arabic, Emoji).
	 * @param {import('openslug').SlugFontData} slugFont
	 */
	addFallbackFont(slugFont) {
		this.#fonts.addFallback(slugFont);
		this.#generation++;
		this.onFontLoaded?.();
	}

	/** Clears shaped-string caches (keeps registered OpenSlug fonts). */
	clearFontCache() {
		this.#fonts.clearShapeCaches();
		this.#generation++;
	}

	// ------------------------------------------------------------------------------------------
	// non-Slug quad & viewer pipelines (textures, soft shadows, 4-corner bilinear gradients, TextureView)

	#pipelines = new Map();
	#shader;
	#viewLayout;
	#textureLayout;
	#pipelineLayout;
	#sampler;
	#mainView;
	#viewerState = new Map();

	#initPipelineState() {
		const d = this.device;
		this.#shader = d.createShaderModule({ label: 'gwen', code: SHADER });
		this.#viewLayout = d.createBindGroupLayout({
			entries: [{ binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } }],
		});
		this.#textureLayout = d.createBindGroupLayout({
			entries: [
				{ binding: 0, visibility: GPUShaderStage.FRAGMENT, texture: {} },
				{ binding: 1, visibility: GPUShaderStage.FRAGMENT, sampler: {} },
			],
		});
		this.#pipelineLayout = d.createPipelineLayout({ bindGroupLayouts: [this.#viewLayout, this.#textureLayout] });
		this.#sampler = d.createSampler({ magFilter: 'linear', minFilter: 'linear' });
		this.#mainView = this._viewBinding(1, 1);
		this.#viewerState.clear();
	}

	#viewer(variant) {
		let state = this.#viewerState.get(variant);
		if (state) return state;
		const [kind, dim] = variant.split('-');
		const layout = this.device.createBindGroupLayout({
			entries: [
				{ binding: 0, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: SAMPLE_TYPES[kind], viewDimension: dim === '3d' ? '3d' : '2d', multisampled: dim === 'ms' } },
				{ binding: 1, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
			],
		});
		state = {
			layout,
			module: this.device.createShaderModule({ label: `gwen-viewer-${variant}`, code: viewerShader(VIEWER_TYPES[variant]) }),
			pipelineLayout: this.device.createPipelineLayout({ bindGroupLayouts: [this.#viewLayout, layout] }),
		};
		this.#viewerState.set(variant, state);
		return state;
	}

	#pipeline(variant, format) {
		const key = `${variant}|${format}`;
		let pipeline = this.#pipelines.get(key);
		if (pipeline) return pipeline;
		const viewer = variant === MAIN ? null : this.#viewer(variant);
		const module = viewer ? viewer.module : this.#shader;
		/** @returns {GPUVertexAttribute} */
		const colour = (loc, offset) => ({ shaderLocation: loc, offset, format: 'unorm8x4' });
		pipeline = this.device.createRenderPipeline({
			label: `gwen-${key}`,
			layout: viewer ? viewer.pipelineLayout : this.#pipelineLayout,
			vertex: {
				module,
				entryPoint: 'vs',
				buffers: [{
					arrayStride: INSTANCE_BYTES,
					stepMode: 'instance',
					attributes: [
						{ shaderLocation: 0, offset: 0, format: 'float32x4' },
						{ shaderLocation: 1, offset: 16, format: 'float32x4' },
						colour(2, 32), colour(3, 36), colour(4, 40), colour(5, 44),
						{ shaderLocation: 6, offset: 48, format: 'float32x4' },
						{ shaderLocation: 7, offset: 64, format: 'float32x4' },
						{ shaderLocation: 8, offset: 80, format: 'uint32x2' },
					],
				}],
			},
			fragment: {
				module,
				entryPoint: 'fs',
				targets: [{
					format,
					blend: {
						color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
						alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
					},
				}],
			},
			primitive: { topology: 'triangle-strip' },
		});
		this.#pipelines.set(key, pipeline);
		return pipeline;
	}

	/** @internal */
	_textureBindGroup(view) {
		return this.device.createBindGroup({
			layout: this.#textureLayout,
			entries: [{ binding: 0, resource: view }, { binding: 1, resource: this.#sampler }],
		});
	}

	/** @internal A uniform buffer + bind group describing one viewport. */
	_viewBinding(width, height) {
		const buffer = this.device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
		const bindGroup = this.device.createBindGroup({ layout: this.#viewLayout, entries: [{ binding: 0, resource: { buffer } }] });
		const binding = { buffer, bindGroup, width: 0, height: 0, linear: -1 };
		this.#setView(binding, width, height, false);
		return binding;
	}

	#setView(binding, width, height, linear) {
		const l = linear ? 1 : 0;
		if (binding.width === width && binding.height === height && binding.linear === l) return;
		binding.width = width;
		binding.height = height;
		binding.linear = l;
		this.device.queue.writeBuffer(binding.buffer, 0, new Float32Array([width, height, l, 0]));
	}

	// ------------------------------------------------------------------------------------------
	// raster image atlas (skin sheets & images only — never glyphs)

	#pages = [];
	#white;
	#atlasTextures = new Set();
	#ownTextures = new Set();
	#generation = 0;

	#initAtlas() {
		this.#pages = [new AtlasPage(this)];
		const page = this.#pages[0];
		const spot = page.alloc(4, 4);
		this.device.queue.writeTexture({ texture: page.texture, origin: [spot.x, spot.y] }, new Uint8Array(64).fill(255), { bytesPerRow: 16 }, [4, 4]);
		const u = (spot.x + 2) / page.size, v = (spot.y + 2) / page.size;
		this.#white = new Region(page.bindGroup, u, v, u, v, 1 / page.size, 1 / page.size);
	}

	#allocSpot(w, h) {
		let page, spot;
		for (page of this.#pages) if ((spot = page.alloc(w, h))) break;
		if (!spot) {
			page = new AtlasPage(this);
			this.#pages.push(page);
			spot = page.alloc(w, h);
		}
		return [page, spot];
	}

	#atlasRegion(source, w, h) {
		const [page, spot] = this.#allocSpot(w, h);
		this.device.queue.copyExternalImageToTexture(
			{ source },
			{ texture: page.texture, origin: [spot.x, spot.y], premultipliedAlpha: true },
			[w, h],
		);
		const s = page.size;
		return new Region(page.bindGroup, spot.x / s, spot.y / s, (spot.x + w) / s, (spot.y + h) / s, 1 / s, 1 / s);
	}

	#ownRegion(source, w, h) {
		const texture = this.device.createTexture({
			label: 'gwen-image',
			size: [w, h],
			format: 'rgba8unorm',
			usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
		});
		this.device.queue.copyExternalImageToTexture({ source }, { texture, premultipliedAlpha: true }, [w, h]);
		return new Region(this._textureBindGroup(texture.createView()), 0, 0, 1, 1, 1 / w, 1 / h, texture);
	}

	// ------------------------------------------------------------------------------------------
	// interleaved quad + OpenSlug streams

	#cur;
	#prev;
	#quadCount = 0;
	#slugCur;
	#slugPrev;
	#slugVCount = 0;
	#slugICount = 0;
	#primCount = 0;
	#gpuBuffer = null;
	#batches = [];
	#batch = null;
	#frame = 0;

	#reserveQuad(n) {
		const need = this.#quadCount + n;
		if (need > this.#cur.capacity) this.#cur.resize(Math.max(need, this.#cur.capacity * 2), this.#quadCount);
	}

	#reserveSlug(vExtra, iExtra) {
		const vNeed = this.#slugVCount + vExtra;
		if (vNeed > this.#slugCur.vCap) this.#slugCur.resizeVerts(Math.max(vNeed, this.#slugCur.vCap * 2), this.#slugVCount);
		const iNeed = this.#slugICount + iExtra;
		if (iNeed > this.#slugCur.iCap) this.#slugCur.resizeIndices(Math.max(iNeed, this.#slugCur.iCap * 2), this.#slugICount);
	}

	#appendQuad(bindGroup, variant, count) {
		const batch = this.#batch;
		if (batch && batch.kind === 'quad' && batch.bindGroup === bindGroup && batch.variant === variant) {
			batch.count += count;
		} else {
			this.#batches.push((this.#batch = { kind: 'quad', bindGroup, variant, first: this.#quadCount, count }));
		}
		this.#quadCount += count;
	}

	#appendSlug(source, shaderFlags, scissor, vCount, iCount) {
		const batch = this.#batch;
		if (batch && batch.kind === 'slug' && batch.source === source && batch.shaderFlags === shaderFlags && scissorEqual(batch.scissor, scissor)) {
			batch.vCount += vCount;
			batch.iCount += iCount;
		} else {
			this.#batches.push((this.#batch = {
				kind: 'slug',
				source,
				shaderFlags,
				scissor,
				firstV: this.#slugVCount,
				vCount,
				firstI: this.#slugICount,
				iCount,
			}));
		}
		this.#slugVCount += vCount;
		this.#slugICount += iCount;
	}

	/** Copies vertices & indices from a built OpenSlugMeshData into `#slugCur` and records a slug batch. */
	#appendSlugMesh(source, mesh, extraFlags = 0, scissor = null) {
		const vCnt = mesh.vertexCount, iCnt = mesh.indexCount;
		if (!vCnt || !iCnt) return;
		this.#reserveSlug(vCnt, iCnt);
		const baseV = this.#slugVCount, baseI = this.#slugICount;
		const srcBytes = new Uint8Array(mesh.vertices, 0, vCnt * SLUG_VERTEX_STRIDE);
		this.#slugCur.u8.set(srcBytes, baseV * SLUG_VERTEX_STRIDE);
		const srcIdx = mesh.indices, dstIdx = this.#slugCur.idx;
		for (let i = 0; i < iCnt; i++) dstIdx[baseI + i] = baseV + srcIdx[i];
		const flags = (mesh.shaderFlags | extraFlags) & 0xff;
		this.#appendSlug(source, flags, scissor, vCnt, iCnt);
	}

	/** Appends one non-Slug quad (texture, 4-corner bilinear gradient, or soft blur shadow). */
	#emitQuad(bindGroup, variant, x0, y0, x1, y1, u0, v0, u1, v1, c00, c10, c01, c11,
		a0 = 0, a1 = 0, a2 = 1, a3 = 1, b0 = 0, b1 = 0, b2 = 0, kind = KIND_TEX) {
		const f = this.scale * this.pixelRatio;
		const cx0 = Math.round(this.clipX * f), cy0 = Math.round(this.clipY * f);
		const cx1 = Math.round((this.clipX + this.clipW) * f), cy1 = Math.round((this.clipY + this.clipH) * f);
		if (x1 <= x0 || y1 <= y0) return;
		if (x0 < cx0 || y0 < cy0 || x1 > cx1 || y1 > cy1) {
			this.#noteCut((x0 < cx0 ? 1 : 0) | (y0 < cy0 ? 2 : 0) | (x1 > cx1 ? 4 : 0) | (y1 > cy1 ? 8 : 0), cx0, cy0, cx1, cy1);
			if (x1 <= cx0 || y1 <= cy0 || x0 >= cx1 || y0 >= cy1) return;
		}

		const o = this.opacity;
		if (o < 1) {
			c00 = mulAlpha(c00, o); c10 = mulAlpha(c10, o); c01 = mulAlpha(c01, o); c11 = mulAlpha(c11, o);
		}

		if (x0 < cx0 || y0 < cy0 || x1 > cx1 || y1 > cy1) {
			const w = x1 - x0, h = y1 - y0;
			const p0 = x0 < cx0 ? (cx0 - x0) / w : 0, p1 = x1 > cx1 ? (cx1 - x0) / w : 1;
			const q0 = y0 < cy0 ? (cy0 - y0) / h : 0, q1 = y1 > cy1 ? (cy1 - y0) / h : 1;
			const du = u1 - u0, dv = v1 - v0;
			u1 = u0 + du * p1; u0 += du * p0;
			v1 = v0 + dv * q1; v0 += dv * q0;
			if (c00 !== c10 || c00 !== c01 || c00 !== c11) {
				const n00 = bilerp(c00, c10, c01, c11, p0, q0), n10 = bilerp(c00, c10, c01, c11, p1, q0);
				const n01 = bilerp(c00, c10, c01, c11, p0, q1), n11 = bilerp(c00, c10, c01, c11, p1, q1);
				c00 = n00; c10 = n10; c01 = n01; c11 = n11;
			}
			x1 = x0 + w * p1; x0 += w * p0;
			y1 = y0 + h * q1; y0 += h * q0;
		}
		if (x0 < this.#bx0) this.#bx0 = x0;
		if (y0 < this.#by0) this.#by0 = y0;
		if (x1 > this.#bx1) this.#bx1 = x1;
		if (y1 > this.#by1) this.#by1 = y1;

		this.#reserveQuad(1);
		const i = this.#quadCount * W, F = this.#cur.f32, U = this.#cur.u32;
		F[i] = x0; F[i + 1] = y0; F[i + 2] = x1; F[i + 3] = y1;
		F[i + 4] = u0; F[i + 5] = v0; F[i + 6] = u1; F[i + 7] = v1;
		U[i + 8] = c00; U[i + 9] = c10; U[i + 10] = c01; U[i + 11] = c11;
		F[i + 12] = a0; F[i + 13] = a1; F[i + 14] = a2; F[i + 15] = a3;
		F[i + 16] = b0; F[i + 17] = b1; F[i + 18] = b2; F[i + 19] = 0;
		U[i + 20] = kind; U[i + 21] = 0; U[i + 22] = 0; U[i + 23] = 0;
		this.#appendQuad(bindGroup, variant, 1);
		this.#primCount++;
	}

	/**
	 * Emits a pixel-snapped flat or 1D-gradient rectangle through OpenSlug's
	 * `SOLID_QUAD_SENTINEL` fast path, coalescing into the currently active OpenSlug
	 * batch whenever compatible (zero curve/band texture lookups).
	 */
	#emitSolidRect(x0, y0, x1, y1, c00, c10, c01, c11) {
		const f = this.scale * this.pixelRatio;
		const cx0 = Math.round(this.clipX * f), cy0 = Math.round(this.clipY * f);
		const cx1 = Math.round((this.clipX + this.clipW) * f), cy1 = Math.round((this.clipY + this.clipH) * f);
		if (x1 <= x0 || y1 <= y0) return;
		if (x0 < cx0 || y0 < cy0 || x1 > cx1 || y1 > cy1) {
			this.#noteCut((x0 < cx0 ? 1 : 0) | (y0 < cy0 ? 2 : 0) | (x1 > cx1 ? 4 : 0) | (y1 > cy1 ? 8 : 0), cx0, cy0, cx1, cy1);
			if (x1 <= cx0 || y1 <= cy0 || x0 >= cx1 || y0 >= cy1) return;
		}

		const o = this.opacity;
		if (o < 1) {
			c00 = mulAlpha(c00, o); c10 = mulAlpha(c10, o); c01 = mulAlpha(c01, o); c11 = mulAlpha(c11, o);
		}
		if ((c00 >>> 24) === 0 && (c10 >>> 24) === 0 && (c01 >>> 24) === 0 && (c11 >>> 24) === 0) return;

		if (x0 < cx0 || y0 < cy0 || x1 > cx1 || y1 > cy1) {
			const w = x1 - x0, h = y1 - y0;
			const p0 = x0 < cx0 ? (cx0 - x0) / w : 0, p1 = x1 > cx1 ? (cx1 - x0) / w : 1;
			const q0 = y0 < cy0 ? (cy0 - y0) / h : 0, q1 = y1 > cy1 ? (cy1 - y0) / h : 1;
			if (c00 !== c10 || c00 !== c01 || c00 !== c11) {
				const n00 = bilerp(c00, c10, c01, c11, p0, q0), n10 = bilerp(c00, c10, c01, c11, p1, q0);
				const n01 = bilerp(c00, c10, c01, c11, p0, q1), n11 = bilerp(c00, c10, c01, c11, p1, q1);
				c00 = n00; c10 = n10; c01 = n01; c11 = n11;
			}
			x1 = x0 + w * p1; x0 += w * p0;
			y1 = y0 + h * q1; y0 += h * q0;
		}
		if (x1 <= x0 || y1 <= y0) return;
		if (x0 < this.#bx0) this.#bx0 = x0;
		if (y0 < this.#by0) this.#by0 = y0;
		if (x1 > this.#bx1) this.#bx1 = x1;
		if (y1 > this.#by1) this.#by1 = y1;

		// Reuse active unscissored standard-coverage OpenSlug batch (SOLID_QUAD_SENTINEL ignores textures),
		// avoiding temporary LRU polyline albums so replayed solid rects never pin evicted curves.
		const active = this.#batch;
		const transient = active && active.source && typeof active.source === 'object' && 'album' in active.source;
		const canJoin = active && active.kind === 'slug' && !active.scissor && !transient && !(active.shaderFlags & 0xc0);
		const source = canJoin ? active.source : SHAPE_ATLAS;
		const flags = canJoin ? active.shaderFlags : 0;

		this.#reserveSlug(4, 6);
		const baseV = this.#slugVCount, baseI = this.#slugICount;
		const F = this.#slugCur.f32, U = this.#slugCur.u32, I = this.#slugCur.idx;
		const invW = 1 / (x1 - x0), invH = 1 / (y1 - y0);

		// 4 vertices: 0=(x0,y0) c00, 1=(x1,y0) c10, 2=(x1,y1) c11, 3=(x0,y1) c01
		let w = baseV * SLUG_VERTEX_WORDS;
		F[w] = x0; F[w + 1] = y0; F[w + 2] = 0; F[w + 3] = 0;
		F[w + 4] = 0; F[w + 5] = 0; U[w + 6] = 0; U[w + 7] = 0x0000ffff;
		F[w + 8] = invW; F[w + 9] = 0; F[w + 10] = 0; F[w + 11] = invH;
		F[w + 12] = 0; F[w + 13] = 0; F[w + 14] = 0; F[w + 15] = 0;
		U[w + 16] = c00 >>> 0;

		w += SLUG_VERTEX_WORDS;
		F[w] = x1; F[w + 1] = y0; F[w + 2] = 0; F[w + 3] = 0;
		F[w + 4] = 1; F[w + 5] = 0; U[w + 6] = 0; U[w + 7] = 0x0000ffff;
		F[w + 8] = invW; F[w + 9] = 0; F[w + 10] = 0; F[w + 11] = invH;
		F[w + 12] = 0; F[w + 13] = 0; F[w + 14] = 0; F[w + 15] = 0;
		U[w + 16] = c10 >>> 0;

		w += SLUG_VERTEX_WORDS;
		F[w] = x1; F[w + 1] = y1; F[w + 2] = 0; F[w + 3] = 0;
		F[w + 4] = 1; F[w + 5] = 1; U[w + 6] = 0; U[w + 7] = 0x0000ffff;
		F[w + 8] = invW; F[w + 9] = 0; F[w + 10] = 0; F[w + 11] = invH;
		F[w + 12] = 0; F[w + 13] = 0; F[w + 14] = 0; F[w + 15] = 0;
		U[w + 16] = c11 >>> 0;

		w += SLUG_VERTEX_WORDS;
		F[w] = x0; F[w + 1] = y1; F[w + 2] = 0; F[w + 3] = 0;
		F[w + 4] = 0; F[w + 5] = 1; U[w + 6] = 0; U[w + 7] = 0x0000ffff;
		F[w + 8] = invW; F[w + 9] = 0; F[w + 10] = 0; F[w + 11] = invH;
		F[w + 12] = 0; F[w + 13] = 0; F[w + 14] = 0; F[w + 15] = 0;
		U[w + 16] = c01 >>> 0;

		I[baseI] = baseV; I[baseI + 1] = baseV + 1; I[baseI + 2] = baseV + 2;
		I[baseI + 3] = baseV; I[baseI + 4] = baseV + 2; I[baseI + 5] = baseV + 3;

		this.#appendSlug(source, flags, null, 4, 6);
		this.#primCount++;
	}

	/**
	 * Emits a cached `SlugShapeData` from `#shapeCache` with an axis-aligned or
	 * rotated affine transform, applying exact CPU `clipBox` clipping for axis-aligned
	 * shapes and hardware scissor fallback when a rotated shape straddles the clip rect.
	 */
	#emitSlugShape(shape, transform, rgba, gradient = undefined) {
		if (!shape || shape.bandCountX === 0 || shape.bandCountY === 0) return;
		const c = this.opacity < 1 ? mulAlpha(rgba, this.opacity) : rgba;
		if ((c >>> 24) === 0 && (!gradient || gradient.color2.a === 0)) return;

		const f = this.scale * this.pixelRatio;
		const cx0 = Math.round(this.clipX * f), cy0 = Math.round(this.clipY * f);
		const cx1 = Math.round((this.clipX + this.clipW) * f), cy1 = Math.round((this.clipY + this.clipH) * f);
		if (cx1 <= cx0 || cy1 <= cy0) {
			this.#noteCut(15, cx0, cy0, cx1, cy1);
			return;
		}

		const { m00, m01, m10, m11, tx, ty } = transform;
		const b = shape.bounds;
		const axisAligned = Math.abs(m01) < 1e-7 && Math.abs(m10) < 1e-7;

		let bx0, by0, bx1, by1;
		if (axisAligned) {
			const ox0 = m00 * b.minX + tx, ox1 = m00 * b.maxX + tx;
			const oy0 = m11 * b.minY + ty, oy1 = m11 * b.maxY + ty;
			bx0 = Math.min(ox0, ox1); bx1 = Math.max(ox0, ox1);
			by0 = Math.min(oy0, oy1); by1 = Math.max(oy0, oy1);
		} else {
			const c0x = m00 * b.minX + m01 * b.minY + tx, c0y = m10 * b.minX + m11 * b.minY + ty;
			const c1x = m00 * b.maxX + m01 * b.minY + tx, c1y = m10 * b.maxX + m11 * b.minY + ty;
			const c2x = m00 * b.maxX + m01 * b.maxY + tx, c2y = m10 * b.maxX + m11 * b.maxY + ty;
			const c3x = m00 * b.minX + m01 * b.maxY + tx, c3y = m10 * b.minX + m11 * b.maxY + ty;
			bx0 = Math.min(c0x, c1x, c2x, c3x) - 1;
			bx1 = Math.max(c0x, c1x, c2x, c3x) + 1;
			by0 = Math.min(c0y, c1y, c2y, c3y) - 1;
			by1 = Math.max(c0y, c1y, c2y, c3y) + 1;
		}

		const cut = (bx0 < cx0 ? 1 : 0) | (by0 < cy0 ? 2 : 0) | (bx1 > cx1 ? 4 : 0) | (by1 > cy1 ? 8 : 0);
		if (cut) {
			this.#noteCut(cut, cx0, cy0, cx1, cy1);
			if (bx1 <= cx0 || by1 <= cy0 || bx0 >= cx1 || by0 >= cy1) return;
		}

		const rx0 = Math.max(bx0, cx0), ry0 = Math.max(by0, cy0);
		const rx1 = Math.min(bx1, cx1), ry1 = Math.min(by1, cy1);
		if (rx0 < this.#bx0) this.#bx0 = rx0;
		if (ry0 < this.#by0) this.#by0 = ry0;
		if (rx1 > this.#bx1) this.#bx1 = rx1;
		if (ry1 > this.#by1) this.#by1 = ry1;

		const mb = this.#meshBuilder;
		mb.reset();
		const clipBox = cut && axisAligned ? { minX: cx0, minY: cy0, maxX: cx1, maxY: cy1 } : undefined;
		const scissor = cut && !axisAligned ? [cx0, cy0, cx1 - cx0, cy1 - cy0] : null;
		mb.addShape(shape, transform, rgbaToColorRGBA(c), gradient, clipBox);
		const mesh = mb.build();
		const extraFlags = this.slugSupersample ? ShaderFlags.Super : 0;
		this.#appendSlugMesh(SHAPE_ATLAS, mesh, extraFlags, scissor);
		this.#primCount++;
	}

	/** Snaps a logical rectangle (relative to the render offset) to device pixels. */
	#snap(x, y, w, h) {
		const f = this.scale * this.pixelRatio;
		let x0 = Math.round((x + this.offsetX) * f), y0 = Math.round((y + this.offsetY) * f);
		let x1 = Math.round((x + w + this.offsetX) * f), y1 = Math.round((y + h + this.offsetY) * f);
		if (x1 === x0 && w > 0) x1 = x0 + 1;
		if (y1 === y0 && h > 0) y1 = y0 + 1;
		return [x0, y0, x1, y1];
	}

	/** A textured (or 4-corner bilinear gradient, via the white texel) quad in logical coordinates. */
	#quad(region, x, y, w, h, u0, v0, u1, v1, c00, c10, c01, c11, clamp = null) {
		const [x0, y0, x1, y1] = this.#snap(x, y, w, h);
		if (clamp) this.#emitQuad(region.bindGroup, MAIN, x0, y0, x1, y1, u0, v0, u1, v1, c00, c10, c01, c11, clamp[0], clamp[1], clamp[2], clamp[3]);
		else this.#emitQuad(region.bindGroup, MAIN, x0, y0, x1, y1, u0, v0, u1, v1, c00, c10, c01, c11);
	}

	// ------------------------------------------------------------------------------------------
	// replay of unchanged subtrees (tracks both quad instances and OpenSlug vertices/indices)

	#recStack = [];
	#replayed = 0;
	#bx0 = Infinity;
	#by0 = Infinity;
	#bx1 = -Infinity;
	#by1 = -Infinity;
	#boundsStack = [];

	/** @internal Starts recording the quads and OpenSlug primitives `control` emits. */
	beginRecord(control) {
		if (!this.replayEnabled || this.#targetStack.length) return null;
		let rec = control._replay;
		if (!rec || rec.renderer !== this) rec = control._replay = { renderer: this, children: [] };
		rec.stamp = State.paintStamp;
		rec.qStart = this.#quadCount;
		rec.svStart = this.#slugVCount;
		rec.siStart = this.#slugICount;
		rec.primStart = this.#primCount;
		rec.batchIndex = Math.max(0, this.#batches.length - 1);
		rec.valid = true;
		rec.children.length = 0;
		rec.cut = 0;
		this.#context(rec, control);
		this.#recStack.push(rec);
		this.#boundsStack.push(this.#bx0, this.#by0, this.#bx1, this.#by1);
		this.#bx0 = this.#by0 = Infinity;
		this.#bx1 = this.#by1 = -Infinity;
		return rec;
	}

	/** @internal Finishes the record started by beginRecord(). */
	endRecord(_control, rec) {
		this.#recStack.pop();
		rec.qEnd = this.#quadCount;
		rec.svEnd = this.#slugVCount;
		rec.siEnd = this.#slugICount;
		rec.prims = this.#primCount - rec.primStart;
		rec.frame = this.#frame;
		rec.bx0 = this.#bx0; rec.by0 = this.#by0; rec.bx1 = this.#bx1; rec.by1 = this.#by1;
		const saved = this.#boundsStack;
		this.#by1 = Math.max(saved.pop(), rec.by1);
		this.#bx1 = Math.max(saved.pop(), rec.bx1);
		this.#by0 = Math.min(saved.pop(), rec.by0);
		this.#bx0 = Math.min(saved.pop(), rec.bx0);

		const segments = (rec.segments ??= []);
		segments.length = 0;
		const batches = this.#batches;
		for (let i = rec.batchIndex; i < batches.length; i++) {
			const b = batches[i];
			if (b.kind === 'quad') {
				const from = Math.max(b.first, rec.qStart), to = Math.min(b.first + b.count, rec.qEnd);
				if (to > from) segments.push({ kind: 'quad', bindGroup: b.bindGroup, variant: b.variant, count: to - from });
			} else {
				const iFrom = Math.max(b.firstI, rec.siStart), iTo = Math.min(b.firstI + b.iCount, rec.siEnd);
				if (iTo > iFrom) {
					const vFrom = Math.max(b.firstV, rec.svStart), vTo = Math.min(b.firstV + b.vCount, rec.svEnd);
					segments.push({ kind: 'slug', source: b.source, shaderFlags: b.shaderFlags, scissor: b.scissor, vCount: vTo - vFrom, iCount: iTo - iFrom });
				}
			}
		}
		this.#recStack.at(-1)?.children.push(rec);
	}

	#context(rec, control) {
		const f = this.scale * this.pixelRatio;
		rec.ox = this.offsetX + control._x; rec.oy = this.offsetY + control._y;
		rec.cx = this.clipX; rec.cy = this.clipY; rec.cw = this.clipW; rec.ch = this.clipH;
		rec.dx0 = Math.round(this.clipX * f); rec.dy0 = Math.round(this.clipY * f);
		rec.dx1 = Math.round((this.clipX + this.clipW) * f); rec.dy1 = Math.round((this.clipY + this.clipH) * f);
		rec.opacity = this.opacity;
		rec.f = f;
		rec.gen = this.#generation;
	}

	#noteCut(sides, cx0, cy0, cx1, cy1) {
		const stack = this.#recStack;
		for (let i = stack.length - 1; i >= 0 && sides; i--) {
			const rec = stack[i];
			if ((sides & 1) && cx0 !== rec.dx0) sides &= ~1;
			if ((sides & 2) && cy0 !== rec.dy0) sides &= ~2;
			if ((sides & 4) && cx1 !== rec.dx1) sides &= ~4;
			if ((sides & 8) && cy1 !== rec.dy1) sides &= ~8;
			rec.cut |= sides;
		}
	}

	noteClipped(sides) {
		if (!this.#recStack.length) return;
		const f = this.scale * this.pixelRatio;
		this.#noteCut(sides, Math.round(this.clipX * f), Math.round(this.clipY * f), Math.round((this.clipX + this.clipW) * f), Math.round((this.clipY + this.clipH) * f));
	}

	/**
	 * @internal Copies the quads and OpenSlug vertices/indices of an unchanged subtree
	 * from the previous frame, shifting positions in place when the control moved by
	 * whole device pixels.
	 */
	replay(control) {
		const rec = control._replay;
		if (!rec || rec.renderer !== this || !rec.valid || rec.frame !== this.#frame - 1 || this.#targetStack.length) return false;
		if (control._paintStamp > rec.stamp || State.forced > rec.stamp || rec.gen !== this.#generation) return false;
		const f = this.scale * this.pixelRatio;
		if (rec.opacity !== this.opacity || rec.f !== f) return false;
		const dx = (this.offsetX + control._x) - rec.ox, dy = (this.offsetY + control._y) - rec.oy;
		let sx = 0, sy = 0, moved = false;
		if (dx !== 0 || dy !== 0 || rec.cx !== this.clipX || rec.cy !== this.clipY || rec.cw !== this.clipW || rec.ch !== this.clipH) {
			sx = dx * f; sy = dy * f;
			if (!Number.isInteger(sx) || !Number.isInteger(sy)) return false;
			const cx0 = Math.round(this.clipX * f), cy0 = Math.round(this.clipY * f);
			const cx1 = Math.round((this.clipX + this.clipW) * f), cy1 = Math.round((this.clipY + this.clipH) * f);
			if (rec.cut & 5) { if (sx !== 0 || rec.dx0 !== cx0 || rec.dx1 !== cx1) return false; }
			else if (rec.bx0 + sx < cx0 || rec.bx1 + sx > cx1) return false;
			if (rec.cut & 10) { if (sy !== 0 || rec.dy0 !== cy0 || rec.dy1 !== cy1) return false; }
			else if (rec.by0 + sy < cy0 || rec.by1 + sy > cy1) return false;
			moved = true;
		}

		const qn = rec.qEnd - rec.qStart, qStart = this.#quadCount;
		if (qn > 0) {
			this.#reserveQuad(qn);
			const F = this.#cur.f32;
			F.set(this.#prev.f32.subarray(rec.qStart * W, rec.qEnd * W), qStart * W);
			if (sx !== 0 || sy !== 0) {
				for (let i = qStart * W, end = (qStart + qn) * W; i < end; i += W) {
					F[i] += sx; F[i + 1] += sy; F[i + 2] += sx; F[i + 3] += sy;
				}
			}
		}

		const svn = rec.svEnd - rec.svStart, sin = rec.siEnd - rec.siStart;
		const svStart = this.#slugVCount, siStart = this.#slugICount;
		if (svn > 0 && sin > 0) {
			this.#reserveSlug(svn, sin);
			this.#slugCur.u8.set(this.#slugPrev.u8.subarray(rec.svStart * SLUG_VERTEX_STRIDE, rec.svEnd * SLUG_VERTEX_STRIDE), svStart * SLUG_VERTEX_STRIDE);
			if (sx !== 0 || sy !== 0) {
				const F = this.#slugCur.f32;
				for (let w = svStart * SLUG_VERTEX_WORDS, end = (svStart + svn) * SLUG_VERTEX_WORDS; w < end; w += SLUG_VERTEX_WORDS) {
					F[w] += sx;
					F[w + 1] += sy;
				}
			}
			const srcIdx = this.#slugPrev.idx, dstIdx = this.#slugCur.idx;
			const deltaV = svStart - rec.svStart;
			for (let i = 0; i < sin; i++) dstIdx[siStart + i] = srcIdx[rec.siStart + i] + deltaV;
		}

		const segs = rec.segments;
		for (let i = 0; i < segs.length; i++) {
			const seg = segs[i];
			if (seg.kind === 'quad') {
				this.#appendQuad(seg.bindGroup, seg.variant, seg.count);
			} else {
				// Keep LRU polyline textures alive while still referenced by replayed controls.
				if (seg.source && typeof seg.source === 'object' && 'usedFrame' in seg.source) {
					seg.source.usedFrame = this.#frame;
				}
				const sc = seg.scissor && (sx !== 0 || sy !== 0)
					? [seg.scissor[0] + sx, seg.scissor[1] + sy, seg.scissor[2], seg.scissor[3]]
					: seg.scissor;
				this.#appendSlug(seg.source, seg.shaderFlags, sc, seg.vCount, seg.iCount);
			}
		}

		if (moved) this.#shift(rec, dx, dy, sx, sy, true, control);
		this.#relocate(rec, qStart - rec.qStart, svStart - rec.svStart, siStart - rec.siStart);
		if (rec.bx0 < this.#bx0) this.#bx0 = rec.bx0;
		if (rec.by0 < this.#by0) this.#by0 = rec.by0;
		if (rec.bx1 > this.#bx1) this.#bx1 = rec.bx1;
		if (rec.by1 > this.#by1) this.#by1 = rec.by1;
		if (rec.cut) this.#noteCut(rec.cut, rec.dx0, rec.dy0, rec.dx1, rec.dy1);
		this.#primCount += rec.prims;
		this.#replayed += rec.prims;
		this.#recStack.at(-1)?.children.push(rec);
		return true;
	}

	#relocate(rec, qDelta, svDelta, siDelta) {
		rec.qStart += qDelta;
		rec.qEnd += qDelta;
		rec.svStart += svDelta;
		rec.svEnd += svDelta;
		rec.siStart += siDelta;
		rec.siEnd += siDelta;
		rec.frame = this.#frame;
		for (const child of rec.children) this.#relocate(child, qDelta, svDelta, siDelta);
	}

	#shift(rec, dx, dy, sx, sy, top, control = null) {
		if (top) {
			this.#context(rec, control);
		} else {
			rec.ox += dx; rec.oy += dy; rec.cx += dx; rec.cy += dy;
			rec.dx0 += sx; rec.dx1 += sx; rec.dy0 += sy; rec.dy1 += sy;
		}
		rec.bx0 += sx; rec.bx1 += sx; rec.by0 += sy; rec.by1 += sy;
		for (const child of rec.children) this.#shift(child, dx, dy, sx, sy, false);
	}

	// ------------------------------------------------------------------------------------------
	// Renderer interface

	begin() {
		if (this.#shapeCache.resetIfNeeded()) this.#generation++;
		this.#shapeCache.beginFrame();
		const qSwap = this.#prev; this.#prev = this.#cur; this.#cur = qSwap;
		const sSwap = this.#slugPrev; this.#slugPrev = this.#slugCur; this.#slugCur = sSwap;
		this.#frame++;
		this.#quadCount = 0;
		this.#slugVCount = 0;
		this.#slugICount = 0;
		this.#primCount = 0;
		this.#batches = [];
		this.#batch = null;
		this.#frameTargets.length = 0;
		this.#recStack.length = 0;
		this.#boundsStack.length = 0;
		this.#replayed = 0;
	}

	#useLinear(format) {
		return this.colorSpace === 'linear' || (this.colorSpace === 'auto' && /-srgb$/.test(format));
	}

	#resolveSlugTextures(source, shapeTextures) {
		if (source === SHAPE_ATLAS) return shapeTextures;
		if (source && typeof source === 'object') {
			if ('kind' in source && source.kind === 'font') return this.#slug.uploadFont(source).gpu;
			if ('album' in source) {
				if (!source.gpu) source.gpu = this.#slug.createTextures(source.album.textures, 'gwen-slug-polyline');
				return source.gpu;
			}
		}
		return shapeTextures;
	}

	end() {
		if (this.#lost || this.#destroyed) return;
		const device = this.device;
		const out = this.output ?? {};
		let view = out.view, width = out.width, height = out.height, format = out.format ?? this.format;
		if (!view) {
			if (!this.context) throw new Error('WebGPURenderer: nothing to draw into. Create it with WebGPURenderer.create(canvasElement), or set renderer.output for the frame.');
			const texture = this.context.getCurrentTexture();
			view = texture.createView();
			width = texture.width;
			height = texture.height;
			format = texture.format;
		}
		const mainLinear = this.#useLinear(format);
		this.#setView(this.#mainView, width, height, mainLinear);

		// Upload non-Slug quad instances if any were emitted this frame.
		const quadBytes = this.#quadCount * INSTANCE_BYTES;
		if (quadBytes > 0) {
			if (!this.#gpuBuffer || this.#gpuBuffer.size < quadBytes) {
				this.#gpuBuffer?.destroy();
				this.#gpuBuffer = device.createBuffer({
					label: 'gwen-instances',
					size: this.#cur.capacity * INSTANCE_BYTES,
					usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
				});
			}
			device.queue.writeBuffer(this.#gpuBuffer, 0, this.#cur.f32.buffer, 0, quadBytes);
		}

		// Queue all OpenSlug batches across offscreen caches and main pass into OpenSlugRenderer.
		const slug = this.#slug;
		slug.beginFrame();
		const hasSlug = this.#slugICount > 0;
		const shapeTextures = hasSlug ? this.#shapeCache.ensureTextures(slug) : null;
		const slugVerts = this.#slugCur.u8, slugIndices = this.#slugCur.idx;

		const queuePassSlug = (batches, targetW, targetH) => {
			if (!hasSlug || !batches.length) return;
			const mvp = mat4Ortho(0, targetW, targetH, 0);
			for (let i = 0; i < batches.length; i++) {
				const b = batches[i];
				if (b.kind !== 'slug') continue;
				let scissor;
				if (b.scissor) {
					const sx0 = Math.max(0, Math.min(targetW, Math.floor(b.scissor[0])));
					const sy0 = Math.max(0, Math.min(targetH, Math.floor(b.scissor[1])));
					const sx1 = Math.max(sx0, Math.min(targetW, Math.ceil(b.scissor[0] + b.scissor[2])));
					const sy1 = Math.max(sy0, Math.min(targetH, Math.ceil(b.scissor[1] + b.scissor[3])));
					if (sx1 <= sx0 || sy1 <= sy0) { b.slugIdx = -1; continue; }
					scissor = /** @type {const} */ ([sx0, sy0, sx1 - sx0, sy1 - sy0]);
				}
				const textures = this.#resolveSlugTextures(b.source, shapeTextures);
				b.slugIdx = slug.drawSubMesh(
					textures,
					slugVerts,
					b.firstV,
					b.vCount,
					slugIndices,
					b.firstI,
					b.iCount,
					{
						mvp,
						viewportWidth: targetW,
						viewportHeight: targetH,
						shaderFlags: b.shaderFlags,
						scissorRect: scissor,
					},
					b.firstV,
					false,
				);
			}
		};

		for (const target of this.#frameTargets) queuePassSlug(target.batches, target.width, target.height);
		queuePassSlug(this.#batches, width, height);
		if (hasSlug) slug.flushFrame();

		const encoder = out.encoder ?? device.createCommandEncoder({ label: 'gwen' });
		const timer = !out.encoder && this.gpuTimer?.device === device ? this.gpuTimer : null;
		let drawCalls = 0, slugDrawCalls = 0, slugFlagsMask = 0;

		const run = (targetView, clearValue, targetFormat, targetLinear, targetW, targetH, viewBinding, batches) => {
			const pass = encoder.beginRenderPass({
				colorAttachments: [{ view: targetView, clearValue: clearValue ?? undefined, loadOp: clearValue ? 'clear' : 'load', storeOp: 'store' }],
				timestampWrites: timer?.timestampWrites('gui'),
			});
			if (batches.length) {
				let mode = null, quadVariant = null;
				for (let i = 0; i < batches.length; i++) {
					const b = batches[i];
					if (b.kind === 'quad') {
						if (mode !== 'quad') {
							pass.setBindGroup(0, viewBinding.bindGroup);
							pass.setVertexBuffer(0, this.#gpuBuffer);
							mode = 'quad';
							quadVariant = null;
						}
						if (b.variant !== quadVariant) {
							quadVariant = b.variant;
							pass.setPipeline(this.#pipeline(quadVariant, targetFormat));
						}
						pass.setBindGroup(1, b.bindGroup);
						pass.draw(4, b.count, 0, b.first);
						drawCalls++;
					} else if (b.slugIdx >= 0) {
						// Coalesce consecutive OpenSlug batches into one renderRange() call.
						const startIdx = b.slugIdx;
						let endIdx = startIdx + 1;
						slugFlagsMask |= b.shaderFlags;
						while (i + 1 < batches.length && batches[i + 1].kind === 'slug') {
							const next = batches[i + 1];
							if (next.slugIdx < 0) { i++; continue; }
							if (next.slugIdx !== endIdx) break;
							slugFlagsMask |= next.shaderFlags;
							endIdx++;
							i++;
						}
						const s = slug.renderRange(pass, startIdx, endIdx, {
							format: targetFormat,
							linearVertexColor: targetLinear,
							viewportWidth: targetW,
							viewportHeight: targetH,
						});
						drawCalls += s.drawCalls;
						slugDrawCalls += s.drawCalls;
						mode = 'slug';
					}
				}
			}
			pass.end();
		};

		for (const target of this.#frameTargets) {
			run(target.view, { r: 0, g: 0, b: 0, a: 0 }, CACHE_FORMAT, false, target.width, target.height, target.viewBinding, target.batches);
			target.batches = [];
		}
		const clear = 'clearColor' in out ? out.clearColor : this.clearColor;
		run(view, clear, format, mainLinear, width, height, this.#mainView, this.#batches);
		if (!out.encoder) {
			timer?.resolve(encoder);
			device.queue.submit([encoder.finish()]);
			timer?.collect();
		}
		this.stats.gpuMs = this.gpuTimer ? this.gpuTimer.get('gui') : NaN;
		this.stats.quads = this.#primCount;
		this.stats.drawCalls = drawCalls;
		this.stats.passes = this.#frameTargets.length + 1;
		this.stats.replayed = this.#replayed;
		this.stats.bytes = quadBytes + this.#slugVCount * SLUG_VERTEX_STRIDE + this.#slugICount * 4;
		this.stats.slugVertices = this.#slugVCount;
		this.stats.slugTriangles = Math.floor(this.#slugICount / 3);
		this.stats.slugDrawCalls = slugDrawCalls;
		this.stats.slugShaderFlags = slugFlagsMask;
		this.#frameTargets.length = 0;
	}

	// ------------------------------------------------------------------------------------------
	// OpenSlug shape & rectangle primitives

	drawFilledRect(x, y, w, h) {
		const [x0, y0, x1, y1] = this.#snap(x, y, w, h);
		const c = this.color.rgba;
		this.#emitSolidRect(x0, y0, x1, y1, c, c, c, c);
	}

	drawGradientRect(x, y, w, h, c00, c10, c01, c11) {
		const k00 = c00.rgba, k10 = c10.rgba, k01 = c01.rgba, k11 = c11.rgba;
		// 1D vertical or horizontal linear gradients render natively through OpenSlug.
		if ((k00 === k10 && k01 === k11) || (k00 === k01 && k10 === k11)) {
			const [x0, y0, x1, y1] = this.#snap(x, y, w, h);
			this.#emitSolidRect(x0, y0, x1, y1, k00, k10, k01, k11);
			return;
		}
		// True 4-corner bilinear gradients (e.g. HSV saturation/value box) evaluate bilinearly in fragment stage.
		const r = this.#white;
		this.#quad(r, x, y, w, h, r.u0, r.v0, r.u1, r.v1, k00, k10, k01, k11);
	}

	drawTexturedRect(texture, x, y, w, h, u1 = 0, v1 = 0, u2 = 1, v2 = 1) {
		const r = texture?.data;
		if (!r) {
			if (texture?.failed) this.drawMissingImage(x, y, w, h);
			return;
		}
		const c = this.color.rgba, du = r.u1 - r.u0, dv = r.v1 - r.v0;
		let clamp = null;
		const k = this.uvClamp;
		if (k) {
			const hu = r.texelU * 0.5, hv = r.texelV * 0.5;
			clamp = [r.u0 + du * k[0] + hu, r.v0 + dv * k[1] + hv, r.u0 + du * k[2] - hu, r.v0 + dv * k[3] - hv];
		}
		this.#quad(r, x, y, w, h, r.u0 + du * u1, r.v0 + dv * v1, r.u0 + du * u2, r.v0 + dv * v2, c, c, c, c, clamp);
	}

	drawRoundedRect(x, y, w, h, radius, fill, border = null, borderWidth = 0, fillBottom = null) {
		const [x0, y0, x1, y1] = this.#snap(x, y, w, h);
		const dw = x1 - x0, dh = y1 - y0;
		if (dw <= 0 || dh <= 0) return;
		const f = this.scale * this.pixelRatio;
		const r = Math.max(0, Math.min(radius * f, dw / 2, dh / 2));
		const bw = border && borderWidth > 0 ? Math.max(1, Math.round(borderWidth * f)) : 0;

		if (r < 0.25 && bw === 0) {
			if (!fill) return;
			const top = fill.rgba, bottom = fillBottom ? fillBottom.rgba : top;
			this.#emitSolidRect(x0, y0, x1, y1, top, top, bottom, bottom);
			return;
		}

		if (fill && fill.a > 0) {
			const opaqueBorder = bw > 0 && border.a === 255 && this.opacity >= 1;
			// Under an opaque border, tuck the fill halfway under the border to avoid any inner AA seam.
			const inset = bw > 0 ? (opaqueBorder ? bw * 0.5 : bw) : 0;
			const fw = dw - inset * 2, fh = dh - inset * 2;
			if (fw > 0 && fh > 0) {
				const fr = Math.max(0, r - inset);
				const topRgba = fill.rgba;
				const botRgba = fillBottom ? fillBottom.rgba : topRgba;
				if (fr < 0.25 && !bw) {
					this.#emitSolidRect(x0 + inset, y0 + inset, x1 - inset, y1 - inset, topRgba, topRgba, botRgba, botRgba);
				} else {
					const { shape, scale, nh } = this.#shapeCache.roundedRect(fw, fh, fr);
					const grad = botRgba !== topRgba
						? { color2: rgbaToColorRGBA(this.opacity < 1 ? mulAlpha(botRgba, this.opacity) : botRgba), y0: 0, y1: nh }
						: undefined;
					this.#emitSlugShape(shape, { m00: scale, m01: 0, m10: 0, m11: scale, tx: x0 + inset, ty: y0 + inset }, topRgba, grad);
				}
			}
		}

		if (bw > 0 && border.a > 0) {
			const { shape, scale } = this.#shapeCache.roundedRectRing(dw, dh, r, bw);
			this.#emitSlugShape(shape, { m00: scale, m01: 0, m10: 0, m11: scale, tx: x0, ty: y0 }, border.rgba);
		}
	}

	drawCircle(cx, cy, radius, fill, border = null, borderWidth = 0) {
		const f = this.scale * this.pixelRatio;
		const dcx = (cx + this.offsetX) * f, dcy = (cy + this.offsetY) * f, dr = radius * f;
		if (dr <= 0) return;
		const bw = border && borderWidth > 0 ? Math.max(1, borderWidth * f) : 0;

		if (fill && fill.a > 0) {
			const opaqueBorder = bw > 0 && border.a === 255 && this.opacity >= 1;
			const fr = bw > 0 ? dr - (opaqueBorder ? bw * 0.5 : bw) : dr;
			if (fr > 0) {
				this.#emitSlugShape(this.#shapeCache.unitCircle, { m00: fr, m01: 0, m10: 0, m11: fr, tx: dcx, ty: dcy }, fill.rgba);
			}
		}

		if (bw > 0 && border.a > 0) {
			const shape = this.#shapeCache.circleRing(dr, bw);
			this.#emitSlugShape(shape, { m00: dr, m01: 0, m10: 0, m11: dr, tx: dcx, ty: dcy }, border.rgba);
		}
	}

	drawShadow(x, y, w, h, radius, blur, color) {
		const f = this.scale * this.pixelRatio;
		const sx = (x + this.offsetX) * f, sy = (y + this.offsetY) * f, sw = w * f, sh = h * f;
		const soft = Math.max(0.5, blur * f);
		const x0 = Math.floor(sx - soft), y0 = Math.floor(sy - soft);
		const x1 = Math.ceil(sx + sw + soft), y1 = Math.ceil(sy + sh + soft);
		const c = color.rgba;
		const r = Math.max(0, Math.min(radius * f, sw / 2, sh / 2));
		this.#emitQuad(this.#white.bindGroup, MAIN, x0, y0, x1, y1, 0, 0, x1 - x0, y1 - y0, c, c, c, c,
			sx + sw / 2 - x0, sy + sh / 2 - y0, sw / 2, sh / 2, r, 0, soft, KIND_SHADOW);
	}

	drawLine(x0, y0, x1, y1, width, color) {
		if (!color || color.a === 0) return;
		const f = this.scale * this.pixelRatio;
		const ax = (x0 + this.offsetX) * f, ay = (y0 + this.offsetY) * f;
		const bx = (x1 + this.offsetX) * f, by = (y1 + this.offsetY) * f;
		const hw = Math.max(width * f, 1) * 0.5;
		const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy);
		if (len < 1e-3) {
			this.#emitSlugShape(this.#shapeCache.unitCircle, { m00: hw, m01: 0, m10: 0, m11: hw, tx: ax, ty: ay }, color.rgba);
			return;
		}
		const ux = dx / len, uy = dy / len;
		const { shape, scale } = this.#shapeCache.capsule(len, hw);
		this.#emitSlugShape(shape, { m00: ux * scale, m01: -uy * scale, m10: uy * scale, m11: ux * scale, tx: ax, ty: ay }, color.rgba);
	}

	drawPolyline(points, width, color) {
		if (!points || points.length < 4 || !color || color.a === 0) return;
		if (points.length === 4) {
			this.drawLine(points[0], points[1], points[2], points[3], width, color);
			return;
		}
		const f = this.scale * this.pixelRatio;
		const ox = this.offsetX, oy = this.offsetY;
		const dw = Math.max(width * f, 1);
		const dpts = new Array(points.length);
		for (let i = 0; i < points.length; i += 2) {
			dpts[i] = (points[i] + ox) * f;
			dpts[i + 1] = (points[i + 1] + oy) * f;
		}

		// Short UI symbols (chevrons, checkmarks): cached normalized shape in shared UI atlas.
		if (points.length <= 12) {
			const { shape, minX, minY, scale } = this.#shapeCache.shortPolyline(dpts, dw);
			this.#emitSlugShape(shape, { m00: scale, m01: 0, m10: 0, m11: scale, tx: minX, ty: minY }, color.rgba);
			return;
		}

		// Longer polylines (plots, curve editors): OpenSlug direct-stroke (`SLUG_STROKE`) ribbons.
		const c = this.opacity < 1 ? mulAlpha(color.rgba, this.opacity) : color.rgba;
		if ((c >>> 24) === 0) return;
		const cx0 = Math.round(this.clipX * f), cy0 = Math.round(this.clipY * f);
		const cx1 = Math.round((this.clipX + this.clipW) * f), cy1 = Math.round((this.clipY + this.clipH) * f);
		if (cx1 <= cx0 || cy1 <= cy0) {
			this.#noteCut(15, cx0, cy0, cx1, cy1);
			return;
		}

		const { entry, album, minX, minY, maxX, maxY } = this.#shapeCache.longPolyline(dpts, dw, c, this.#slug);
		const pad = dw * 0.5 + 1;
		const bx0 = minX - pad, by0 = minY - pad, bx1 = maxX + pad, by1 = maxY + pad;
		const cut = (bx0 < cx0 ? 1 : 0) | (by0 < cy0 ? 2 : 0) | (bx1 > cx1 ? 4 : 0) | (by1 > cy1 ? 8 : 0);
		if (cut) {
			this.#noteCut(cut, cx0, cy0, cx1, cy1);
			if (bx1 <= cx0 || by1 <= cy0 || bx0 >= cx1 || by0 >= cy1) return;
		}
		const rx0 = Math.max(bx0, cx0), ry0 = Math.max(by0, cy0);
		const rx1 = Math.min(bx1, cx1), ry1 = Math.min(by1, cy1);
		if (rx0 < this.#bx0) this.#bx0 = rx0;
		if (ry0 < this.#by0) this.#by0 = ry0;
		if (rx1 > this.#bx1) this.#bx1 = rx1;
		if (ry1 > this.#by1) this.#by1 = ry1;

		const mesh = buildAlbumMesh(album, { x: minX, y: minY });
		const scissor = cut ? [cx0, cy0, cx1 - cx0, cy1 - cy0] : null;
		this.#appendSlugMesh(entry, mesh, this.slugSupersample ? ShaderFlags.Super : 0, scissor);
		this.#primCount++;
	}

	drawArc(cx, cy, radius, a0, a1, width, color) {
		if (!color || color.a === 0) return;
		const f = this.scale * this.pixelRatio;
		const dcx = (cx + this.offsetX) * f, dcy = (cy + this.offsetY) * f, dr = radius * f;
		const sweep = Math.abs(a1 - a0);
		if (dr <= 0 || sweep < 1e-5) return;
		const dw = Math.max(width * f, 1);
		const start = a0 <= a1 ? a0 : a1;
		const shape = this.#shapeCache.circularArc(sweep, dw / dr);
		const cos = Math.cos(start) * dr, sin = Math.sin(start) * dr;
		this.#emitSlugShape(shape, { m00: cos, m01: -sin, m10: sin, m11: cos, tx: dcx, ty: dcy }, color.rgba);
	}

	// ------------------------------------------------------------------------------------------
	// application textures

	#viewers = new WeakMap();

	drawTextureView(texture, x, y, w, h, u1 = 0, v1 = 0, u2 = 1, v2 = 1, options = {}) {
		const entry = this.#viewerEntry(texture, options);
		if (!entry) return this.drawMissingImage(x, y, w, h);
		const [x0, y0, x1, y1] = this.#snap(x, y, w, h);
		const c = this.color.rgba;
		if (options.flipY) [v1, v2] = [v2, v1];
		this.#emitQuad(entry.bindGroup, entry.variant, x0, y0, x1, y1, u1, v1, u2, v2, c, c, c, c);
	}

	#viewerEntry(texture, options) {
		if (!texture || typeof texture.createView !== 'function' || !(texture.usage & GPUTextureUsage.TEXTURE_BINDING)) return null;
		const fmt = texture.format;
		const kind = fmt.startsWith('depth') ? 'depth' : fmt === 'stencil8' || fmt.endsWith('uint') ? 'uint' : fmt.endsWith('sint') ? 'sint' : 'float';
		const dim = texture.sampleCount > 1 ? 'ms' : texture.dimension === '3d' ? '3d' : '2d';
		const variant = `${kind}-${dim}`;
		if (!VIEWER_TYPES[variant]) return null;
		const mip = Math.min(Math.max(0, options.mip | 0), texture.mipLevelCount - 1);
		const layers = dim === '3d' ? Math.max(1, texture.depthOrArrayLayers >> mip) : texture.depthOrArrayLayers;
		const layer = Math.min(Math.max(0, options.layer | 0), layers - 1);
		const defaultMax = kind === 'uint' ? (fmt === 'stencil8' || fmt.includes('8') ? 255 : 65535) : kind === 'sint' ? 127 : 1;
		const opts = [
			CHANNELS[options.channels ?? 'rgba'] ?? 0, options.srgb ? 1 : 0, options.checker ? 1 : 0, dim === '3d' ? layer : 0,
			options.exposure ?? 0, options.rangeMin ?? 0, options.rangeMax ?? defaultMax,
		];
		const key = `${mip}|${dim === '3d' ? 0 : layer}|${opts.join(',')}`;
		let map = this.#viewers.get(texture);
		if (!map) this.#viewers.set(texture, (map = new Map()));
		let entry = map.get(key);
		if (entry) return entry;
		if (map.size > 32) {
			for (const e of map.values()) e.buffer.destroy();
			map.clear();
		}
		const buffer = this.device.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
		const data = new ArrayBuffer(32), u = new Uint32Array(data), fl = new Float32Array(data);
		u[0] = opts[0]; u[1] = opts[1]; u[2] = opts[2]; u[3] = opts[3];
		fl[4] = opts[4]; fl[5] = opts[5]; fl[6] = opts[6];
		this.device.queue.writeBuffer(buffer, 0, data);
		const view = texture.createView({
			dimension: dim === '3d' ? '3d' : '2d',
			baseMipLevel: mip,
			mipLevelCount: 1,
			...(dim === '3d' ? {} : { baseArrayLayer: layer, arrayLayerCount: 1 }),
			aspect: kind === 'depth' ? 'depth-only' : fmt === 'stencil8' || fmt.includes('stencil8') ? 'stencil-only' : 'all',
		});
		const bindGroup = this.device.createBindGroup({
			layout: this.#viewer(variant).layout,
			entries: [{ binding: 0, resource: view }, { binding: 1, resource: { buffer } }],
		});
		entry = { bindGroup, buffer, variant };
		map.set(key, entry);
		return entry;
	}

	// ------------------------------------------------------------------------------------------
	// raster textures

	#textures = new Map();

	/**
	 * @param {string|ImageBitmap|HTMLImageElement|HTMLCanvasElement|OffscreenCanvas|ImageData|Blob} source
	 * @param {{ readable?: boolean, atlas?: boolean }} [options] `readable` keeps the pixels for pixelColour()
	 */
	loadTexture(source, options = {}) {
		const name = typeof source === 'string' ? source : '';
		if (name) {
			const shared = this.#textures.get(name);
			if (shared) { shared.refs++; return shared; }
		}
		const texture = new Texture(name);
		if (name) this.#textures.set(name, texture);
		texture.ready = this.#load(texture, source, options).then(
			() => { texture.loaded = true; },
			error => { texture.failed = true; texture.error = error; },
		).then(() => { texture.onLoad.call(texture); return texture; });
		return texture;
	}

	async #load(texture, source, { readable = false, atlas = true }) {
		let image = source;
		if (typeof source === 'string') image = await fetchImage(source);
		else if (source instanceof Blob || (typeof ImageData !== 'undefined' && source instanceof ImageData)) image = await createImageBitmap(source);
		const w = image.naturalWidth ?? image.width, h = image.naturalHeight ?? image.height;
		if (!w || !h) throw new Error('Image has no size.');
		texture.width = w;
		texture.height = h;
		if (readable) {
			const ctx = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true });
			ctx.drawImage(image, 0, 0);
			texture.pixels = ctx.getImageData(0, 0, w, h);
		}
		if (texture.refs <= 0) return;
		texture.source = image instanceof ImageBitmap ? image : await createImageBitmap(image);
		if (atlas && w <= ATLAS_MAX_ITEM && h <= ATLAS_MAX_ITEM) {
			texture.data = this.#atlasRegion(texture.source, w, h);
			this.#atlasTextures.add(texture);
		} else {
			texture.data = this.#ownRegion(texture.source, w, h);
			this.#ownTextures.add(texture);
		}
	}

	freeTexture(texture) {
		if (!texture || --texture.refs > 0) return;
		if (texture.name) this.#textures.delete(texture.name);
		this.#atlasTextures.delete(texture);
		this.#ownTextures.delete(texture);
		texture.source?.close?.();
		texture.source = null;
		texture.data?.own?.destroy();
		texture.data = null;
	}

	// ------------------------------------------------------------------------------------------
	// OpenSlug text measurement and rendering (exclusive — zero Canvas2D glyph rasterisation)

	#resolveFace(font) {
		const cached = font.data;
		if (cached && cached.owner === this && cached.generation === this.#fonts.generation && cached.bold === font.bold && cached.face === font.facename) {
			return cached.slugFace;
		}
		const slugFace = this.#fonts.resolve(font);
		if (slugFace) {
			font.data = { owner: this, generation: this.#fonts.generation, bold: font.bold, face: font.facename, slugFace };
		}
		return slugFace;
	}

	#textShaderFlags(baseFlags, font, face) {
		// GWEN text always uses OpenSlug adaptive supersampling (ShaderFlags.Super).
		let flags = baseFlags | ShaderFlags.Super;
		const wantWeight = !!font.opticalWeight
			|| this.slugWeight === true
			|| (this.slugWeight === 'auto' && this.#useLinear(this.output?.format ?? this.format))
			|| (font.bold && (face.font.metrics.weightClass ?? 400) < 600);
		if (wantWeight) flags |= ShaderFlags.Weight;
		return flags & 0xff;
	}

	measureText(font, text) {
		const face = this.#resolveFace(font);
		const f = this.scale * this.pixelRatio;
		const fontSizePx = font.size * f;
		if (!face) {
			return new Point(Math.ceil(text.length * font.size * 0.55) + (text.length ? 1 : 0), Math.ceil(font.size * 1.25));
		}
		const ascentPx = Math.ceil(face.ascentEm * fontSizePx);
		const descentPx = Math.ceil(face.descentEm * fontSizePx);
		const widthPx = text ? face.shape(text, this.#fonts.fallbacks, false).advanceEm * fontSizePx : 0;
		return new Point(Math.ceil(widthPx / f) + (text.length ? 1 : 0), Math.ceil((ascentPx + descentPx) / f));
	}

	textOffsets(font, text) {
		const out = new Float32Array(text.length + 1);
		if (!text) return out;
		const face = this.#resolveFace(font);
		if (!face) {
			const adv = font.size * 0.55;
			for (let i = 1; i <= text.length; i++) out[i] = i * adv;
			return out;
		}
		const shape = face.shape(text, this.#fonts.fallbacks, true);
		const s = font.size;
		if (shape.complex) {
			for (let i = 1; i <= text.length; i++) {
				out[i] = face.measureComplexEm(text.slice(0, i), this.#fonts.fallbacks) * s;
			}
			return out;
		}
		const { pensEm, advEm, index, isSurrogate, count } = shape;
		for (let k = 0; k < count; k++) {
			const i = index[k], end = (pensEm[k] + advEm[k]) * s;
			out[i + 1] = end;
			if (isSurrogate[k]) out[i + 2] = end;
		}
		return out;
	}

	renderText(font, x, y, text) {
		if (!text) return;
		const face = this.#resolveFace(font);
		if (!face) return;

		const f = this.scale * this.pixelRatio;
		const fontSizePx = font.size * f;
		const ascentPx = Math.ceil(face.ascentEm * fontSizePx);
		const descentPx = Math.ceil(face.descentEm * fontSizePx);
		const h = ascentPx + descentPx;
		const px = (x + this.offsetX) * f;
		const py = Math.round((y + this.offsetY) * f);
		const baselineY = py + ascentPx;

		const cx0 = Math.round(this.clipX * f), cy0 = Math.round(this.clipY * f);
		const cx1 = Math.round((this.clipX + this.clipW) * f), cy1 = Math.round((this.clipY + this.clipH) * f);
		if (py >= cy1 || py + h <= cy0 || cx1 <= cx0) {
			this.#noteCut((py + h <= cy0 ? 2 : 0) | (py >= cy1 ? 8 : 0) | (cx1 <= cx0 ? 5 : 0), cx0, cy0, cx1, cy1);
			return;
		}

		const c = this.opacity < 1 ? mulAlpha(this.color.rgba, this.opacity) : this.color.rgba;
		if ((c >>> 24) === 0) return;

		const shape = face.shape(text, this.#fonts.fallbacks, true);
		if (shape.complex) {
			const clipBox = { minX: cx0, minY: cy0, maxX: cx1, maxY: cy1 };
			const laid = layoutText(face.font, text, {
				fontSize: fontSizePx,
				yDown: true,
				richText: false,
				originX: px,
				originY: baselineY,
				color: rgbaToColorRGBA(c),
				fallbackFonts: this.#fonts.fallbacks.map(fb => fb.font),
				clipBox,
			});
			const b = laid.bounds;
			if (b.minX < cx0 || b.minY < cy0 || b.maxX > cx1 || b.maxY > cy1) {
				this.#noteCut((b.minX < cx0 ? 1 : 0) | (b.minY < cy0 ? 2 : 0) | (b.maxX > cx1 ? 4 : 0) | (b.maxY > cy1 ? 8 : 0), cx0, cy0, cx1, cy1);
			}
			for (let i = 0; i < laid.batches.length; i++) {
				const batch = laid.batches[i];
				const bFace = this.#fonts.wrap(batch.font);
				this.#appendSlugMesh(batch.font, batch.mesh, this.#textShaderFlags(0, font, bFace), null);
			}
			const rx0 = Math.max(b.minX, cx0), ry0 = Math.max(b.minY, cy0);
			const rx1 = Math.min(b.maxX, cx1), ry1 = Math.min(b.maxY, cy1);
			if (rx1 > rx0 && ry1 > ry0) {
				if (rx0 < this.#bx0) this.#bx0 = rx0;
				if (ry0 < this.#by0) this.#by0 = ry0;
				if (rx1 > this.#bx1) this.#bx1 = rx1;
				if (ry1 > this.#by1) this.#by1 = ry1;
			}
			this.#primCount += Math.max(1, laid.glyphCount);
			return;
		}

		// Binary-search only the glyphs that can intersect [cx0, cx1].
		const { faces, gids, pensEm, count } = shape;
		const reachPx = face.reachEm * fontSizePx;
		let first = 0, last = count;
		if (px + reachPx < cx0) {
			const limitEm = (cx0 - px - reachPx) / fontSizePx;
			for (let lo = 0, hi = count; ; ) {
				if (lo >= hi) { first = lo; break; }
				const mid = (lo + hi) >> 1;
				if (pensEm[mid] < limitEm) lo = mid + 1; else hi = mid;
			}
		}
		if (px + shape.advanceEm * fontSizePx - reachPx > cx1) {
			const limitEm = (cx1 - px + reachPx) / fontSizePx;
			for (let lo = first, hi = count; ; ) {
				if (lo >= hi) { last = lo; break; }
				const mid = (lo + hi) >> 1;
				if (pensEm[mid] <= limitEm) lo = mid + 1; else hi = mid;
			}
		}
		if (first > 0 || last < count) this.#noteCut((first > 0 ? 1 : 0) | (last < count ? 4 : 0), cx0, cy0, cx1, cy1);
		if (last <= first) return;

		const invS = 1 / fontSizePx;
		const invNegS = -invS;
		let clipBox = null;
		let colorObj = null;

		const emitOne = (gFace, gid, gx, rgba, isColorLayer) => {
			const info = gFace.glyphInfo(gid);
			if (!info) return;
			const ox0 = gx + info.minX * fontSizePx;
			const ox1 = gx + info.maxX * fontSizePx;
			const oy0 = baselineY - info.maxY * fontSizePx;
			const oy1 = baselineY - info.minY * fontSizePx;

			const cut = (ox0 < cx0 ? 1 : 0) | (oy0 < cy0 ? 2 : 0) | (ox1 > cx1 ? 4 : 0) | (oy1 > cy1 ? 8 : 0);
			if (cut) {
				this.#noteCut(cut, cx0, cy0, cx1, cy1);
				if (ox1 <= cx0 || oy1 <= cy0 || ox0 >= cx1 || oy0 >= cy1) return;
				clipBox ??= { minX: cx0, minY: cy0, maxX: cx1, maxY: cy1 };
				const mb = this.#meshBuilder;
				mb.reset();
				const col = isColorLayer ? rgbaToColorRGBA(rgba) : (colorObj ??= rgbaToColorRGBA(c));
				mb.addShape(info.glyph, { m00: fontSizePx, m01: 0, m10: 0, m11: -fontSizePx, tx: gx, ty: baselineY }, col, undefined, clipBox);
				const mesh = mb.build();
				this.#appendSlugMesh(gFace.font, mesh, this.#textShaderFlags(0, font, gFace), null);
				const rx0 = Math.max(ox0, cx0), ry0 = Math.max(oy0, cy0);
				const rx1 = Math.min(ox1, cx1), ry1 = Math.min(oy1, cy1);
				if (rx0 < this.#bx0) this.#bx0 = rx0;
				if (ry0 < this.#by0) this.#by0 = ry0;
				if (rx1 > this.#bx1) this.#bx1 = rx1;
				if (ry1 > this.#by1) this.#by1 = ry1;
				this.#primCount++;
				return;
			}

			// Fast path: unclipped glyph written straight into `#slugCur` using precomputed Y-down miter normals.
			const nVerts = info.nVerts, tri = info.tri, iCount = tri.length;
			this.#reserveSlug(nVerts, iCount);
			const baseV = this.#slugVCount, baseI = this.#slugICount;
			const F = this.#slugCur.f32, U = this.#slugCur.u32, I = this.#slugCur.idx;
			const emPts = info.emPts, norms = info.normals;
			const emOrigX = info.emOrigX, emOrigY = info.emOrigY;
			const bScaleX = info.bScaleX, bScaleY = info.bScaleY, bOffX = info.bOffX, bOffY = info.bOffY;
			const glyphLoc = info.glyphLoc, bandMaxFlags = info.bandMaxFlags;
			const colU32 = rgba >>> 0;

			for (let v = 0; v < nVerts; v++) {
				const ex = emPts[v * 2], ey = emPts[v * 2 + 1];
				const w = (baseV + v) * SLUG_VERTEX_WORDS;
				F[w] = gx + fontSizePx * ex;
				F[w + 1] = baselineY - fontSizePx * ey;
				F[w + 2] = norms[v * 2];
				F[w + 3] = norms[v * 2 + 1];
				F[w + 4] = ex - emOrigX;
				F[w + 5] = ey - emOrigY;
				U[w + 6] = glyphLoc;
				U[w + 7] = bandMaxFlags;
				F[w + 8] = invS;
				F[w + 9] = 0;
				F[w + 10] = 0;
				F[w + 11] = invNegS;
				F[w + 12] = bScaleX;
				F[w + 13] = bScaleY;
				F[w + 14] = bOffX;
				F[w + 15] = bOffY;
				U[w + 16] = colU32;
			}
			for (let k = 0; k < iCount; k++) I[baseI + k] = baseV + tri[k];

			let gFlags = 0;
			if (info.shaderFlags & GlyphShaderFlags.Linear) gFlags |= ShaderFlags.Linear;
			if (info.shaderFlags & GlyphShaderFlags.EvenOdd) gFlags |= ShaderFlags.EvenOdd;
			if (info.shaderFlags >>> GlyphShaderFlags.GradientShift) gFlags |= ShaderFlags.Gradient;
			if (info.glyph.isMulticolor) gFlags |= ShaderFlags.Multicolor;
			this.#appendSlug(gFace.font, this.#textShaderFlags(gFlags, font, gFace), null, nVerts, iCount);

			if (ox0 < this.#bx0) this.#bx0 = ox0;
			if (ox1 > this.#bx1) this.#bx1 = ox1;
			if (oy0 < this.#by0) this.#by0 = oy0;
			if (oy1 > this.#by1) this.#by1 = oy1;
			this.#primCount++;
		};

		const alphaScale = (c >>> 24) / 255;
		for (let i = first; i < last; i++) {
			const gid = gids[i];
			if (gid < 0) continue;
			const gFace = faces[i];
			const gx = px + pensEm[i] * fontSizePx;
			const layers = gFace.colorLayers(gid);
			if (layers) {
				for (let l = 0; l < layers.length; l++) {
					const layer = layers[l], lc = layer.color;
					const lr = Math.round(lc.r * 255), lg = Math.round(lc.g * 255), lb = Math.round(lc.b * 255), la = Math.round(lc.a * alphaScale * 255);
					const lRgba = ((la << 24) | (lb << 16) | (lg << 8) | lr) >>> 0;
					emitOne(gFace, layer.glyphIndex, gx, lRgba, true);
				}
			} else {
				emitOne(gFace, gid, gx, c, false);
			}
		}
	}

	// ------------------------------------------------------------------------------------------
	// cache to texture

	#caches = new Map();
	#frameTargets = [];
	#targetStack = [];

	cacheValid(control) {
		const target = this.#caches.get(control);
		if (!target) return false;
		const f = this.scale * this.pixelRatio;
		return control._paintStamp <= target.stamp && State.forced <= target.stamp && target.width === Math.max(1, Math.ceil(control.width * f)) && target.height === Math.max(1, Math.ceil(control.height * f));
	}

	beginCache(control) {
		const f = this.scale * this.pixelRatio;
		const w = Math.max(1, Math.ceil(control.width * f)), h = Math.max(1, Math.ceil(control.height * f));
		let target = this.#caches.get(control);
		if (!target || target.width !== w || target.height !== h) {
			target?.destroy();
			target = new CacheTarget(this, w, h);
			this.#caches.set(control, target);
		}
		target.stamp = State.paintStamp;
		for (const rec of this.#recStack) rec.valid = false;
		this.#targetStack.push({ ox: this.offsetX, oy: this.offsetY, batches: this.#batches, batch: this.#batch, target });
		this.pushClip();
		this.pushOpacity(1 / Math.max(this.opacity, 1e-6));
		this.setRenderOffset(0, 0);
		this.setClipRegion(0, 0, control.width, control.height);
		this.#batches = target.batches = [];
		this.#batch = null;
	}

	endCache(_control) {
		const saved = this.#targetStack.pop();
		this.#frameTargets.push(saved.target);
		this.popOpacity();
		this.popClip();
		this.setRenderOffset(saved.ox, saved.oy);
		this.#batches = saved.batches;
		this.#batch = null;
	}

	hasCache(control) { return this.#caches.has(control); }

	drawCache(control) {
		const target = this.#caches.get(control);
		if (!target) return;
		const white = Colors.White.rgba;
		this.#quad(target, 0, 0, control.width, control.height, 0, 0, 1, 1, white, white, white, white);
	}

	releaseCache(control) {
		const target = this.#caches.get(control);
		if (!target) return;
		target.destroy();
		this.#caches.delete(control);
	}

	/** Frees every GPU resource owned by the renderer, and the device if the renderer created it. */
	destroy() {
		if (this.#destroyed) return;
		this.#destroyed = true;
		for (const target of this.#caches.values()) target.destroy();
		this.#caches.clear();
		for (const texture of [...this.#atlasTextures, ...this.#ownTextures]) {
			texture.data?.own?.destroy();
			texture.source?.close?.();
			texture.source = null;
			texture.data = null;
		}
		this.#atlasTextures.clear();
		this.#ownTextures.clear();
		this.#textures.clear();
		for (const page of this.#pages) page.texture.destroy();
		this.#shapeCache.destroy();
		this.#slug?.destroy();
		this.#gpuBuffer?.destroy();
		this.#mainView.buffer.destroy();
		if (this.#deviceOptions) this.device.destroy();
	}
}

/** Bilinear interpolation of four packed RGBA colours. */
function bilerp(c00, c10, c01, c11, tx, ty) {
	let out = 0;
	for (let shift = 0; shift < 32; shift += 8) {
		const a = (c00 >>> shift) & 255, b = (c10 >>> shift) & 255, c = (c01 >>> shift) & 255, d = (c11 >>> shift) & 255;
		const top = a + (b - a) * tx, bottom = c + (d - c) * tx;
		out |= (Math.round(top + (bottom - top) * ty) & 255) << shift;
	}
	return out >>> 0;
}

async function fetchImage(url) {
	try {
		const response = await fetch(url);
		if (!response.ok) throw new Error(`HTTP ${response.status}`);
		return await createImageBitmap(await response.blob());
	} catch (error) {
		if (typeof Image === 'undefined') throw error;
		const img = new Image();
		img.crossOrigin = 'anonymous';
		img.src = url;
		await img.decode();
		return img;
	}
}
