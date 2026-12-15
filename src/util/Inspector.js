import { Pos } from '../core/types.js';
import { Hooks, Platform, State } from '../core/State.js';
import { Anim, AnimCallback } from '../core/Anim.js';
import { Button } from '../controls/Button.js';
import { Label } from '../controls/Label.js';
import { PropertyComboBox, PropertyTree } from '../controls/Properties.js';
import { TreeView } from '../controls/TreeView.js';
import { WindowControl } from '../controls/Window.js';
import { ControlFactory, FACTORY_KEY } from './ControlFactory.js';

/** Controls belonging to inspectors, left out of the tree they show. */
const internal = new WeakSet();

const describe = c => `${c.constructor.name}${c.name ? ` "${c.name}"` : ''}${c.hidden ? ' (hidden)' : ''}`;

const findFactory = control => {
	const tagged = control.userData?.get(FACTORY_KEY);
	if (tagged) return tagged;
	for (let proto = Object.getPrototypeOf(control); proto; proto = Object.getPrototypeOf(proto)) {
		const f = ControlFactory.find(proto.constructor?.name);
		if (f) return f;
	}
	return ControlFactory.find('Base');
};

/**
 * A window for looking inside a running GUI: the control tree, the
 * properties of the selected control (editable where a ControlFactory knows
 * them), a picker that selects whatever is clicked, and renderer statistics.
 *
 *     Inspector.attach(canvas);   // Ctrl+Shift+I shows and hides it
 */
export class Inspector {
	/** Creates an inspector for `canvas`, toggled by `shortcut`. */
	static attach(canvas, { shortcut = 'Ctrl+Shift+I', visible = false } = {}) {
		const inspector = new Inspector(canvas);
		canvas.addAccelerator(shortcut, () => inspector.toggle());
		if (!visible) inspector.window.hide();
		return inspector;
	}

	constructor(canvas) {
		this.canvas = canvas;
		this.selected = null;
		this.picking = false;
		this._hovered = null;

		const win = (this.window = new WindowControl(canvas));
		win.name = 'gwen-inspector';
		win.title = 'Inspector';
		win.setBounds(Math.max(0, canvas.width - 380), 20, 360, Math.min(560, canvas.height - 40));
		internal.add(win);

		const bar = new Label(win);
		bar.dock = Pos.Top;
		bar.height = 24;
		bar.margin = [0, 0, 0, 4];
		const pick = (this._pick = new Button(bar));
		pick.text = 'Pick';
		pick.isToggle = true;
		pick.dock = Pos.Left;
		pick.width = 50;
		pick.toolTip = 'Click a control to select it';
		pick.onToggle.add(() => { this.picking = pick.toggleState; this.canvas.redraw(); });
		const refresh = new Button(bar);
		refresh.text = 'Refresh';
		refresh.dock = Pos.Left;
		refresh.margin = [4, 0, 0, 0];
		refresh.width = 60;
		refresh.onPress.add(() => this.refresh());
		const stats = (this._stats = new Label(bar));
		stats.dock = Pos.Fill;
		stats.alignment = Pos.Right | Pos.CenterV;
		stats.makeColorDim();

		const tree = (this.tree = new TreeView(win));
		tree.dock = Pos.Top;
		tree.height = 220;
		tree.margin = [0, 0, 0, 4];
		tree.setModel(canvas, {
			children: c => c.children.filter(x => !internal.has(x)),
			text: describe,
		});
		tree.onSelect.add((_t, { node }) => this.#show(node));

		this.props = new PropertyTree(win);
		this.props.dock = Pos.Fill;

		// Picking: the click selects instead of reaching the control.
		this._hook = {
			onControlClicked: control => {
				if (!this.picking || this.window.contains(control)) return false;
				this.select(control);
				this._pick.toggleState = false;
				return true;
			},
		};
		Hooks.add(this._hook);

		this._overlay = skin => {
			const mark = (c, picked) => {
				if (!c || c.disposed || !c.visible) return;
				const p = c.localPosToCanvas(0, 0);
				skin.drawInspectorHighlight(p.x, p.y, c.width, c.height, picked);
			};
			if (this.picking) mark(this._hovered, false);
			if (this.window.visible) mark(this.selected, true);
		};
		canvas.overlays.push(this._overlay);

		let nextStats = 0;
		this._timer = Anim.add(win, new AnimCallback(() => {
			if (this.picking && State.hoveredControl !== this._hovered && !this.window.contains(State.hoveredControl)) {
				this._hovered = State.hoveredControl;
				canvas.redraw();
			}
			const now = Platform.now();
			if (now >= nextStats && win.visible) {
				nextStats = now + 0.5;
				const s = canvas.skin.renderer.stats ?? {};
				const replay = s.quads ? Math.round((100 * (s.replayed ?? 0)) / s.quads) : 0;
				stats.text = `${s.quads ?? 0} quads · ${s.drawCalls ?? 0} draw${s.drawCalls === 1 ? '' : 's'} · ${replay}% replayed`;
			}
			return !win.disposed;
		}));
	}

	toggle() {
		if (this.window.hidden) this.window.show(); else this.window.hide();
		this.canvas.redraw();
	}

	/** Re-reads the control tree. */
	refresh() {
		this.tree.refresh();
		if (this.selected) this.#show(this.selected);
	}

	/** Selects `control`, revealing it in the tree. */
	select(control) {
		this.selected = control;
		if (this.window.hidden) this.window.show();
		this.tree.select(control);
		this.canvas.redraw();
	}

	#show(control) {
		this.selected = control;
		this.canvas.redraw();
		const props = this.props;
		props.clear();
		if (!control) return;
		const info = props.add('Control');
		info.splitWidth = 115;
		const p = control.localPosToCanvas(0, 0);
		const ro = (name, value) => {
			const row = info.add(name, String(value));
			row.disabled = true;
		};
		ro('Type', control.constructor.name);
		ro('Canvas position', `${Math.round(p.x)} ${Math.round(p.y)}`);
		ro('Children', control.children.length);
		ro('Visible', control.visible);
		ro('Mouse / keyboard', `${control.mouseInputEnabled} / ${control.keyboardInputEnabled}`);
		ro('Tab index', `${control.tabable ? control.tabIndex : '–'}`);
		ro('Opacity', control.opacity);
		const factory = findFactory(control);
		if (!factory) return;
		const editable = props.add(`${factory.name} properties`);
		editable.splitWidth = 115;
		for (const prop of factory.allProperties) {
			let value;
			try {
				value = prop.getValue(control);
			} catch {
				continue;
			}
			const str = String(value ?? '');
			let row;
			if (prop.options?.length) {
				const combo = new PropertyComboBox(editable);
				internal.add(combo.comboBox._menu);
				for (const opt of prop.options) combo.comboBox.addItem(opt, opt);
				row = editable.add(prop.name, combo, str);
			} else {
				row = editable.add(prop.name, str);
			}
			row.onChange.add((_r, { string }) => {
				prop.setValue(control, string);
				this.canvas.redraw();
			});
		}
	}

	dispose() {
		Hooks.remove(this._hook);
		const i = this.canvas.overlays.indexOf(this._overlay);
		if (i >= 0) this.canvas.overlays.splice(i, 1);
		this.window.dispose();
	}
}
