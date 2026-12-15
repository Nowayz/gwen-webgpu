import { CursorType, Key } from '../core/types.js';
import { Platform, State } from '../core/State.js';
import { DragAndDrop } from '../input/DragAndDrop.js';
import { Input } from '../input/Input.js';

const KEYS = {
	Enter: Key.Return, Backspace: Key.Backspace, Delete: Key.Delete, ArrowLeft: Key.Left, ArrowRight: Key.Right,
	ArrowUp: Key.Up, ArrowDown: Key.Down, Shift: Key.Shift, Tab: Key.Tab, ' ': Key.Space, Home: Key.Home, End: Key.End,
	Control: Key.Control, Meta: Key.Control, Escape: Key.Escape, Alt: Key.Alt, PageUp: Key.PageUp, PageDown: Key.PageDown,
	Insert: Key.Insert,
};
for (let i = 1; i <= 12; i++) KEYS[`F${i}`] = Key.F1 + i - 1;

/** Keys the browser should not act on while the GUI has the keyboard (scrolling, focus moves, help). */
/** @type {Set<number>} */
const MODIFIERS = new Set([Key.Control, Key.Alt, Key.Shift]);

/** Bits of PointerEvent.buttons and the GWEN button each stands for (0 left, 1 right, 2 middle). */
const BUTTON_BITS = [[1, 0], [2, 1], [4, 2]];
/** PointerEvent.button → its bit in PointerEvent.buttons. */
const BIT_OF_BUTTON = [1, 4, 2];

const CURSORS = {
	[CursorType.Normal]: 'default', [CursorType.Beam]: 'text', [CursorType.SizeNS]: 'ns-resize', [CursorType.SizeWE]: 'ew-resize',
	[CursorType.SizeNWSE]: 'nwse-resize', [CursorType.SizeNESW]: 'nesw-resize', [CursorType.SizeAll]: 'move',
	[CursorType.No]: 'not-allowed', [CursorType.Wait]: 'wait', [CursorType.Finger]: 'pointer',
};

// GWEN's wheel unit is 120 per notch; browsers report roughly 100 CSS pixels.
const WHEEL_SCALE = { 0: 1.2, 1: 40, 2: 800 };

/** Turns a GWEN filter such as "Images | *.png;*.jpg" into an <input accept> value. */
const acceptFor = extension => (String(extension).match(/\*\.[\w]+/g) ?? []).map(e => e.slice(1)).join(',');

/**
 * The character a key combination stands for in an accelerator. With Alt
 * (Option on macOS) held, `key` is often a different symbol, so letters and
 * digits come from the physical key.
 */
function shortcutChar(e) {
	const m = /^(?:Key([A-Z])|Digit(\d))$/.exec(e.code);
	if (m) return m[1] ?? m[2];
	return e.key.length === 1 ? e.key : null;
}

/**
 * Connects a Canvas control to an HTML <canvas>: sizing, input, clipboard,
 * cursors, file dialogs and the frame loop. This is the browser's counterpart
 * of GWEN's platform and input back-ends.
 *
 * Overlays: with `passThrough` the GUI shares its element with the
 * application (a three.js viewport, say). Input that is not over a control,
 * and keys while no control has the keyboard, go on to the application's own
 * listeners; input the GUI uses is stopped before it reaches them. The
 * listeners are registered in the capture phase on `inputElement`, so they
 * run before listeners the application added to the same element.
 */
export class DomHost {
	/**
	 * @param {HTMLCanvasElement} element the canvas drawn into
	 * @param {import('../controls/Canvas.js').Canvas} canvas
	 * @param {{ autoStart?: boolean, alwaysRedraw?: boolean, autoResize?: boolean,
	 *           passThrough?: boolean, inputElement?: HTMLElement }} [options]
	 *   alwaysRedraw: render every frame even if nothing changed (use when compositing over a live scene);
	 *   passThrough: let input the GUI does not use reach the application;
	 *   inputElement: element to take input from, when it is not `element` (a container, say)
	 */
	constructor(element, canvas, { autoStart = true, alwaysRedraw = false, autoResize = true, passThrough = false, inputElement = element } = {}) {
		this.element = element;
		this.inputElement = inputElement;
		this.canvas = canvas;
		this.renderer = canvas.skin.renderer;
		this.alwaysRedraw = alwaysRedraw;
		this.passThrough = passThrough;
		/** Last pointer position in client (viewport) coordinates. */
		this.pointer = { x: 0, y: 0 };
		/** Called after each frame with (host, rendered). */
		this.onFrame = null;
		this.#abort = new AbortController();
		// The browser repeats held keys itself, at the rate and after the delay the user chose.
		Input.generateKeyRepeat = false;
		this.#installPlatform();
		this.#listen();
		if (autoResize) {
			this.#observer = new ResizeObserver(entries => this.#observed(entries.at(-1)));
			// The exact size in device pixels, where the browser reports it: a size derived from
			// CSS pixels can be one off at fractional pixel ratios, which blurs every edge.
			try {
				this.#observer.observe(element, { box: 'device-pixel-content-box' });
			} catch {
				this.#observer.observe(element);
			}
			this.resize();
		} else {
			// Whoever sizes the element (three.js, say) owns its backing store: only follow it.
			const dpr = globalThis.devicePixelRatio || 1;
			this.setViewport((element.clientWidth || element.width / dpr), (element.clientHeight || element.height / dpr), dpr);
		}
		if (autoStart) this.start();
	}

	#abort;
	#observer = null;
	#raf = 0;
	#running = false;
	/** The pointer the GUI captured at pointerdown, if any. */
	#captured = null;
	/** Buttons of the pointer that the GUI was told are down, as PointerEvent.buttons bits. */
	#buttons = 0;
	#fontHook = null;
	#prevFontLoaded = null;
	/** @internal The cursor this host last set, so that an overlay can hand the cursor back. */
	_cursorSet = null;

	// ------------------------------------------------------------------------------------------
	// frame loop

	start() {
		if (this.#running) return;
		this.#running = true;
		const tick = () => {
			if (!this.#running) return;
			this.frame();
			this.#raf = requestAnimationFrame(tick);
		};
		this.#raf = requestAnimationFrame(tick);
	}

	stop() {
		this.#running = false;
		cancelAnimationFrame(this.#raf);
	}

	/** Runs one frame. Returns true if the canvas was rendered. */
	frame() {
		const canvas = this.canvas;
		canvas.doThink();
		const render = (this.alwaysRedraw || canvas.needsRedraw) && !this.renderer.deviceLost;
		if (render) canvas.renderCanvas();
		this.onFrame?.(this, render);
		return render;
	}

	/** Matches the backing store and the GUI to the element's CSS size and the display's pixel ratio. */
	resize() {
		const el = this.element, dpr = globalThis.devicePixelRatio || 1;
		// An element that is not laid out (display: none, detached, an OffscreenCanvas) has no CSS
		// size: its backing store stays as it is.
		const laidOut = el.clientWidth > 0 && el.clientHeight > 0;
		this.#fit(laidOut ? Math.round(el.clientWidth * dpr) : el.width, laidOut ? Math.round(el.clientHeight * dpr) : el.height);
	}

	#observed(entry) {
		const css = entry?.contentBoxSize?.[0], box = entry?.devicePixelContentBoxSize?.[0], dpr = globalThis.devicePixelRatio || 1;
		// The browser's own count of device pixels is exact where CSS size × ratio can be one
		// off. It is taken when the two agree that far: under device emulation they do not.
		const exact = css && box && box.inlineSize > 0 && box.blockSize > 0 &&
			Math.abs(box.inlineSize - css.inlineSize * dpr) <= 1 && Math.abs(box.blockSize - css.blockSize * dpr) <= 1;
		if (exact) this.#fit(box.inlineSize, box.blockSize);
		else this.resize();
	}

	/** Gives the element a backing store of w×h device pixels and sizes the GUI to it. */
	#fit(w, h) {
		const el = this.element, dpr = globalThis.devicePixelRatio || 1;
		w = Math.max(1, w);
		h = Math.max(1, h);
		if (el.width !== w) el.width = w;
		if (el.height !== h) el.height = h;
		// The GUI's pixel ratio is the display's, not width over CSS width: that quotient changes
		// with every pixel of a window being resized, and each new ratio would mean new glyphs.
		this.setViewport(w / dpr, h / dpr, dpr);
	}

	/**
	 * Sizes the GUI for a drawing surface of `cssWidth`×`cssHeight` CSS pixels at
	 * `pixelRatio` device pixels each. resize() calls it; hosts that size the
	 * canvas element themselves (e.g. three.js) can call it directly.
	 */
	setViewport(cssWidth, cssHeight, pixelRatio) {
		const scale = this.canvas.scale;
		if (this.renderer.pixelRatio !== pixelRatio) {
			this.renderer.pixelRatio = pixelRatio;
			this.canvas.onScaleChanged();
			this.canvas.invalidateChildren(true);
		}
		this.canvas.setSize(Math.ceil(cssWidth / scale), Math.ceil(cssHeight / scale));
		this.canvas.redraw();
	}

	dispose() {
		this.stop();
		this.#abort.abort();
		this.#observer?.disconnect();
		if (this.#fontHook && this.renderer?.onFontLoaded === this.#fontHook) {
			this.renderer.onFontLoaded = this.#prevFontLoaded;
		}
		this.#fontHook = null;
		this.#prevFontLoaded = null;
	}

	// ------------------------------------------------------------------------------------------
	// input

	#toCanvas(e) {
		const rect = this.element.getBoundingClientRect(), scale = this.canvas.scale;
		return [Math.floor((e.clientX - rect.left) / scale), Math.floor((e.clientY - rect.top) / scale)];
	}

	/** Stops an event the GUI used from reaching the page and the application. */
	#consume(e) {
		e.preventDefault();
		if (this.passThrough) e.stopImmediatePropagation();
	}

	#listen() {
		const el = this.inputElement, canvas = this.canvas, signal = this.#abort.signal;
		const on = (target, type, fn, options = {}) => target.addEventListener(type, fn, { signal, capture: true, ...options });
		if (el.tabIndex < 0) el.tabIndex = 0;
		el.style.outline = 'none';
		if (!this.passThrough) el.style.touchAction = 'none';

		const move = e => {
			const [x, y] = this.#toCanvas(e);
			const last = Input.mousePosition;
			this.pointer.x = e.clientX;
			this.pointer.y = e.clientY;
			Platform.host = this;
			return canvas.inputMouseMoved(x, y, x - last.x, y - last.y);
		};
		// Only the first finger drives the GUI; others are left to the application (pinch zoom).
		const ignored = e => !e.isPrimary && e.pointerType === 'touch';
		/**
		 * Tells the GUI about every button whose state differs from `mask`. A pointer sends
		 * pointerdown for its first button and pointerup for its last only; presses and
		 * releases in between arrive as pointermove, so they are found by comparing.
		 */
		const setButtons = (e, mask) => {
			let used = false;
			const changed = mask ^ this.#buttons;
			this.#buttons = mask;
			for (const [bit, button] of BUTTON_BITS) {
				if (changed & bit) used = canvas.inputMouseButton(button, !!(mask & bit), e.pointerType || 'mouse') || used;
			}
			return used;
		};
		/** Modifier keys as the event reports them: a key pressed while the element did not have the keyboard counts too. */
		const syncModifiers = e => {
			// AltGr reports Ctrl+Alt; it types characters and is no modifier here.
			if (e.getModifierState?.('AltGraph')) return;
			for (const [key, held] of [[Key.Control, e.ctrlKey || e.metaKey], [Key.Alt, e.altKey], [Key.Shift, e.shiftKey]]) {
				if (held === Input.isKeyDown(key)) continue;
				canvas.inputKey(key, held);
				// A modifier caught up with here was not tapped on its own.
				Input._altTap = false;
			}
		};

		on(el, 'pointermove', e => {
			if (ignored(e)) return;
			const used = move(e);
			// A second button pressed or released while one is held (e.button says which changed).
			if (this.#buttons && e.button >= 0 && e.buttons) setButtons(e, e.buttons & 7);
			if (used && this.#captured === e.pointerId) this.#consume(e);
		});
		on(el, 'pointerdown', e => {
			if (ignored(e)) return;
			move(e);
			const wanted = !this.passThrough || canvas.wantsPointer;
			if (wanted) el.focus({ preventScroll: true });
			syncModifiers(e);
			const used = setButtons(e, this.#buttons | (BIT_OF_BUTTON[e.button] ?? 0));
			if (!wanted) return;
			this.#captured = e.pointerId;
			el.setPointerCapture(e.pointerId);
			if (used || this.passThrough) this.#consume(e);
		});
		const release = (e, cancelled) => {
			if (ignored(e)) return;
			const captured = this.#captured === e.pointerId;
			move(e);
			if (cancelled) {
				Input.cancelCapture();
				DragAndDrop.cancel();
				this.#buttons = 0;
			} else {
				// Every button is up now; one the GUI never saw go down is still released.
				this.#buttons |= BIT_OF_BUTTON[e.button] ?? 0;
				setButtons(e, 0);
			}
			if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
			if (captured) {
				this.#captured = null;
				this.#consume(e);
			}
			// A finger leaves no hover behind.
			if (e.pointerType === 'touch') canvas.inputMouseMoved(-1, -1, 0, 0);
			else move(e);
		};
		on(el, 'pointerup', e => release(e, false));
		on(el, 'pointercancel', e => release(e, true));
		on(el, 'pointerleave', () => {
			if (State.mouseFocus || DragAndDrop.currentPackage) return;
			canvas.inputMouseMoved(-1, -1, 0, 0);
		});
		on(el, 'contextmenu', e => {
			if (!this.passThrough || canvas.wantsPointer) this.#consume(e);
		});
		on(el, 'wheel', e => {
			const k = WHEEL_SCALE[e.deltaMode] ?? 1;
			let dy = -e.deltaY * k, dx = -e.deltaX * k;
			// Shift turns a vertical wheel horizontal (browsers on some systems do it themselves).
			if (e.shiftKey && !dx) [dx, dy] = [dy, 0];
			move(e);
			const over = canvas.wantsPointer;
			// Over a control the wheel never reaches the application, even when nothing could scroll.
			if (canvas.inputMouseWheel(dy, dx) || (this.passThrough && over)) this.#consume(e);
		}, { passive: false });

		on(el, 'keydown', e => {
			const key = KEYS[e.key];
			const command = e.ctrlKey || e.metaKey, combo = command || e.altKey;
			let handled = false;
			if (!MODIFIERS.has(key)) syncModifiers(e);
			if (key !== undefined) {
				// A fresh press of a key the GUI still holds: its release never arrived (see keyup).
				if (!e.repeat && !MODIFIERS.has(key) && Input.isKeyDown(key)) canvas.inputKey(key, false);
				handled = canvas.inputKey(key, true, e.repeat);
			}
			// Space is both a control key and text; a control that used the key does not get the character too.
			if (key === undefined || (e.key === ' ' && !handled)) {
				const text = e.key.length === 1 ? e.key : null;
				// AltGr (Ctrl+Alt on Windows) types characters rather than shortcuts.
				const altGraph = e.getModifierState?.('AltGraph');
				if (combo && !altGraph) {
					const char = shortcutChar(e);
					// Copy, cut and paste arrive as clipboard events, which carry the system clipboard.
					const clipboardKey = command && !e.altKey && /^[cxv]$/i.test(char ?? '');
					if (char && !clipboardKey) handled = canvas.inputCharacter(char.toUpperCase());
					// Option+key on macOS types accented letters and symbols when it is no shortcut.
					if (!handled && !command && text) handled = canvas.inputCharacter(text, true);
				} else if (text) {
					handled = canvas.inputCharacter(text, altGraph) || handled;
				}
			}
			// Keep keys the GUI is using from scrolling the page or moving browser focus.
			const focused = canvas.wantsKeyboard;
			if (handled || (focused && key !== undefined && !MODIFIERS.has(key))) this.#consume(e);
			else if (focused && this.passThrough && key === undefined && !command) e.stopImmediatePropagation();
		});
		on(el, 'keyup', e => {
			const key = KEYS[e.key];
			if (key !== undefined && canvas.inputKey(key, false)) {
				// Alt opened the GUI's menu bar: the browser's own menu stays shut.
				e.preventDefault();
				if (this.passThrough) e.stopImmediatePropagation();
			}
			// While Command is held, macOS sends no keyup for other keys: let go of them with it.
			if (e.key === 'Meta') {
				for (let k = 1; k < Key.Count; k++) if (!MODIFIERS.has(k) && Input.isKeyDown(k)) canvas.inputKey(k, false);
			}
		});
		on(el, 'blur', () => {
			// Keys held when the keyboard goes elsewhere were not let go on purpose. They are
			// forgotten without a release: Alt+Tab must not open the menu bar, nor Space held
			// on a button press it.
			Input.reset(canvas);
			this.#buttons = 0;
			this.#captured = null;
			canvas.redraw();
		});

		// Clipboard shortcuts go through the accelerators, so the focused text box gets them
		// first and menu items with Ctrl+C / X / V work too.
		const clipboard = (type, accelerator) => on(el, type, e => {
			if (type === 'paste') Platform.clipboard = e.clipboardData.getData('text/plain');
			const before = Platform.clipboard;
			if (!canvas.inputAccelerator(accelerator)) return;
			if (type !== 'paste' && Platform.clipboard !== before) e.clipboardData.setData('text/plain', Platform.clipboard);
			this.#consume(e);
		});
		clipboard('copy', 'Ctrl+C');
		clipboard('cut', 'Ctrl+X');
		clipboard('paste', 'Ctrl+V');

		// Re-layout and redraw if OpenSlug fonts are loaded dynamically after startup.
		if (this.renderer && 'onFontLoaded' in this.renderer) {
			const prev = this.renderer.onFontLoaded;
			const onLoaded = (...args) => {
				prev?.(...args);
				canvas.onScaleChanged();
				canvas.invalidateChildren(true);
				canvas.redraw();
			};
			this.#prevFontLoaded = prev;
			this.#fontHook = onLoaded;
			this.renderer.onFontLoaded = onLoaded;
		}
	}

	// ------------------------------------------------------------------------------------------
	// platform services

	#installPlatform() {
		const el = this.inputElement;
		Platform.host = this;
		Platform.setCursor = cursor => {
			Platform.cursor = cursor;
			const target = Platform.host?.inputElement ?? el;
			const css = CURSORS[cursor] ?? 'default';
			// In an overlay the application owns the cursor while the pointer is over the scene.
			const host = Platform.host;
			if (host?.passThrough && !host.canvas.wantsPointer) {
				if (target.style.cursor === host._cursorSet) target.style.cursor = '';
				host._cursorSet = null;
				return;
			}
			if (target.style.cursor !== css) target.style.cursor = css;
			if (host) host._cursorSet = css;
		};
		Platform.setClipboardText = text => {
			Platform.clipboard = String(text);
			navigator.clipboard?.writeText(Platform.clipboard).catch(() => {});
			return true;
		};

		const pickWithInput = (configure, callback) => {
			const input = document.createElement('input');
			input.type = 'file';
			configure(input);
			input.addEventListener('change', () => {
				const file = input.files?.[0];
				if (!file) return;
				const folder = file.webkitRelativePath?.split('/')[0];
				callback(input.webkitdirectory ? { string: folder || file.name, data: [...input.files] } : { string: file.name, data: file });
			});
			input.click();
			return true;
		};
		Platform.fileOpen = (_name, _startPath, extension, callback) =>
			pickWithInput(input => { input.accept = acceptFor(extension); }, callback);
		Platform.folderOpen = (_name, _startPath, callback) => {
			const g = /** @type {any} */ (globalThis);
			if (g.showDirectoryPicker) {
				g.showDirectoryPicker().then(handle => callback({ string: handle.name, data: handle }), () => {});
				return true;
			}
			return pickWithInput(input => { input.webkitdirectory = true; }, callback);
		};
		Platform.fileSave = (name, startPath, _extension, callback) => {
			const g = /** @type {any} */ (globalThis);
			if (g.showSaveFilePicker) {
				g.showSaveFilePicker({ suggestedName: startPath || undefined }).then(handle => callback({ string: handle.name, data: handle }), () => {});
				return true;
			}
			const chosen = globalThis.prompt?.(name, startPath);
			if (chosen) callback({ string: chosen, data: null });
			return true;
		};
	}
}
