import { ControlList } from '../core/ControlList.js';
import { ControlFactory, FACTORY_KEY } from './ControlFactory.js';

/**
 * Serialises control trees built through ControlFactory (Gwen::ImportExport).
 * Only controls created by a factory are saved; anything in between (inner
 * panels, internal parts of composite controls) is looked through.
 */

/** The nearest descendants of `root` that were created by a factory. */
export function getExportableChildren(root, list = new ControlList()) {
	for (const child of root.children) {
		if (child.userData.has(FACTORY_KEY)) list.add(child);
		else getExportableChildren(child, list);
	}
	return list;
}

/** The GWEN Designer JSON layout: { Controls: { Type, Properties, Children: [...] } }. */
export const DesignerFormat = {
	name: 'Designer',
	canImport: true,
	canExport: true,

	/** @returns a plain object ready for JSON.stringify */
	exportTree(root) {
		const node = { Type: root.typeName };
		const factory = root.userData.get(FACTORY_KEY);
		if (factory) {
			node.Type = factory.name;
			const page = factory.getParentPage(root);
			if (page !== 0) node.Page = page;
			node.Properties = {};
			for (const prop of factory.allProperties) {
				if (prop.name in node.Properties) continue;
				node.Properties[prop.name] = prop.numCount
					? Object.fromEntries(prop.numNames.map((n, i) => [n, prop.numGet(root, i)]))
					: prop.getValue(root);
			}
		}
		const children = getExportableChildren(root).list;
		if (children.length) node.Children = children.map(child => this.exportTree(child));
		return node;
	},

	export(root) { return JSON.stringify({ Controls: this.exportTree(root) }, null, '\t'); },

	/** Applies `tree` to `root` and recreates its children. */
	importTree(root, tree) {
		const factory = root.userData.get(FACTORY_KEY) ?? ControlFactory.find('Base');
		for (const [name, value] of Object.entries(tree.Properties ?? {})) {
			const prop = factory.getProperty(name);
			if (!prop) continue;
			if (value !== null && typeof value === 'object') {
				for (const [component, number] of Object.entries(value)) prop.numSetByName(root, component, Number(number));
			} else {
				prop.setValue(root, String(value));
			}
		}
		for (const child of tree.Children ?? []) {
			const childFactory = ControlFactory.find(child.Type);
			const control = childFactory?.createInstance(root);
			if (!control) continue;
			factory.addChild(root, control, child.Page ?? 0);
			control.mouseInputEnabled = true;
			control.userData.set(FACTORY_KEY, childFactory);
			this.importTree(control, child);
		}
	},

	/** @param {string|object} json text produced by export(), or the parsed object */
	import(root, json) {
		const data = typeof json === 'string' ? JSON.parse(json) : json;
		if (data?.Controls) this.importTree(root, data.Controls);
	},
};

export const ImportExport = {
	list: [DesignerFormat],
	register(format) { this.list.push(format); },
	find(name) { return this.list.find(f => f.name === name) ?? null; },
};
