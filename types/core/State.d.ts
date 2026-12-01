/**
 * Process-wide interaction state. There is one mouse and one keyboard per
 * page, so – as in GWEN – hover and focus are global rather than per canvas.
 * Layout scheduling, by contrast, is per canvas (see Canvas.doLayout).
 */
export declare const State: {
    hoveredControl: any;
    keyboardFocus: any;
    mouseFocus: any;
    /**
     * Monotonic counter behind change tracking. A control records the counter
     * whenever its appearance may have changed (`_paintStamp`); a cached
     * rendering of it is valid while the control's stamp is not newer than the
     * counter value at which the cache was made.
     */
    paintStamp: number;
};
/**
 * Host services (Gwen::Platform). A host such as DomHost replaces the members
 * it can do better; the defaults keep the library usable headless.
 */
export declare const Platform: {
    clipboard: string;
    cursor: 0;
    now(): number;
    setCursor(cursor: any): void;
    getClipboardText(): string;
    setClipboardText(text: any): boolean;
    /** Each dialog calls back with `{ string: name, data: host object }`; returns false if unsupported. */
    fileOpen(_name: any, _startPath: any, _extension: any, _callback: any): boolean;
    fileSave(_name: any, _startPath: any, _extension: any, _callback: any): boolean;
    folderOpen(_name: any, _startPath: any, _callback: any): boolean;
};
/** Optional global hooks (GWEN_HOOKSYSTEM). A hook returning true swallows the event. */
export declare const Hooks: {
    list: any[];
    add(hook: any): void;
    remove(hook: any): void;
    call(name: any, ...args: any[]): boolean;
};
