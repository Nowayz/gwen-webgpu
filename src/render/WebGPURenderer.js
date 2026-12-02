import { Colors, Point } from '../core/types.js';
import { State } from '../core/State.js';
import { Renderer, Texture } from './Renderer.js';
import { caretOffsets } from './Bidi.js';

/**
 * WebGPU renderer.
 *
 * Design:
 *  - Everything is an axis-aligned quad, drawn as one instance of a 4-vertex
 *    triangle strip. An instance (96 bytes) carries a rectangle, a uv
 *    rectangle, four corner colours and shape parameters. The fragment shader
 *    either samples the atlas, or evaluates a signed distance field for
 *    anti-aliased rounded boxes, outlines, soft shadows and line segments.
 *  - A single shared atlas holds the white texel used for flat fills, every
 *    glyph, the skin sheet and small images, so a typical frame is ONE draw
 *    call. Large images, cached controls and application textures shown
 *    through drawTextureView() split the batch.
 *  - Clipping is done on the CPU against the current clip rectangle (trivial
 *    for axis-aligned quads), so clip changes never break a batch, and fully
 *    clipped quads cost nothing. Clipped shapes stay exact because their
 *    shape coordinates travel in the uv channel, which clipping remaps.
 *  - Quads are snapped to device pixels edge by edge, so adjacent rectangles
 *    tile without seams at any pixel ratio.
 *  - Replay: each control's instances are recorded. When a control and its
 *    subtree have not changed since the previous frame and are drawn at the
 *    same place under the same clip, their instances are copied from the
 *    previous frame instead of being generated again.
 *  - Text is drawn from per-glyph atlas entries at three subpixel offsets,
 *    with pair kerning; strings that need shaping (Arabic, Indic, combining
 *    marks, …) are rasterised as whole runs instead.
 *  - Controls flagged cacheToTexture render into offscreen targets that are
 *    re-used until the control is redrawn.
 *  - A lost device is replaced and every resource rebuilt (see onDeviceLost).
 */

const W = 24; // 32-bit words per instance
const INSTANCE_BYTES = W * 4;
const KIND_TEX = 0, KIND_BOX = 1, KIND_SEG = 2;
const ATLAS_SIZE = 2048;
const ATLAS_MAX_ITEM = 1024;
/** Atlas pages beyond what the images need before stale glyphs are dropped. */
const ATLAS_SPARE_PAGES = 2;
const MAX_RUNS_PER_FONT = 512;
const SUBPIXEL_BINS = 3;
// Shaped strings kept per font, in two generations: when the young one is full it becomes the
// old one and the old one is dropped, so what is still being drawn survives and the rest goes.
const SHAPE_CACHE_ENTRIES = 4096;
const SHAPE_CACHE_CHARS = 600000;
// Strips of the atlas being filled with new glyphs before they are uploaded together.
const STAGES = 3;
const CACHE_FORMAT = 'rgba8unorm';
const MAIN = 'main';

const VIEW_STRUCT = /* wgsl */ `struct View { size : vec2f, linearOut : f32, pad : f32 }
@group(0) @binding(0) var<uniform> view : View;
fn toLinear(c : vec3f) -> vec3f { return select(pow((c + 0.055) / 1.055, vec3f(2.4)), c / 12.92, c <= vec3f(0.04045)); }
fn toSrgb(c : vec3f) -> vec3f { return select(1.055 * pow(c, vec3f(1.0 / 2.4)) - 0.055, c * 12.92, c <= vec3f(0.0031308)); }
fn finish(c : vec4f) -> vec4f {
	if (view.linearOut < 0.5 || c.a <= 0.0) { return c; }
	return vec4f(toLinear(c.rgb / c.a) * c.a, c.a);
}`;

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
	@location(9) @interpolate(flat) border : vec4f,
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
	out.border = unpack4x8unorm(misc.y);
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
	if (in.kind == 1u) {
		let d = roundBox(in.uv - in.a.xy, in.a.zw, in.b.x);
		var coverage = clamp(0.5 - d, 0.0, 1.0);
		if (in.b.z > 0.0) { coverage = 1.0 - smoothstep(-in.b.z, in.b.z, d); }
		let fill = vec4f(c.rgb * c.a, c.a);
		var col = fill;
		if (in.b.y > 0.0) {
			let edge = vec4f(in.border.rgb * in.border.a, in.border.a);
			col = mix(edge, fill, clamp(0.5 - (d + in.b.y), 0.0, 1.0));
		}
		return finish(col * coverage);
	}
	let pa = in.uv - in.a.xy;
	let ba = in.a.zw - in.a.xy;
	let h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0);
	let d = length(pa - ba * h) - in.b.x;
	return finish(vec4f(c.rgb * c.a, c.a) * clamp(0.5 - d, 0.0, 1.0));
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

/** Shelf packer over one atlas texture. */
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
		// Open a new shelf rather than waste a much taller one.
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

/** Where a drawable image lives: a bind group plus its uv rectangle. */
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

class FontData {
	constructor(css, ascent, descent) {
		this.css = css;
		this.ascent = ascent;
		this.height = ascent + descent;
		/** @type {Map<number, object>} code point → glyph (its bitmaps at other subpixel offsets hang off it) */
		this.glyphs = new Map();
		/** The same for ASCII, which is most text, without the hashing. */
		this.ascii = new Array(128).fill(null);
		/** @type {Map<number, number>} pair → kerning adjustment in device pixels */
		this.kerning = new Map();
		/** Kerning of ASCII pairs; NaN where not measured yet. */
		this.asciiKerning = new Float32Array(128 * 128).fill(NaN);
		/** Widest glyph box so far: how far from its pen position a glyph can reach. */
		this.reach = 0;
		/** @type {Map<string, object>} strings laid out glyph by glyph (see #shape) */
		this.shapes = new Map();
		this.oldShapes = new Map();
		this.shapeChars = 0;
		/** @type {Map<string, object>} whole shaped strings, for scripts that cannot be drawn glyph by glyph */
		this.runs = new Map();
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

/** Instance storage for one frame. */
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

const mulAlpha = (c, o) => ((c & 0x00ffffff) | (Math.round((c >>> 24) * o) << 24)) >>> 0;

export class WebGPURenderer extends Renderer {
	/**
	 * Requests a device and configures `element` for it.
	 * @param {HTMLCanvasElement|OffscreenCanvas} element
	 * @param {{ device?: GPUDevice, alphaMode?: GPUCanvasAlphaMode, powerPreference?: GPUPowerPreference,
	 *           colorSpace?: 'auto'|'srgb'|'linear' }} [options]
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
		const renderer = new WebGPURenderer(device, { context, format, colorSpace: options.colorSpace });
		renderer.#contextConfig = { format, alphaMode };
		// Only a device the renderer asked for is replaced automatically when lost.
		if (owns) renderer.#deviceOptions = { powerPreference: options.powerPreference };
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
	 * @param {{ context?: GPUCanvasContext, format?: GPUTextureFormat, colorSpace?: 'auto'|'srgb'|'linear' }} [options]
	 */
	constructor(device, { context = null, format = 'bgra8unorm', colorSpace = 'auto' } = {}) {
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
		this.stats = { quads: 0, drawCalls: 0, passes: 0, replayed: 0, gpuMs: NaN };
		/**
		 * A GpuTimer measuring the GUI's passes (as 'gui') when the renderer
		 * submits its own work. Assign `new GpuTimer(renderer.device)`.
		 * @type {import('./GpuTimer.js').GpuTimer|null}
		 */
		this.gpuTimer = null;
		/**
		 * Called with the GPUDeviceLostInfo when the device is lost. A device the
		 * renderer created itself is replaced automatically; for a shared device
		 * (e.g. three.js's) obtain a new one and pass it to setDevice().
		 */
		this.onDeviceLost = null;
		/** Called after the renderer switched to a new device. */
		this.onDeviceRestored = null;

		this.#cur = new InstanceBuffer(1024);
		this.#prev = new InstanceBuffer(1024);
		this.#init();
	}

	#contextConfig = null;
	#deviceOptions = null;
	#lost = false;
	#destroyed = false;

	#init() {
		this.#lost = false;
		this.#initPipelineState();
		this.#initAtlas();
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
	 * Moves every resource to `device`: pipelines, the atlas (images are copied
	 * back from their decoded sources, glyphs are re-rasterised on demand) and
	 * the canvas configuration. Cached controls are re-rendered.
	 */
	setDevice(device) {
		this.device = device;
		for (const target of this.#caches.values()) target.destroy?.();
		this.#caches.clear();
		this.#viewers = new WeakMap();
		this.#pipelines.clear();
		this.#gpuBuffer = null;
		this.#fonts.clear();
		this.#fontGeneration++;
		this.#generation++;
		this.#init();
		for (const texture of this.#ownTextures) {
			if (texture.source) Object.assign(texture.data, this.#ownRegion(texture.source, texture.width, texture.height));
		}
		for (const texture of this.#atlasTextures) {
			Object.assign(texture.data, this.#atlasRegion(texture.source, texture.width, texture.height));
		}
		this.#pageLimit = this.#pages.length + ATLAS_SPARE_PAGES;
		this.#resetPending = false;
		if (this.context && this.#contextConfig) this.context.configure({ device, ...this.#contextConfig });
		this.onDeviceRestored?.(device);
	}

	// ------------------------------------------------------------------------------------------
	// pipelines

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

	/** Shader module and bind group layout for one kind of viewed texture, created on first use. */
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
	// atlas

	#pages = [];
	#white;
	/** Textures living in the atlas; their bitmaps are kept so the atlas can be rebuilt. */
	#atlasTextures = new Set();
	/** Textures with their own GPU texture; sources kept for device recovery. */
	#ownTextures = new Set();
	#resetPending = false;
	/** Pages the atlas may grow to before it is rebuilt without its stale glyphs. */
	#pageLimit = 1 + ATLAS_SPARE_PAGES;
	/** Changes whenever atlas coordinates change, which invalidates recorded instances. */
	#generation = 0;

	/**
	 * Starts the atlas afresh: glyphs are simply dropped (they are re-rasterised
	 * on demand) and images are copied back in. This keeps memory bounded when
	 * glyphs accumulate, e.g. after many scale changes.
	 */
	#resetAtlas() {
		this.#resetPending = false;
		this.#stages.length = 0;
		for (const page of this.#pages) page.texture.destroy();
		this.#fonts.clear();
		this.#fontGeneration++;
		this.#generation++;
		this.#initAtlas();
		for (const texture of this.#atlasTextures) {
			Object.assign(texture.data, this.#atlasRegion(texture.source, texture.width, texture.height));
		}
		// Images stay through a reset, so only pages beyond theirs can be won back. Counting
		// from here keeps an atlas full of images (a browser of thumbnails, say) from being
		// rebuilt every frame for nothing.
		this.#pageLimit = this.#pages.length + ATLAS_SPARE_PAGES;
		this.#resetPending = false;
	}

	#initAtlas() {
		this.#pages = [new AtlasPage(this)];
		const page = this.#pages[0];
		const spot = page.alloc(4, 4);
		this.device.queue.writeTexture({ texture: page.texture, origin: [spot.x, spot.y] }, new Uint8Array(64).fill(255), { bytesPerRow: 16 }, [4, 4]);
		const u = (spot.x + 2) / page.size, v = (spot.y + 2) / page.size;
		this.#white = new Region(page.bindGroup, u, v, u, v, 1 / page.size, 1 / page.size);
	}

	/** Copies `source` (anything copyExternalImageToTexture accepts) into the atlas. */
	/** Room for w×h in the atlas: the page and where on it. */
	#allocSpot(w, h) {
		let page, spot;
		for (page of this.#pages) if ((spot = page.alloc(w, h))) break;
		if (!spot) {
			page = new AtlasPage(this);
			this.#pages.push(page);
			spot = page.alloc(w, h);
			// Too many pages means stale glyphs are piling up; rebuild before the next frame.
			if (this.#pages.length > this.#pageLimit) this.#resetPending = true;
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

	// New glyphs are not uploaded one by one. The atlas fills in shelves, so the glyphs that
	// first appear together land side by side: they are drawn into a canvas that stands for
	// the shelf, and the part of it that changed goes to the GPU in one copy before the frame
	// is drawn. A screen of unseen text costs a handful of uploads instead of hundreds.
	#stages = [];
	#stageClock = 0;

	/** The canvas standing for the shelf that `spot` is on, flushing another shelf's if need be. */
	#stageFor(page, spot) {
		const stages = this.#stages;
		let stage = stages.find(s => s.page === page && s.y === spot.shelfY);
		if (!stage) {
			if (stages.length < STAGES) {
				const canvas = new OffscreenCanvas(ATLAS_SIZE, spot.shelfH);
				stages.push((stage = { canvas, ctx: canvas.getContext('2d'), page: null, y: 0, x0: Infinity, x1: -Infinity, font: '', used: 0 }));
			} else {
				stage = stages.reduce((a, b) => (a.used <= b.used ? a : b));
				this.#flushStage(stage);
			}
			if (stage.canvas.height !== spot.shelfH) stage.canvas.height = spot.shelfH;   // also clears it and resets the context
			else stage.ctx.clearRect(0, 0, ATLAS_SIZE, spot.shelfH);
			stage.page = page;
			stage.y = spot.shelfY;
			stage.font = '';
			stage.ctx.fillStyle = '#fff';
			stage.ctx.textBaseline = 'alphabetic';
		}
		stage.used = ++this.#stageClock;
		return stage;
	}

	#flushStage(stage) {
		if (stage.x1 > stage.x0 && stage.page) {
			this.device.queue.copyExternalImageToTexture(
				{ source: stage.canvas, origin: [stage.x0, 0] },
				{ texture: stage.page.texture, origin: [stage.x0, stage.y], premultipliedAlpha: true },
				[stage.x1 - stage.x0, stage.canvas.height],
			);
		}
		stage.x0 = Infinity;
		stage.x1 = -Infinity;
	}

	#flushStages() {
		for (const stage of this.#stages) if (stage.x1 > stage.x0) this.#flushStage(stage);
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
	// instance stream

	#cur;
	#prev;
	#count = 0;
	#gpuBuffer = null;
	#batches = [];
	#batch = null;
	#frame = 0;

	#reserve(n) {
		const need = this.#count + n;
		if (need > this.#cur.capacity) this.#cur.resize(Math.max(need, this.#cur.capacity * 2), this.#count);
	}

	#append(bindGroup, variant, count) {
		const batch = this.#batch;
		if (batch && batch.bindGroup === bindGroup && batch.variant === variant) {
			batch.count += count;
		} else {
			this.#batches.push((this.#batch = { bindGroup, variant, first: this.#count, count }));
		}
		this.#count += count;
	}

	/**
	 * Appends one quad given in device pixels, clipped against the clip rectangle.
	 * `a`/`b` are the shape parameters described in SHADER; for textured quads
	 * `a` is the uv clamp rectangle.
	 */
	#emit(bindGroup, variant, x0, y0, x1, y1, u0, v0, u1, v1, c00, c10, c01, c11,
		a0 = 0, a1 = 0, a2 = 1, a3 = 1, b0 = 0, b1 = 0, b2 = 0, kind = KIND_TEX, border = 0) {
		const f = this.scale * this.pixelRatio;
		const cx0 = Math.round(this.clipX * f), cy0 = Math.round(this.clipY * f);
		const cx1 = Math.round((this.clipX + this.clipW) * f), cy1 = Math.round((this.clipY + this.clipH) * f);
		if (x1 <= x0 || y1 <= y0) return;
		if (x0 < cx0 || y0 < cy0 || x1 > cx1 || y1 > cy1) {
			// Cut by the clip rectangle, or outside it altogether: whoever is recording learns which side.
			this.#noteCut((x0 < cx0 ? 1 : 0) | (y0 < cy0 ? 2 : 0) | (x1 > cx1 ? 4 : 0) | (y1 > cy1 ? 8 : 0), cx0, cy0, cx1, cy1);
			if (x1 <= cx0 || y1 <= cy0 || x0 >= cx1 || y0 >= cy1) return;
		}

		const o = this.opacity;
		if (o < 1) {
			c00 = mulAlpha(c00, o); c10 = mulAlpha(c10, o); c01 = mulAlpha(c01, o); c11 = mulAlpha(c11, o);
			border = mulAlpha(border, o);
		}

		if (x0 < cx0 || y0 < cy0 || x1 > cx1 || y1 > cy1) {
			// Partially clipped: shrink the quad and remap uv (and colours, if it is a gradient).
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

		this.#reserve(1);
		const i = this.#count * W, F = this.#cur.f32, U = this.#cur.u32;
		F[i] = x0; F[i + 1] = y0; F[i + 2] = x1; F[i + 3] = y1;
		F[i + 4] = u0; F[i + 5] = v0; F[i + 6] = u1; F[i + 7] = v1;
		U[i + 8] = c00; U[i + 9] = c10; U[i + 10] = c01; U[i + 11] = c11;
		F[i + 12] = a0; F[i + 13] = a1; F[i + 14] = a2; F[i + 15] = a3;
		F[i + 16] = b0; F[i + 17] = b1; F[i + 18] = b2; F[i + 19] = 0;
		U[i + 20] = kind; U[i + 21] = border; U[i + 22] = 0; U[i + 23] = 0;
		this.#append(bindGroup, variant, 1);
	}

	/** Snaps a logical rectangle (relative to the render offset) to device pixels. */
	#snap(x, y, w, h) {
		const f = this.scale * this.pixelRatio;
		let x0 = Math.round((x + this.offsetX) * f), y0 = Math.round((y + this.offsetY) * f);
		let x1 = Math.round((x + w + this.offsetX) * f), y1 = Math.round((y + h + this.offsetY) * f);
		// Keep hairlines alive when the scale would round them away.
		if (x1 === x0 && w > 0) x1 = x0 + 1;
		if (y1 === y0 && h > 0) y1 = y0 + 1;
		return [x0, y0, x1, y1];
	}

	/** A textured (or flat, via the white texel) quad in logical coordinates. */
	#quad(region, x, y, w, h, u0, v0, u1, v1, c00, c10, c01, c11, clamp = null) {
		const [x0, y0, x1, y1] = this.#snap(x, y, w, h);
		if (clamp) this.#emit(region.bindGroup, MAIN, x0, y0, x1, y1, u0, v0, u1, v1, c00, c10, c01, c11, clamp[0], clamp[1], clamp[2], clamp[3]);
		else this.#emit(region.bindGroup, MAIN, x0, y0, x1, y1, u0, v0, u1, v1, c00, c10, c01, c11);
	}

	// ------------------------------------------------------------------------------------------
	// replay of unchanged subtrees

	#recStack = [];
	#replayed = 0;
	// Bounds, in device pixels, of what the record being made has drawn so far.
	#bx0 = Infinity;
	#by0 = Infinity;
	#bx1 = -Infinity;
	#by1 = -Infinity;
	#boundsStack = [];

	/** @internal Starts recording the instances `control` emits. */
	beginRecord(control) {
		if (!this.replayEnabled || this.#targetStack.length) return null;
		let rec = control._replay;
		if (!rec || rec.renderer !== this) rec = control._replay = { renderer: this, children: [] };
		rec.stamp = State.paintStamp;
		rec.start = this.#count;
		rec.batchIndex = this.#batches.length - 1;
		rec.valid = true;
		rec.children.length = 0;
		rec.cut = 0;
		this.#context(rec);
		this.#recStack.push(rec);
		this.#boundsStack.push(this.#bx0, this.#by0, this.#bx1, this.#by1);
		this.#bx0 = this.#by0 = Infinity;
		this.#bx1 = this.#by1 = -Infinity;
		return rec;
	}

	/** @internal Finishes the record started by beginRecord(). */
	endRecord(_control, rec) {
		this.#recStack.pop();
		rec.end = this.#count;
		rec.frame = this.#frame;
		rec.bx0 = this.#bx0; rec.by0 = this.#by0; rec.bx1 = this.#bx1; rec.by1 = this.#by1;
		// What it drew is part of what its parent drew.
		const saved = this.#boundsStack;
		this.#by1 = Math.max(saved.pop(), rec.by1);
		this.#bx1 = Math.max(saved.pop(), rec.bx1);
		this.#by0 = Math.min(saved.pop(), rec.by0);
		this.#bx0 = Math.min(saved.pop(), rec.bx0);
		// The batch runs the record's instances belong to, in order.
		const segments = (rec.segments ??= []);
		segments.length = 0;
		const batches = this.#batches;
		for (let i = Math.max(0, rec.batchIndex); i < batches.length; i++) {
			const b = batches[i];
			const from = Math.max(b.first, rec.start), to = Math.min(b.first + b.count, rec.end);
			if (to > from) segments.push(b.bindGroup, b.variant, to - from);
		}
		this.#recStack.at(-1)?.children.push(rec);
	}

	#context(rec) {
		const f = this.scale * this.pixelRatio;
		rec.ox = this.offsetX; rec.oy = this.offsetY;
		rec.cx = this.clipX; rec.cy = this.clipY; rec.cw = this.clipW; rec.ch = this.clipH;
		// The same rectangle as #emit clips to.
		rec.dx0 = Math.round(this.clipX * f); rec.dy0 = Math.round(this.clipY * f);
		rec.dx1 = Math.round((this.clipX + this.clipW) * f); rec.dy1 = Math.round((this.clipY + this.clipH) * f);
		rec.opacity = this.opacity;
		rec.f = f;
		rec.gen = this.#generation;
	}

	/**
	 * Something was cut off, or left out, at the given sides (1 left, 2 top, 4 right, 8 bottom)
	 * of the clip rectangle [cx0, cy0, cx1, cy1]. Every record being made whose own clip
	 * rectangle has that edge is marked: its content depends on where it lies relative to
	 * that edge, so it cannot simply be moved along that axis. A record further out with a
	 * wider clip is not affected: the edge that did the cutting moves with its content.
	 */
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
	 * @internal Copies the instances of an unchanged subtree from the previous frame.
	 *
	 * Unchanged and in the same place under the same clip, the copy is exact. A subtree that
	 * has only moved (scrolling) is copied too, with its quads shifted, when that gives what
	 * drawing it again would: the move is a whole number of device pixels, and along each
	 * axis either nothing was cut by the clip before and nothing would be now, or the
	 * subtree did not move along that axis and the clip's edges on it are where they were.
	 */
	replay(control) {
		const rec = control._replay;
		if (!rec || rec.renderer !== this || !rec.valid || rec.frame !== this.#frame - 1 || this.#targetStack.length) return false;
		if (control._paintStamp > rec.stamp || State.forced > rec.stamp || rec.gen !== this.#generation) return false;
		const f = this.scale * this.pixelRatio;
		if (rec.opacity !== this.opacity || rec.f !== f) return false;
		const dx = this.offsetX - rec.ox, dy = this.offsetY - rec.oy;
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
		const n = rec.end - rec.start, start = this.#count;
		if (n > 0) {
			this.#reserve(n);
			const F = this.#cur.f32;
			F.set(this.#prev.f32.subarray(rec.start * W, rec.end * W), start * W);
			if (sx !== 0 || sy !== 0) {
				for (let i = start * W, end = (start + n) * W; i < end; i += W) {
					F[i] += sx; F[i + 1] += sy; F[i + 2] += sx; F[i + 3] += sy;
				}
			}
			const s = rec.segments;
			for (let i = 0; i < s.length; i += 3) this.#append(s[i], s[i + 1], s[i + 2]);
		}
		if (moved) this.#shift(rec, dx, dy, sx, sy, true);
		this.#relocate(rec, start - rec.start);
		// As if it had been drawn here: its bounds and cuts count for the records around it.
		if (rec.bx0 < this.#bx0) this.#bx0 = rec.bx0;
		if (rec.by0 < this.#by0) this.#by0 = rec.by0;
		if (rec.bx1 > this.#bx1) this.#bx1 = rec.bx1;
		if (rec.by1 > this.#by1) this.#by1 = rec.by1;
		if (rec.cut) this.#noteCut(rec.cut, rec.dx0, rec.dy0, rec.dx1, rec.dy1);
		this.#replayed += n;
		this.#recStack.at(-1)?.children.push(rec);
		return true;
	}

	#relocate(rec, delta) {
		rec.start += delta;
		rec.end += delta;
		rec.frame = this.#frame;
		for (const child of rec.children) this.#relocate(child, delta);
	}

	/**
	 * Moves what a record remembers of where it was drawn. The record itself takes the
	 * renderer's present state; those inside it move rigidly with it (along an axis on which
	 * a record was cut, the move is zero).
	 */
	#shift(rec, dx, dy, sx, sy, top) {
		if (top) {
			this.#context(rec);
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
		if (this.#resetPending) this.#resetAtlas();
		const swap = this.#prev;
		this.#prev = this.#cur;
		this.#cur = swap;
		this.#frame++;
		this.#count = 0;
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
		this.#setView(this.#mainView, width, height, this.#useLinear(format));

		const bytes = this.#count * INSTANCE_BYTES;
		if (bytes > 0) {
			if (!this.#gpuBuffer || this.#gpuBuffer.size < bytes) {
				this.#gpuBuffer?.destroy();
				this.#gpuBuffer = device.createBuffer({
					label: 'gwen-instances',
					size: this.#cur.capacity * INSTANCE_BYTES,
					usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
				});
			}
			device.queue.writeBuffer(this.#gpuBuffer, 0, this.#cur.f32.buffer, 0, bytes);
		}

		this.#flushStages();
		const encoder = out.encoder ?? device.createCommandEncoder({ label: 'gwen' });
		const timer = !out.encoder && this.gpuTimer?.device === device ? this.gpuTimer : null;
		let drawCalls = 0;
		const run = (targetView, clearValue, targetFormat, viewBinding, batches) => {
			const pass = encoder.beginRenderPass({
				colorAttachments: [{ view: targetView, clearValue: clearValue ?? undefined, loadOp: clearValue ? 'clear' : 'load', storeOp: 'store' }],
				timestampWrites: timer?.timestampWrites('gui'),
			});
			if (batches.length) {
				pass.setBindGroup(0, viewBinding.bindGroup);
				pass.setVertexBuffer(0, this.#gpuBuffer);
				let variant = null;
				for (const b of batches) {
					if (b.variant !== variant) {
						variant = b.variant;
						pass.setPipeline(this.#pipeline(variant, targetFormat));
					}
					pass.setBindGroup(1, b.bindGroup);
					pass.draw(4, b.count, 0, b.first);
				}
				drawCalls += batches.length;
			}
			pass.end();
		};

		// Offscreen caches first (innermost first), then the frame itself.
		for (const target of this.#frameTargets) {
			run(target.view, { r: 0, g: 0, b: 0, a: 0 }, CACHE_FORMAT, target.viewBinding, target.batches);
			target.batches = [];
		}
		const clear = 'clearColor' in out ? out.clearColor : this.clearColor;
		run(view, clear, format, this.#mainView, this.#batches);
		if (!out.encoder) {
			timer?.resolve(encoder);
			device.queue.submit([encoder.finish()]);
			timer?.collect();
		}
		this.stats.gpuMs = this.gpuTimer ? this.gpuTimer.get('gui') : NaN;

		this.stats.quads = this.#count;
		this.stats.drawCalls = drawCalls;
		this.stats.passes = this.#frameTargets.length + 1;
		this.stats.replayed = this.#replayed;
		this.#frameTargets.length = 0;
	}

	drawFilledRect(x, y, w, h) {
		const c = this.color.rgba, r = this.#white;
		this.#quad(r, x, y, w, h, r.u0, r.v0, r.u1, r.v1, c, c, c, c);
	}

	drawGradientRect(x, y, w, h, c00, c10, c01, c11) {
		const r = this.#white;
		this.#quad(r, x, y, w, h, r.u0, r.v0, r.u1, r.v1, c00.rgba, c10.rgba, c01.rgba, c11.rgba);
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
			// Keep bilinear filtering from reaching past the sprite: stay half a texel inside it.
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
		const top = fill ? fill.rgba : 0, bottom = fillBottom ? fillBottom.rgba : top;
		const bw = border && borderWidth > 0 ? Math.max(1, Math.round(borderWidth * f)) : 0;
		this.#emit(this.#white.bindGroup, MAIN, x0, y0, x1, y1, 0, 0, dw, dh, top, top, bottom, bottom,
			dw / 2, dh / 2, dw / 2, dh / 2, r, bw, 0, KIND_BOX, bw ? border.rgba : 0);
	}

	drawShadow(x, y, w, h, radius, blur, color) {
		const f = this.scale * this.pixelRatio;
		const sx = (x + this.offsetX) * f, sy = (y + this.offsetY) * f, sw = w * f, sh = h * f;
		const soft = Math.max(0.5, blur * f);
		const x0 = Math.floor(sx - soft), y0 = Math.floor(sy - soft);
		const x1 = Math.ceil(sx + sw + soft), y1 = Math.ceil(sy + sh + soft);
		const c = color.rgba;
		const r = Math.max(0, Math.min(radius * f, sw / 2, sh / 2));
		this.#emit(this.#white.bindGroup, MAIN, x0, y0, x1, y1, 0, 0, x1 - x0, y1 - y0, c, c, c, c,
			sx + sw / 2 - x0, sy + sh / 2 - y0, sw / 2, sh / 2, r, 0, soft, KIND_BOX, 0);
	}

	drawLine(x0, y0, x1, y1, width, color) {
		const f = this.scale * this.pixelRatio;
		const ax = (x0 + this.offsetX) * f, ay = (y0 + this.offsetY) * f;
		const bx = (x1 + this.offsetX) * f, by = (y1 + this.offsetY) * f;
		const hw = Math.max(width * f, 1) / 2;
		const qx0 = Math.floor(Math.min(ax, bx) - hw - 1), qy0 = Math.floor(Math.min(ay, by) - hw - 1);
		const qx1 = Math.ceil(Math.max(ax, bx) + hw + 1), qy1 = Math.ceil(Math.max(ay, by) + hw + 1);
		const c = color.rgba;
		this.#emit(this.#white.bindGroup, MAIN, qx0, qy0, qx1, qy1, 0, 0, qx1 - qx0, qy1 - qy0, c, c, c, c,
			ax - qx0, ay - qy0, bx - qx0, by - qy0, hw, 0, 0, KIND_SEG, 0);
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
		this.#emit(entry.bindGroup, entry.variant, x0, y0, x1, y1, u1, v1, u2, v2, c, c, c, c);
	}

	/** Bind group showing one mip / layer of `texture` with `options`; cached per combination. */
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
	// textures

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
		if (texture.refs <= 0) return; // freed while loading
		// The decoded image is kept so that the texture can be rebuilt (atlas reset, device loss).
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
	// text

	#fonts = new Map();
	#fontGeneration = 0;
	#scratch = null;
	#scratchCtx = null;

	/** Forget every rasterised glyph, e.g. after a web font finished loading. */
	clearFontCache() {
		this.#fonts.clear();
		this.#fontGeneration++;
		this.#resetPending = true;
	}

	#fontData(font) {
		const f = this.scale * this.pixelRatio;
		const cached = font.data;
		if (cached && cached.owner === this && cached.generation === this.#fontGeneration && cached.f === f && cached.size === font.size && cached.bold === font.bold && cached.face === font.facename) {
			return cached.fd;
		}
		const key = `${font.key}@${f}`;
		let fd = this.#fonts.get(key);
		if (!fd) {
			const family = font.facename.includes(',') ? font.facename : `"${font.facename}", system-ui, sans-serif`;
			const css = `${font.bold ? 'bold ' : ''}${font.size * f}px ${family}`;
			const ctx = this.#context2d();
			ctx.font = css;
			const m = ctx.measureText('Mg');
			fd = new FontData(css, Math.ceil(m.fontBoundingBoxAscent ?? font.size * f * 0.8), Math.ceil(m.fontBoundingBoxDescent ?? font.size * f * 0.25));
			this.#fonts.set(key, fd);
		}
		font.data = { owner: this, generation: this.#fontGeneration, f, size: font.size, bold: font.bold, face: font.facename, fd };
		return fd;
	}

	#context2d() {
		if (!this.#scratchCtx) {
			this.#scratch = new OffscreenCanvas(128, 128);
			this.#scratchCtx = this.#scratch.getContext('2d');
		}
		return this.#scratchCtx;
	}

	/** Advance and bounds of a code point, with its bitmap for a whole-pixel position. */
	#glyph(fd, codePoint) {
		let g = codePoint < 128 ? fd.ascii[codePoint] : fd.glyphs.get(codePoint);
		if (g) return g;
		const ctx = this.#context2d();
		ctx.font = fd.css;
		if (codePoint === 10 || codePoint === 13) {
			g = { advance: 0, region: null, left: 0, w: 0, h: 0, cp: codePoint, bins: null };
		} else if (codePoint === 9) {
			g = { advance: ctx.measureText(' ').width * 4, region: null, left: 0, w: 0, h: 0, cp: codePoint, bins: null };
		} else {
			const ch = String.fromCodePoint(codePoint);
			const m = ctx.measureText(ch);
			const left = Math.ceil(Math.max(0, m.actualBoundingBoxLeft)) + 1;
			// One extra pixel on the right leaves room for the subpixel shift.
			const right = Math.ceil(Math.max(0, m.actualBoundingBoxRight)) + 2;
			const w = left + right, h = fd.height + 2;
			const blank = m.actualBoundingBoxRight + m.actualBoundingBoxLeft <= 0;
			g = { advance: m.width, region: blank ? null : this.#rasterise(fd, ch, left, w, h), left, w, h, cp: codePoint, bins: null };
			if (w > fd.reach) fd.reach = w;
		}
		if (codePoint < 128) fd.ascii[codePoint] = g; else fd.glyphs.set(codePoint, g);
		return g;
	}

	/** The glyph's bitmap drawn `bin`/3 of a pixel to the right, made when first needed. */
	#glyphBin(fd, g, bin) {
		const bins = (g.bins ??= [g, null, null]);
		return (bins[bin] ??= { region: this.#rasterise(fd, String.fromCodePoint(g.cp), g.left + bin / SUBPIXEL_BINS, g.w, g.h) });
	}

	/** Kerning between two code points, from how the browser lays out the pair. */
	#kern(fd, a, b) {
		const ascii = a < 128 && b < 128, key = ascii ? a * 128 + b : a * 0x110000 + b;
		let k = ascii ? fd.asciiKerning[key] : fd.kerning.get(key);
		if (k === k && k !== undefined) return k;
		const ctx = this.#context2d();
		ctx.font = fd.css;
		const pair = String.fromCodePoint(a) + String.fromCodePoint(b);
		k = ctx.measureText(pair).width - this.#glyph(fd, a).advance - this.#glyph(fd, b).advance;
		if (Math.abs(k) < 0.01) k = 0;
		if (ascii) fd.asciiKerning[key] = k; else fd.kerning.set(key, k);
		return k;
	}

	/** Draws `text` in white into the atlas, to be uploaded with whatever else is new this frame. */
	#rasterise(fd, text, left, w, h) {
		if (w > ATLAS_SIZE - 2) w = ATLAS_SIZE - 2;
		const [page, spot] = this.#allocSpot(w, h);
		const stage = this.#stageFor(page, spot), ctx = stage.ctx, y = spot.y - stage.y;
		if (stage.font !== fd.css) ctx.font = stage.font = fd.css;
		// Kept to its own box: its neighbours on the shelf are a pixel away.
		ctx.save();
		ctx.beginPath();
		ctx.rect(spot.x, y, w, h);
		ctx.clip();
		ctx.fillText(text, spot.x + left, y + 1 + fd.ascent);
		ctx.restore();
		if (spot.x < stage.x0) stage.x0 = spot.x;
		if (spot.x + w > stage.x1) stage.x1 = spot.x + w;
		const size = page.size;
		return new Region(page.bindGroup, spot.x / size, spot.y / size, (spot.x + w) / size, (spot.y + h) / size, 1 / size, 1 / size);
	}

	/** A whole string shaped by the browser's text engine, cached per font. */
	#run(fd, text) {
		let run = fd.runs.get(text);
		if (run) return run;
		const ctx = this.#context2d();
		ctx.font = fd.css;
		const m = ctx.measureText(text);
		const left = Math.ceil(Math.max(0, m.actualBoundingBoxLeft)) + 1;
		const w = left + Math.ceil(Math.max(m.width, m.actualBoundingBoxRight)) + 1, h = fd.height + 2;
		if (fd.runs.size >= MAX_RUNS_PER_FONT) this.#resetPending = true;
		run = { advance: m.width, left, w, h, region: this.#rasterise(fd, text, left, w, h) };
		fd.runs.set(text, run);
		return run;
	}

	/**
	 * `text` laid out in `fd`: its glyphs and the kerned pen position of each, in device
	 * pixels from the start. Laid out once and kept, since the same strings are measured and
	 * drawn frame after frame; and with the positions at hand, drawing can go straight to the
	 * glyphs inside the clip rectangle instead of walking the string to find them.
	 * Scripts that need shaping are not laid out glyph by glyph: for those `run` is set.
	 */
	#shape(fd, text, full = true) {
		let shape = fd.shapes.get(text);
		if (shape && (!full || shape.glyphs || shape.run)) return shape;
		shape = fd.oldShapes.get(text);
		if (!shape || (full && !shape.glyphs && !shape.run)) {
			shape = COMPLEX.test(text) ? { run: true, advance: this.#run(fd, text).advance }
				: full ? this.#layout(fd, text)
				// Measuring wants the width and nothing else: the positions are worked out if the text is ever drawn.
				: { run: false, count: 0, glyphs: null, pens: null, index: null, advance: this.#width(fd, text) };
		}
		if (fd.shapes.size >= SHAPE_CACHE_ENTRIES || fd.shapeChars > SHAPE_CACHE_CHARS) {
			fd.oldShapes = fd.shapes;
			fd.shapes = new Map();
			fd.shapeChars = 0;
		}
		fd.shapes.set(text, shape);
		fd.shapeChars += text.length;
		return shape;
	}

	#layout(fd, text) {
		const n = text.length, glyphs = new Array(n), pens = new Float32Array(n);
		const index = n < 65536 ? new Uint16Array(n) : new Uint32Array(n);
		let count = 0, pen = 0, prev = -1;
		for (let i = 0; i < n; i++) {
			const cp = text.codePointAt(i);
			const g = this.#glyph(fd, cp);
			if (prev >= 0) pen += this.#kern(fd, prev, cp);
			glyphs[count] = g;
			pens[count] = pen;
			index[count++] = i;
			pen += g.advance;
			prev = cp;
			if (cp > 0xffff) i++;
		}
		glyphs.length = count;
		return { run: false, count, glyphs, pens, index, advance: pen };
	}

	/** The kerned width of `text`, in device pixels. */
	#width(fd, text) {
		let pen = 0, prev = -1;
		for (let i = 0, n = text.length; i < n; i++) {
			const cp = text.codePointAt(i);
			if (prev >= 0) pen += this.#kern(fd, prev, cp);
			pen += this.#glyph(fd, cp).advance;
			prev = cp;
			if (cp > 0xffff) i++;
		}
		return pen;
	}

	measureText(font, text) {
		const fd = this.#fontData(font), f = this.scale * this.pixelRatio;
		const width = text ? this.#shape(fd, text, false).advance : 0;
		return new Point(Math.ceil(width / f) + (text.length ? 1 : 0), Math.ceil(fd.height / f));
	}

	textOffsets(font, text) {
		const fd = this.#fontData(font), f = this.scale * this.pixelRatio;
		const out = new Float32Array(text.length + 1);
		if (!text) return out;
		const shape = this.#shape(fd, text);
		if (shape.run) {
			// Shaped text has no per-character advances. Its carets are worked out from the widths of
			// its pieces, run by run in visual order (see Bidi.js), once per string.
			if (!shape.carets) {
				const ctx = this.#context2d();
				ctx.font = fd.css;
				ctx.direction = 'ltr';
				const carets = caretOffsets(text, piece => ctx.measureText(piece).width);
				// The runs side by side are as wide as the string drawn in one piece, give or take rounding: make it exact.
				let widest = 0;
				for (const x of carets) if (x > widest) widest = x;
				const fit = widest > 0 ? shape.advance / widest : 1;
				for (let i = 0; i < carets.length; i++) carets[i] *= fit;
				shape.carets = carets;
			}
			for (let i = 0; i <= text.length; i++) out[i] = shape.carets[i] / f;
			return out;
		}
		const { glyphs, pens, index, count } = shape;
		for (let k = 0; k < count; k++) {
			const i = index[k], end = (pens[k] + glyphs[k].advance) / f;
			out[i + 1] = end;
			if (glyphs[k].cp > 0xffff) out[i + 2] = end;
		}
		return out;
	}

	renderText(font, x, y, text) {
		if (!text) return;
		const fd = this.#fontData(font), f = this.scale * this.pixelRatio;
		const px = (x + this.offsetX) * f, py = Math.round((y + this.offsetY) * f) - 1, h = fd.height + 2;
		const cx0 = Math.round(this.clipX * f), cy0 = Math.round(this.clipY * f);
		const cx1 = Math.round((this.clipX + this.clipW) * f), cy1 = Math.round((this.clipY + this.clipH) * f);
		// Above or below the clip: nothing of it shows.
		if (py >= cy1 || py + h <= cy0 || cx1 <= cx0) {
			this.#noteCut((py + h <= cy0 ? 2 : 0) | (py >= cy1 ? 8 : 0) | (cx1 <= cx0 ? 5 : 0), cx0, cy0, cx1, cy1);
			return;
		}
		const shape = this.#shape(fd, text), c = this.color.rgba;
		if (shape.run) {
			const run = this.#run(fd, text), r = run.region, rx = Math.round(px) - run.left;
			this.#emit(r.bindGroup, MAIN, rx, py, rx + run.w, py + run.h, r.u0, r.v0, r.u1, r.v1, c, c, c, c);
			return;
		}
		// Only the glyphs that can reach into the clip are looked at: found by their pen
		// positions, which rise along the string (kerning aside, which `reach` allows for).
		const { glyphs, pens, count } = shape, reach = fd.reach + h;
		let first = 0, last = count;
		if (px + reach < cx0) {
			const limit = cx0 - px - reach;
			for (let lo = 0, hi = count; ; ) {
				if (lo >= hi) { first = lo; break; }
				const mid = (lo + hi) >> 1;
				if (pens[mid] < limit) lo = mid + 1; else hi = mid;
			}
		}
		if (px + shape.advance - reach > cx1) {
			const limit = cx1 - px + reach;
			for (let lo = first, hi = count; ; ) {
				if (lo >= hi) { last = lo; break; }
				const mid = (lo + hi) >> 1;
				if (pens[mid] <= limit) lo = mid + 1; else hi = mid;
			}
		}
		if (first > 0 || last < count) this.#noteCut((first > 0 ? 1 : 0) | (last < count ? 4 : 0), cx0, cy0, cx1, cy1);
		if (last <= first) return;

		const o = this.opacity, cc = o < 1 ? mulAlpha(c, o) : c;
		const whole = py >= cy0 && py + h <= cy1, y1 = py + h;
		for (let i = first; i < last; i++) {
			const g = glyphs[i];
			if (!g.region) continue;
			// Position to a third of a pixel: whole pixels plus one of three pre-shifted bitmaps.
			const gx = px + pens[i];
			let ix = Math.floor(gx), bin = Math.round((gx - ix) * SUBPIXEL_BINS);
			if (bin === SUBPIXEL_BINS) { ix++; bin = 0; }
			const r = (bin ? g.bins?.[bin] ?? this.#glyphBin(fd, g, bin) : g).region;
			const x0 = ix - g.left, x1 = x0 + g.w;
			if (!whole || x0 < cx0 || x1 > cx1) {
				this.#emit(r.bindGroup, MAIN, x0, py, x1, y1, r.u0, r.v0, r.u1, r.v1, c, c, c, c);
				continue;
			}
			// Inside the clip, as nearly every glyph is: written out without the general case's tests.
			if (this.#count >= this.#cur.capacity) this.#reserve(1);
			const k = this.#count * W, F = this.#cur.f32, U = this.#cur.u32;
			F[k] = x0; F[k + 1] = py; F[k + 2] = x1; F[k + 3] = y1;
			F[k + 4] = r.u0; F[k + 5] = r.v0; F[k + 6] = r.u1; F[k + 7] = r.v1;
			U[k + 8] = cc; U[k + 9] = cc; U[k + 10] = cc; U[k + 11] = cc;
			F[k + 12] = 0; F[k + 13] = 0; F[k + 14] = 1; F[k + 15] = 1;
			F[k + 16] = 0; F[k + 17] = 0; F[k + 18] = 0; F[k + 19] = 0;
			U[k + 20] = KIND_TEX; U[k + 21] = 0; U[k + 22] = 0; U[k + 23] = 0;
			const batch = this.#batch;
			if (batch && batch.bindGroup === r.bindGroup && batch.variant === MAIN) batch.count++;
			else this.#batches.push((this.#batch = { bindGroup: r.bindGroup, variant: MAIN, first: this.#count, count: 1 }));
			this.#count++;
			if (x0 < this.#bx0) this.#bx0 = x0;
			if (x1 > this.#bx1) this.#bx1 = x1;
		}
		if (whole) {
			if (py < this.#by0) this.#by0 = py;
			if (y1 > this.#by1) this.#by1 = y1;
		}
	}

	// ------------------------------------------------------------------------------------------
	// cache to texture

	#caches = new Map();
	#frameTargets = [];
	#targetStack = [];

	/** True if the cached image of `control` is current. */
	cacheValid(control) {
		const target = this.#caches.get(control);
		if (!target) return false;
		const f = this.scale * this.pixelRatio;
		return control._paintStamp <= target.stamp && State.forced <= target.stamp && target.width === Math.max(1, Math.ceil(control.width * f)) && target.height === Math.max(1, Math.ceil(control.height * f));
	}

	/** Redirects drawing into the cache of `control`, with the control's top-left at the origin. */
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
		// Records in progress now contain instances of another pass: they cannot be replayed.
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

	/** Draws the cached image of `control` at the current render offset. */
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
		this.#gpuBuffer?.destroy();
		this.#mainView.buffer.destroy();
		// A device handed in from outside (three.js's, say) is its owner's to destroy.
		if (this.#deviceOptions) this.device.destroy();
	}
}

/**
 * Scripts whose glyphs depend on their neighbours (joining, reordering,
 * combining marks, emoji modifiers) and therefore cannot be drawn one code
 * point at a time.
 */
const COMPLEX = new RegExp('[' +
	'\\u0300-\\u036f\\u1ab0-\\u1aff\\u1dc0-\\u1dff\\u20d0-\\u20ff\\ufe20-\\ufe2f' + // combining marks
	'\\u0590-\\u08ff\\ufb1d-\\ufdff\\ufe70-\\ufeff' + // Hebrew, Arabic and their presentation forms
	'\\u0900-\\u0dff\\u0e00-\\u0eff\\u1000-\\u109f\\u1780-\\u17ff' + // Indic scripts, Thai, Lao, Myanmar, Khmer
	'\\u200c-\\u200f\\u202a-\\u202e\\u2066-\\u2069\\ufe00-\\ufe0f' + // joiners, direction marks, variation selectors
	']|\\ud83c[\\udde6-\\uddff\\udffb-\\udfff]|\\udb40[\\udc20-\\udc7f]'); // flags, skin tones, tag sequences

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
		// fetch() refuses file: URLs; an <img> can still decode them.
		if (typeof Image === 'undefined') throw error;
		const img = new Image();
		img.crossOrigin = 'anonymous';
		img.src = url;
		await img.decode();
		return img;
	}
}
