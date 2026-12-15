import { Color, Colors, CursorType, Pos } from '../core/types.js';
import { Event } from '../core/Event.js';
import { toFloats } from '../core/Utility.js';
import { Dialogs } from '../util/Dialogs.js';
import { Base } from './Base.js';
import { Label } from './Label.js';
import { Button } from './Button.js';
import { CheckBox } from './CheckBox.js';
import { ComboBox } from './ComboBox.js';
import { TextBox } from './TextBox.js';
import { Menu } from './Menu.js';
import { SplitterBar } from './Dragger.js';
import { TreeControl, TreeNode } from './Tree.js';
import { HSVColorPicker } from './Color.js';

/**
 * The editor in the value column of a property row (Gwen::Controls::Property::Base).
 * Values travel as strings, as in GWEN.
 */
export class PropertyBase extends Base {
	constructor(parent, name) {
		super(parent, name);
		this.height = 17;
		this.onChange = new Event();
	}
	get propertyValue() { return ''; }
	setPropertyValue(_value, _fireChangeEvents = false) {}
	get isEditing() { return false; }
	/** @protected */
	doChanged() { this.onChange.call(this, { string: this.propertyValue }); }
}

export class PropertyText extends PropertyBase {
	constructor(parent, name) {
		super(parent, name);
		const box = (this._textBox = new TextBox(this));
		box.dock = Pos.Fill;
		box.shouldDrawBackground = false;
		box.onTextChanged.add(() => this.doChanged());
	}
	get textBox() { return this._textBox; }
	get propertyValue() { return this._textBox.text; }
	setPropertyValue(value, fireChangeEvents = false) { this._textBox.setText(value, fireChangeEvents); }
	get isEditing() { return this._textBox.hasFocus; }
	get isHovered() { return super.isHovered || this._textBox.isHovered; }
}

export class PropertyCheckbox extends PropertyBase {
	constructor(parent, name) {
		super(parent, name);
		const box = (this._checkbox = new CheckBox(this));
		box.shouldDrawBackground = false;
		box.onCheckChanged.add(() => this.doChanged());
		box.tabable = true;
		box.keyboardInputEnabled = true;
		box.setPos(2, 1);
		this.height = 18;
	}
	get propertyValue() { return this._checkbox.checked ? '1' : '0'; }
	setPropertyValue(value, _fireChangeEvents = false) { this._checkbox.value = value; }
	get isEditing() { return this._checkbox.hasFocus; }
	get isHovered() { return super.isHovered || this._checkbox.isHovered; }
}

/** A drop-down; the property value is the *name* of the selected item. */
export class PropertyComboBox extends PropertyBase {
	constructor(parent, name) {
		super(parent, name);
		const combo = (this._comboBox = new ComboBox(this));
		combo.dock = Pos.Fill;
		combo.onSelection.add(() => this.doChanged());
		combo.shouldDrawBackground = false;
		this.height = 18;
	}
	get comboBox() { return this._comboBox; }
	get propertyValue() { return this._comboBox.selectedItem?.name ?? ''; }
	setPropertyValue(value, fireChangeEvents = false) { this._comboBox.selectItemByName(value, fireChangeEvents); }
	get isEditing() { return this._comboBox.hasFocus || this._comboBox.isMenuOpen; }
	get isHovered() { return super.isHovered || this._comboBox.isHovered; }
}

class ColourButton extends Button {
	constructor(parent) {
		super(parent);
		this.color = Colors.Black;
		this.text = '';
		this._menu = null;
	}
	get isMenuComponent() { return (!!this._menu && !this._menu.hidden) || super.isMenuComponent; }
	render(skin) {
		skin.renderer.setDrawColor(this.color);
		skin.renderer.drawFilledRect(0, 0, this._w, this._h);
	}
}

/** An "r g b" text value with a swatch that opens a colour picker. */
export class PropertyColorSelector extends PropertyText {
	constructor(parent, name) {
		super(parent, name);
		const button = (this._button = new ColourButton(this._textBox));
		button.dock = Pos.Right;
		button.width = 20;
		button.margin = [1, 1, 1, 2];
		button.onPress.add(this.#openPicker, this);
	}

	#openPicker() {
		if (this._button._menu && !this._button._menu.hidden) {
			this.canvas?.closeMenus();
			return;
		}
		this.canvas?.closeMenus();
		const menu = new Menu(this.canvas);
		this._button._menu = menu;
		menu.setSize(256, 180);
		menu.deleteOnClose = true;
		menu.iconMarginDisabled = true;
		menu.onMenuClosed.add(() => { if (this._button._menu === menu) this._button._menu = null; });
		const picker = new HSVColorPicker(menu);
		picker.dock = Pos.Fill;
		picker.setSize(256, 128);
		picker.setColor(Color.parse(this._textBox.text), false, true);
		picker.onColorChanged.add(() => {
			const c = picker.color;
			this._textBox.setText(`${c.r} ${c.g} ${c.b}`, false);
			this.doChanged();
		});
		menu.open();
	}

	setPropertyValue(value, fireChangeEvents = false) {
		super.setPropertyValue(value, fireChangeEvents);
		this.#syncSwatch();
	}

	#syncSwatch() {
		const rgb = toFloats(this._textBox.text, 3);
		if (rgb && this._button) this._button.color = new Color(rgb[0], rgb[1], rgb[2]);
		this.redraw();
	}

	doChanged() {
		super.doChanged();
		if (this._button) this.#syncSwatch();
	}
}

class PropertyBrowse extends PropertyText {
	constructor(parent, name) {
		super(parent, name);
		const button = new Button(this);
		button.dock = Pos.Right;
		button.text = '...';
		button.width = 20;
		button.margin = [1, 1, 1, 2];
		button.onPress.add(() => this.browse());
		this.dialogName = '';
	}
	/** @protected */
	_picked(info) { this._textBox.text = info.string; }
	browse() {}
}

export class PropertyFile extends PropertyBrowse {
	constructor(parent, name) {
		super(parent, name);
		this.dialogName = 'Find File';
		this.fileExtension = '*.*';
	}
	setExtension(ext) { this.fileExtension = ext; return this; }
	browse() { Dialogs.fileOpen(this.dialogName, this._textBox.text, this.fileExtension, info => this._picked(info)); }
}

export class PropertyFolder extends PropertyBrowse {
	constructor(parent, name) {
		super(parent, name);
		this.dialogName = 'Find Folder';
	}
	browse() { Dialogs.folderOpen(this.dialogName, this._textBox.text, info => this._picked(info)); }
}

class PropertyRowLabel extends Label {
	constructor(row) {
		super(row);
		this._row = row;
	}
	updateColours() {
		const row = this._row, k = this.skin.colors;
		this.textColor = this.disabled ? k.button.disabled
			: row?.isEditing ? k.properties.labelSelected
			: row?.isHovered ? k.properties.labelHover : k.properties.labelNormal;
	}
}

/** One name/value line of a Properties table. */
export class PropertyRow extends Base {
	constructor(parent, name) {
		super(parent, name);
		this._property = null;
		this._lastEditing = false;
		this._lastHover = false;
		/** Fires with `info.string` set to the new value. */
		this.onChange = new Event();
		const label = (this._label = new PropertyRowLabel(this));
		label.dock = Pos.Left;
		label.alignment = Pos.Left | Pos.Top;
		label.margin = [2, 2, 0, 0];
		label.ellipsis = true;
	}

	get label() { return this._label; }
	get property() { return this._property; }
	set property(prop) {
		this._property = prop;
		prop.setParent(this);
		prop.dock = Pos.Fill;
		prop.onChange.add(() => this.onChange.call(this, { string: prop.propertyValue }));
	}

	get value() { return this._property?.propertyValue ?? ''; }
	set value(v) { this._property?.setPropertyValue(v, true); }

	get isEditing() { return !!this._property?.isEditing; }
	get isHovered() { return super.isHovered || !!this._property?.isHovered; }

	think() {
		// The label's colour follows the row's state, which changes without telling the label.
		const editing = this.isEditing, hovered = this.isHovered;
		if (editing !== this._lastEditing || hovered !== this._lastHover) {
			this._lastEditing = editing;
			this._lastHover = hovered;
			this._label.redraw();
		}
	}

	render(skin) { skin.drawPropertyRow(this, this._label.right, this.isEditing, this.isHovered); }

	layout(_skin) {
		const table = this._parent;
		if (!(table instanceof Properties)) return;
		this._label.width = table.splitWidth;
		if (this._property) this.height = this._property.height;
	}
}

/** A two-column table of named, editable values (Gwen::Controls::Properties). */
export class Properties extends Base {
	constructor(parent, name) {
		super(parent, name);
		const bar = (this._splitter = new SplitterBar(this));
		bar.setPos(80, 0);
		bar.cursor = CursorType.SizeWE;
		bar.onDragged.add(() => this.invalidateChildren());
		bar.includeInSize = false;
	}

	/** Width of the name column. */
	get splitWidth() { return this._splitter.x; }
	set splitWidth(w) {
		this._splitter.x = Math.max(20, Math.round(w));
		this.invalidateChildren();
	}

	get rows() { return this.children.filter(c => c instanceof PropertyRow && !c.hidden); }

	/**
	 * Adds a row.
	 * @param {string} text the property's name
	 * @param {PropertyBase|string} [propOrValue] an editor, or the initial value for a text editor
	 * @param {string} [value] initial value when an editor is given
	 * @returns {PropertyRow}
	 */
	add(text, propOrValue = '', value = '') {
		let prop;
		if (propOrValue instanceof PropertyBase) {
			prop = propOrValue;
		} else {
			value = propOrValue;
			prop = new PropertyText(this);
		}
		const row = new PropertyRow(this);
		row.dock = Pos.Top;
		row.label.text = text;
		row.property = prop;
		prop.setPropertyValue(String(value), false);
		this._splitter.bringToFront();
		return row;
	}

	find(text) { return this.rows.find(row => row.label.text === text) ?? null; }

	clear() {
		for (const row of this.rows) {
			row.hidden = true;
			row.delayedDelete();
		}
	}

	postLayout(_skin) {
		if (this.sizeToChildren(false, true)) this.invalidateParent();
		this._splitter.setSize(3, this._h);
	}
}

class PropertyTreeNode extends TreeNode {
	constructor(parent, name) {
		super(parent, name);
		this._title.textColorOverride = this.skin.colors.properties.title;
	}
	render(skin) { skin.drawPropertyTreeNode(this, this._innerPanel.x, this._innerPanel.y); }
}

/** Property tables grouped under collapsible headings (Gwen::Controls::PropertyTree). */
export class PropertyTree extends TreeControl {
	/** Adds a group and returns its Properties table. */
	add(text) {
		const node = new PropertyTreeNode(this);
		node.text = text;
		node.dock = Pos.Top;
		const props = new Properties(node);
		props.dock = Pos.Top;
		return props;
	}

	find(text) {
		const node = this._innerPanel.getChildren().find(c => c instanceof PropertyTreeNode && c.text === text);
		return node?.getChildren().find(c => c instanceof Properties) ?? null;
	}
}
