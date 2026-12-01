"""Captures the three.js demo as the browser presents it: the scene with the GUI drawn over it.

A page screenshot of a WebGPU canvas comes out blank in headless Chrome, and tools/snap.js renders the GUI
alone. This copies the canvas's own texture out of the GPU in the frame that drew it (three.js configures
its canvas so that it can be copied from), so what is saved is the frame the page showed.

Requires what tools/browser_test.py requires, and `npm install` for three.js.
Run: python3 tools/three_shot.py                        writes docs/screenshots/three-overlay.png at 1280×800
     python3 tools/three_shot.py out.png 1177 1026      another file and window size
"""
import sys, asyncio, os, base64, io
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from browser import ROOT, server, page

# Lets `frames` frames go by (the frame-time plot fills up meanwhile), then copies the canvas texture of
# the next one to a buffer straight after the GUI was drawn into it, and returns it as a PNG data URL.
GRAB = """(frames) => new Promise((resolve, reject) => {
	const context = renderer.backend.context, device = renderer.backend.device;
	const draw = gui.render.bind(gui);
	let n = 0;
	gui.render = (...args) => {
		const result = draw(...args);
		if (++n < frames) return result;
		gui.render = draw;
		try {
			const texture = context.getCurrentTexture(), w = texture.width, h = texture.height;
			const bytesPerRow = Math.ceil(w * 4 / 256) * 256;
			const buffer = device.createBuffer({ size: bytesPerRow * h, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
			const encoder = device.createCommandEncoder();
			encoder.copyTextureToBuffer({ texture }, { buffer, bytesPerRow }, [w, h]);
			device.queue.submit([encoder.finish()]);
			const bgra = texture.format.startsWith('bgra');
			buffer.mapAsync(GPUMapMode.READ).then(() => {
				const src = new Uint8Array(buffer.getMappedRange()), image = new ImageData(w, h), out = image.data;
				for (let y = 0; y < h; y++) {
					for (let x = 0; x < w; x++) {
						const s = y * bytesPerRow + x * 4, t = (y * w + x) * 4;
						out[t] = src[s + (bgra ? 2 : 0)];
						out[t + 1] = src[s + 1];
						out[t + 2] = src[s + (bgra ? 0 : 2)];
						out[t + 3] = 255;
					}
				}
				const canvas = document.createElement('canvas');
				canvas.width = w;
				canvas.height = h;
				canvas.getContext('2d').putImageData(image, 0, 0);
				resolve(canvas.toDataURL('image/png'));
			}, reject);
		} catch (error) {
			reject(error);
		}
		return result;
	};
})"""

async def main():
    args = sys.argv[1:]
    out = args[0] if args else os.path.join(ROOT, "docs", "screenshots", "three-overlay.png")
    width, height = (int(args[1]), int(args[2])) if len(args) > 2 else (1280, 800)
    if not os.path.exists(os.path.join(ROOT, "node_modules", "three", "build", "three.webgpu.js")):
        sys.exit("three.js is not installed: run npm install")
    with server() as base:
        async with page(f"{base}/demo/three.html", width=width, height=height) as pg:
            if await pg.evaluate("!globalThis.ready"):
                sys.exit("the demo did not start: " + str(await pg.evaluate("String(globalThis.startupError)")))
            url = await pg.evaluate(GRAB, 60)
            image = Image.open(io.BytesIO(base64.b64decode(url.split(",", 1)[1]))).convert("RGB")
            # A frame that is all one colour was not drawn: say so instead of saving it.
            if len(image.resize((64, 64)).getcolors(4096) or range(2)) < 2:
                sys.exit("the frame came back blank")
            image.save(out, optimize=True)
            print(f"wrote {os.path.relpath(out)} ({image.width}×{image.height})")
            if pg.errors: print("page errors:", "; ".join(pg.errors[:3]))

asyncio.run(main())
