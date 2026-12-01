import { CursorType } from './types.js';

/**
 * Process-wide interaction state. There is one mouse and one keyboard per
 * page, so – as in GWEN – hover and focus are global rather than per canvas.
 * Layout scheduling, by contrast, is per canvas (see Canvas.doLayout).
 */
export const State = {
	hoveredControl: null,
	keyboardFocus: null,
	mouseFocus: null,

	/**
	 * Monotonic counter behind change tracking. A control records the counter
	 * whenever its appearance may have changed (`_paintStamp`); a cached
	 * rendering of it is valid while the control's stamp is not newer than the
	 * counter value at which the cache was made.
	 */
	paintStamp: 1,
	/**
	 * While a canvas is being drawn: the newest redraw() stamp among the ancestors of the
	 * control being drawn. A rendering recorded before it is void, which is how redraw()
	 * reaches a whole subtree without visiting it.
	 */
	forced: 0,
	/**
	 * Lay out every visible control on every pass, as GWEN did, instead of only what was
	 * invalidated. For checking that the two agree (tools/fuzz.mjs --verify-layout).
	 */
	fullLayout: false,
};

/**
 * Host services (Gwen::Platform). A host such as DomHost replaces the members
 * it can do better; the defaults keep the library usable headless.
 */
export const Platform = {
	clipboard: '',
	cursor: CursorType.Normal,

	now() { return performance.now() / 1000; },
	setCursor(cursor) { this.cursor = cursor; },
	getClipboardText() { return this.clipboard; },
	setClipboardText(text) { this.clipboard = String(text); return true; },

	/** Each dialog calls back with `{ string: name, data: host object }`; returns false if unsupported. */
	fileOpen(_name, _startPath, _extension, _callback) { return false; },
	fileSave(_name, _startPath, _extension, _callback) { return false; },
	folderOpen(_name, _startPath, _callback) { return false; },
};

/** Optional global hooks (GWEN_HOOKSYSTEM). A hook returning true swallows the event. */
export const Hooks = {
	list: [],
	add(hook) { this.list.push(hook); },
	remove(hook) { this.list = this.list.filter(h => h !== hook); },
	call(name, ...args) {
		for (const hook of this.list) if (hook[name]?.(...args)) return true;
		return false;
	},
};
