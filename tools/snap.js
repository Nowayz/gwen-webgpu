// Injected by the browser tools: renders the GUI into an offscreen texture and returns it as a PNG
// data URL. By default it takes the page's `canvas` and `renderer`; pass others for an overlay
// (`snap(gui.canvas, gui.renderer)`), of which only the GUI is drawn, not the scene under it.
// `{ redraw: false }` keeps what the renderer can reuse from the frame before, to test that reuse.
globalThis.snap = async function snap(canvas = globalThis.canvas, renderer = globalThis.renderer, { redraw = true } = {}) {
	const el = document.getElementById('gui'), d = renderer.device, w = el.width, h = el.height;
	const fmt = renderer.format?.endsWith('-srgb') ? 'rgba8unorm-srgb' : 'rgba8unorm';
	const tex = d.createTexture({ size: [w, h], format: fmt, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
	renderer.output = { view: tex.createView(), texture: tex, width: w, height: h, format: fmt, clearColor: { r: 0.17, g: 0.18, b: 0.21, a: 1 } };
	// `redraw: false` draws the frame as the page would, reusing what it can of the frame before.
	if (redraw) canvas.redraw();
	canvas.doThink();
	canvas.renderCanvas();
	renderer.output = null;
	const bpr = Math.ceil(w * 4 / 256) * 256;
	const buf = d.createBuffer({ size: bpr * h, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
	const enc = d.createCommandEncoder();
	enc.copyTextureToBuffer({ texture: tex }, { buffer: buf, bytesPerRow: bpr }, [w, h]);
	d.queue.submit([enc.finish()]);
	await buf.mapAsync(GPUMapMode.READ);
	const src = new Uint8Array(buf.getMappedRange());
	const img = new ImageData(w, h);
	for (let y = 0; y < h; y++) img.data.set(src.subarray(y * bpr, y * bpr + w * 4), y * w * 4);
	const c = document.createElement('canvas');
	c.width = w; c.height = h;
	c.getContext('2d').putImageData(img, 0, 0);
	canvas.redraw();
	return c.toDataURL('image/png');
};
