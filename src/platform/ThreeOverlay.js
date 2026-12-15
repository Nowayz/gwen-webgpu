import { resolveSRGBFormat } from 'openslug';
import { Canvas } from '../controls/Canvas.js';
import { WebGPURenderer } from '../render/WebGPURenderer.js';
import { loadSlugFontSource } from '../render/SlugFonts.js';
import { FlatSkin } from '../skin/FlatSkin.js';
import { DomHost } from './DomHost.js';

/**
 * Draws a GWEN canvas into the frames of a three.js WebGPURenderer, on
 * three's own GPUDevice and canvas: no second canvas, no copies, and GUI
 * controls can show three's render targets directly (TextureView).
 *
 *     const renderer = new THREE.WebGPURenderer({ antialias: true });
 *     await renderer.init();
 *     const gui = await ThreeOverlay.create(renderer, { skin: r => new FlatSkin(r, 'dark') });
 *     const panel = new TweakPanel(gui.canvas, { title: 'Scene' });
 *     renderer.setAnimationLoop(() => {
 *       renderer.render(scene, camera);
 *       gui.render();                  // after three, every frame
 *     });
 *
 * Input that the GUI does not use (the pointer over the scene, keys while no
 * control has the keyboard) still reaches three's controls, such as
 * OrbitControls, on the same element. This module does not import three.js.
 */
export class ThreeOverlay {
	/**
	 * @param {any} threeRenderer a THREE.WebGPURenderer (initialised, or it is initialised here)
	 * @param {{ skin?: (renderer: WebGPURenderer) => import('../skin/Skin.js').Skin | Promise<import('../skin/Skin.js').Skin>,
	 *           passThrough?: boolean, scale?: number, defaultFonts?: boolean, fontBaseUrl?: string|URL,
	 *           fonts?: Record<string, any>, fallbackFonts?: any[], slugWeight?: boolean|'auto', slugSupersample?: boolean }} [options]
	 */
	static async create(threeRenderer, {
		skin = r => new FlatSkin(r, 'dark'),
		passThrough = true,
		scale = 1,
		defaultFonts = true,
		fontBaseUrl,
		fonts,
		fallbackFonts,
		slugWeight,
		slugSupersample,
	} = {}) {
		if (!threeRenderer.backend?.device && threeRenderer.init) await threeRenderer.init();
		const backend = threeRenderer.backend, device = backend?.device;
		if (!device) throw new Error('ThreeOverlay needs a three.js WebGPURenderer running on WebGPU (not its WebGL fallback).');
		const baseFormat = backend.utils?.getPreferredCanvasFormat?.() ?? navigator.gpu.getPreferredCanvasFormat();
		let format = baseFormat;
		const srgbFormat = resolveSRGBFormat(baseFormat);
		const ctx = backend.context;
		let restoreConfigure = null;
		if (ctx && srgbFormat !== baseFormat) {
			const origConfigure = ctx.configure.bind(ctx);
			const configureWithSRGB = (cfg) => {
				const base = cfg.format ?? baseFormat;
				const targetSrgb = resolveSRGBFormat(base);
				if (targetSrgb === base) { origConfigure(cfg); return base; }
				const viewFormats = cfg.viewFormats ? [...new Set([...cfg.viewFormats, targetSrgb])] : [targetSrgb];
				const usage = (cfg.usage ?? GPUTextureUsage.RENDER_ATTACHMENT) | GPUTextureUsage.COPY_SRC;
				try {
					origConfigure({ ...cfg, device: cfg.device ?? device, format: base, viewFormats, usage });
					return targetSrgb;
				} catch {
					try {
						origConfigure({ ...cfg, device: cfg.device ?? device, format: base, viewFormats });
						return targetSrgb;
					} catch {
						origConfigure(cfg);
						return base;
					}
				}
			};
			const prev = ctx.getConfiguration?.();
			if (prev) format = configureWithSRGB(prev);
			// Three.js re-calls context.configure() on resize/DPR changes without our viewFormats/COPY_SRC;
			// preserve them so subsequent frames keep -srgb views without GPUValidationError.
			if (format === srgbFormat) {
				ctx.configure = (cfg) => { configureWithSRGB(cfg); };
				restoreConfigure = () => { ctx.configure = origConfigure; };
			}
		}
		const renderer = new WebGPURenderer(device, { format, slugWeight, slugSupersample });
		if (defaultFonts !== false) await renderer.loadDefaultFonts(fontBaseUrl);
		if (fonts) {
			for (const [name, src] of Object.entries(fonts)) {
				const bold = /\bbold\b/i.test(name);
				const base = name.replace(/\s+bold$/i, '');
				await renderer.loadFont(base, src, { bold });
			}
		}
		if (fallbackFonts) {
			for (const src of fallbackFonts) renderer.addFallbackFont(await loadSlugFontSource(src));
		}
		const canvas = new Canvas(await skin(renderer));
		canvas.scale = scale;
		const host = new DomHost(threeRenderer.domElement, canvas, { autoStart: false, autoResize: false, passThrough, alwaysRedraw: true });
		return new ThreeOverlay(threeRenderer, renderer, canvas, host, restoreConfigure);
	}

	constructor(threeRenderer, renderer, canvas, host, restoreConfigure = null) {
		this.three = threeRenderer;
		/** The GWEN renderer, sharing three's device. */
		this.renderer = renderer;
		/** The GWEN canvas: parent your controls to it. */
		this.canvas = canvas;
		this.host = host;
		this._restoreConfigure = restoreConfigure;
		this._size = '';
		this.#fit();
	}

	/** Follows three's drawing size and pixel ratio. */
	#fit() {
		const three = this.three, size = { x: 0, y: 0, set(x, y) { this.x = x; this.y = y; return this; } };
		three.getSize(size);
		const ratio = three.getPixelRatio?.() ?? 1, key = `${size.x}x${size.y}@${ratio}`;
		if (key === this._size) return;
		this._size = key;
		this.host.setViewport(size.x, size.y, ratio);
	}

	/**
	 * Draws the GUI over what three rendered this frame. Call it right after
	 * `threeRenderer.render()`, in the same animation frame.
	 */
	render() {
		this.#fit();
		const canvas = this.canvas, context = this.three.backend.context;
		canvas.doThink();
		if (this.renderer.deviceLost) return;
		const texture = context.getCurrentTexture();
		let format = this.renderer.format;
		if (format !== texture.format) {
			const cfg = context.getConfiguration?.();
			if (cfg && (!cfg.viewFormats || !cfg.viewFormats.includes(format))) format = texture.format;
		}
		const view = format !== texture.format ? texture.createView({ format }) : texture.createView();
		this.renderer.output = { view, texture, width: texture.width, height: texture.height, format, clearColor: null };
		try {
			canvas.renderCanvas();
		} finally {
			this.renderer.output = null;
		}
	}

	/** Removes the GUI's listeners and GPU resources (three's are left alone). */
	dispose() {
		this._restoreConfigure?.();
		this._restoreConfigure = null;
		this.host.dispose();
		this.canvas.dispose();
		this.renderer.destroy();
	}
}
