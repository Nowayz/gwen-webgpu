import { Color, Colors, Point, Pos } from '../core/types.js';
import { Event } from '../core/Event.js';
import { Platform } from '../core/State.js';
import { Anim, AnimPosX, Animation } from '../core/Anim.js';
import { Dialogs } from '../util/Dialogs.js';
import { Base } from './Base.js';
import { Label } from './Label.js';
import { Button } from './Button.js';
import { TextBox } from './TextBox.js';

/** A solid marker, e.g. the tab drop indicator. */
export class Highlight extends Base {
	render(skin) { skin.drawHighlight(this); }
}

/** A filled rectangle (Gwen::Controls::Rectangle). */
export class Rectangle extends Base {
	constructor(parent, name) {
		super(parent, name);
		this._color = Colors.White;
	}
	get color() { return this._color; }
	set color(c) { this._color = c; this.redraw(); }
	render(skin) {
		skin.renderer.setDrawColor(this._color);
		skin.renderer.drawFilledRect(0, 0, this._w, this._h);
	}
}

/** A captioned frame around a group of controls (Gwen::Controls::GroupBox). */
export class GroupBox extends Label {
	constructor(parent, name) {
		super(parent, name);
		this.innerMargin = 6;
		this.mouseInputEnabled = true;
		this.set({ textPadding: [10, 0, 10, 0] });
		this.ellipsis = true;
		this.alignment = Pos.Top | Pos.Left;
		this._innerPanel = new Base(this);
		this._innerPanel.dock = Pos.Fill;
	}
	// Route padding to the inner content panel so `groupBox.padding = ...` never pushes the title out of its border notch.
	get padding() { return this._innerPanel ? this._innerPanel.padding : super.padding; }
	set padding(p) { if (this._innerPanel) this._innerPanel.padding = p; else super.padding = p; }
	layout(skin) {
		const m = this.innerMargin;
		this._innerPanel.margin = [m, Math.trunc(this.textHeight / 2) + m, m, m];
		super.layout(skin);
	}
	render(skin) {
		const start = this.textX + this._text.padding.left;
		skin.drawGroupBox(this, start, this.textHeight, this._text.shownWidth(skin));
	}
}

class ProgressBarThink extends Animation {
	#last = 0;
	think() {
		const now = Platform.now();
		this.control.cycleThink(Math.min(Math.max(now - this.#last, 0), 0.3));
		this.#last = now;
	}
}

/** A progress indicator; `value` runs from 0 to 1 (Gwen::Controls::ProgressBar). */
export class ProgressBar extends Label {
	constructor(parent, name) {
		super(parent, name);
		this._progress = 0;
		this.horizontal = true;
		/** Show the percentage as text. */
		this.autoLabel = true;
		/** Fractions per second; non-zero makes the bar cycle continuously. */
		this.cycleSpeed = 0;
		this.mouseInputEnabled = true;
		this.setBounds(0, 0, 128, 32);
		this.set({ textPadding: [3, 3, 3, 3] });
		this.alignment = Pos.Center;
		Anim.add(this, new ProgressBarThink());
	}

	setVertical() { this.horizontal = false; }
	setHorizontal() { this.horizontal = true; }

	get value() { return this._progress; }
	set value(v) {
		this._progress = Math.min(Math.max(Number(v) || 0, 0), 1);
		if (this.autoLabel) this.text = `${Math.trunc(this._progress * 100)}%`;
		this.redraw();
	}

	cycleThink(delta) {
		if (this.cycleSpeed === 0 || !this.visible) return;
		this._progress += this.cycleSpeed * delta;
		if (this._progress < 0) this._progress += 1;
		if (this._progress > 1) this._progress -= 1;
		this.redraw();
	}

	postLayout(skin) {
		super.postLayout(skin);
		// A percentage with its ends cut off reads as another number: a bar too small for
		// its text (an upright one, usually) shows none.
		const fits = this._text.width <= this._w && this._text.height <= this._h;
		if (this._text.hidden === fits) this._text.hidden = !fits;
	}

	render(skin) { skin.drawProgressBar(this, this.horizontal, this._progress); }
}

/**
 * Text made of differently coloured / sized runs that wraps to the control's
 * width (Gwen::Controls::RichLabel).
 */
export class RichLabel extends Base {
	constructor(parent, name) {
		super(parent, name);
		/** @type {{ text?: string, color?: Color, font?: object, newline?: boolean }[]} */
		this._blocks = [];
		this._needsRebuild = false;
	}

	addLineBreak() {
		this._blocks.push({ newline: true });
		this._needsRebuild = true;
		this.invalidate();
	}

	addText(text, color = this.skin.colors.label.default, font = null) {
		if (!text) return;
		String(text).split('\n').forEach((line, i) => {
			if (i > 0) this._blocks.push({ newline: true });
			this._blocks.push({ text: line, color, font });
		});
		this._needsRebuild = true;
		this.invalidate();
	}

	clear() {
		this._blocks = [];
		this.disposeChildren();
	}

	sizeToChildren(w = true, h = true) {
		this.#rebuild();
		return super.sizeToChildren(w, h);
	}

	layout(skin) {
		super.layout(skin);
		if (this._needsRebuild) this.#rebuild();
	}

	onBoundsChanged(ox, oy, ow, oh) {
		super.onBoundsChanged(ox, oy, ow, oh);
		if (this._w !== ow && this._blocks?.length) {
			this._needsRebuild = true;
			this.invalidate();
		}
	}

	/** Lays the runs out as one label per unbroken piece of text. */
	#rebuild() {
		this._needsRebuild = false;
		this.disposeChildren();
		const renderer = this.skin.renderer, width = this._w;
		let x = 0, y = 0, lineHeight = -1;
		const newline = () => { x = 0; y += Math.max(lineHeight, 0); };

		for (const block of this._blocks) {
			if (block.newline) { newline(); continue; }
			const font = block.font ?? this.skin.defaultFont;
			const offsets = renderer.textOffsets(font, block.text);
			if (lineHeight < 0) lineHeight = renderer.measureText(font, ' ').y;
			const emit = (from, to) => {
				let piece = block.text.substring(from, to);
				if (x === 0) piece = piece.replace(/^ +/, '');
				if (!piece) return;
				const label = new Label(this);
				label.text = piece;
				label.textColor = block.color;
				label.font = font;
				label.sizeToContents();
				label.setPos(x, y);
				x += label.width;
			};
			// Greedy wrap on spaces, measured from the prefix widths.
			const text = block.text;
			let start = 0, lastBreak = -1, i = 0;
			while (i < text.length) {
				if (x + offsets[i + 1] - offsets[start] > width) {
					if (lastBreak > start) {
						emit(start, lastBreak);
						start = lastBreak;
					} else if (x === 0 && i > start) {
						// A single word wider than the control: break inside it.
						emit(start, i);
						start = i;
					} else if (x === 0) {
						// A single character wider than the control: nothing better to do.
						i++;
						continue;
					}
					lastBreak = -1;
					newline();
					continue;
				}
				if (text[i] === ' ') lastBreak = i + 1;
				i++;
			}
			emit(start, block.text.length);
		}
	}
}

/** A wizard: numbered pages with Back / Next / Finish buttons (Gwen::Controls::PageControl). */
export class PageControl extends Base {
	static MaxPages = 64;

	constructor(parent, name) {
		super(parent, name);
		this._pages = [];
		this._pageCount = 0;
		this._current = -1;
		/** Replace Next with Finish on the last page. */
		this.useFinishButton = true;
		this.onPageChanged = new Event();
		this.onFinish = new Event();

		const bar = new Base(this);
		bar.dock = Pos.Bottom;
		bar.setSize(24, 24);
		bar.margin = [10, 10, 10, 10];
		const button = (text, action) => {
			const b = new Button(bar);
			b.text = text;
			b.dock = Pos.Right;
			b.onPress.add(action, this);
			b.width = 70;
			return b;
		};
		this.finishButton = button('Finish', this.finish);
		this.finishButton.margin = [4, 0, 0, 0];
		this.finishButton.hide();
		this.nextButton = button('Next >', this.nextPage);
		this.nextButton.margin = [4, 0, 0, 0];
		this.backButton = button('< Back', this.previousPage);
		this.label = new Label(bar);
		this.label.dock = Pos.Fill;
		this.label.alignment = Pos.Left | Pos.CenterV;
	}

	get pageCount() { return this._pageCount; }
	set pageCount(n) {
		n = Math.min(n, PageControl.MaxPages);
		for (let i = this._pages.length; i < n; i++) {
			const page = new Base(this);
			page.dock = Pos.Fill;
			this._pages.push(page);
		}
		this._pageCount = n;
		this._current = -1;
		for (const page of this._pages) page.hide();
		this.showPage(0);
	}

	get pageNumber() { return this._current; }
	getPage(i) { return this._pages[i] ?? null; }
	get currentPage() { return this.getPage(this._current); }

	showPage(i) {
		if (this._current === i) return;
		const page = this._pages[i];
		if (page) {
			page.show();
			page.dock = Pos.Fill;
		}
		this._current = i;
		const last = i >= this._pageCount - 1;
		this.backButton.disabled = i === 0;
		this.nextButton.disabled = last;
		this.label.text = `Page ${i + 1} of ${this._pageCount}`;
		if (this.useFinishButton) {
			this.nextButton.hidden = last;
			this.finishButton.hidden = !last;
		}
		this.onPageChanged.call(this, { integer: i, control: page });
	}

	#slide(to, outTo, inFrom, seconds) {
		const leaving = this.currentPage;
		if (leaving) {
			leaving.dock = Pos.None;
			Anim.add(leaving, new AnimPosX(leaving.x, outTo, seconds, true, 0, -1));
		}
		this.showPage(to);
		const entering = this.currentPage;
		if (entering) {
			entering.dock = Pos.None;
			entering.setBounds(inFrom, leaving?.y ?? 0, leaving?.width ?? this._w, leaving?.height ?? this._h);
			Anim.add(entering, new AnimPosX(inFrom, 0, seconds, false, 0, -1)).onFinish = function () {
				this.control.setPos(0, this.control.y);
				this.control.hidden = false;
				this.control.dock = Pos.Fill;
			};
		}
	}

	nextPage() { if (this._current < this._pageCount - 1) this.#slide(this._current + 1, -this._w, this._w, 0.2); }
	previousPage() { if (this._current > 0) this.#slide(this._current - 1, this._w, -this._w, 0.3); }
	finish() { this.onFinish.call(this); }
}

/** A text strip docked to the bottom of its parent (Gwen::Controls::StatusBar). */
export class StatusBar extends Label {
	constructor(parent, name) {
		super(parent, name);
		this.height = 22;
		this.dock = Pos.Bottom;
		this.set({ padding: [2, 2, 2, 2] });
		this.alignment = Pos.Left | Pos.CenterV;
		// A status line longer than the bar ends in "…" rather than in half a letter.
		this.ellipsis = true;
	}
	/** Embeds a control at the left or right end of the bar. */
	addControl(control, right) {
		control.setParent(this);
		control.dock = right ? Pos.Right : Pos.Left;
	}
	render(skin) { skin.drawStatusBar(this); }
}

/** Icon button for a ToolBarStrip; only draws its frame while hovered. */
export class ToolBarButton extends Button {
	constructor(parent, name) {
		super(parent, name);
		this.setSize(20, 20);
		this.dock = Pos.Left;
	}
	get shouldDrawBackground() { return this.isHovered; }
	set shouldDrawBackground(_v) {}
}

export class ToolBarStrip extends Base {
	constructor(parent, name) {
		super(parent, name);
		this.setSize(25, 25);
		this.set({ padding: [2, 2, 2, 2] });
	}
	render(skin) { skin.drawMenuStrip(this); }
	/** @returns {ToolBarButton} */
	add(text, icon) {
		const button = new ToolBarButton(this);
		button.setToolTip(text);
		button.setImage(icon);
		return button;
	}
}

/** Wraps a control with a caption on its left (Gwen::Controls::FieldLabel). */
export class FieldLabel extends Label {
	/** Puts `control` into a new FieldLabel that takes over its place and docking. */
	static setup(control, text) {
		const label = new FieldLabel(control.parent);
		label.text = text;
		label.setSize(control.width, control.height);
		label.dock = control.dock;
		label.field = control;
		return label;
	}

	constructor(parent, name) {
		super(parent, name);
		this._field = null;
		this.set({ margin: [0, 1, 0, 1] });
		this.alignment = Pos.CenterV | Pos.Left;
	}

	get field() { return this._field; }
	set field(control) {
		control.setParent(this);
		control.dock = Pos.Right;
		this._field = control;
	}

	layout(skin) {
		if (this._field) this._field.width = this._w - 70;
		super.layout(skin);
	}
}

/** A text box plus a browse button. Base of FilePicker and FolderPicker. */
class PathPicker extends Base {
	constructor(parent, name) {
		super(parent, name);
		this._button = new Button(this);
		this._button.dock = Pos.Right;
		this._button.margin = [2, 0, 0, 0];
		this._button.text = '..';
		this._button.setSize(20, 20);
		this._button.onPress.add(() => this.browse());
		this._textBox = new TextBox(this);
		this._textBox.dock = Pos.Fill;
		this.onPathChanged = new Event();
		/** The host object behind the last pick (a File or file-system handle in the browser). */
		this.pickedData = null;
		this.setSize(100, 20);
	}

	get path() { return this._textBox.text; }
	set path(value) {
		this._textBox.text = value;
		this._textBox.moveCaretToEnd();
		this.onPathChanged.call(this);
	}
	get value() { return this.path; }
	set value(v) { this.path = v; }

	/** @protected */
	_picked(info) {
		this.pickedData = info.data ?? null;
		this.path = info.string;
	}
	browse() {}
}

export class FilePicker extends PathPicker {
	constructor(parent, name) {
		super(parent, name);
		/** Filter in GWEN form, e.g. "Images | *.png;*.jpg". */
		this.fileType = 'Any Type | *.*';
		this.onFileChanged = this.onPathChanged;
	}
	get fileName() { return this.path; }
	set fileName(v) { this.path = v; }
	browse() { Dialogs.fileOpen('Open File', this.path, this.fileType, info => this._picked(info)); }
}

export class FolderPicker extends PathPicker {
	constructor(parent, name) {
		super(parent, name);
		this.browseName = 'Find Folder';
		this.onFolderChanged = this.onPathChanged;
	}
	get folder() { return this.path; }
	set folder(v) { this.path = v; }
	browse() { Dialogs.folderOpen(this.browseName, this.path, info => this._picked(info)); }
}

/** Aligns every undocked child the same way (Gwen::Controls::Layout::Position). */
export class LayoutPosition extends Base {
	constructor(parent, name) {
		super(parent, name);
		this._position = Pos.Left | Pos.Top;
	}
	get childPosition() { return this._position; }
	set childPosition(p) {
		if (this._position === p) return;
		this._position = p;
		this.invalidate();
	}
	postLayout(_skin) {
		for (const child of this.children) if (child.dock === Pos.None) child.position(this._position);
	}
}

/** Centres its undocked children. */
export class LayoutCenter extends LayoutPosition {
	constructor(parent, name) {
		super(parent, name);
		this._position = Pos.Center;
	}
}

/** Flows its undocked children into a grid of fixed-size tiles (Gwen::Controls::Layout::Tile). */
export class LayoutTile extends Base {
	constructor(parent, name) {
		super(parent, name);
		this.dock = Pos.Fill;
		this._tile = new Point(22, 22);
	}
	setTileSize(w, h) {
		this._tile = new Point(w, h);
		this.invalidate();
	}
	postLayout(_skin) {
		const b = this.innerBounds, t = this._tile;
		let x = b.x, y = b.y;
		for (const child of this.children) {
			if (child.dock !== Pos.None) continue;
			child.setPos(x + t.x / 2 - child.width / 2, y + t.y / 2 - child.height / 2);
			x += t.x;
			if (x + t.x > b.x + b.w) {
				x = b.x;
				y += t.y;
			}
		}
	}
}

/**
 * Lays its undocked children out in a row and starts a new row whenever the next one does
 * not fit, the way words fill a paragraph: a tool bar that wraps in a narrow panel instead
 * of having its end cut off.
 *
 * The control is as tall as its rows need, so dock it to the top or bottom of what it
 * belongs to. Per child, optionally:
 *  - `flowStretch = true` – the child takes the space left over in its row;
 *  - `flowBasis = n` – the width it needs before it is stretched (default: 0 for a
 *    stretching child, else its width);
 *  - `flowKeepWithNext = true` – never separated from the next child by a row break
 *    (a caption and its field);
 *  - `flowFullRow = true` – the child has a row to itself, as wide as the control.
 *
 * A child that stretches or has a `flowBasis` is never wider than the control: alone on its
 * row and still too wide, it is made as wide as the row instead of being cut off.
 *
 * These are plain properties: after changing one on a flow that is already showing, call
 * invalidate() on the flow.
 */
export class LayoutFlow extends Base {
	constructor(parent, name) {
		super(parent, name);
		/** Space between neighbours in a row, and between rows. */
		this.gap = 4;
		this.rowGap = 4;
		/** Rows start at the left (Pos.Left) or end at the right (Pos.Right). */
		this.align = Pos.Left;
		/** Where children of different heights sit in their row: Pos.Top, Pos.CenterV or Pos.Bottom. */
		this.rowAlign = Pos.CenterV;
		/** Grow and shrink to the height of the rows. */
		this.fitHeight = true;
		/** Number of rows at the last layout. */
		this.rowCount = 0;
	}

	postLayout(_skin) {
		const pad = this._padding, width = this._w - pad.left - pad.right, gap = this.gap;
		const basis = c => c.flowBasis ?? (c.flowStretch ? 0 : c.width);
		// Children that must stay together form one unit.
		const units = [];
		let open = null;
		for (const child of this.children) {
			if (child.hidden || child.dock !== Pos.None) continue;
			if (open) open.push(child); else units.push((open = [child]));
			if (!child.flowKeepWithNext) open = null;
		}
		const unitWidth = unit => unit.reduce((w, c) => w + basis(c), 0) + gap * (unit.length - 1);

		let y = pad.top, rows = 0;
		const place = row => {
			const used = row.reduce((w, c) => w + basis(c), 0) + gap * (row.length - 1);
			const stretching = row.filter(c => c.flowStretch), spare = Math.max(0, width - used);
			const height = row.reduce((h, c) => Math.max(h, c.height), 0);
			let x = pad.left + (stretching.length === 0 && this.align === Pos.Right ? spare : 0), share = spare;
			for (const c of row) {
				let w = basis(c);
				if (c.flowStretch) {
					// The spare room is split evenly; the last one takes what rounding left.
					const extra = c === stretching.at(-1) ? share : Math.floor(spare / stretching.length);
					share -= extra;
					w += extra;
				}
				if (row.length === 1) {
					if (c.flowFullRow) w = width;
					// Alone in its row and still too wide: narrower rather than cut off, where
					// the width is the flow's to set.
					else if (c.flowStretch || c.flowBasis !== undefined) w = Math.min(w, width);
				}
				const slack = height - c.height;
				const dy = this.rowAlign === Pos.Top ? 0 : this.rowAlign === Pos.Bottom ? slack : Math.round(slack / 2);
				c.setBounds(x, y + dy, Math.max(1, w), c.height);
				x += w + gap;
			}
			y += height + this.rowGap;
			rows++;
		};
		let row = [], x = 0;
		for (const unit of units) {
			const w = unitWidth(unit), alone = unit.some(c => c.flowFullRow);
			if (row.length && (alone || x + w > width)) {
				place(row);
				row = [];
				x = 0;
			}
			row.push(...unit);
			x += w + gap;
			if (alone) {
				place(row);
				row = [];
				x = 0;
			}
		}
		if (row.length) place(row);
		this.rowCount = rows;
		const total = Math.max(1, (rows ? y - this.rowGap : pad.top) + pad.bottom);
		if (this.fitHeight && !(this._dock & (Pos.Fill | Pos.Left | Pos.Right)) && this._h !== total) {
			this.height = total;
			this.invalidateParent();
		}
	}
}
