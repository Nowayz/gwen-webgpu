import { Pos } from '../core/types.js';
import { Event } from '../core/Event.js';
import { Base } from './Base.js';
import { Button } from './Button.js';
import { ScrollControl } from './ScrollControl.js';

/** An entry inside a category; rows alternate between two colour sets. */
class CategoryButton extends Button {
	constructor(parent) {
		super(parent);
		this.alt = false;
		this.ellipsis = true;
		this.alignment = Pos.Left | Pos.CenterV;
	}

	get #colours() {
		const set = this.skin.colors.category[this.alt ? 'lineAlt' : 'line'];
		const selected = this.isArmed || this._toggleState;
		return selected ? [set.buttonSelected, set.textSelected] : this.isHovered ? [set.buttonHover, set.textHover] : [set.button, set.text];
	}

	render(skin) {
		skin.renderer.setDrawColor(this.#colours[0]);
		skin.renderer.drawFilledRect(0, 0, this._w, this._h);
	}

	updateColours() {
		// Runs during construction as well, before this class is initialised.
		if (this.alt !== undefined) this.textColor = this.#colours[1];
	}
}

class CategoryHeaderButton extends Button {
	constructor(parent) {
		super(parent);
		this.shouldDrawBackground = false;
		this.isToggle = true;
		this.ellipsis = true;
		this.alignment = Pos.Center;
	}
	updateColours() {
		const c = this.skin.colors.category;
		this.textColor = this.isArmed || this._toggleState ? c.headerClosed : c.header;
	}
}

/** A titled, collapsible group of selectable entries (Gwen::Controls::CollapsibleCategory). */
export class CollapsibleCategory extends Base {
	constructor(parent, name) {
		super(parent, name);
		/** The CollapsibleList this category belongs to, if any. */
		this.list = null;
		this.onSelection = new Event();
		const header = (this._header = new CategoryHeaderButton(this));
		header.text = 'Category Title';
		header.dock = Pos.Top;
		header.height = 20;
		header.onToggle.add(this.invalidate, this);
		this.set({ padding: [1, 0, 1, 5] });
		this.setSize(512, 512);
	}

	get text() { return this._header.text; }
	set text(t) { this._header.text = t; }

	get collapsed() { return this._header.toggleState; }
	set collapsed(b) { this._header.toggleState = b; }

	get entries() { return this.getChildren().filter(c => c instanceof CategoryButton); }

	/** Adds an entry and returns its button. */
	add(name) {
		const button = new CategoryButton(this);
		button.text = name;
		button.dock = Pos.Top;
		button.sizeToContents();
		button.setSize(button.width + 4, button.height + 4);
		button.padding = [5, 2, 2, 2];
		button.onPress.add(this.#entryPressed, this);
		return button;
	}

	#entryPressed(button) {
		if (this.list) this.list.unselectAll(); else this.unselectAll();
		button.toggleState = true;
		this.onSelection.call(this);
	}

	unselectAll() { for (const entry of this.entries) entry.toggleState = false; }
	get selected() { return this.entries.find(entry => entry.toggleState) ?? null; }

	render(skin) { skin.drawCategoryInner(this, this.collapsed); }

	postLayout(_skin) {
		if (this.collapsed) this.height = this._header.height; else this.sizeToChildren(false, true);
		let alt = true;
		for (const entry of this.entries) {
			entry.alt = alt;
			entry.updateColours();
			alt = !alt;
		}
	}
}

/** A scrolling stack of collapsible categories (Gwen::Controls::CollapsibleList). */
export class CollapsibleList extends ScrollControl {
	constructor(parent, name) {
		super(parent, name);
		this.onSelection = new Event();
		this.setScroll(false, true);
		this.autoHideBars = true;
		this.frame = 1;
	}

	// Categories are docked, yet the list still has to scroll when they outgrow it.
	get contentsAreDocked() { return false; }

	get categories() { return this.getChildren().filter(c => c instanceof CollapsibleCategory); }

	/**
	 * @param {string|CollapsibleCategory} nameOrCategory
	 * @returns {CollapsibleCategory}
	 */
	add(nameOrCategory) {
		let category;
		if (nameOrCategory instanceof CollapsibleCategory) {
			category = nameOrCategory;
		} else {
			category = new CollapsibleCategory(this);
			category.text = nameOrCategory;
		}
		category.setParent(this);
		category.dock = Pos.Top;
		category.margin = [2, 1, 3, 2];
		category.list = this;
		category.onSelection.add(() => this.onSelection.call(this, { control: category.selected }), this);
		return category;
	}

	unselectAll() { for (const category of this.categories) category.unselectAll(); }

	/** The selected entry button across all categories, or null. */
	get selected() {
		for (const category of this.categories) {
			const selected = category.selected;
			if (selected) return selected;
		}
		return null;
	}

	render(skin) { skin.drawCategoryHolder(this); }
}
