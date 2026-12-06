import { CursorType, Pos, clamp } from '../core/types.js';
import { Event } from '../core/Event.js';
import { WebGPURenderer } from '../render/WebGPURenderer.js';
import { DomHost } from '../platform/DomHost.js';
import { Canvas } from './Canvas.js';
import { Label } from './Label.js';
import { Dragger } from './Dragger.js';
import { WindowCloseButton, WindowMaximizeButton, WindowMinimizeButton } from './Window.js';

const TITLE_HEIGHT = 24;

/**
 * A canvas that is its own top-level window (Gwen::Controls::WindowCanvas).
 *
 * GWEN asked the platform for an OS window; in a browser the equivalent is a
 * floating <canvas> element with its own renderer. The skin draws the frame,
 * and the title bar moves, maximises and minimises that element.
 */
export class WindowCanvas extends Canvas {
	/**
	 * Creates the element, renderer and skin, and starts the frame loop.
	 * @param {{ x?: number, y?: number, width?: number, height?: number, title?: string, container?: HTMLElement,
	 *           skin: (renderer: WebGPURenderer) => object | Promise<object> }} options
	 *   negative x / y centre the window in the viewport
	 */
	static async create({ x = -1, y = -1, width = 400, height = 300, title = '', container = document.body, skin }) {
		const element = document.createElement('canvas');
		Object.assign(element.style, { position: 'fixed', width: `${width}px`, height: `${height}px`, zIndex: '1000' });
		container.append(element);
		const renderer = await WebGPURenderer.create(element);
		const window = new WindowCanvas(element, await skin(renderer), title);
		if (x < 0) x = (innerWidth - width) * 0.5;
		if (y < 0) y = (innerHeight - height) * 0.5;
		window.moveWindow(x, y);
		return window;
	}

	/** @param {HTMLCanvasElement} element a fixed- or absolutely-positioned canvas, already configured for the skin's renderer */
	constructor(element, skin, title = '') {
		super(skin);
		this.element = element;
		this._windowX = element.offsetLeft;
		this._windowY = element.offsetTop;
		this._holdX = 0;
		this._holdY = 0;
		this._maximized = false;
		this._minimized = false;
		this._restore = null;
		this._canMaximize = true;
		/** Set once the window was closed. */
		this.wantsQuit = false;
		this.onQuit = new Event();
		this.set({ padding: [1, 0, 1, 1] });

		const bar = (this._titleBar = new Dragger(this));
		bar.height = TITLE_HEIGHT;
		bar.dock = Pos.Top;
		bar.doMove = false;
		bar.onDragStart.add(this.#dragStart, this);
		bar.onDragged.add(this.#dragged, this);
		bar.onDoubleClickLeft.add(this.maximizeButtonPressed, this);

		const label = (this._title = new Label(bar));
		label.alignment = Pos.Left | Pos.CenterV;
		label.opticalWeight = true;
		label.text = title;
		label.dock = Pos.Fill;
		label.padding = [8, 0, 0, 0];

		const button = (Type, name, action) => {
			const b = new Type(bar, name);
			b.dock = Pos.Right;
			b.onPress.add(action, this);
			b.window = this;
			return b;
		};
		this._close = button(WindowCloseButton, 'Close', this.closeButtonPressed);
		this._close.margin = [0, 0, 4, 0];
		this._maximize = button(WindowMaximizeButton, 'Maximize', this.maximizeButtonPressed);
		this._minimize = button(WindowMinimizeButton, 'Minimize', this.minimizeButtonPressed);

		const sizer = (this._sizer = new Dragger(this));
		sizer.setSize(16, 16);
		sizer.doMove = false;
		sizer.cursor = CursorType.SizeNWSE;
		sizer.onDragStart.add(this.#dragStart, this);
		sizer.onDragged.add(this.#sized, this);

		this.host = new DomHost(element, this);
	}

	get title() { return this._title.text; }
	set title(t) { this._title.text = t; }

	get windowPos() { return { x: this._windowX, y: this._windowY }; }

	/** Moves the window element (viewport coordinates). */
	moveWindow(x, y) {
		this._windowX = Math.round(x);
		this._windowY = Math.round(clamp(y, 0, Math.max(0, innerHeight - TITLE_HEIGHT)));
		this.element.style.left = `${this._windowX}px`;
		this.element.style.top = `${this._windowY}px`;
	}

	resizeWindow(width, height) {
		this.element.style.width = `${width}px`;
		this.element.style.height = `${height}px`;
		this.host.resize();
	}

	get sizable() { return !this._sizer.hidden; }
	set sizable(b) { this._sizer.hidden = !b; }

	get canMaximize() { return this._canMaximize; }
	set canMaximize(b) {
		if (this._canMaximize === b) return;
		this._canMaximize = b;
		this._maximize.disabled = !b;
	}

	get isMaximized() { return this._maximized; }

	/** Fills the viewport, or restores the previous placement. */
	setMaximize(maximize) {
		if (this._maximized === maximize) return;
		this._maximized = maximize;
		this._maximize.maximized = maximize;
		this._minimized = false;
		if (maximize) {
			this._restore = { x: this._windowX, y: this._windowY, w: this.element.clientWidth, h: this.element.clientHeight };
			this.moveWindow(0, 0);
			this.resizeWindow(innerWidth, innerHeight);
		} else if (this._restore) {
			const r = this._restore;
			this.resizeWindow(r.w, r.h);
			this.moveWindow(r.x, r.y);
		}
	}

	/** A browser has no task bar to minimise to, so the window rolls up into its title bar. */
	setMinimize(minimize) {
		if (this._minimized === minimize || this._maximized) return;
		this._minimized = minimize;
		if (minimize) {
			this._restoreHeight = this.element.clientHeight;
			this.resizeWindow(this.element.clientWidth, TITLE_HEIGHT + 2);
		} else {
			this.resizeWindow(this.element.clientWidth, this._restoreHeight);
		}
	}

	closeButtonPressed() { this.inputQuit(); }
	maximizeButtonPressed() { if (this._canMaximize) this.setMaximize(!this._maximized); }
	minimizeButtonPressed() { this.setMinimize(!this._minimized); }

	inputQuit() {
		this.wantsQuit = true;
		this.onQuit.call(this);
		this.destroyWindow();
		return true;
	}

	/** Stops the frame loop, removes the element, and frees the window's controls and GPU resources. */
	destroyWindow() {
		if (!this.host) return;
		this.host.dispose();
		this.host = null;
		this.element.remove();
		// Closing usually comes from a button of this very window, so the controls go once that
		// click has been dealt with. The window has a renderer (and device) of its own, which
		// nothing else draws with.
		const renderer = this._skin?.renderer;
		setTimeout(() => {
			this.dispose();
			renderer?.destroy?.();
		}, 0);
	}

	get isOnTop() { return document.hasFocus() && document.activeElement === this.element; }

	layout(skin) {
		this._sizer.bringToFront();
		this._sizer.position(Pos.Right | Pos.Bottom);
		super.layout(skin);
	}

	render(skin) {
		const focused = this.isOnTop, c = skin.colors.window;
		this._title.textColor = focused ? c.titleActive : c.titleInactive;
		skin.drawWindow(this, this._titleBar.bottom, focused);
	}

	#dragStart() {
		const p = this.host.pointer;
		this._holdX = p.x - this._windowX;
		this._holdY = p.y - this._windowY;
	}

	#dragged() {
		const p = this.host.pointer;
		if (this._maximized) {
			// Dragging a maximised window restores it under the cursor.
			const oldWidth = this._w;
			this.setMaximize(false);
			this._holdX *= this.element.clientWidth / oldWidth;
			this._holdY = 10;
		}
		this.moveWindow(p.x - this._holdX, p.y - this._holdY);
	}

	#sized() {
		const p = this.host.pointer;
		this.resizeWindow(clamp(p.x - this._windowX, 100, 9999), clamp(p.y - this._windowY, 100, 9999));
	}
}
