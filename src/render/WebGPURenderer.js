import {
	OpenSlugBackdrop,
	OpenSlugRenderer,
	SLUG_VERTEX_STRIDE,
	SLUG_VERTEX_WORDS,
	ShaderFlags,
	buildAlbumMesh,
	configureSlugCanvas,
	layoutText,
	mat4Ortho,
	srgbToLinearColor,
} from 'openslug';
import { Colors, Point } from '../core/types.js';
import { State } from '../core/State.js';
import { Renderer, Texture } from './Renderer.js';
import { SlugFontRegistry, loadSlugFontSource } from './SlugFonts.js';
import { SlugShapeCache } from './SlugShapes.js';
import { caretOffsets } from './Bidi.js';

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
const KIND_TEX = 0, KIND_SHADOW = 1, KIND_LINEAR_TEX = 2;
const ATLAS_SIZE = 2048;
const ATLAS_MAX_ITEM = 1024;
/** @type {GPUTextureFormat} */
const CACHE_FORMAT = 'rgba8unorm';
/** @type {GPUTextureFormat} */
const CACHE_FORMAT_SRGB = 'rgba8unorm-srgb';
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
	if (in.kind == 2u) {
		// Pre-linearized render target (rgba8unorm-srgb CacheTarget): sample is already linear premultiplied.
		if (s.a <= 0.0) { return vec4f(0.0); }
		if (view.linearOut < 0.5) {
			return vec4f(toSrgb(s.rgb / s.a) * c.rgb * s.a, s.a) * c.a;
		}
		return vec4f(s.rgb * toLinear(c.rgb), s.a) * c.a;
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
	/**
	 * @param {WebGPURenderer} renderer
	 * @param {number} width
	 * @param {number} height
	 * @param {boolean} [linear]
	 * @param {boolean|'auto'} [slugWeight]
	 * @param {boolean} [slugSupersample]
	 */
	constructor(renderer, width, height, linear = false, slugWeight = false, slugSupersample = false) {
		this.width = width;
		this.height = height;
		this.linear = linear;
		this.slugWeight = slugWeight;
		this.slugSupersample = slugSupersample;
		this.format = linear ? CACHE_FORMAT_SRGB : CACHE_FORMAT;
		this.stamp = 0;
		this.texture = renderer.device.createTexture({
			label: 'gwen-cache',
			size: [width, height],
			format: this.format,
			usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
		});
		this.view = this.texture.createView();
		this.bindGroup = renderer._textureBindGroup(this.view);
		this.u0 = 0; this.v0 = 0; this.u1 = 1; this.v1 = 1;
		this.viewBinding = renderer._viewBinding(width, height, linear);
		this.mvp = mat4Ortho(0, width, height, 0);
		this.batches = [];
		/** @type {OpenSlugBackdrop|null} */
		this.backdrop = null;
	}
	destroy() {
		this.backdrop?.destroy();
		this.backdrop = null;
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
const lerpColor = (a, b, t) => {
	const r = Math.round((a & 255) + ((b & 255) - (a & 255)) * t);
	const g = Math.round(((a >>> 8) & 255) + (((b >>> 8) & 255) - ((a >>> 8) & 255)) * t);
	const bl = Math.round(((a >>> 16) & 255) + (((b >>> 16) & 255) - ((a >>> 16) & 255)) * t);
	const al = Math.round(((a >>> 24) & 255) + (((b >>> 24) & 255) - ((a >>> 24) & 255)) * t);
	return ((al << 24) | (bl << 16) | (g << 8) | r) >>> 0;
};
const scissorEqual = (a, b) => a === b || (!!a && !!b && a[0] === b[0] && a[1] === b[1] && a[2] === b[2] && a[3] === b[3]);
/** Returns true when two consecutive draws are adjacent on the same line or stacked vertically without creating a hollow box. */
function bboxTightMerge(ax0, ay0, ax1, ay1, bx0, by0, bx1, by1) {
	return (by0 >= ay0 - 4 && by1 <= ay1 + 4 && bx0 <= ax1 + 48 && bx1 >= ax0 - 48)
		|| (bx0 <= ax1 && bx1 >= ax0 && by0 <= ay1 + 8 && by1 >= ay0 - 8);
}

/**
 * @typedef {import('openslug').SlugFontData | string | URL | ArrayBuffer | Uint8Array} FontSource
 */

export class WebGPURenderer extends Renderer {
	/**
	 * Requests a device, configures `element` for it, and loads the bundled default
	 * OpenSlug `.osf` fonts (unless `defaultFonts: false` is passed).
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
		const context = element.getContext('webgpu');
		const alphaMode = options.alphaMode ?? 'premultiplied';
		const configured = configureSlugCanvas(context, device, {
			preferSRGB: options.colorSpace !== 'srgb',
			alphaMode,
		});
		const renderer = new WebGPURenderer(device, {
			context,
			format: configured.format,
			colorSpace: options.colorSpace,
			slugWeight: options.slugWeight,
			slugSupersample: options.slugSupersample,
		});
		renderer.#contextConfig = {
			format: configured.baseFormat,
			alphaMode,
			...(configured.viewFormats.length ? { viewFormats: configured.viewFormats } : {}),
			...(configured.usage !== undefined ? { usage: configured.usage } : {}),
		};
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
	constructor(device, { context = null, format = 'bgra8unorm', colorSpace = 'auto', slugWeight = false, slugSupersample = false } = {}) {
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
		this.#slugWeight = slugWeight;
		this.#slugSupersample = !!slugSupersample;
		/**
		 * Where the next frame goes. Leave null to draw to `context`. To composite
		 * the GUI over your own frame set
		 * `{ view, texture?, width, height, format?, encoder?, clearColor? }`: with an
		 * `encoder` the passes are recorded into it and not submitted; with
		 * `clearColor: null` the existing contents are kept; pass `texture` (with
		 * `GPUTextureUsage.COPY_SRC`) for per-pixel backdrop-aware text blending.
		 */
		this.output = null;
		/** Background used when the renderer clears its own context. */
		this.clearColor = { r: 0, g: 0, b: 0, a: 0 };
		/** Replay unchanged subtrees from the previous frame (see Base.doRender). */
		this.replayEnabled = true;
		/** Counters for the last finished frame; gpuMs needs a gpuTimer. */
		this.stats = { quads: 0, drawCalls: 0, passes: 0, backdropCopies: 0, replayed: 0, bytes: 0, gpuMs: NaN, slugVertices: 0, slugTriangles: 0, slugDrawCalls: 0, slugShaderFlags: 0 };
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
		this.#fonts = new SlugFontRegistry();
		this.#shapeCache = new SlugShapeCache();
		this.#init();
	}

	#contextConfig = null;
	#deviceOptions = null;
	#lost = false;
	#destroyed = false;
	/** @type {boolean|'auto'} */
	#slugWeight = false;
	#slugSupersample = false;
	/** @type {OpenSlugRenderer} */
	#slug;
	/** @type {OpenSlugBackdrop|null} */
	#backdrop = null;
	#layerPool = [];
	#schedLayerPool = [];
	#schedBinPool = [];
	#schedActiveLayers = [];
	#schedFlatPool = [];
	#schedKeyMap = new Map();
	#schedQuadBgMap = new Map();
	#schedVariantMap = new Map();
	#schedSourceMap = new Map();
	#schedScissorMap = new Map();
	/** @type {InstanceBuffer|null} */
	#quadUpload = null;
	/** @type {SlugFontRegistry} */
	#fonts;
	/** @type {SlugShapeCache} */
	#shapeCache;
	/** @type {Map<import('openslug').SlugFontData, import('openslug').OpenSlugGPUTextures>} */
	#fontGpu = new Map();
	#mainMvp = null;
	#mainMvpW = 0;
	#mainMvpH = 0;
	/** @type {Parameters<OpenSlugRenderer['drawSubMesh']>[7]} */
	#subMeshOpts = { mvp: undefined, viewportWidth: 0, viewportHeight: 0, shaderFlags: 0, scissorRect: undefined };
	/** @type {import('openslug').RenderPassOptions} */
	#renderRangeOpts = { format: 'bgra8unorm', linearVertexColor: false, weightMode: 'backdrop', backdrop: undefined, viewportWidth: 0, viewportHeight: 0 };
	#sx0 = 0;
	#sy0 = 0;
	#sx1 = 0;
	#sy1 = 0;
	#shortPolyPts = new Float64Array(16);

	/**
	 * OpenSlug optical weight boost (`ShaderFlags.Weight`).
	 * `false` (default) disables it everywhere; `'auto'` enables per-pixel backdrop-aware
	 * perceptual linear blending (`weightMode: 'backdrop'`) on linear-light targets when
	 * `COPY_SRC` is available (falling back to single-pass `'adaptive'` otherwise); `true`
	 * forces uniform `sqrt(cov)`.
	 * @type {boolean|'auto'}
	 */
	get slugWeight() { return this.#slugWeight; }
	set slugWeight(v) {
		const next = v === 'auto' ? 'auto' : !!v;
		if (next === this.#slugWeight) return;
		this.#slugWeight = next;
		this.#generation++;
	}

	/**
	 * OpenSlug adaptive up-to-4×4 supersampling (`ShaderFlags.Super`) for vector text and shapes.
	 * Disabled (`false`) by default.
	 * @type {boolean}
	 */
	get slugSupersample() { return this.#slugSupersample; }
	set slugSupersample(v) {
		const next = !!v;
		if (next === this.#slugSupersample) return;
		this.#slugSupersample = next;
		this.#generation++;
	}

	/** The underlying `OpenSlugRenderer` instance powering vector glyphs and shapes. */
	get openSlug() { return this.#slug; }

	#init() {
		this.#lost = false;
		this.#fontGpu.clear();
		this.#initPipelineState();
		this.#initAtlas();
		this.#backdrop?.destroy();
		this.#backdrop = new OpenSlugBackdrop(this.device);
		this.#slug = new OpenSlugRenderer(this.device, {
			format: this.format,
			linearVertexColor: this.#useLinear(this.format),
			weightMode: this.slugWeight === true ? 'uniform' : 'backdrop',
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
	 * Loads the bundled default OpenSlug `.osf` fonts (sans regular/bold, serif, mono).
	 * @param {string | URL} [baseUrl]
	 */
	async loadDefaultFonts(baseUrl) {
		await this.#fonts.loadDefaults(baseUrl);
		this.#generation++;
		this.onFontLoaded?.();
	}

	/**
	 * Loads an `.osf`, `.slug`, `.ttf`, `.otf`, or `.ttc` font (from URL, ArrayBuffer, Uint8Array,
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
	_viewBinding(width, height, linear = false) {
		const buffer = this.device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
		const bindGroup = this.device.createBindGroup({ layout: this.#viewLayout, entries: [{ binding: 0, resource: { buffer } }] });
		const binding = { buffer, bindGroup, width: 0, height: 0, linear: -1 };
		this.#setView(binding, width, height, linear);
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
	#mainBatches = [];
	#batches = this.#mainBatches;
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

	#appendQuad(bindGroup, variant, count, x0, y0, x1, y1) {
		const batch = this.#batch;
		if (batch && batch.kind === 'quad' && batch.bindGroup === bindGroup && batch.variant === variant
			&& bboxTightMerge(batch.bx0, batch.by0, batch.bx1, batch.by1, x0, y0, x1, y1)) {
			batch.count += count;
			if (x0 < batch.bx0) batch.bx0 = x0;
			if (y0 < batch.by0) batch.by0 = y0;
			if (x1 > batch.bx1) batch.bx1 = x1;
			if (y1 > batch.by1) batch.by1 = y1;
		} else {
			this.#batches.push((this.#batch = {
				kind: 'quad', bindGroup, variant, first: this.#quadCount, drawFirst: this.#quadCount, count,
				bx0: x0, by0: y0, bx1: x1, by1: y1,
			}));
		}
		this.#quadCount += count;
	}

	#appendSlug(source, shaderFlags, scissor, vCount, iCount, x0, y0, x1, y1) {
		const batch = this.#batch;
		// Keep distant consecutive draws in separate batches so their bounding boxes stay tight
		// for painter's-order-preserving spatial batching; end() re-coalesces compatible bins into
		// shared GPU draw calls.
		const canMerge = batch && batch.kind === 'slug' && batch.source === source && batch.shaderFlags === shaderFlags && scissorEqual(batch.scissor, scissor)
			&& bboxTightMerge(batch.bx0, batch.by0, batch.bx1, batch.by1, x0, y0, x1, y1);
		if (canMerge) {
			batch.vCount += vCount;
			batch.iCount += iCount;
			if (x0 < batch.bx0) batch.bx0 = x0;
			if (y0 < batch.by0) batch.by0 = y0;
			if (x1 > batch.bx1) batch.bx1 = x1;
			if (y1 > batch.by1) batch.by1 = y1;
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
				bx0: x0,
				by0: y0,
				bx1: x1,
				by1: y1,
				slugIdx: -1,
			}));
		}
		this.#slugVCount += vCount;
		this.#slugICount += iCount;
	}

	/** Copies vertices & indices from a built OpenSlugMeshData into `#slugCur` and records a slug batch. */
	#appendSlugMesh(source, mesh, extraFlags = 0, scissor = null, x0 = 0, y0 = 0, x1 = 0, y1 = 0) {
		const vCnt = mesh.vertexCount, iCnt = mesh.indexCount;
		if (!vCnt || !iCnt) return;
		this.#reserveSlug(vCnt, iCnt);
		const baseV = this.#slugVCount, baseI = this.#slugICount;
		const srcBytes = new Uint8Array(mesh.vertices, 0, vCnt * SLUG_VERTEX_STRIDE);
		this.#slugCur.u8.set(srcBytes, baseV * SLUG_VERTEX_STRIDE);
		const srcIdx = mesh.indices, dstIdx = this.#slugCur.idx;
		for (let i = 0; i < iCnt; i++) dstIdx[baseI + i] = baseV + srcIdx[i];
		const flags = (mesh.shaderFlags | extraFlags) & 0xff;
		this.#appendSlug(source, flags, scissor, vCnt, iCnt, x0, y0, x1, y1);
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
			if (x0 < cx0) x0 = cx0;
			if (x1 > cx1) x1 = cx1;
			if (y0 < cy0) y0 = cy0;
			if (y1 > cy1) y1 = cy1;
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
		this.#appendQuad(bindGroup, variant, 1, x0, y0, x1, y1);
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
			if (x0 < cx0) x0 = cx0;
			if (x1 > cx1) x1 = cx1;
			if (y0 < cy0) y0 = cy0;
			if (y1 > cy1) y1 = cy1;
		}
		if (x1 <= x0 || y1 <= y0) return;
		if (x0 < this.#bx0) this.#bx0 = x0;
		if (y0 < this.#by0) this.#by0 = y0;
		if (x1 > this.#bx1) this.#bx1 = x1;
		if (y1 > this.#by1) this.#by1 = y1;

		// Use the unified SHAPE_ATLAS pipeline flags (ENABLE_LINEAR is gated per-primitive by
		// glyph.w & 0x0100, and SOLID_QUAD_SENTINEL returns before either branch) so solid rects,
		// curved shapes, and linear polygons coalesce into one GPU draw call.
		const source = SHAPE_ATLAS;
		const flags = (ShaderFlags.Linear | (this.#slugSupersample ? ShaderFlags.Super : 0)) & 0xff;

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

		this.#appendSlug(source, flags, null, 4, 6, x0, y0, x1, y1);
		this.#primCount++;
	}

	/**
	 * Emits a cached axis-aligned `ShapeRenderInfo` (`polyVertexCount: 0`, uniform positive scale)
	 * directly into `#slugCur` with exact CPU em-space clipping, edge dilation masking, and optional
	 * vertical gradient (matching OpenSlug's `SlugMeshBuilder.addShape` bit-for-bit with zero allocations).
	 */
	#emitAxisShape(info, scale, tx, ty, rgba, botRgba = rgba, gradY1 = 0) {
		if (!info || !info.valid) return;
		const o = this.opacity;
		const cTop = o < 1 ? mulAlpha(rgba, o) : rgba;
		const cBot = botRgba === rgba ? cTop : (o < 1 ? mulAlpha(botRgba, o) : botRgba);
		if ((cTop >>> 24) === 0 && (cBot >>> 24) === 0) return;

		const f = this.scale * this.pixelRatio;
		const cx0 = Math.round(this.clipX * f), cy0 = Math.round(this.clipY * f);
		const cx1 = Math.round((this.clipX + this.clipW) * f), cy1 = Math.round((this.clipY + this.clipH) * f);
		if (cx1 <= cx0 || cy1 <= cy0) {
			this.#noteCut(15, cx0, cy0, cx1, cy1);
			return;
		}

		const ox0 = scale * info.minX + tx, ox1 = scale * info.maxX + tx;
		const oy0 = scale * info.minY + ty, oy1 = scale * info.maxY + ty;
		// Allow 1e-4 px tolerance so IEEE-754 ULP jitter on tangent edges never disables edge dilation.
		const cut = (ox0 < cx0 - 1e-4 ? 1 : 0) | (oy0 < cy0 - 1e-4 ? 2 : 0) | (ox1 > cx1 + 1e-4 ? 4 : 0) | (oy1 > cy1 + 1e-4 ? 8 : 0);
		if (cut) {
			this.#noteCut(cut, cx0, cy0, cx1, cy1);
			if (ox1 <= cx0 || oy1 <= cy0 || ox0 >= cx1 || oy0 >= cy1) return;
		}

		const invS = 1 / scale;
		let sx0, ex0, mL, sx1, ex1, mR, sy0, ey0, mT, sy1, ey1, mB;
		if (cut) {
			if (ox0 < cx0) { sx0 = cx0; ex0 = (cx0 - tx) * invS; mL = 0; }
			else { sx0 = ox0; ex0 = info.minX; mL = 1; }
			if (ox1 > cx1) { sx1 = cx1; ex1 = (cx1 - tx) * invS; mR = 0; }
			else { sx1 = ox1; ex1 = info.maxX; mR = 1; }
			if (oy0 < cy0) { sy0 = cy0; ey0 = (cy0 - ty) * invS; mT = 0; }
			else { sy0 = oy0; ey0 = info.minY; mT = 1; }
			if (oy1 > cy1) { sy1 = cy1; ey1 = (cy1 - ty) * invS; mB = 0; }
			else { sy1 = oy1; ey1 = info.maxY; mB = 1; }
		} else {
			sx0 = ox0; ex0 = info.minX; mL = 1;
			sx1 = ox1; ex1 = info.maxX; mR = 1;
			sy0 = oy0; ey0 = info.minY; mT = 1;
			sy1 = oy1; ey1 = info.maxY; mB = 1;
		}

		if (sx0 < this.#bx0) this.#bx0 = sx0;
		if (sy0 < this.#by0) this.#by0 = sy0;
		if (sx1 > this.#bx1) this.#bx1 = sx1;
		if (sy1 > this.#by1) this.#by1 = sy1;

		let col0, col1;
		if (cTop === cBot) {
			col0 = col1 = cTop >>> 0;
		} else {
			const invSpan = gradY1 > 1e-9 ? 1 / gradY1 : 0;
			const t0 = ey0 <= 0 ? 0 : ey0 >= gradY1 ? 1 : ey0 * invSpan;
			const t1 = ey1 <= 0 ? 0 : ey1 >= gradY1 ? 1 : ey1 * invSpan;
			col0 = t0 === 0 ? (cTop >>> 0) : lerpColor(cTop, cBot, t0);
			col1 = t1 === 1 ? (cBot >>> 0) : lerpColor(cTop, cBot, t1);
		}

		this.#reserveSlug(4, 6);
		const baseV = this.#slugVCount, baseI = this.#slugICount;
		const F = this.#slugCur.f32, U = this.#slugCur.u32, I = this.#slugCur.idx;
		const rx0 = ex0 - info.emOrigX, rx1 = ex1 - info.emOrigX;
		const ry0 = ey0 - info.emOrigY, ry1 = ey1 - info.emOrigY;
		const bScaleX = info.bScaleX, bScaleY = info.bScaleY, bOffX = info.bOffX, bOffY = info.bOffY;
		const glyphLoc = info.glyphLoc, bandMaxFlags = info.bandMaxFlags;

		let w = baseV * SLUG_VERTEX_WORDS;
		F[w] = sx0; F[w + 1] = sy0; F[w + 2] = -mL; F[w + 3] = -mT;
		F[w + 4] = rx0; F[w + 5] = ry0; U[w + 6] = glyphLoc; U[w + 7] = bandMaxFlags;
		F[w + 8] = invS; F[w + 9] = 0; F[w + 10] = 0; F[w + 11] = invS;
		F[w + 12] = bScaleX; F[w + 13] = bScaleY; F[w + 14] = bOffX; F[w + 15] = bOffY;
		U[w + 16] = col0;

		w += SLUG_VERTEX_WORDS;
		F[w] = sx1; F[w + 1] = sy0; F[w + 2] = mR; F[w + 3] = -mT;
		F[w + 4] = rx1; F[w + 5] = ry0; U[w + 6] = glyphLoc; U[w + 7] = bandMaxFlags;
		F[w + 8] = invS; F[w + 9] = 0; F[w + 10] = 0; F[w + 11] = invS;
		F[w + 12] = bScaleX; F[w + 13] = bScaleY; F[w + 14] = bOffX; F[w + 15] = bOffY;
		U[w + 16] = col0;

		w += SLUG_VERTEX_WORDS;
		F[w] = sx1; F[w + 1] = sy1; F[w + 2] = mR; F[w + 3] = mB;
		F[w + 4] = rx1; F[w + 5] = ry1; U[w + 6] = glyphLoc; U[w + 7] = bandMaxFlags;
		F[w + 8] = invS; F[w + 9] = 0; F[w + 10] = 0; F[w + 11] = invS;
		F[w + 12] = bScaleX; F[w + 13] = bScaleY; F[w + 14] = bOffX; F[w + 15] = bOffY;
		U[w + 16] = col1;

		w += SLUG_VERTEX_WORDS;
		F[w] = sx0; F[w + 1] = sy1; F[w + 2] = -mL; F[w + 3] = mB;
		F[w + 4] = rx0; F[w + 5] = ry1; U[w + 6] = glyphLoc; U[w + 7] = bandMaxFlags;
		F[w + 8] = invS; F[w + 9] = 0; F[w + 10] = 0; F[w + 11] = invS;
		F[w + 12] = bScaleX; F[w + 13] = bScaleY; F[w + 14] = bOffX; F[w + 15] = bOffY;
		U[w + 16] = col1;

		I[baseI] = baseV; I[baseI + 1] = baseV + 1; I[baseI + 2] = baseV + 2;
		I[baseI + 3] = baseV; I[baseI + 4] = baseV + 2; I[baseI + 5] = baseV + 3;

		const flags = (ShaderFlags.Linear | info.meshShaderFlags | (this.#slugSupersample ? ShaderFlags.Super : 0)) & 0xff;
		this.#appendSlug(SHAPE_ATLAS, flags, null, 4, 6, sx0, sy0, sx1, sy1);
		this.#primCount++;
	}

	/**
	 * Emits an orthonormal-rotated `ShapeRenderInfo` (`m00 = ux*s, m01 = -uy*s, m10 = uy*s, m11 = ux*s`)
	 * directly into `#slugCur` with analytic rotated miter normals and hardware scissor on clip overlap.
	 */
	#emitRotatedShape(info, ux, uy, scale, tx, ty, rgba) {
		if (!info || !info.valid) return;
		const c = this.opacity < 1 ? mulAlpha(rgba, this.opacity) : rgba;
		if ((c >>> 24) === 0) return;

		const f = this.scale * this.pixelRatio;
		const cx0 = Math.round(this.clipX * f), cy0 = Math.round(this.clipY * f);
		const cx1 = Math.round((this.clipX + this.clipW) * f), cy1 = Math.round((this.clipY + this.clipH) * f);
		if (cx1 <= cx0 || cy1 <= cy0) {
			this.#noteCut(15, cx0, cy0, cx1, cy1);
			return;
		}

		const m00 = ux * scale, m01 = -uy * scale, m10 = uy * scale, m11 = ux * scale;
		const x0 = info.minX, y0 = info.minY, x1 = info.maxX, y1 = info.maxY;
		const c0x = m00 * x0 + m01 * y0 + tx, c0y = m10 * x0 + m11 * y0 + ty;
		const c1x = m00 * x1 + m01 * y0 + tx, c1y = m10 * x1 + m11 * y0 + ty;
		const c2x = m00 * x1 + m01 * y1 + tx, c2y = m10 * x1 + m11 * y1 + ty;
		const c3x = m00 * x0 + m01 * y1 + tx, c3y = m10 * x0 + m11 * y1 + ty;
		const bx0 = Math.min(c0x, c1x, c2x, c3x) - 1;
		const bx1 = Math.max(c0x, c1x, c2x, c3x) + 1;
		const by0 = Math.min(c0y, c1y, c2y, c3y) - 1;
		const by1 = Math.max(c0y, c1y, c2y, c3y) + 1;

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

		this.#reserveSlug(4, 6);
		const baseV = this.#slugVCount, baseI = this.#slugICount;
		const F = this.#slugCur.f32, U = this.#slugCur.u32, I = this.#slugCur.idx;
		const invS = 1 / scale;
		const j00 = ux * invS, j01 = uy * invS, j10 = -uy * invS, j11 = ux * invS;
		const ex0 = x0 - info.emOrigX, ex1 = x1 - info.emOrigX;
		const ey0 = y0 - info.emOrigY, ey1 = y1 - info.emOrigY;
		const bScaleX = info.bScaleX, bScaleY = info.bScaleY, bOffX = info.bOffX, bOffY = info.bOffY;
		const glyphLoc = info.glyphLoc, bandMaxFlags = info.bandMaxFlags;
		const colU32 = c >>> 0;

		let w = baseV * SLUG_VERTEX_WORDS;
		F[w] = c0x; F[w + 1] = c0y; F[w + 2] = -ux + uy; F[w + 3] = -uy - ux;
		F[w + 4] = ex0; F[w + 5] = ey0; U[w + 6] = glyphLoc; U[w + 7] = bandMaxFlags;
		F[w + 8] = j00; F[w + 9] = j01; F[w + 10] = j10; F[w + 11] = j11;
		F[w + 12] = bScaleX; F[w + 13] = bScaleY; F[w + 14] = bOffX; F[w + 15] = bOffY;
		U[w + 16] = colU32;

		w += SLUG_VERTEX_WORDS;
		F[w] = c1x; F[w + 1] = c1y; F[w + 2] = ux + uy; F[w + 3] = uy - ux;
		F[w + 4] = ex1; F[w + 5] = ey0; U[w + 6] = glyphLoc; U[w + 7] = bandMaxFlags;
		F[w + 8] = j00; F[w + 9] = j01; F[w + 10] = j10; F[w + 11] = j11;
		F[w + 12] = bScaleX; F[w + 13] = bScaleY; F[w + 14] = bOffX; F[w + 15] = bOffY;
		U[w + 16] = colU32;

		w += SLUG_VERTEX_WORDS;
		F[w] = c2x; F[w + 1] = c2y; F[w + 2] = ux - uy; F[w + 3] = uy + ux;
		F[w + 4] = ex1; F[w + 5] = ey1; U[w + 6] = glyphLoc; U[w + 7] = bandMaxFlags;
		F[w + 8] = j00; F[w + 9] = j01; F[w + 10] = j10; F[w + 11] = j11;
		F[w + 12] = bScaleX; F[w + 13] = bScaleY; F[w + 14] = bOffX; F[w + 15] = bOffY;
		U[w + 16] = colU32;

		w += SLUG_VERTEX_WORDS;
		F[w] = c3x; F[w + 1] = c3y; F[w + 2] = -ux - uy; F[w + 3] = -uy + ux;
		F[w + 4] = ex0; F[w + 5] = ey1; U[w + 6] = glyphLoc; U[w + 7] = bandMaxFlags;
		F[w + 8] = j00; F[w + 9] = j01; F[w + 10] = j10; F[w + 11] = j11;
		F[w + 12] = bScaleX; F[w + 13] = bScaleY; F[w + 14] = bOffX; F[w + 15] = bOffY;
		U[w + 16] = colU32;

		I[baseI] = baseV; I[baseI + 1] = baseV + 1; I[baseI + 2] = baseV + 2;
		I[baseI + 3] = baseV; I[baseI + 4] = baseV + 2; I[baseI + 5] = baseV + 3;

		const scissor = cut ? [cx0, cy0, cx1 - cx0, cy1 - cy0] : null;
		const flags = (ShaderFlags.Linear | info.meshShaderFlags | (this.#slugSupersample ? ShaderFlags.Super : 0)) & 0xff;
		this.#appendSlug(SHAPE_ATLAS, flags, scissor, 4, 6, rx0, ry0, rx1, ry1);
		this.#primCount++;
	}

	/** Snaps a logical rectangle (relative to the render offset) to device pixels into `#sx0..#sy1`. */
	#snap(x, y, w, h) {
		const f = this.scale * this.pixelRatio;
		const x0 = Math.round((x + this.offsetX) * f), y0 = Math.round((y + this.offsetY) * f);
		let x1 = Math.round((x + w + this.offsetX) * f), y1 = Math.round((y + h + this.offsetY) * f);
		if (x1 === x0 && w > 0) x1 = x0 + 1;
		if (y1 === y0 && h > 0) y1 = y0 + 1;
		this.#sx0 = x0; this.#sy0 = y0; this.#sx1 = x1; this.#sy1 = y1;
	}

	/** A textured (or 4-corner bilinear gradient, via the white texel) quad in logical coordinates. */
	#quad(region, x, y, w, h, u0, v0, u1, v1, c00, c10, c01, c11, clamp = null, kind = KIND_TEX) {
		this.#snap(x, y, w, h);
		if (clamp) this.#emitQuad(region.bindGroup, MAIN, this.#sx0, this.#sy0, this.#sx1, this.#sy1, u0, v0, u1, v1, c00, c10, c01, c11, clamp[0], clamp[1], clamp[2], clamp[3], 0, 0, 0, kind);
		else this.#emitQuad(region.bindGroup, MAIN, this.#sx0, this.#sy0, this.#sx1, this.#sy1, u0, v0, u1, v1, c00, c10, c01, c11, 0, 0, 1, 1, 0, 0, 0, kind);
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
		let segCount = 0;
		const batches = this.#batches;
		for (let i = rec.batchIndex; i < batches.length; i++) {
			const b = batches[i];
			if (b.kind === 'quad') {
				const from = Math.max(b.first, rec.qStart), to = Math.min(b.first + b.count, rec.qEnd);
				if (to > from) {
					let bx0 = Math.max(b.bx0, rec.bx0), by0 = Math.max(b.by0, rec.by0);
					let bx1 = Math.min(b.bx1, rec.bx1), by1 = Math.min(b.by1, rec.by1);
					if (bx0 > bx1 || by0 > by1) { bx0 = b.bx0; by0 = b.by0; bx1 = b.bx1; by1 = b.by1; }
					let seg = segments[segCount];
					if (seg) {
						seg.kind = 'quad'; seg.bindGroup = b.bindGroup; seg.variant = b.variant; seg.count = to - from;
						seg.source = null; seg.scissor = null;
						seg.bx0 = bx0; seg.by0 = by0; seg.bx1 = bx1; seg.by1 = by1;
					} else {
						segments.push({ kind: 'quad', bindGroup: b.bindGroup, variant: b.variant, count: to - from, source: null, shaderFlags: 0, scissor: null, vCount: 0, iCount: 0, bx0, by0, bx1, by1 });
					}
					segCount++;
				}
			} else {
				const iFrom = Math.max(b.firstI, rec.siStart), iTo = Math.min(b.firstI + b.iCount, rec.siEnd);
				if (iTo > iFrom) {
					const vFrom = Math.max(b.firstV, rec.svStart), vTo = Math.min(b.firstV + b.vCount, rec.svEnd);
					let bx0 = Math.max(b.bx0, rec.bx0), by0 = Math.max(b.by0, rec.by0);
					let bx1 = Math.min(b.bx1, rec.bx1), by1 = Math.min(b.by1, rec.by1);
					if (bx0 > bx1 || by0 > by1) { bx0 = b.bx0; by0 = b.by0; bx1 = b.bx1; by1 = b.by1; }
					let seg = segments[segCount];
					if (seg) {
						seg.kind = 'slug'; seg.source = b.source; seg.shaderFlags = b.shaderFlags; seg.scissor = b.scissor;
						seg.vCount = vTo - vFrom; seg.iCount = iTo - iFrom; seg.bindGroup = null;
						seg.bx0 = bx0; seg.by0 = by0; seg.bx1 = bx1; seg.by1 = by1;
					} else {
						segments.push({ kind: 'slug', bindGroup: null, variant: '', count: 0, source: b.source, shaderFlags: b.shaderFlags, scissor: b.scissor, vCount: vTo - vFrom, iCount: iTo - iFrom, bx0, by0, bx1, by1 });
					}
					segCount++;
				}
			}
		}
		rec.segCount = segCount;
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
				const startW = svStart * SLUG_VERTEX_WORDS, endW = (svStart + svn) * SLUG_VERTEX_WORDS;
				if (sx === 0) {
					for (let w = startW + 1; w < endW; w += SLUG_VERTEX_WORDS) F[w] += sy;
				} else if (sy === 0) {
					for (let w = startW; w < endW; w += SLUG_VERTEX_WORDS) F[w] += sx;
				} else {
					for (let w = startW; w < endW; w += SLUG_VERTEX_WORDS) {
						F[w] += sx;
						F[w + 1] += sy;
					}
				}
			}
			const srcIdx = this.#slugPrev.idx, dstIdx = this.#slugCur.idx;
			const deltaV = svStart - rec.svStart;
			if (deltaV === 0) {
				dstIdx.set(srcIdx.subarray(rec.siStart, rec.siEnd), siStart);
			} else {
				const siSrc = rec.siStart;
				for (let i = 0; i < sin; i++) dstIdx[siStart + i] = srcIdx[siSrc + i] + deltaV;
			}
		}

		const segs = rec.segments, segCount = rec.segCount;
		for (let i = 0; i < segCount; i++) {
			const seg = segs[i];
			if (seg.kind === 'quad') {
				this.#appendQuad(seg.bindGroup, seg.variant, seg.count, seg.bx0 + sx, seg.by0 + sy, seg.bx1 + sx, seg.by1 + sy);
			} else {
				// Keep LRU polyline textures alive while still referenced by replayed controls.
				if (seg.source && typeof seg.source === 'object' && 'usedFrame' in seg.source) {
					seg.source.usedFrame = this.#frame;
				}
				const sc = seg.scissor && (sx !== 0 || sy !== 0)
					? [seg.scissor[0] + sx, seg.scissor[1] + sy, seg.scissor[2], seg.scissor[3]]
					: seg.scissor;
				this.#appendSlug(seg.source, seg.shaderFlags, sc, seg.vCount, seg.iCount, seg.bx0 + sx, seg.by0 + sy, seg.bx1 + sx, seg.by1 + sy);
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
		if (rec.segCount && (sx !== 0 || sy !== 0)) {
			const segs = rec.segments;
			for (let i = 0; i < rec.segCount; i++) {
				const s = segs[i];
				s.bx0 += sx; s.bx1 += sx; s.by0 += sy; s.by1 += sy;
				if (s.scissor) s.scissor = [s.scissor[0] + sx, s.scissor[1] + sy, s.scissor[2], s.scissor[3]];
			}
		}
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
		this.#mainBatches.length = 0;
		this.#batches = this.#mainBatches;
		this.#batch = null;
		this.#frameTargets.length = 0;
		this.#recStack.length = 0;
		this.#boundsStack.length = 0;
		this.#replayed = 0;
	}

	#useLinear(format) {
		return this.colorSpace === 'linear' || (this.colorSpace === 'auto' && format.endsWith('-srgb'));
	}

	#resolveSlugTextures(source, shapeTextures) {
		if (source === SHAPE_ATLAS) return shapeTextures;
		if (source && typeof source === 'object') {
			if (source.kind === 'font') {
				let gpu = this.#fontGpu.get(source);
				if (!gpu) {
					gpu = this.#slug.uploadFont(source).gpu;
					this.#fontGpu.set(source, gpu);
				}
				return gpu;
			}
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
		let view = out.view, targetTexture = out.texture ?? null, width = out.width, height = out.height, format = out.format ?? this.format;
		if (!view) {
			if (!this.context) throw new Error('WebGPURenderer: nothing to draw into. Create it with WebGPURenderer.create(canvasElement), or set renderer.output for the frame.');
			targetTexture = this.context.getCurrentTexture();
			format = this.format;
			view = format !== targetTexture.format ? targetTexture.createView({ format }) : targetTexture.createView();
			width = targetTexture.width;
			height = targetTexture.height;
		}
		const mainLinear = this.#useLinear(format);
		this.#setView(this.#mainView, width, height, mainLinear);

		// Plan and schedule all passes using painter's-order-preserving spatial layer batching:
		// non-overlapping draws across controls collapse into one GPU draw call per distinct
		// (pipeline, texture/font, scissor) key while preserving exact pixel-level painter's order.
		const slug = this.#slug;
		slug.beginFrame();
		const hasSlug = this.#slugICount > 0;
		const shapeTextures = hasSlug ? this.#shapeCache.ensureTextures(slug) : null;
		const slugVerts = this.#slugCur.u8, slugIndices = this.#slugCur.idx;
		const copySrcBit = typeof GPUTextureUsage !== 'undefined' ? GPUTextureUsage.COPY_SRC : 0;

		const subOpts = this.#subMeshOpts;
		const queuePassSlug = (batches, targetW, targetH, mvp) => {
			if (!hasSlug || !batches.length) return;
			subOpts.mvp = mvp;
			subOpts.viewportWidth = targetW;
			subOpts.viewportHeight = targetH;
			let prevWasSlug = false;
			for (let i = 0; i < batches.length; i++) {
				const b = batches[i];
				if (b.kind !== 'slug') { prevWasSlug = false; continue; }
				subOpts.shaderFlags = b.shaderFlags;
				subOpts.scissorRect = b.clampedScissor;
				const textures = this.#resolveSlugTextures(b.source, shapeTextures);
				b.slugIdx = slug.drawSubMesh(
					textures,
					slugVerts,
					b.firstV,
					b.vCount,
					slugIndices,
					b.firstI,
					b.iCount,
					subOpts,
					b.firstV,
					prevWasSlug,
				);
				if (b.slugIdx >= 0) prevWasSlug = true;
			}
		};

		let layerPoolIdx = 0;
		const layerPool = this.#layerPool;
		const allocPassGroup = () => {
			let l = layerPool[layerPoolIdx++];
			if (!l) {
				l = { bg: [], text: [], tx0: Infinity, ty0: Infinity, tx1: -Infinity, ty1: -Infinity };
				layerPool.push(l);
			} else {
				l.bg.length = 0;
				l.text.length = 0;
				l.tx0 = Infinity; l.ty0 = Infinity; l.tx1 = -Infinity; l.ty1 = -Infinity;
			}
			return l;
		};

		let schedFlatIdx = 0;
		const schedFlatPool = this.#schedFlatPool;
		const allocFlatList = () => {
			let list = schedFlatPool[schedFlatIdx++];
			if (!list) { list = []; schedFlatPool.push(list); }
			else list.length = 0;
			return list;
		};

		const schedLayerPool = this.#schedLayerPool;
		const schedBinPool = this.#schedBinPool;
		const schedLayers = this.#schedActiveLayers;
		const keyMap = this.#schedKeyMap;
		const quadBgMap = this.#schedQuadBgMap;
		const variantMap = this.#schedVariantMap;
		const sourceMap = this.#schedSourceMap;
		const scissorMap = this.#schedScissorMap;

		const emitBinsOrdered = (dst, bins, nextBins, lastKey, lastIsQuad) => {
			const n = bins.length;
			if (!n) return lastKey;
			if (n === 1) {
				const bin = bins[0], items = bin.batches;
				for (let k = 0; k < items.length; k++) dst.push(items[k]);
				return bin.key;
			}
			// All bins in the same layer are spatially disjoint, so pick an emission order that:
			// 1) starts with `lastKey` to coalesce across layer boundaries,
			// 2) ends with a key shared by `nextBins` to coalesce into the next layer,
			// 3) groups quad and slug bins to minimize pipeline switches.
			let firstIdx = -1, lastIdx = -1;
			for (let i = 0; i < n; i++) {
				if (bins[i].key === lastKey) { firstIdx = i; break; }
			}
			if (nextBins && nextBins.length) {
				for (let i = 0; i < n; i++) {
					if (i === firstIdx) continue;
					const k = bins[i].key;
					for (let j = 0; j < nextBins.length; j++) {
						if (nextBins[j].key === k) { lastIdx = i; break; }
					}
					if (lastIdx >= 0) break;
				}
			}
			let curKey = lastKey;
			let curQuad = lastIsQuad;
			const emitBin = (bin) => {
				const items = bin.batches;
				for (let k = 0; k < items.length; k++) dst.push(items[k]);
				curKey = bin.key;
				curQuad = bin.isQuad;
			};
			if (firstIdx >= 0) emitBin(bins[firstIdx]);
			for (let passType = 0; passType < 2; passType++) {
				const wantQuad = passType === 0 ? curQuad : !curQuad;
				for (let i = 0; i < n; i++) {
					if (i === firstIdx || i === lastIdx) continue;
					if (bins[i].isQuad === wantQuad) emitBin(bins[i]);
				}
			}
			if (lastIdx >= 0) emitBin(bins[lastIdx]);
			return curKey;
		};

		/**
		 * Schedules a pass's recorded batches into minimal painter's-order-preserving layers
		 * grouped by (pipeline, texture/font, scissor) key. Returns `{ flat, groups }`:
		 * `groups` is non-null when per-pixel backdrop blending (`slugWeight: 'auto'`) is active.
		 */
		const planPass = (batches, tex, targetLinear, targetW, targetH, mvp) => {
			if (!batches.length) return { flat: null, groups: null };
			let hasWeighted = false;
			const canBackdrop = this.#slugWeight === 'auto' && targetLinear && tex && copySrcBit && (tex.usage & copySrcBit) !== 0;
			if (canBackdrop) {
				for (let i = 0; i < batches.length; i++) {
					const b = batches[i];
					if (b.kind === 'slug' && (b.shaderFlags & ShaderFlags.Weight)) { hasWeighted = true; break; }
				}
			}

			// Clamp scissors up front; normalize full-viewport scissors to null and drop empty ones.
			if (batches.length === 1 || (!hasWeighted && batches.length === 2)) {
				const flat = allocFlatList();
				for (let i = 0; i < batches.length; i++) {
					const b = batches[i];
					if (b.kind === 'slug') {
						if (b.scissor) {
							const sx0 = Math.max(0, Math.min(targetW, Math.floor(b.scissor[0])));
							const sy0 = Math.max(0, Math.min(targetH, Math.floor(b.scissor[1])));
							const sx1 = Math.max(sx0, Math.min(targetW, Math.ceil(b.scissor[0] + b.scissor[2])));
							const sy1 = Math.max(sy0, Math.min(targetH, Math.ceil(b.scissor[1] + b.scissor[3])));
							if (sx1 <= sx0 || sy1 <= sy0) { b.slugIdx = -1; continue; }
							b.clampedScissor = (sx0 === 0 && sy0 === 0 && sx1 === targetW && sy1 === targetH) ? undefined : /** @type {const} */ ([sx0, sy0, sx1 - sx0, sy1 - sy0]);
						} else {
							b.clampedScissor = undefined;
						}
					}
					flat.push(b);
				}
				if (!flat.length) return { flat: null, groups: null };
				if (!hasWeighted) {
					queuePassSlug(flat, targetW, targetH, mvp);
					return { flat, groups: null };
				}
				const b = flat[0];
				const g = allocPassGroup();
				g.text.push(b);
				g.tx0 = b.bx0; g.ty0 = b.by0; g.tx1 = b.bx1; g.ty1 = b.by1;
				queuePassSlug(g.text, targetW, targetH, mvp);
				return { flat: null, groups: [g] };
			}

			keyMap.clear();
			quadBgMap.clear();
			variantMap.clear();
			sourceMap.clear();
			scissorMap.clear();
			let nextKey = 0, nextQuadBg = 0, nextVariant = 0, nextSource = 0, nextScissor = 1;
			let schedLayerIdx = 0, schedBinIdx = 0;
			schedLayers.length = 0;

			const allocSchedLayer = () => {
				let l = schedLayerPool[schedLayerIdx++];
				if (!l) {
					l = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity, bins: [] };
					schedLayerPool.push(l);
				} else {
					l.x0 = Infinity; l.y0 = Infinity; l.x1 = -Infinity; l.y1 = -Infinity;
					l.bins.length = 0;
				}
				return l;
			};

			const allocSchedBin = (key, isQuad, weighted) => {
				let bin = schedBinPool[schedBinIdx++];
				if (!bin) {
					bin = {
						key, isQuad, weighted,
						x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity,
						batches: [], bounds: new Float32Array(64), count: 0,
					};
					schedBinPool.push(bin);
				} else {
					bin.key = key; bin.isQuad = isQuad; bin.weighted = weighted;
					bin.x0 = Infinity; bin.y0 = Infinity; bin.x1 = -Infinity; bin.y1 = -Infinity;
					bin.batches.length = 0; bin.count = 0;
				}
				return bin;
			};

			// Assign each batch to the earliest layer L where:
			//  - for every overlapping earlier batch j with key(j) !== key(i): L(i) > L(j)
			//  - for every overlapping earlier batch j with key(j) === key(i): L(i) >= L(j)
			// Because each (layer, key) bin preserves ascending emission order, every pixel
			// receives fragments in the exact original painter's order.
			for (let i = 0; i < batches.length; i++) {
				const b = batches[i];
				const isQuad = b.kind === 'quad';
				let keyCode, weighted = false;
				let ax0 = b.bx0, ay0 = b.by0, ax1 = b.bx1, ay1 = b.by1;

				if (isQuad) {
					let bgId = quadBgMap.get(b.bindGroup);
					if (bgId === undefined) { bgId = nextQuadBg++; quadBgMap.set(b.bindGroup, bgId); }
					let vId = variantMap.get(b.variant);
					if (vId === undefined) { vId = nextVariant++; variantMap.set(b.variant, vId); }
					const composite = (vId * 65536 + bgId) * 2 + 1; // odd = quad
					keyCode = keyMap.get(composite);
					if (keyCode === undefined) { keyCode = nextKey++; keyMap.set(composite, keyCode); }
				} else {
					let scId = 0;
					if (b.scissor) {
						const sx0 = Math.max(0, Math.min(targetW, Math.floor(b.scissor[0])));
						const sy0 = Math.max(0, Math.min(targetH, Math.floor(b.scissor[1])));
						const sx1 = Math.max(sx0, Math.min(targetW, Math.ceil(b.scissor[0] + b.scissor[2])));
						const sy1 = Math.max(sy0, Math.min(targetH, Math.ceil(b.scissor[1] + b.scissor[3])));
						if (sx1 <= sx0 || sy1 <= sy0) { b.slugIdx = -1; continue; }
						if (sx0 === 0 && sy0 === 0 && sx1 === targetW && sy1 === targetH) {
							b.clampedScissor = undefined;
						} else {
							b.clampedScissor = /** @type {const} */ ([sx0, sy0, sx1 - sx0, sy1 - sy0]);
							const scStr = `${sx0},${sy0},${sx1},${sy1}`;
							scId = scissorMap.get(scStr);
							if (scId === undefined) { scId = nextScissor++; scissorMap.set(scStr, scId); }
							if (ax0 < sx0) ax0 = sx0;
							if (ay0 < sy0) ay0 = sy0;
							if (ax1 > sx1) ax1 = sx1;
							if (ay1 > sy1) ay1 = sy1;
						}
					} else {
						b.clampedScissor = undefined;
					}
					// Pad Slug overlap bounds by 1 device px for OpenSlug half-pixel vertex dilation.
					ax0 -= 1; ay0 -= 1; ax1 += 1; ay1 += 1;
					let srcId = sourceMap.get(b.source);
					if (srcId === undefined) { srcId = nextSource++; sourceMap.set(b.source, srcId); }
					const composite = ((scId * 4096 + srcId) * 256 + (b.shaderFlags & 0xff)) * 2; // even = slug
					keyCode = keyMap.get(composite);
					if (keyCode === undefined) { keyCode = nextKey++; keyMap.set(composite, keyCode); }
					weighted = hasWeighted && (b.shaderFlags & ShaderFlags.Weight) !== 0;
				}

				let minLayer = 0;
				const numLayers = schedLayers.length;
				for (let l = numLayers - 1; l >= minLayer; l--) {
					const layer = schedLayers[l];
					if (ax1 <= layer.x0 || ax0 >= layer.x1 || ay1 <= layer.y0 || ay0 >= layer.y1) continue;
					const bins = layer.bins;
					let hitDiff = false;
					let hitSame = false;
					for (let bi = 0; bi < bins.length; bi++) {
						const bin = bins[bi];
						if (ax1 <= bin.x0 || ax0 >= bin.x1 || ay1 <= bin.y0 || ay0 >= bin.y1) continue;
						const isSame = bin.key === keyCode;
						if (isSame && (hitSame || minLayer >= l)) continue;
						const bnd = bin.bounds;
						const end = bin.count * 4;
						let hit = false;
						for (let p = 0; p < end; p += 4) {
							if (ax1 > bnd[p] && ax0 < bnd[p + 2] && ay1 > bnd[p + 1] && ay0 < bnd[p + 3]) {
								hit = true;
								break;
							}
						}
						if (hit) {
							if (isSame) {
								hitSame = true;
								if (l > minLayer) minLayer = l;
							} else {
								hitDiff = true;
								minLayer = l + 1;
								break;
							}
						}
					}
					if (hitDiff) break;
				}

				while (schedLayers.length <= minLayer) schedLayers.push(allocSchedLayer());
				const dstLayer = schedLayers[minLayer];
				if (ax0 < dstLayer.x0) dstLayer.x0 = ax0;
				if (ay0 < dstLayer.y0) dstLayer.y0 = ay0;
				if (ax1 > dstLayer.x1) dstLayer.x1 = ax1;
				if (ay1 > dstLayer.y1) dstLayer.y1 = ay1;

				let dstBin = null;
				const dBins = dstLayer.bins;
				for (let bi = 0; bi < dBins.length; bi++) {
					if (dBins[bi].key === keyCode) { dstBin = dBins[bi]; break; }
				}
				if (!dstBin) {
					dstBin = allocSchedBin(keyCode, isQuad, weighted);
					dBins.push(dstBin);
				}
				dstBin.batches.push(b);
				const need = (dstBin.count + 1) * 4;
				if (need > dstBin.bounds.length) {
					const grown = new Float32Array(dstBin.bounds.length * 2);
					grown.set(dstBin.bounds);
					dstBin.bounds = grown;
				}
				const off = dstBin.count * 4;
				dstBin.bounds[off] = ax0;
				dstBin.bounds[off + 1] = ay0;
				dstBin.bounds[off + 2] = ax1;
				dstBin.bounds[off + 3] = ay1;
				dstBin.count++;
				if (ax0 < dstBin.x0) dstBin.x0 = ax0;
				if (ay0 < dstBin.y0) dstBin.y0 = ay0;
				if (ax1 > dstBin.x1) dstBin.x1 = ax1;
				if (ay1 > dstBin.y1) dstBin.y1 = ay1;
			}

			if (!hasWeighted) {
				const flat = allocFlatList();
				let lastKey = -1, lastIsQuad = false;
				for (let l = 0; l < schedLayers.length; l++) {
					const bins = schedLayers[l].bins;
					const nextBins = l + 1 < schedLayers.length ? schedLayers[l + 1].bins : null;
					lastKey = emitBinsOrdered(flat, bins, nextBins, lastKey, lastIsQuad);
					if (flat.length) lastIsQuad = flat[flat.length - 1].kind === 'quad';
				}
				for (let bi = 0; bi < schedBinIdx; bi++) schedBinPool[bi].batches.length = 0;
				for (let li = 0; li < schedLayerIdx; li++) schedLayerPool[li].bins.length = 0;
				queuePassSlug(flat, targetW, targetH, mvp);
				return { flat, groups: null };
			}

			// Backdrop-weighted compositing: coalesce consecutive non-weighted layers into each
			// pass group's `bg` list, take one tight-bbox backdrop snapshot, then draw all weighted
			// text bins of the layer in one pass.
			const groups = [];
			let cur = allocPassGroup();
			let bgLastKey = -1, bgLastQuad = false;
			const bgBins = [], textBins = [];
			for (let l = 0; l < schedLayers.length; l++) {
				bgBins.length = 0;
				textBins.length = 0;
				const bins = schedLayers[l].bins;
				for (let bi = 0; bi < bins.length; bi++) {
					if (bins[bi].weighted) textBins.push(bins[bi]);
					else bgBins.push(bins[bi]);
				}
				if (bgBins.length) {
					bgLastKey = emitBinsOrdered(cur.bg, bgBins, null, bgLastKey, bgLastQuad);
					if (cur.bg.length) bgLastQuad = cur.bg[cur.bg.length - 1].kind === 'quad';
				}
				if (textBins.length) {
					emitBinsOrdered(cur.text, textBins, null, -1, false);
					for (let bi = 0; bi < textBins.length; bi++) {
						const tb = textBins[bi];
						// Bin bounds were padded by 1 px; keep tight text bounds for copyRegion.
						const items = tb.batches;
						for (let k = 0; k < items.length; k++) {
							const it = items[k];
							if (it.bx0 < cur.tx0) cur.tx0 = it.bx0;
							if (it.by0 < cur.ty0) cur.ty0 = it.by0;
							if (it.bx1 > cur.tx1) cur.tx1 = it.bx1;
							if (it.by1 > cur.ty1) cur.ty1 = it.by1;
						}
					}
					groups.push(cur);
					cur = allocPassGroup();
					bgLastKey = -1;
					bgLastQuad = false;
				}
			}
			if (cur.bg.length || cur.text.length) groups.push(cur);
			for (let bi = 0; bi < schedBinIdx; bi++) schedBinPool[bi].batches.length = 0;
			for (let li = 0; li < schedLayerIdx; li++) schedLayerPool[li].bins.length = 0;

			for (let gi = 0; gi < groups.length; gi++) {
				const group = groups[gi];
				if (group.bg.length) queuePassSlug(group.bg, targetW, targetH, mvp);
				if (group.text.length) queuePassSlug(group.text, targetW, targetH, mvp);
			}
			return { flat: null, groups };
		};

		if (this.#mainMvpW !== width || this.#mainMvpH !== height || !this.#mainMvp) {
			this.#mainMvp = mat4Ortho(0, width, height, 0);
			this.#mainMvpW = width;
			this.#mainMvpH = height;
		}
		const targetPlans = this.#frameTargets.length ? new Array(this.#frameTargets.length) : null;
		for (let i = 0; i < this.#frameTargets.length; i++) {
			const target = this.#frameTargets[i];
			targetPlans[i] = planPass(target.batches, target.texture, target.linear, target.width, target.height, target.mvp);
		}
		const mainPlan = planPass(this.#batches, targetTexture, mainLinear, width, height, this.#mainMvp);
		if (hasSlug) slug.flushFrame();

		// Upload non-Slug quad instances, repacking into contiguous order only when the spatial
		// scheduler reordered quads (leaving `this.#cur` intact for next-frame replay).
		const quadBytes = this.#quadCount * INSTANCE_BYTES;
		if (quadBytes > 0) {
			let expectedQuad = 0, quadReordered = false;
			const checkQuads = (list) => {
				if (!list) return;
				for (let i = 0; i < list.length; i++) {
					const b = list[i];
					if (b.kind !== 'quad') continue;
					if (b.first !== expectedQuad) quadReordered = true;
					b.drawFirst = expectedQuad;
					expectedQuad += b.count;
				}
			};
			const checkPlan = (plan) => {
				if (plan.flat) checkQuads(plan.flat);
				else if (plan.groups) {
					for (let i = 0; i < plan.groups.length; i++) checkQuads(plan.groups[i].bg);
				}
			};
			if (targetPlans) for (let i = 0; i < targetPlans.length; i++) checkPlan(targetPlans[i]);
			checkPlan(mainPlan);

			const uploadCount = quadReordered ? expectedQuad : this.#quadCount;
			const uploadBytes = uploadCount * INSTANCE_BYTES;
			if (uploadBytes > 0) {
				let srcBuffer = this.#cur.f32.buffer;
				if (quadReordered) {
					if (!this.#quadUpload || this.#quadUpload.capacity < uploadCount) {
						this.#quadUpload = new InstanceBuffer(Math.max(uploadCount, this.#cur.capacity));
					}
					const srcF = this.#cur.f32, dstF = this.#quadUpload.f32;
					const packQuads = (list) => {
						if (!list) return;
						for (let i = 0; i < list.length; i++) {
							const b = list[i];
							if (b.kind !== 'quad') continue;
							dstF.set(srcF.subarray(b.first * W, (b.first + b.count) * W), b.drawFirst * W);
						}
					};
					const packPlan = (plan) => {
						if (plan.flat) packQuads(plan.flat);
						else if (plan.groups) {
							for (let i = 0; i < plan.groups.length; i++) packQuads(plan.groups[i].bg);
						}
					};
					if (targetPlans) for (let i = 0; i < targetPlans.length; i++) packPlan(targetPlans[i]);
					packPlan(mainPlan);
					srcBuffer = dstF.buffer;
				}
				if (!this.#gpuBuffer || this.#gpuBuffer.size < uploadBytes) {
					this.#gpuBuffer?.destroy();
					this.#gpuBuffer = device.createBuffer({
						label: 'gwen-instances',
						size: Math.max(uploadCount, this.#cur.capacity) * INSTANCE_BYTES,
						usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
					});
				}
				device.queue.writeBuffer(this.#gpuBuffer, 0, srcBuffer, 0, uploadBytes);
			}
		}

		const encoder = out.encoder ?? device.createCommandEncoder({ label: 'gwen' });
		const timer = !out.encoder && this.gpuTimer?.device === device ? this.gpuTimer : null;
		let drawCalls = 0, slugDrawCalls = 0, slugFlagsMask = 0, backdropCopies = 0;
		const rrOpts = this.#renderRangeOpts;

		const recordBatches = (pass, list, targetFormat, viewBinding) => {
			let mode = null, quadVariant = null;
			for (let i = 0; i < list.length; i++) {
				const b = list[i];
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
					const first = b.drawFirst;
					let total = b.count;
					while (i + 1 < list.length && list[i + 1].kind === 'quad'
						&& list[i + 1].variant === b.variant && list[i + 1].bindGroup === b.bindGroup
						&& list[i + 1].drawFirst === first + total) {
						total += list[++i].count;
					}
					pass.setBindGroup(1, b.bindGroup);
					pass.draw(4, total, 0, first);
					drawCalls++;
				} else if (b.slugIdx >= 0) {
					// Coalesce consecutive OpenSlug batches (including re-coalesced spans sharing a slugIdx).
					const startIdx = b.slugIdx;
					let endIdx = startIdx + 1;
					slugFlagsMask |= b.shaderFlags;
					while (i + 1 < list.length && list[i + 1].kind === 'slug') {
						const next = list[i + 1];
						if (next.slugIdx < 0) { i++; continue; }
						if (next.slugIdx < endIdx) { slugFlagsMask |= next.shaderFlags; i++; continue; }
						if (next.slugIdx !== endIdx) break;
						slugFlagsMask |= next.shaderFlags;
						endIdx++;
						i++;
					}
					const s = slug.renderRange(pass, startIdx, endIdx, rrOpts);
					drawCalls += s.drawCalls;
					slugDrawCalls += s.drawCalls;
					mode = 'slug';
				}
			}
		};

		const run = (targetView, tex, getBackdrop, clearValue, targetFormat, targetLinear, targetW, targetH, viewBinding, plan) => {
			rrOpts.format = targetFormat;
			rrOpts.linearVertexColor = targetLinear;
			rrOpts.viewportWidth = targetW;
			rrOpts.viewportHeight = targetH;
			const layers = plan.groups;
			if (!layers) {
				const flat = plan.flat;
				const pass = encoder.beginRenderPass({
					colorAttachments: [{ view: targetView, clearValue: clearValue ?? undefined, loadOp: clearValue ? 'clear' : 'load', storeOp: 'store' }],
					timestampWrites: timer?.timestampWrites('gui'),
				});
				if (flat && flat.length) {
					rrOpts.weightMode = this.#slugWeight === true ? 'uniform' : 'adaptive';
					rrOpts.backdrop = undefined;
					recordBatches(pass, flat, targetFormat, viewBinding);
				}
				pass.end();
				return;
			}
			let cleared = !clearValue;
			for (let li = 0; li < layers.length; li++) {
				const layer = layers[li];
				if (layer.bg.length || !cleared) {
					const pass = encoder.beginRenderPass({
						colorAttachments: [{ view: targetView, clearValue: cleared ? undefined : clearValue, loadOp: cleared ? 'load' : 'clear', storeOp: 'store' }],
						timestampWrites: timer?.timestampWrites('gui'),
					});
					cleared = true;
					if (layer.bg.length) {
						rrOpts.weightMode = 'adaptive';
						rrOpts.backdrop = undefined;
						recordBatches(pass, layer.bg, targetFormat, viewBinding);
					}
					pass.end();
				}
				if (layer.text.length) {
					const rx0 = Math.max(0, Math.floor(layer.tx0 - 2));
					const ry0 = Math.max(0, Math.floor(layer.ty0 - 2));
					const rx1 = Math.min(targetW, Math.ceil(layer.tx1 + 2));
					const ry1 = Math.min(targetH, Math.ceil(layer.ty1 + 2));
					const backdropView = getBackdrop().copyRegion(encoder, tex, rx0, ry0, rx1 - rx0, ry1 - ry0, targetFormat);
					backdropCopies++;
					const pass = encoder.beginRenderPass({
						colorAttachments: [{ view: targetView, loadOp: 'load', storeOp: 'store' }],
						timestampWrites: timer?.timestampWrites('gui'),
					});
					rrOpts.weightMode = 'backdrop';
					rrOpts.backdrop = backdropView;
					recordBatches(pass, layer.text, targetFormat, viewBinding);
					pass.end();
				}
			}
			rrOpts.backdrop = undefined;
		};

		for (let i = 0; i < this.#frameTargets.length; i++) {
			const target = this.#frameTargets[i];
			run(
				target.view, target.texture,
				() => (target.backdrop ??= new OpenSlugBackdrop(device)),
				{ r: 0, g: 0, b: 0, a: 0 },
				target.format, target.linear, target.width, target.height, target.viewBinding, targetPlans[i],
			);
			target.batches = [];
		}
		const rawClear = 'clearColor' in out ? out.clearColor : this.clearColor;
		const clear = rawClear && mainLinear ? srgbToLinearColor(rawClear) : rawClear;
		run(view, targetTexture, () => this.#backdrop, clear, format, mainLinear, width, height, this.#mainView, mainPlan);
		for (let i = 0; i < layerPoolIdx; i++) { layerPool[i].bg.length = 0; layerPool[i].text.length = 0; }
		for (let i = 0; i < schedFlatIdx; i++) schedFlatPool[i].length = 0;
		if (!out.encoder) {
			timer?.resolve(encoder);
			device.queue.submit([encoder.finish()]);
			timer?.collect();
		}
		this.stats.gpuMs = this.gpuTimer ? this.gpuTimer.get('gui') : NaN;
		this.stats.quads = this.#primCount;
		this.stats.drawCalls = drawCalls;
		this.stats.passes = this.#frameTargets.length + 1;
		this.stats.backdropCopies = backdropCopies;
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
		this.#snap(x, y, w, h);
		const c = this.color.rgba;
		this.#emitSolidRect(this.#sx0, this.#sy0, this.#sx1, this.#sy1, c, c, c, c);
	}

	drawLinedRect(x, y, w, h) {
		this.#snap(x, y, w, h);
		const x0 = this.#sx0, y0 = this.#sy0, x1 = this.#sx1, y1 = this.#sy1;
		if (x1 <= x0 || y1 <= y0) return;
		const bw = Math.max(1, Math.round(this.scale * this.pixelRatio));
		const c = this.color.rgba;
		const top1 = Math.min(y1, y0 + bw);
		const bot0 = Math.max(top1, y1 - bw);
		this.#emitSolidRect(x0, y0, x1, top1, c, c, c, c);
		if (y1 > bot0) this.#emitSolidRect(x0, bot0, x1, y1, c, c, c, c);
		if (bot0 > top1) {
			const left1 = Math.min(x1, x0 + bw);
			const right0 = Math.max(left1, x1 - bw);
			this.#emitSolidRect(x0, top1, left1, bot0, c, c, c, c);
			if (x1 > right0) this.#emitSolidRect(right0, top1, x1, bot0, c, c, c, c);
		}
	}

	drawGradientRect(x, y, w, h, c00, c10, c01, c11) {
		const k00 = c00.rgba, k10 = c10.rgba, k01 = c01.rgba, k11 = c11.rgba;
		// 1D vertical or horizontal linear gradients render natively through OpenSlug.
		if ((k00 === k10 && k01 === k11) || (k00 === k01 && k10 === k11)) {
			this.#snap(x, y, w, h);
			this.#emitSolidRect(this.#sx0, this.#sy0, this.#sx1, this.#sy1, k00, k10, k01, k11);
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
		this.#snap(x, y, w, h);
		const x0 = this.#sx0, y0 = this.#sy0, x1 = this.#sx1, y1 = this.#sy1;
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

		const shapes = this.#shapeCache;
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
					const info = shapes.roundedRectInfo(fw, fh, fr);
					this.#emitAxisShape(info, shapes.lastScale, x0 + inset, y0 + inset, topRgba, botRgba, shapes.lastNh);
				}
			}
		}

		if (bw > 0 && border.a > 0) {
			const info = shapes.roundedRectRingInfo(dw, dh, r, bw);
			this.#emitAxisShape(info, shapes.lastScale, x0, y0, border.rgba);
		}
	}

	drawCircle(cx, cy, radius, fill, border = null, borderWidth = 0) {
		const f = this.scale * this.pixelRatio;
		// Snap centre to the half-pixel symmetry grid and border thickness to whole device pixels.
		const dcx = Math.round((cx + this.offsetX) * f * 2) * 0.5;
		const dcy = Math.round((cy + this.offsetY) * f * 2) * 0.5;
		const dr = radius * f;
		if (dr <= 0) return;
		const bw = border && borderWidth > 0 ? Math.max(1, Math.round(borderWidth * f)) : 0;

		if (fill && fill.a > 0) {
			const opaqueBorder = bw > 0 && border.a === 255 && this.opacity >= 1;
			const fr = bw > 0 ? dr - (opaqueBorder ? bw * 0.5 : bw) : dr;
			if (fr > 0) {
				this.#emitAxisShape(this.#shapeCache.unitCircleInfo, fr, dcx, dcy, fill.rgba);
			}
		}

		if (bw > 0 && border.a > 0) {
			const info = this.#shapeCache.circleRingInfo(dr, bw);
			this.#emitAxisShape(info, dr, dcx, dcy, border.rgba);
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
		let ax = (x0 + this.offsetX) * f, ay = (y0 + this.offsetY) * f;
		let bx = (x1 + this.offsetX) * f, by = (y1 + this.offsetY) * f;
		// Axis-aligned lines snap their thickness and edges to whole device pixels so 1px rules stay crisp.
		const horiz = Math.abs(by - ay) < 1e-4, vert = Math.abs(bx - ax) < 1e-4;
		let hw;
		if (horiz || vert) {
			const dw = Math.max(1, Math.round(width * f));
			hw = dw * 0.5;
			if (horiz && vert) {
				ax = bx = Math.round(ax - hw) + hw;
				ay = by = Math.round(ay - hw) + hw;
			} else if (horiz) {
				ay = by = Math.round(ay - hw) + hw;
				ax = Math.round(ax);
				bx = Math.round(bx);
			} else {
				ax = bx = Math.round(ax - hw) + hw;
				ay = Math.round(ay);
				by = Math.round(by);
			}
		} else {
			hw = Math.max(width * f, 1) * 0.5;
		}
		const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy);
		if (len < 1e-3) {
			this.#emitAxisShape(this.#shapeCache.unitCircleInfo, hw, ax, ay, color.rgba);
			return;
		}
		const ux = dx / len, uy = dy / len;
		const info = this.#shapeCache.capsuleInfo(len, hw);
		this.#emitRotatedShape(info, ux, uy, this.#shapeCache.lastScale, ax, ay, color.rgba);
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

		// Short UI symbols (chevrons, checkmarks): cached normalized shape in shared UI atlas.
		if (points.length <= 16) {
			const dpts = this.#shortPolyPts;
			for (let i = 0; i < points.length; i += 2) {
				dpts[i] = (points[i] + ox) * f;
				dpts[i + 1] = (points[i + 1] + oy) * f;
			}
			const info = this.#shapeCache.shortPolylineInfo(dpts, dw, points.length);
			this.#emitAxisShape(info, this.#shapeCache.lastScale, this.#shapeCache.lastMinX, this.#shapeCache.lastMinY, color.rgba);
			return;
		}

		const dpts = new Array(points.length);
		for (let i = 0; i < points.length; i += 2) {
			dpts[i] = (points[i] + ox) * f;
			dpts[i + 1] = (points[i + 1] + oy) * f;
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
		this.#appendSlugMesh(entry, mesh, this.slugSupersample ? ShaderFlags.Super : 0, scissor, rx0, ry0, rx1, ry1);
		this.#primCount++;
	}

	drawPolygon(points, fill, border = null, borderWidth = 0, fillBottom = null) {
		if (!points || points.length < 6) return;
		const hasFill = !!(fill && fill.a > 0);
		const hasBorder = !!(border && borderWidth > 0 && border.a > 0);
		if (!hasFill && !hasBorder) return;
		const f = this.scale * this.pixelRatio;
		const ox = this.offsetX, oy = this.offsetY;
		const len = points.length & ~1;
		const dpts = len <= this.#shortPolyPts.length ? this.#shortPolyPts : new Float64Array(len);
		for (let i = 0; i < len; i += 2) {
			dpts[i] = (points[i] + ox) * f;
			dpts[i + 1] = (points[i + 1] + oy) * f;
		}
		const shapes = this.#shapeCache;
		if (hasFill) {
			const info = shapes.filledPolygonInfo(dpts, len);
			const topRgba = fill.rgba, botRgba = fillBottom ? fillBottom.rgba : topRgba;
			this.#emitAxisShape(info, shapes.lastScale, shapes.lastMinX, shapes.lastMinY, topRgba, botRgba, shapes.lastNh);
		}
		if (hasBorder) {
			const bw = Math.max(1, Math.round(borderWidth * f));
			const info = shapes.closedPolylineInfo(dpts, bw, len);
			this.#emitAxisShape(info, shapes.lastScale, shapes.lastMinX, shapes.lastMinY, border.rgba);
		}
	}

	drawArc(cx, cy, radius, a0, a1, width, color) {
		if (!color || color.a === 0) return;
		const f = this.scale * this.pixelRatio;
		const dcx = Math.round((cx + this.offsetX) * f * 2) * 0.5;
		const dcy = Math.round((cy + this.offsetY) * f * 2) * 0.5;
		const dr = radius * f;
		const sweep = Math.abs(a1 - a0);
		if (dr <= 0 || sweep < 1e-5) return;
		const dw = Math.max(width * f, 1);
		const start = a0 <= a1 ? a0 : a1;
		const info = this.#shapeCache.circularArcInfo(sweep, dw / dr);
		this.#emitRotatedShape(info, Math.cos(start), Math.sin(start), dr, dcx, dcy, color.rgba);
	}

	// ------------------------------------------------------------------------------------------
	// application textures

	#viewers = new WeakMap();

	drawTextureView(texture, x, y, w, h, u1 = 0, v1 = 0, u2 = 1, v2 = 1, options = {}) {
		const entry = this.#viewerEntry(texture, options);
		if (!entry) return this.drawMissingImage(x, y, w, h);
		this.#snap(x, y, w, h);
		const c = this.color.rgba;
		if (options.flipY) [v1, v2] = [v2, v1];
		this.#emitQuad(entry.bindGroup, entry.variant, this.#sx0, this.#sy0, this.#sx1, this.#sy1, u1, v1, u2, v2, c, c, c, c);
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
	 * @param {{ readable?: boolean, atlas?: boolean, filter?: ((pixels: ImageData) => void)|null }} [options] `readable` keeps
	 *   the pixels for pixelColour(); `filter` changes them in place before the texture is made of them
	 */
	loadTexture(source, options = {}) {
		// A filtered texture is not the image of that name: it is not shared with it.
		const name = typeof source === 'string' && !options.filter ? source : '';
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

	async #load(texture, source, { readable = false, atlas = true, filter = null }) {
		let image = source;
		if (typeof source === 'string') image = await fetchImage(source);
		else if (source instanceof Blob || (typeof ImageData !== 'undefined' && source instanceof ImageData)) image = await createImageBitmap(source);
		const w = image.naturalWidth ?? image.width, h = image.naturalHeight ?? image.height;
		if (!w || !h) throw new Error('Image has no size.');
		texture.width = w;
		texture.height = h;
		if (readable || filter) {
			const ctx = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true });
			ctx.drawImage(image, 0, 0);
			const pixels = ctx.getImageData(0, 0, w, h);
			if (filter) {
				// The texture is made of the pixels as the filter leaves them, and read back as such.
				filter(pixels);
				image = await createImageBitmap(pixels);
			}
			if (readable) texture.pixels = pixels;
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

	#activeTargetFormat() {
		return this.#targetStack.length ? this.#targetStack.at(-1).target.format : (this.output?.format ?? this.format);
	}

	#textShaderFlags(baseFlags, font, face) {
		let flags = baseFlags | (this.slugSupersample ? ShaderFlags.Super : 0);
		const wantWeight = this.slugWeight === true
			|| (this.slugWeight === 'auto' && (this.#useLinear(this.#activeTargetFormat()) || (font.bold && (face.font.metrics.weightClass ?? 400) < 600)));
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
		const widthPx = text ? face.measureEm(text, this.#fonts.fallbacks) * fontSizePx : 0;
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
			// Complex/RTL text has no monotonic per-character advances. Work out carets from piece widths
			// in visual order (see Bidi.js) once per string in scale-independent em units.
			if (!shape.caretsEm) {
				const fallbacks = this.#fonts.fallbacks;
				const carets = caretOffsets(text, piece => face.measureEm(piece, fallbacks));
				let widest = 0;
				for (let i = 0; i < carets.length; i++) if (carets[i] > widest) widest = carets[i];
				const fit = widest > 0 ? shape.advanceEm / widest : 1;
				for (let i = 0; i < carets.length; i++) carets[i] *= fit;
				shape.caretsEm = carets;
			}
			const carets = shape.caretsEm;
			for (let i = 0; i <= text.length; i++) out[i] = carets[i] * s;
			return out;
		}
		if (shape.singleFace && !shape._advEm) {
			const pensEm = shape.pensEm, adv = face.asciiAdv, n = shape.count;
			for (let k = 0; k < n; k++) out[k + 1] = (pensEm[k] + adv[text.charCodeAt(k)]) * s;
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

	/** Direct zero-allocation emission of a single clipped or unclipped glyph (fallback/COLR path). */
	#emitOneGlyph(gFace, info, gx, baselineY, fontSizePx, invS, invNegS, colU32, cx0, cy0, cx1, cy1, shaderFlags) {
		const ox0 = gx + info.minX * fontSizePx;
		const ox1 = gx + info.maxX * fontSizePx;
		const oy0 = baselineY - info.maxY * fontSizePx;
		const oy1 = baselineY - info.minY * fontSizePx;
		const cut = (ox0 < cx0 ? 1 : 0) | (oy0 < cy0 ? 2 : 0) | (ox1 > cx1 ? 4 : 0) | (oy1 > cy1 ? 8 : 0);
		if (cut) {
			this.#noteCut(cut, cx0, cy0, cx1, cy1);
			if (ox1 <= cx0 || oy1 <= cy0 || ox0 >= cx1 || oy0 >= cy1) return;
			let sx0, ex0, mL, sx1, ex1, mR, syTop, ey1, mT, syBot, ey0, mB;
			if (ox0 < cx0) { sx0 = cx0; ex0 = (cx0 - gx) * invS; mL = 0; }
			else { sx0 = ox0; ex0 = info.minX; mL = 1; }
			if (ox1 > cx1) { sx1 = cx1; ex1 = (cx1 - gx) * invS; mR = 0; }
			else { sx1 = ox1; ex1 = info.maxX; mR = 1; }
			if (oy0 < cy0) { syTop = cy0; ey1 = (baselineY - cy0) * invS; mT = 0; }
			else { syTop = oy0; ey1 = info.maxY; mT = 1; }
			if (oy1 > cy1) { syBot = cy1; ey0 = (baselineY - cy1) * invS; mB = 0; }
			else { syBot = oy1; ey0 = info.minY; mB = 1; }

			this.#reserveSlug(4, 6);
			const baseV = this.#slugVCount, baseI = this.#slugICount;
			const F = this.#slugCur.f32, U = this.#slugCur.u32, I = this.#slugCur.idx;
			const rx0 = ex0 - info.emOrigX, rx1 = ex1 - info.emOrigX;
			const ry0 = ey0 - info.emOrigY, ry1 = ey1 - info.emOrigY;
			const bScaleX = info.bScaleX, bScaleY = info.bScaleY, bOffX = info.bOffX, bOffY = info.bOffY;
			const glyphLoc = info.glyphLoc, bandMaxFlags = info.bandMaxFlags;

			let w = baseV * SLUG_VERTEX_WORDS;
			F[w] = sx0; F[w + 1] = syBot; F[w + 2] = -mL; F[w + 3] = mB;
			F[w + 4] = rx0; F[w + 5] = ry0; U[w + 6] = glyphLoc; U[w + 7] = bandMaxFlags;
			F[w + 8] = invS; F[w + 9] = 0; F[w + 10] = 0; F[w + 11] = invNegS;
			F[w + 12] = bScaleX; F[w + 13] = bScaleY; F[w + 14] = bOffX; F[w + 15] = bOffY;
			U[w + 16] = colU32;

			w += SLUG_VERTEX_WORDS;
			F[w] = sx1; F[w + 1] = syBot; F[w + 2] = mR; F[w + 3] = mB;
			F[w + 4] = rx1; F[w + 5] = ry0; U[w + 6] = glyphLoc; U[w + 7] = bandMaxFlags;
			F[w + 8] = invS; F[w + 9] = 0; F[w + 10] = 0; F[w + 11] = invNegS;
			F[w + 12] = bScaleX; F[w + 13] = bScaleY; F[w + 14] = bOffX; F[w + 15] = bOffY;
			U[w + 16] = colU32;

			w += SLUG_VERTEX_WORDS;
			F[w] = sx1; F[w + 1] = syTop; F[w + 2] = mR; F[w + 3] = -mT;
			F[w + 4] = rx1; F[w + 5] = ry1; U[w + 6] = glyphLoc; U[w + 7] = bandMaxFlags;
			F[w + 8] = invS; F[w + 9] = 0; F[w + 10] = 0; F[w + 11] = invNegS;
			F[w + 12] = bScaleX; F[w + 13] = bScaleY; F[w + 14] = bOffX; F[w + 15] = bOffY;
			U[w + 16] = colU32;

			w += SLUG_VERTEX_WORDS;
			F[w] = sx0; F[w + 1] = syTop; F[w + 2] = -mL; F[w + 3] = -mT;
			F[w + 4] = rx0; F[w + 5] = ry1; U[w + 6] = glyphLoc; U[w + 7] = bandMaxFlags;
			F[w + 8] = invS; F[w + 9] = 0; F[w + 10] = 0; F[w + 11] = invNegS;
			F[w + 12] = bScaleX; F[w + 13] = bScaleY; F[w + 14] = bOffX; F[w + 15] = bOffY;
			U[w + 16] = colU32;

			I[baseI] = baseV; I[baseI + 1] = baseV + 1; I[baseI + 2] = baseV + 2;
			I[baseI + 3] = baseV; I[baseI + 4] = baseV + 2; I[baseI + 5] = baseV + 3;

			this.#appendSlug(gFace.font, shaderFlags, null, 4, 6, sx0, syTop, sx1, syBot);
			if (sx0 < this.#bx0) this.#bx0 = sx0;
			if (syTop < this.#by0) this.#by0 = syTop;
			if (sx1 > this.#bx1) this.#bx1 = sx1;
			if (syBot > this.#by1) this.#by1 = syBot;
			this.#primCount++;
			return;
		}

		const nVerts = info.nVerts, tri = info.tri, iCount = tri.length, verts = info.verts;
		this.#reserveSlug(nVerts, iCount);
		const baseV = this.#slugVCount, baseI = this.#slugICount;
		const F = this.#slugCur.f32, U = this.#slugCur.u32, I = this.#slugCur.idx;
		const bScaleX = info.bScaleX, bScaleY = info.bScaleY, bOffX = info.bOffX, bOffY = info.bOffY;
		const glyphLoc = info.glyphLoc, bandMaxFlags = info.bandMaxFlags;
		for (let v = 0, o = 0, w = baseV * SLUG_VERTEX_WORDS; v < nVerts; v++, o += 6, w += SLUG_VERTEX_WORDS) {
			F[w] = gx + fontSizePx * verts[o];
			F[w + 1] = baselineY - fontSizePx * verts[o + 1];
			F[w + 2] = verts[o + 2];
			F[w + 3] = verts[o + 3];
			F[w + 4] = verts[o + 4];
			F[w + 5] = verts[o + 5];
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
		this.#appendSlug(gFace.font, shaderFlags, null, nVerts, iCount, ox0, oy0, ox1, oy1);
		if (ox0 < this.#bx0) this.#bx0 = ox0;
		if (ox1 > this.#bx1) this.#bx1 = ox1;
		if (oy0 < this.#by0) this.#by0 = oy0;
		if (oy1 > this.#by1) this.#by1 = oy1;
		this.#primCount++;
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
		const px = Math.round((x + this.offsetX) * f);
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

		const reachPx = face.reachEm * fontSizePx;
		const maxEm = (cx1 - px + reachPx) / fontSizePx;
		const shape = face.shapeForDraw(text, this.#fonts.fallbacks, maxEm);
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
			const rx0 = Math.max(b.minX, cx0), ry0 = Math.max(b.minY, cy0);
			const rx1 = Math.min(b.maxX, cx1), ry1 = Math.min(b.maxY, cy1);
			for (let i = 0; i < laid.batches.length; i++) {
				const batch = laid.batches[i];
				const bFace = this.#fonts.wrap(batch.font);
				this.#appendSlugMesh(batch.font, batch.mesh, this.#textShaderFlags(0, font, bFace), null, rx0, ry0, rx1, ry1);
			}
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
		const gids = shape.gids, pensEm = shape.pensEm, count = shape.count;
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
			for (let lo = first, hi = count; ; ) {
				if (lo >= hi) { last = lo; break; }
				const mid = (lo + hi) >> 1;
				if (pensEm[mid] <= maxEm) lo = mid + 1; else hi = mid;
			}
		}
		const rightClip = last < count || shape.complete === false;
		if (first > 0 || rightClip) this.#noteCut((first > 0 ? 1 : 0) | (rightClip ? 4 : 0), cx0, cy0, cx1, cy1);
		if (last <= first) return;

		const invS = 1 / fontSizePx;
		const invNegS = -invS;
		const colU32 = c >>> 0;
		const superFlag = this.slugSupersample ? ShaderFlags.Super : 0;
		const baseLinearWeight = this.slugWeight === true
			|| (this.slugWeight === 'auto' && this.#useLinear(this.#activeTargetFormat()));
		const primaryFlags = (superFlag | ((baseLinearWeight || (this.slugWeight === 'auto' && font.bold && (face.font.metrics.weightClass ?? 400) < 600)) ? ShaderFlags.Weight : 0));

		// Fast coalesced single-face run path: reserves once, writes straight to `#slugCur`,
		// emits one batch per string, and skips per-glyph clip checks when proven inside [cx0..cy1].
		if (shape.singleFace && !face.hasColorLayers && face.uniformMeshFlags >= 0) {
			const span = last - first;
			const runFlags = (primaryFlags | face.uniformMeshFlags) & 0xff;
			const renderInfo = face._renderInfo;
			const allInside = baselineY - face.maxGlyphY * fontSizePx >= cy0
				&& baselineY - face.minGlyphY * fontSizePx <= cy1
				&& px + (pensEm[first] + face.minGlyphX) * fontSizePx >= cx0
				&& px + (pensEm[last - 1] + face.maxGlyphX) * fontSizePx <= cx1;

			if (allInside) {
				this.#reserveSlug(span * face.maxGlyphVerts, span * face.maxGlyphIndices);
				const F = this.#slugCur.f32, U = this.#slugCur.u32, I = this.#slugCur.idx;
				const startV = this.#slugVCount, startI = this.#slugICount;
				let curV = startV, curI = startI, prims = 0;
				let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;

				for (let i = first; i < last; i++) {
					const gid = gids[i];
					if (gid < 0) continue;
					let info = renderInfo[gid];
					if (info === undefined) info = face.glyphInfo(gid);
					if (!info) continue;

					const gx = px + pensEm[i] * fontSizePx;
					const ox0 = gx + info.minX * fontSizePx, ox1 = gx + info.maxX * fontSizePx;
					const oy0 = baselineY - info.maxY * fontSizePx, oy1 = baselineY - info.minY * fontSizePx;
					if (ox0 < bx0) bx0 = ox0;
					if (ox1 > bx1) bx1 = ox1;
					if (oy0 < by0) by0 = oy0;
					if (oy1 > by1) by1 = oy1;

					const verts = info.verts, nVerts = info.nVerts, tri = info.tri;
					const bScaleX = info.bScaleX, bScaleY = info.bScaleY, bOffX = info.bOffX, bOffY = info.bOffY;
					const glyphLoc = info.glyphLoc, bandMaxFlags = info.bandMaxFlags;
					let w = curV * SLUG_VERTEX_WORDS;

					if (nVerts === 4) {
						F[w] = gx + fontSizePx * verts[0]; F[w + 1] = baselineY - fontSizePx * verts[1];
						F[w + 2] = verts[2]; F[w + 3] = verts[3]; F[w + 4] = verts[4]; F[w + 5] = verts[5];
						U[w + 6] = glyphLoc; U[w + 7] = bandMaxFlags;
						F[w + 8] = invS; F[w + 9] = 0; F[w + 10] = 0; F[w + 11] = invNegS;
						F[w + 12] = bScaleX; F[w + 13] = bScaleY; F[w + 14] = bOffX; F[w + 15] = bOffY;
						U[w + 16] = colU32;

						w += SLUG_VERTEX_WORDS;
						F[w] = gx + fontSizePx * verts[6]; F[w + 1] = baselineY - fontSizePx * verts[7];
						F[w + 2] = verts[8]; F[w + 3] = verts[9]; F[w + 4] = verts[10]; F[w + 5] = verts[11];
						U[w + 6] = glyphLoc; U[w + 7] = bandMaxFlags;
						F[w + 8] = invS; F[w + 9] = 0; F[w + 10] = 0; F[w + 11] = invNegS;
						F[w + 12] = bScaleX; F[w + 13] = bScaleY; F[w + 14] = bOffX; F[w + 15] = bOffY;
						U[w + 16] = colU32;

						w += SLUG_VERTEX_WORDS;
						F[w] = gx + fontSizePx * verts[12]; F[w + 1] = baselineY - fontSizePx * verts[13];
						F[w + 2] = verts[14]; F[w + 3] = verts[15]; F[w + 4] = verts[16]; F[w + 5] = verts[17];
						U[w + 6] = glyphLoc; U[w + 7] = bandMaxFlags;
						F[w + 8] = invS; F[w + 9] = 0; F[w + 10] = 0; F[w + 11] = invNegS;
						F[w + 12] = bScaleX; F[w + 13] = bScaleY; F[w + 14] = bOffX; F[w + 15] = bOffY;
						U[w + 16] = colU32;

						w += SLUG_VERTEX_WORDS;
						F[w] = gx + fontSizePx * verts[18]; F[w + 1] = baselineY - fontSizePx * verts[19];
						F[w + 2] = verts[20]; F[w + 3] = verts[21]; F[w + 4] = verts[22]; F[w + 5] = verts[23];
						U[w + 6] = glyphLoc; U[w + 7] = bandMaxFlags;
						F[w + 8] = invS; F[w + 9] = 0; F[w + 10] = 0; F[w + 11] = invNegS;
						F[w + 12] = bScaleX; F[w + 13] = bScaleY; F[w + 14] = bOffX; F[w + 15] = bOffY;
						U[w + 16] = colU32;

						I[curI] = curV + tri[0]; I[curI + 1] = curV + tri[1]; I[curI + 2] = curV + tri[2];
						I[curI + 3] = curV + tri[3]; I[curI + 4] = curV + tri[4]; I[curI + 5] = curV + tri[5];
						curV += 4;
						curI += 6;
					} else if (nVerts === 3) {
						F[w] = gx + fontSizePx * verts[0]; F[w + 1] = baselineY - fontSizePx * verts[1];
						F[w + 2] = verts[2]; F[w + 3] = verts[3]; F[w + 4] = verts[4]; F[w + 5] = verts[5];
						U[w + 6] = glyphLoc; U[w + 7] = bandMaxFlags;
						F[w + 8] = invS; F[w + 9] = 0; F[w + 10] = 0; F[w + 11] = invNegS;
						F[w + 12] = bScaleX; F[w + 13] = bScaleY; F[w + 14] = bOffX; F[w + 15] = bOffY;
						U[w + 16] = colU32;

						w += SLUG_VERTEX_WORDS;
						F[w] = gx + fontSizePx * verts[6]; F[w + 1] = baselineY - fontSizePx * verts[7];
						F[w + 2] = verts[8]; F[w + 3] = verts[9]; F[w + 4] = verts[10]; F[w + 5] = verts[11];
						U[w + 6] = glyphLoc; U[w + 7] = bandMaxFlags;
						F[w + 8] = invS; F[w + 9] = 0; F[w + 10] = 0; F[w + 11] = invNegS;
						F[w + 12] = bScaleX; F[w + 13] = bScaleY; F[w + 14] = bOffX; F[w + 15] = bOffY;
						U[w + 16] = colU32;

						w += SLUG_VERTEX_WORDS;
						F[w] = gx + fontSizePx * verts[12]; F[w + 1] = baselineY - fontSizePx * verts[13];
						F[w + 2] = verts[14]; F[w + 3] = verts[15]; F[w + 4] = verts[16]; F[w + 5] = verts[17];
						U[w + 6] = glyphLoc; U[w + 7] = bandMaxFlags;
						F[w + 8] = invS; F[w + 9] = 0; F[w + 10] = 0; F[w + 11] = invNegS;
						F[w + 12] = bScaleX; F[w + 13] = bScaleY; F[w + 14] = bOffX; F[w + 15] = bOffY;
						U[w + 16] = colU32;

						I[curI] = curV + tri[0]; I[curI + 1] = curV + tri[1]; I[curI + 2] = curV + tri[2];
						curV += 3;
						curI += 3;
					} else {
						for (let v = 0, o = 0; v < nVerts; v++, o += 6, w += SLUG_VERTEX_WORDS) {
							F[w] = gx + fontSizePx * verts[o]; F[w + 1] = baselineY - fontSizePx * verts[o + 1];
							F[w + 2] = verts[o + 2]; F[w + 3] = verts[o + 3]; F[w + 4] = verts[o + 4]; F[w + 5] = verts[o + 5];
							U[w + 6] = glyphLoc; U[w + 7] = bandMaxFlags;
							F[w + 8] = invS; F[w + 9] = 0; F[w + 10] = 0; F[w + 11] = invNegS;
							F[w + 12] = bScaleX; F[w + 13] = bScaleY; F[w + 14] = bOffX; F[w + 15] = bOffY;
							U[w + 16] = colU32;
						}
						const iLen = tri.length;
						for (let k = 0; k < iLen; k++) I[curI + k] = curV + tri[k];
						curV += nVerts;
						curI += iLen;
					}
					prims++;
				}

				if (curV > startV) {
					this.#appendSlug(face.font, runFlags, null, curV - startV, curI - startI, bx0, by0, bx1, by1);
					if (bx0 < this.#bx0) this.#bx0 = bx0;
					if (by0 < this.#by0) this.#by0 = by0;
					if (bx1 > this.#bx1) this.#bx1 = bx1;
					if (by1 > this.#by1) this.#by1 = by1;
					this.#primCount += prims;
				}
				return;
			}

			// Single-face run with per-glyph clipping (zero SlugMeshBuilder / zero allocations).
			this.#reserveSlug(span * Math.max(4, face.maxGlyphVerts), span * Math.max(6, face.maxGlyphIndices));
			const F = this.#slugCur.f32, U = this.#slugCur.u32, I = this.#slugCur.idx;
			const startV = this.#slugVCount, startI = this.#slugICount;
			let curV = startV, curI = startI, prims = 0, allCut = 0;
			let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;

			for (let i = first; i < last; i++) {
				const gid = gids[i];
				if (gid < 0) continue;
				let info = renderInfo[gid];
				if (info === undefined) info = face.glyphInfo(gid);
				if (!info) continue;

				const gx = px + pensEm[i] * fontSizePx;
				const ox0 = gx + info.minX * fontSizePx, ox1 = gx + info.maxX * fontSizePx;
				const oy0 = baselineY - info.maxY * fontSizePx, oy1 = baselineY - info.minY * fontSizePx;
				const cut = (ox0 < cx0 ? 1 : 0) | (oy0 < cy0 ? 2 : 0) | (ox1 > cx1 ? 4 : 0) | (oy1 > cy1 ? 8 : 0);

				const bScaleX = info.bScaleX, bScaleY = info.bScaleY, bOffX = info.bOffX, bOffY = info.bOffY;
				const glyphLoc = info.glyphLoc, bandMaxFlags = info.bandMaxFlags;
				let w = curV * SLUG_VERTEX_WORDS;

				if (cut) {
					allCut |= cut;
					if (ox1 <= cx0 || oy1 <= cy0 || ox0 >= cx1 || oy0 >= cy1) continue;
					let sx0, ex0, mL, sx1, ex1, mR, syTop, ey1, mT, syBot, ey0, mB;
					if (ox0 < cx0) { sx0 = cx0; ex0 = (cx0 - gx) * invS; mL = 0; }
					else { sx0 = ox0; ex0 = info.minX; mL = 1; }
					if (ox1 > cx1) { sx1 = cx1; ex1 = (cx1 - gx) * invS; mR = 0; }
					else { sx1 = ox1; ex1 = info.maxX; mR = 1; }
					if (oy0 < cy0) { syTop = cy0; ey1 = (baselineY - cy0) * invS; mT = 0; }
					else { syTop = oy0; ey1 = info.maxY; mT = 1; }
					if (oy1 > cy1) { syBot = cy1; ey0 = (baselineY - cy1) * invS; mB = 0; }
					else { syBot = oy1; ey0 = info.minY; mB = 1; }

					const rx0 = ex0 - info.emOrigX, rx1 = ex1 - info.emOrigX;
					const ry0 = ey0 - info.emOrigY, ry1 = ey1 - info.emOrigY;

					F[w] = sx0; F[w + 1] = syBot; F[w + 2] = -mL; F[w + 3] = mB;
					F[w + 4] = rx0; F[w + 5] = ry0; U[w + 6] = glyphLoc; U[w + 7] = bandMaxFlags;
					F[w + 8] = invS; F[w + 9] = 0; F[w + 10] = 0; F[w + 11] = invNegS;
					F[w + 12] = bScaleX; F[w + 13] = bScaleY; F[w + 14] = bOffX; F[w + 15] = bOffY;
					U[w + 16] = colU32;

					w += SLUG_VERTEX_WORDS;
					F[w] = sx1; F[w + 1] = syBot; F[w + 2] = mR; F[w + 3] = mB;
					F[w + 4] = rx1; F[w + 5] = ry0; U[w + 6] = glyphLoc; U[w + 7] = bandMaxFlags;
					F[w + 8] = invS; F[w + 9] = 0; F[w + 10] = 0; F[w + 11] = invNegS;
					F[w + 12] = bScaleX; F[w + 13] = bScaleY; F[w + 14] = bOffX; F[w + 15] = bOffY;
					U[w + 16] = colU32;

					w += SLUG_VERTEX_WORDS;
					F[w] = sx1; F[w + 1] = syTop; F[w + 2] = mR; F[w + 3] = -mT;
					F[w + 4] = rx1; F[w + 5] = ry1; U[w + 6] = glyphLoc; U[w + 7] = bandMaxFlags;
					F[w + 8] = invS; F[w + 9] = 0; F[w + 10] = 0; F[w + 11] = invNegS;
					F[w + 12] = bScaleX; F[w + 13] = bScaleY; F[w + 14] = bOffX; F[w + 15] = bOffY;
					U[w + 16] = colU32;

					w += SLUG_VERTEX_WORDS;
					F[w] = sx0; F[w + 1] = syTop; F[w + 2] = -mL; F[w + 3] = -mT;
					F[w + 4] = rx0; F[w + 5] = ry1; U[w + 6] = glyphLoc; U[w + 7] = bandMaxFlags;
					F[w + 8] = invS; F[w + 9] = 0; F[w + 10] = 0; F[w + 11] = invNegS;
					F[w + 12] = bScaleX; F[w + 13] = bScaleY; F[w + 14] = bOffX; F[w + 15] = bOffY;
					U[w + 16] = colU32;

					I[curI] = curV; I[curI + 1] = curV + 1; I[curI + 2] = curV + 2;
					I[curI + 3] = curV; I[curI + 4] = curV + 2; I[curI + 5] = curV + 3;
					curV += 4;
					curI += 6;
					if (sx0 < bx0) bx0 = sx0;
					if (syTop < by0) by0 = syTop;
					if (sx1 > bx1) bx1 = sx1;
					if (syBot > by1) by1 = syBot;
				} else {
					const verts = info.verts, nVerts = info.nVerts, tri = info.tri;
					if (nVerts === 4) {
						F[w] = gx + fontSizePx * verts[0]; F[w + 1] = baselineY - fontSizePx * verts[1];
						F[w + 2] = verts[2]; F[w + 3] = verts[3]; F[w + 4] = verts[4]; F[w + 5] = verts[5];
						U[w + 6] = glyphLoc; U[w + 7] = bandMaxFlags;
						F[w + 8] = invS; F[w + 9] = 0; F[w + 10] = 0; F[w + 11] = invNegS;
						F[w + 12] = bScaleX; F[w + 13] = bScaleY; F[w + 14] = bOffX; F[w + 15] = bOffY;
						U[w + 16] = colU32;

						w += SLUG_VERTEX_WORDS;
						F[w] = gx + fontSizePx * verts[6]; F[w + 1] = baselineY - fontSizePx * verts[7];
						F[w + 2] = verts[8]; F[w + 3] = verts[9]; F[w + 4] = verts[10]; F[w + 5] = verts[11];
						U[w + 6] = glyphLoc; U[w + 7] = bandMaxFlags;
						F[w + 8] = invS; F[w + 9] = 0; F[w + 10] = 0; F[w + 11] = invNegS;
						F[w + 12] = bScaleX; F[w + 13] = bScaleY; F[w + 14] = bOffX; F[w + 15] = bOffY;
						U[w + 16] = colU32;

						w += SLUG_VERTEX_WORDS;
						F[w] = gx + fontSizePx * verts[12]; F[w + 1] = baselineY - fontSizePx * verts[13];
						F[w + 2] = verts[14]; F[w + 3] = verts[15]; F[w + 4] = verts[16]; F[w + 5] = verts[17];
						U[w + 6] = glyphLoc; U[w + 7] = bandMaxFlags;
						F[w + 8] = invS; F[w + 9] = 0; F[w + 10] = 0; F[w + 11] = invNegS;
						F[w + 12] = bScaleX; F[w + 13] = bScaleY; F[w + 14] = bOffX; F[w + 15] = bOffY;
						U[w + 16] = colU32;

						w += SLUG_VERTEX_WORDS;
						F[w] = gx + fontSizePx * verts[18]; F[w + 1] = baselineY - fontSizePx * verts[19];
						F[w + 2] = verts[20]; F[w + 3] = verts[21]; F[w + 4] = verts[22]; F[w + 5] = verts[23];
						U[w + 6] = glyphLoc; U[w + 7] = bandMaxFlags;
						F[w + 8] = invS; F[w + 9] = 0; F[w + 10] = 0; F[w + 11] = invNegS;
						F[w + 12] = bScaleX; F[w + 13] = bScaleY; F[w + 14] = bOffX; F[w + 15] = bOffY;
						U[w + 16] = colU32;

						I[curI] = curV + tri[0]; I[curI + 1] = curV + tri[1]; I[curI + 2] = curV + tri[2];
						I[curI + 3] = curV + tri[3]; I[curI + 4] = curV + tri[4]; I[curI + 5] = curV + tri[5];
						curV += 4;
						curI += 6;
					} else if (nVerts === 3) {
						F[w] = gx + fontSizePx * verts[0]; F[w + 1] = baselineY - fontSizePx * verts[1];
						F[w + 2] = verts[2]; F[w + 3] = verts[3]; F[w + 4] = verts[4]; F[w + 5] = verts[5];
						U[w + 6] = glyphLoc; U[w + 7] = bandMaxFlags;
						F[w + 8] = invS; F[w + 9] = 0; F[w + 10] = 0; F[w + 11] = invNegS;
						F[w + 12] = bScaleX; F[w + 13] = bScaleY; F[w + 14] = bOffX; F[w + 15] = bOffY;
						U[w + 16] = colU32;

						w += SLUG_VERTEX_WORDS;
						F[w] = gx + fontSizePx * verts[6]; F[w + 1] = baselineY - fontSizePx * verts[7];
						F[w + 2] = verts[8]; F[w + 3] = verts[9]; F[w + 4] = verts[10]; F[w + 5] = verts[11];
						U[w + 6] = glyphLoc; U[w + 7] = bandMaxFlags;
						F[w + 8] = invS; F[w + 9] = 0; F[w + 10] = 0; F[w + 11] = invNegS;
						F[w + 12] = bScaleX; F[w + 13] = bScaleY; F[w + 14] = bOffX; F[w + 15] = bOffY;
						U[w + 16] = colU32;

						w += SLUG_VERTEX_WORDS;
						F[w] = gx + fontSizePx * verts[12]; F[w + 1] = baselineY - fontSizePx * verts[13];
						F[w + 2] = verts[14]; F[w + 3] = verts[15]; F[w + 4] = verts[16]; F[w + 5] = verts[17];
						U[w + 6] = glyphLoc; U[w + 7] = bandMaxFlags;
						F[w + 8] = invS; F[w + 9] = 0; F[w + 10] = 0; F[w + 11] = invNegS;
						F[w + 12] = bScaleX; F[w + 13] = bScaleY; F[w + 14] = bOffX; F[w + 15] = bOffY;
						U[w + 16] = colU32;

						I[curI] = curV + tri[0]; I[curI + 1] = curV + tri[1]; I[curI + 2] = curV + tri[2];
						curV += 3;
						curI += 3;
					} else {
						for (let v = 0, o = 0; v < nVerts; v++, o += 6, w += SLUG_VERTEX_WORDS) {
							F[w] = gx + fontSizePx * verts[o]; F[w + 1] = baselineY - fontSizePx * verts[o + 1];
							F[w + 2] = verts[o + 2]; F[w + 3] = verts[o + 3]; F[w + 4] = verts[o + 4]; F[w + 5] = verts[o + 5];
							U[w + 6] = glyphLoc; U[w + 7] = bandMaxFlags;
							F[w + 8] = invS; F[w + 9] = 0; F[w + 10] = 0; F[w + 11] = invNegS;
							F[w + 12] = bScaleX; F[w + 13] = bScaleY; F[w + 14] = bOffX; F[w + 15] = bOffY;
							U[w + 16] = colU32;
						}
						const iLen = tri.length;
						for (let k = 0; k < iLen; k++) I[curI + k] = curV + tri[k];
						curV += nVerts;
						curI += iLen;
					}
					if (ox0 < bx0) bx0 = ox0;
					if (ox1 > bx1) bx1 = ox1;
					if (oy0 < by0) by0 = oy0;
					if (oy1 > by1) by1 = oy1;
				}
				prims++;
			}

			if (allCut) this.#noteCut(allCut, cx0, cy0, cx1, cy1);
			if (curV > startV) {
				this.#appendSlug(face.font, runFlags, null, curV - startV, curI - startI, bx0, by0, bx1, by1);
				if (bx0 < this.#bx0) this.#bx0 = bx0;
				if (by0 < this.#by0) this.#by0 = by0;
				if (bx1 > this.#bx1) this.#bx1 = bx1;
				if (by1 > this.#by1) this.#by1 = by1;
				this.#primCount += prims;
			}
			return;
		}

		// General multi-face / COLR / mixed-flag fallback path (zero per-glyph closures).
		const faces = shape.faces;
		const alphaScale = (c >>> 24) / 255;
		for (let i = first; i < last; i++) {
			const gid = gids[i];
			if (gid < 0) continue;
			const gFace = faces[i];
			const gx = px + pensEm[i] * fontSizePx;
			const faceBaseFlags = gFace === face
				? primaryFlags
				: (superFlag | ((baseLinearWeight || (this.slugWeight === 'auto' && font.bold && (gFace.font.metrics.weightClass ?? 400) < 600)) ? ShaderFlags.Weight : 0));
			const layers = gFace.hasColorLayers ? gFace.colorLayers(gid) : null;
			if (layers) {
				for (let l = 0; l < layers.length; l++) {
					const layer = layers[l], lc = layer.color;
					const info = gFace.glyphInfo(layer.glyphIndex);
					if (!info) continue;
					const lr = Math.round(lc.r * 255), lg = Math.round(lc.g * 255), lb = Math.round(lc.b * 255), la = Math.round(lc.a * alphaScale * 255);
					const lRgba = ((la << 24) | (lb << 16) | (lg << 8) | lr) >>> 0;
					this.#emitOneGlyph(gFace, info, gx, baselineY, fontSizePx, invS, invNegS, lRgba, cx0, cy0, cx1, cy1, (faceBaseFlags | info.meshShaderFlags) & 0xff);
				}
			} else {
				const info = gFace.glyphInfo(gid);
				if (!info) continue;
				this.#emitOneGlyph(gFace, info, gx, baselineY, fontSizePx, invS, invNegS, colU32, cx0, cy0, cx1, cy1, (faceBaseFlags | info.meshShaderFlags) & 0xff);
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
		const linear = this.#useLinear(this.output?.format ?? this.format);
		return target.linear === linear
			&& target.slugWeight === this.#slugWeight
			&& target.slugSupersample === this.#slugSupersample
			&& control._paintStamp <= target.stamp
			&& State.forced <= target.stamp
			&& target.width === Math.max(1, Math.ceil(control.width * f))
			&& target.height === Math.max(1, Math.ceil(control.height * f));
	}

	beginCache(control) {
		const f = this.scale * this.pixelRatio;
		const w = Math.max(1, Math.ceil(control.width * f)), h = Math.max(1, Math.ceil(control.height * f));
		const linear = this.#useLinear(this.output?.format ?? this.format);
		let target = this.#caches.get(control);
		if (!target || target.width !== w || target.height !== h || target.linear !== linear) {
			target?.destroy();
			target = new CacheTarget(this, w, h, linear, this.#slugWeight, this.#slugSupersample);
			this.#caches.set(control, target);
		} else {
			target.slugWeight = this.#slugWeight;
			target.slugSupersample = this.#slugSupersample;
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
		// Blit at the cache texture's exact device-pixel size so fractional scales never resample it.
		const f = this.scale * this.pixelRatio;
		const x0 = Math.round(this.offsetX * f), y0 = Math.round(this.offsetY * f);
		const white = Colors.White.rgba;
		this.#emitQuad(target.bindGroup, MAIN, x0, y0, x0 + target.width, y0 + target.height,
			0, 0, 1, 1, white, white, white, white, 0, 0, 1, 1, 0, 0, 0, target.linear ? KIND_LINEAR_TEX : KIND_TEX);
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
		this.#fontGpu.clear();
		this.#backdrop?.destroy();
		this.#backdrop = null;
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
