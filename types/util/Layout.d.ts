import { DockBase } from '../controls/Tab.js';
/**
 * Saves and restores an arrangement: which tab sits in which dock, dock
 * sizes, the active tabs, and the position, size and visibility of windows.
 * The state is plain JSON, ready for localStorage.
 *
 *     localStorage.layout = JSON.stringify(Layout.save(canvas, dockBase));
 *     Layout.restore(canvas, JSON.parse(localStorage.layout), dockBase);
 *
 * Tabs are matched by their page's name (else the caption) and windows by
 * name (else title), so give them stable names.
 */
export declare const Layout: {
    /** @param {DockBase} [dock] the root dock, if the GUI uses docking */
    save(canvas: any, dock?: DockBase): {
        version: number;
        dock: {
            tabs: any;
            active: number;
            size: any;
            hidden: any;
            children: {};
        };
        windows: {};
    };
    restore(canvas: any, state: any, dock?: any): boolean;
};
