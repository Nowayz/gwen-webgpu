import { Color, Colors, Pos, clamp } from '../core/types.js';
import { Event } from '../core/Event.js';
import { State } from '../core/State.js';
import { Base } from './Base.js';
import { Label } from './Label.js';
import { TextBoxNumeric } from './TextBox.js';
import { HorizontalSlider } from './Slider.js';
import { GroupBox } from './Misc.js';

const HUE_STOPS = [0, 60, 120, 180, 240, 300, 360].map(h => Color.fromHSV(h, 1, 1));

/** The saturation/value square of an HSV picker (Gwen::Controls::ColorLerpBox). */
export class ColorLerpBox extends Base {
	constructor(parent, name) {
		super(parent, name);
		this._hue = 0;
		this._cursorX = 0;
		this._cursorY = 0;
		this._depressed = false;
		this.onSelectionChanged = new Event();
		this.setSize(128, 128);
		this.setColor(new Color(255, 128, 0));
	}

	getColorAtPos(x, y) { return Color.fromHSV(this._hue, clamp(x / this._w, 0, 1), clamp(1 - y / this._h, 0, 1)); }
	get selectedColor() { return this.getColorAtPos(this._cursorX, this._cursorY); }

	/** @param onlyHue keep the cursor where it is and only change the hue */
	setColor(color, onlyHue = true) {
		const hsv = color.toHSV();
		this._hue = hsv.h;
		if (!onlyHue) {
			this._cursorX = hsv.s * this._w;
			this._cursorY = (1 - hsv.v) * this._h;
		}
		this.redraw();
		this.onSelectionChanged.call(this);
	}

	onMouseMoved(x, y) {
		if (!this._depressed) return;
		const p = this.canvasPosToLocal(x, y);
		this._cursorX = clamp(p.x, 0, this._w);
		this._cursorY = clamp(p.y, 0, this._h);
		this.redraw();
		this.onSelectionChanged.call(this);
	}

	get capturesTouchDrag() { return this._depressed; }
	onCaptureLost() { this._depressed = false; }
	onMouseClickLeft(x, y, down) {
		if (down) {
			this._depressed = true;
			State.mouseFocus = this;
			this.onMouseMoved(x, y);
		} else {
			if (!this._depressed) return;
			this._depressed = false;
			if (State.mouseFocus === this) State.mouseFocus = null;
		}
	}

	render(skin) {
		const r = skin.renderer, w = this._w, h = this._h;
		// White → hue along x, fading to black along y: a single bilinear quad
		// (GWEN plotted this pixel by pixel, 16k rectangles per frame).
		r.drawGradientRect(0, 0, w, h, Colors.White, Color.fromHSV(this._hue, 1, 1), Colors.Black, Colors.Black);
		r.setDrawColor(Colors.Black);
		r.drawLinedRect(0, 0, w, h);
		const c = this.selectedColor;
		r.setDrawColor((c.r + c.g + c.b) / 3 < 170 ? Colors.White : Colors.Black);
		r.drawShavedCornerRect(this._cursorX - 3, this._cursorY - 3, 6, 6);
	}
}

/** The vertical hue strip of an HSV picker (Gwen::Controls::ColorSlider). */
export class ColorSlider extends Base {
	constructor(parent, name) {
		super(parent, name);
		this._selectedDist = 0;
		this._depressed = false;
		this.onSelectionChanged = new Event();
		this.setSize(32, 128);
	}

	getColorAtHeight(y) { return Color.fromHSV((y / this._h) * 360, 1, 1); }
	get selectedColor() { return this.getColorAtHeight(this._selectedDist); }

	setColor(color) {
		this._selectedDist = (color.toHSV().h / 360) * this._h;
		this.redraw();
		this.onSelectionChanged.call(this);
	}

	onMouseMoved(x, y) {
		if (!this._depressed) return;
		this._selectedDist = clamp(this.canvasPosToLocal(x, y).y, 0, this._h);
		this.redraw();
		this.onSelectionChanged.call(this);
	}

	get capturesTouchDrag() { return this._depressed; }
	onCaptureLost() { this._depressed = false; }
	onMouseClickLeft(x, y, down) {
		if (down) {
			this._depressed = true;
			State.mouseFocus = this;
			this.onMouseMoved(x, y);
		} else {
			if (!this._depressed) return;
			this._depressed = false;
			if (State.mouseFocus === this) State.mouseFocus = null;
		}
	}

	render(skin) {
		const r = skin.renderer, w = this._w, segment = this._h / 6;
		// Hue is piecewise linear in RGB, so six gradient quads reproduce the strip exactly.
		for (let i = 0; i < 6; i++) {
			const a = HUE_STOPS[i], b = HUE_STOPS[i + 1];
			r.drawGradientRect(5, i * segment, w - 10, segment, a, a, b, b);
		}
		const y = Math.trunc(this._selectedDist) - 3;
		r.setDrawColor(Colors.Black);
		r.drawFilledRect(0, y + 2, w, 1);
		r.drawFilledRect(0, y, 5, 5);
		r.drawFilledRect(w - 5, y, 5, 5);
		r.setDrawColor(Colors.White);
		r.drawFilledRect(1, y + 1, 3, 3);
		r.drawFilledRect(w - 4, y + 1, 3, 3);
	}
}

/** A swatch showing one colour over a checker pattern (Gwen::ControlsInternal::ColorDisplay). */
export class ColorDisplay extends Base {
	constructor(parent, name) {
		super(parent, name);
		this._color = new Color(255, 0, 0);
		this.drawCheckers = true;
		this.setSize(32, 32);
	}
	get color() { return this._color; }
	set color(c) {
		if (this._color.equals(c)) return;
		this._color = c;
		this.redraw();
	}
	render(skin) { skin.drawColorDisplay(this, this._color); }
}

const numericBox = (parent, name, x, y, onTyped, owner) => {
	const box = new TextBoxNumeric(parent, name);
	box.setPos(x, y);
	box.setSize(26, 16);
	box.selectAllOnFocus = true;
	box.onTextChanged.add(onTyped, owner);
	return box;
};

const CHANNELS = ['Red', 'Green', 'Blue', 'Alpha'];
const CHANNEL_KEY = { Red: 'r', Green: 'g', Blue: 'b', Alpha: 'a' };

/** Four sliders for red, green, blue and alpha (Gwen::Controls::ColorPicker). */
export class ColorPicker extends Base {
	constructor(parent, name) {
		super(parent, name);
		this._color = new Color(50, 60, 70, 255);
		this._channels = {};
		this._syncing = false;
		this.onColorChanged = new Event();
		this.mouseInputEnabled = true;
		this.setSize(256, 150);

		CHANNELS.forEach((channel, i) => this.#createChannel(channel, 5 + i * 35));
		const group = (this._resultGroup = new GroupBox(this, 'ResultGroupBox'));
		group.setPos(180, 40);
		group.setSize(60, 60);
		group.text = 'Result';
		this._result = new ColorDisplay(group, 'Result');
		this._result.setBounds(7, 5, 32, 32);
		this.#sync();
	}

	#createChannel(channel, y) {
		const swatch = 12;
		const group = new GroupBox(this, `${channel}groupbox`);
		group.setPos(10, y);
		group.text = channel;
		group.setSize(160, 35);
		const display = new ColorDisplay(group, channel);
		display.setBounds(0, 3, swatch, swatch);
		const box = numericBox(group, `${channel}Box`, 105, 0, () => this.#typed(channel), this);
		const slider = new HorizontalSlider(group, `${channel}Slider`);
		slider.setPos(swatch + 5, 1);
		slider.setRange(0, 255);
		slider.setSize(80, Math.max(swatch, 15));
		slider.onValueChanged.add(() => this.#set(channel, slider.value));
		this._channels[channel] = { group, display, box, slider };
	}

	get color() { return this._color; }
	set color(c) { this.#apply(c); }

	/** Shows or hides the alpha channel controls. */
	set alphaVisible(visible) {
		this._channels.Alpha.group.hidden = !visible;
		this.invalidate();
	}

	#set(channel, value) {
		if (this._syncing) return;
		this.#apply(this._color.with({ [CHANNEL_KEY[channel]]: clamp(Math.round(value), 0, 255) }));
	}

	#typed(channel) {
		const text = this._channels[channel].box.text;
		if (text !== '') this.#set(channel, Number.parseInt(text, 10) || 0);
	}

	#apply(color) {
		if (this._color.equals(color)) return;
		this._color = color;
		this.#sync();
		this.onColorChanged.call(this);
	}

	/** Pushes the colour into every sub-control without echoing change events back. */
	#sync() {
		this._syncing = true;
		const c = this._color;
		for (const channel of CHANNELS) {
			const { display, box, slider } = this._channels[channel], v = c[CHANNEL_KEY[channel]];
			display.color = channel === 'Alpha' ? new Color(255, 255, 255, v)
				: new Color(channel === 'Red' ? v : 0, channel === 'Green' ? v : 0, channel === 'Blue' ? v : 0);
			slider.value = v;
			if (!box.hasFocus) box.text = String(v);
		}
		this._result.color = c;
		this._syncing = false;
	}

	layout(skin) {
		super.layout(skin);
		// One resize, so that layout settles instead of oscillating.
		this.height = this.childrenSize().y + this._padding.bottom + 5;
		const g = this._resultGroup;
		g.setPos(g.x, this._h * 0.5 - g.height * 0.5);
	}
}

/** Hue strip, saturation/value square and RGB fields (Gwen::Controls::HSVColorPicker). */
export class HSVColorPicker extends Base {
	constructor(parent, name) {
		super(parent, name);
		this.onColorChanged = new Event();
		this.mouseInputEnabled = true;
		this.setSize(256, 64);
		// The picker is static most of the time; render it once and re-use the image.
		this.cacheToTexture = true;

		const box = (this._lerpBox = new ColorLerpBox(this));
		box.dock = Pos.Left;
		const slider = (this._slider = new ColorSlider(this));
		slider.dock = Pos.Left;

		const x = box.width + slider.width + 30;
		this._after = new ColorDisplay(this);
		this._after.setBounds(x, 5, 48, 24);
		this._before = new ColorDisplay(this);
		this._before.setBounds(x, 28, 48, 24);

		this._boxes = {};
		['Red', 'Green', 'Blue'].forEach((channel, i) => {
			const y = 58 + i * 20;
			const label = new Label(this);
			label.text = `${channel[0]}:`;
			label.sizeToContents();
			label.setPos(x, y);
			this._boxes[channel] = numericBox(this, `${channel}Box`, x + 15, y - 1, () => this.#typed(channel), this);
		});

		box.onSelectionChanged.add(this.#boxChanged, this);
		slider.onSelectionChanged.add(() => {
			box.setColor(slider.selectedColor, true);
			this.invalidate();
		});
		this.setColor(new Color(255, 128, 0), false, true);
	}

	get color() { return this._lerpBox.selectedColor; }
	set color(c) { this.setColor(c); }
	/** The colour the picker was last reset to. */
	get defaultColor() { return this._before.color; }

	/** @param reset also make this the "before" colour */
	setColor(color, onlyHue = false, reset = false) {
		if (reset) this._before.color = color;
		this._slider.setColor(color);
		this._lerpBox.setColor(color, onlyHue);
		this.#updateControls(color);
	}

	#typed(channel) {
		const text = this._boxes[channel].text;
		if (text === '') return;
		const value = clamp(Number.parseInt(text, 10) || 0, 0, 255);
		this.setColor(this.color.with({ [CHANNEL_KEY[channel]]: value }));
	}

	#updateControls(color) {
		for (const [channel, box] of Object.entries(this._boxes)) {
			if (!box.hasFocus) box.setText(String(color[CHANNEL_KEY[channel]]), false);
		}
		this._after.color = color;
		this.redraw();
	}

	#boxChanged() {
		const color = this.color;
		this.#updateControls(color);
		this.onColorChanged.call(this);
		this.invalidate();
	}
}
