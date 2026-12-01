/**
 * Makes control classes available to build() by name:
 * `registerTypes(G)` registers every class exported by the library.
 */
export declare function registerTypes(namespace: any): void;
/**
 * Builds controls from a plain description and returns the root.
 *
 *     const refs = {};
 *     build(canvas, {
 *       type: 'WindowControl', title: 'Export', bounds: [40, 40, 320, 180], name: 'export',
 *       children: [
 *         { type: 'Label', text: 'File name', dock: 'Top' },
 *         { type: 'TextBox', name: 'file', dock: 'Top', text: 'scene.glb' },
 *         { type: 'ComboBox', dock: 'Top', items: ['glTF', 'OBJ'], on: { selection: c => … } },
 *         { type: 'Button', text: 'Export', dock: 'Bottom', on: { press: () => save(refs.file.text) } },
 *       ],
 *     }, refs);
 *
 * Keys of a description:
 *  - type: a class, a ControlFactory name, or a name registered with registerTypes()
 *  - any property of the control (`dock`, `margin`, `text`, `tabable`, …); dock and alignment take
 *    names ("Fill", "Left|CenterV"), colours any colour value; a method name calls it ({ setRange: [0, 1] })
 *  - bounds [x, y, w, h], pos [x, y], size [w, h]
 *  - on: { eventName: handler }, with or without the "on" prefix
 *  - items: entries for list-like controls (ComboBox, ListBox, Menu): strings or { text, name }
 *  - children: nested descriptions; in a TabControl, a child with `tab: 'Caption'` becomes a page
 *  - name: also stores the control in `refs` under that name; ref: a function called with the control
 *  - init: a function called with the control once it is built
 */
export declare function build(parent: any, spec: any, refs?: {}): any;
