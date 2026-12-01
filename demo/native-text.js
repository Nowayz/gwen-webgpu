import { DragAndDrop, ToolTip } from '../src/index.js';

const flatPages = new Set(['Inputs', 'Data Grid', 'Tree View', 'Tweak Panel', 'Curves & Gradients']);

// These demo pages have a flat paint order. Use atlas text for windows,
// popups, offscreen captures and other views that need GPU compositing.
export function installNativeText(element, canvas, app, renderer) {
	const layer = document.createElement('div');
	layer.className = 'native-text';
	layer.setAttribute('aria-hidden', 'true');
	element.after(layer);

	const pool = [];
	let count = 0, previousCount = 0;
	const drawCanvas = canvas.renderCanvas;
	const drawText = renderer.renderText;
	const replay = renderer.replay;
	const skipReplay = () => false;

	function drawNativeText(font, x, y, text) {
		if (!text || this.clipW <= 0 || this.clipH <= 0) return;
		const scale = this.scale;
		const left = x + this.offsetX, top = y + this.offsetY;
		const width = this.clipX + this.clipW - left;
		const height = this.measureText(font, 'Mg').y;
		if (width <= 0 || top >= this.clipY + this.clipH || top + height <= this.clipY) return;

		let item = pool[count];
		if (!item) {
			const node = document.createElement('span');
			layer.append(node);
			pool[count] = item = { node };
		}
		if (count >= previousCount) item.node.hidden = false;
		count++;
		if (item.text !== text) item.node.textContent = item.text = text;

		const cutTop = Math.max(0, this.clipY - top);
		const cutBottom = Math.max(0, top + height - this.clipY - this.clipH);
		const cutLeft = Math.max(0, this.clipX - left);
		const color = this.color.rgba, opacity = this.opacity, fontKey = font.key;
		if (item.left === left && item.top === top && item.width === width && item.height === height
			&& item.cutTop === cutTop && item.cutBottom === cutBottom && item.cutLeft === cutLeft
			&& item.color === color && item.opacity === opacity && item.fontKey === fontKey && item.scale === scale) return;

		Object.assign(item, { left, top, width, height, cutTop, cutBottom, cutLeft, color, opacity, fontKey, scale });
		const { r, g, b, a } = this.color;
		const { style } = item.node;
		style.left = `${left * scale}px`;
		style.top = `${top * scale}px`;
		style.width = `${width * scale}px`;
		style.lineHeight = `${height * scale}px`;
		style.fontFamily = font.facename;
		style.fontSize = `${font.size * scale}px`;
		style.fontWeight = font.bold ? 'bold' : 'normal';
		style.color = `rgba(${r}, ${g}, ${b}, ${a * opacity / 255})`;
		style.clipPath = cutTop || cutBottom || cutLeft
			? `inset(${cutTop * scale}px 0 ${cutBottom * scale}px ${cutLeft * scale}px)` : '';
	}

	canvas.renderCanvas = function () {
		if (renderer.output) return drawCanvas.call(this);
		const native = flatPages.has(app.currentName) && !ToolTip.active && !DragAndDrop.currentPackage
			&& !this.children.some(control => control !== app && control.visible);
		layer.hidden = !native;
		if (!native) return drawCanvas.call(this);

		const cache = renderer.cacheToTexture, recording = renderer.replayEnabled;
		count = 0;
		renderer.renderText = drawNativeText;
		renderer.replay = skipReplay;
		renderer.replayEnabled = false;
		renderer.cacheToTexture = null;
		try {
			drawCanvas.call(this);
		} finally {
			renderer.renderText = drawText;
			renderer.replay = replay;
			renderer.replayEnabled = recording;
			renderer.cacheToTexture = cache;
		}
		for (let i = count; i < previousCount; i++) pool[i].node.hidden = true;
		previousCount = count;
	};
}
