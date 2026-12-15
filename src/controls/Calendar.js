import { Pos } from '../core/types.js';
import { Event } from '../core/Event.js';
import { State } from '../core/State.js';
import { Input } from '../input/Input.js';
import { Base } from './Base.js';
import { Button } from './Button.js';
import { Label } from './Label.js';
import { Popup } from './Popup.js';
import { TextBox } from './TextBox.js';

const day0 = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const sameDay = (a, b) => !!a && !!b && a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
/** Adds months, keeping the day where the month has it (31 Jan + 1 month = 28/29 Feb). */
function addMonths(d, n) {
	const target = new Date(d.getFullYear(), d.getMonth() + n, 1);
	const last = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
	return new Date(target.getFullYear(), target.getMonth(), Math.min(d.getDate(), last));
}
const pad = n => String(n).padStart(2, '0');

/** The first day of the week in `locale` (0 Sunday … 6 Saturday), where the browser can tell. */
function firstDayFor(locale) {
	try {
		/** @type {any} */
		const info = new Intl.Locale(locale ?? Intl.DateTimeFormat().resolvedOptions().locale);
		const week = info.getWeekInfo?.() ?? info.weekInfo;
		if (week?.firstDay) return week.firstDay % 7;
	} catch { /* fall through */ }
	return 1;
}

class DayCell extends Base {
	constructor(calendar) {
		super(calendar);
		this._calendar = calendar;
		this.date = null;
		this._depressed = false;
		this.mouseInputEnabled = true;
	}
	render(skin) {
		const cal = this._calendar, d = this.date;
		if (!d) return;
		const selected = sameDay(d, cal.value), today = sameDay(d, new Date());
		const inMonth = d.getMonth() === cal.month, enabled = cal.isEnabled(d);
		skin.drawCalendarDay(this, selected, today, inMonth, this.isHovered && enabled);
		const r = skin.renderer, font = skin.defaultFont, text = String(d.getDate());
		const size = r.measureText(font, text), k = skin.colors;
		r.setDrawColor(selected ? k.accentText : !enabled || !inMonth ? k.textDim : today ? k.accent : k.label.default);
		r.renderText(font, Math.round((this._w - size.x) / 2), Math.round((this._h - size.y) / 2), text);
	}
	onMouseMoved() {
		if (this._depressed) this.redraw();
	}
	onCaptureLost() {
		this._depressed = false;
		this.redraw();
	}
	onMouseClickLeft(x, y, down) {
		if (down) {
			if (!this.date || !this._calendar.isEnabled(this.date)) return;
			this._depressed = true;
			State.mouseFocus = this;
			this.redraw();
		} else {
			if (!this._depressed) return;
			const pick = this.containsCanvasPoint(x, y) && this.date && this._calendar.isEnabled(this.date);
			this._depressed = false;
			if (State.mouseFocus === this) State.mouseFocus = null;
			this.redraw();
			if (pick) this._calendar.pick(this.date);
		}
	}
}

class NavButton extends Button {
	constructor(parent, dir) {
		super(parent);
		this.dir = dir;
		this.setSize(24, 22);
	}
	render(skin) {
		const armed = this.isArmed;
		if (this.isHovered || armed) skin.drawButton(this, armed, this.isHovered, this.disabled);
		skin.drawChevron(this._w / 2, this._h / 2, 7, this.dir < 0 ? 'left' : 'right', skin.colors.label.default, 1.5);
	}
}

/**
 * A month calendar. Click a day, or use the arrows (days and weeks),
 * Page Up/Down (months) and Return; the wheel and the arrow buttons turn the
 * months.
 */
export class Calendar extends Base {
	constructor(parent, name) {
		super(parent, name);
		this._value = null;
		this._shown = day0(new Date());
		/** BCP 47 locale for month and weekday names; undefined uses the browser's. */
		this.locale = undefined;
		/** 0 Sunday … 6 Saturday; defaults to the locale's. */
		this.firstDayOfWeek = firstDayFor(undefined);
		/** Earliest and latest selectable dates (null for no limit). */
		this.minDate = null;
		this.maxDate = null;
		this.onChange = new Event();
		/** A day was chosen by click or Return (date pickers close on it). */
		this.onPick = new Event();
		this.keyboardInputEnabled = true;
		this.tabable = true;
		this.mouseInputEnabled = true;

		const head = (this._head = new Base(this));
		head.dock = Pos.Top;
		head.height = 24;
		const prev = new NavButton(head, -1);
		prev.dock = Pos.Left;
		prev.onPress.add(() => this.showMonth(addMonths(this._shown, -1)));
		const next = new NavButton(head, 1);
		next.dock = Pos.Right;
		next.onPress.add(() => this.showMonth(addMonths(this._shown, 1)));
		this._title = new Label(head);
		this._title.dock = Pos.Fill;
		this._title.alignment = Pos.Center;
		this._weekdays = Array.from({ length: 7 }, () => {
			const l = new Label(this);
			l.alignment = Pos.Center;
			l.makeColorDim();
			return l;
		});
		this._cells = Array.from({ length: 42 }, () => new DayCell(this));
		this.setSize(7 * 28 + 4, 24 + 20 + 6 * 24 + 4);
		this.#fill();
	}

	/** The selected day (a Date at local midnight), or null. */
	get value() { return this._value; }
	set value(d) { this.setValue(d); }

	setValue(d, fire = true) {
		d = d ? day0(new Date(d)) : null;
		if (d && Number.isNaN(d.getTime())) return;
		if (sameDay(d, this._value) || (!d && !this._value)) return;
		this._value = d;
		if (d) this.showMonth(d);
		this.redraw();
		for (const c of this._cells) c.redraw();
		if (fire) this.onChange.call(this, { value: d });
	}

	/** Month shown, 0–11, and its year. */
	get month() { return this._shown.getMonth(); }
	get year() { return this._shown.getFullYear(); }

	showMonth(d) {
		const m = new Date(d.getFullYear(), d.getMonth(), 1);
		if (m.getFullYear() === this._shown.getFullYear() && m.getMonth() === this._shown.getMonth()) return;
		this._shown = m;
		this.#fill();
	}

	isEnabled(d) {
		return (!this.minDate || d >= day0(this.minDate)) && (!this.maxDate || d <= day0(this.maxDate));
	}

	/** Selects `d` as a click does. */
	pick(d) {
		if (!this.isEnabled(d)) return;
		this.setValue(d);
		this.onPick.call(this, { value: this._value });
	}

	#fill() {
		const first = new Date(this._shown.getFullYear(), this._shown.getMonth(), 1);
		const offset = (first.getDay() - this.firstDayOfWeek + 7) % 7;
		const start = addDays(first, -offset);
		this._cells.forEach((cell, i) => {
			cell.date = addDays(start, i);
			cell.redraw();
		});
		const monthName = new Intl.DateTimeFormat(this.locale, { month: 'long', year: 'numeric' }).format(first);
		this._title.text = monthName;
		const weekday = new Intl.DateTimeFormat(this.locale, { weekday: 'short' });
		this._weekdays.forEach((l, i) => { l.text = weekday.format(addDays(start, i)).slice(0, 2); });
		this.invalidate();
	}

	layout(skin) {
		super.layout(skin);
		const top = this._head.bottom + 2, cw = (this._w - this._padding.left - this._padding.right) / 7;
		const ch = Math.max(16, (this._h - top - 20 - this._padding.bottom) / 6);
		const x0 = this._padding.left;
		this._weekdays.forEach((l, i) => l.setBounds(Math.round(x0 + i * cw), top, Math.round(cw), 18));
		this._cells.forEach((c, i) => c.setBounds(Math.round(x0 + (i % 7) * cw), Math.round(top + 20 + Math.floor(i / 7) * ch), Math.round(cw), Math.round(ch)));
	}

	#move(days, months = 0) {
		let d = this._value ?? day0(new Date());
		d = months ? addMonths(d, months) : addDays(d, days);
		if (this.isEnabled(d)) this.setValue(d);
		return true;
	}
	onKeyLeft(down) { return down ? this.#move(-1) : true; }
	onKeyRight(down) { return down ? this.#move(1) : true; }
	onKeyUp(down) { return down ? this.#move(-7) : true; }
	onKeyDown(down) { return down ? this.#move(7) : true; }
	onKeyPageUp(down) { return down ? this.#move(0, Input.isShiftDown ? -12 : -1) : true; }
	onKeyPageDown(down) { return down ? this.#move(0, Input.isShiftDown ? 12 : 1) : true; }
	onKeyHome(down) {
		if (down) this.setValue(new Date(this.year, this.month, 1));
		return true;
	}
	onKeyEnd(down) {
		if (down) this.setValue(new Date(this.year, this.month + 1, 0));
		return true;
	}
	onKeyReturn(down) {
		if (!down && this._value) this.onPick.call(this, { value: this._value });
		return true;
	}
	onKeySpace(down) { return this.onKeyReturn(down); }
	onMouseWheeled(delta) {
		this.showMonth(addMonths(this._shown, delta > 0 ? -1 : 1));
		return true;
	}
}

class CalendarButton extends Button {
	render(skin) {
		const picker = this._parent, k = skin.colors, down = this.isArmed || picker.isOpen;
		if (this.isHovered || down) skin.drawButton(this, down, this.isHovered, this.disabled);
		const r = skin.renderer, col = k.textDim;
		const x = Math.trunc((this._w - 12) / 2), y = Math.trunc((this._h - 11) / 2);
		// A small calendar sheet on whole pixels so its 1px bars never blur across pixel edges.
		r.drawRoundedRect(x, y, 12, 11, 2, null, col, 1);
		r.setDrawColor(col);
		r.drawFilledRect(x + 1, y + 3, 10, 1);
		r.drawFilledRect(x + 3, y - 2, 1, 3);
		r.drawFilledRect(x + 8, y - 2, 1, 3);
	}
}

/**
 * A date field with a drop-down calendar. Type a date (YYYY-MM-DD, or
 * anything Date.parse understands) or pick one; Alt+Down opens the calendar.
 */
export class DatePicker extends TextBox {
	constructor(parent, name) {
		super(parent, name);
		this._value = null;
		this.placeholder = 'YYYY-MM-DD';
		this.onChange = new Event();
		this.set({ padding: [4, 2, 22, 2] });
		this.setSize(130, 20);
		this._button = new CalendarButton(this);
		this._button.onPress.add(() => this.toggleCalendar());
		this._popup = null;
	}

	get value() { return this._value; }
	set value(d) { this.setValue(d); }

	/** How a date is shown; replace for another format (parse() should accept it back). */
	format(d) { return d ? `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` : ''; }

	parse(text) {
		text = text.trim();
		if (!text) return null;
		const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text);
		const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(Date.parse(text));
		return Number.isNaN(d.getTime()) ? undefined : day0(d);
	}

	setValue(d, fire = true) {
		d = d ? day0(new Date(d)) : null;
		if (d && Number.isNaN(d.getTime())) return;
		const changed = !sameDay(d, this._value) && !(d === null && this._value === null);
		this._value = d;
		this.setText(this.format(d), false);
		if (changed && fire) this.onChange.call(this, { value: d });
	}

	get calendar() {
		if (!this._popup) {
			const popup = (this._popup = new Popup(this.canvas));
			const cal = (this._calendar = new Calendar(popup));
			cal.dock = Pos.Fill;
			popup.setSize(cal.width + 12, cal.height + 12);
			cal.onPick.add((_c, { value }) => {
				this.setValue(value);
				this.canvas.closeMenus();
				this.focus();
			});
			popup.onClose.add(() => this._button.redraw());
		}
		return this._calendar;
	}

	get isOpen() { return !!this._popup?.isOpen; }
	get isMenuComponent() { return this.isOpen || super.isMenuComponent; }

	toggleCalendar() {
		const cal = this.calendar;
		if (this.isOpen) return this.canvas.closeMenus();
		this.canvas.closeMenus();
		cal.setValue(this._value, false);
		cal.showMonth(this._value ?? new Date());
		this._popup.open(this);
		cal.focus();
		this._button.redraw();
	}

	layout(skin) {
		this._button.setBounds(this._w - 22, 0, 22, this._h);
		super.layout(skin);
	}

	#commit() {
		const d = this.parse(this.text);
		if (d !== undefined) this.setValue(d);
		else this.setText(this.format(this._value), false);
	}
	onLostKeyboardFocus() {
		this.#commit();
		super.onLostKeyboardFocus?.();
	}
	onKeyReturn(down) {
		if (!down) this.#commit();
		return true;
	}
	onKeyDown(down) {
		if (down && Input.isAltDown) this.toggleCalendar();
		return true;
	}

	onDispose() {
		this._popup?.delayedDelete();
	}
}
