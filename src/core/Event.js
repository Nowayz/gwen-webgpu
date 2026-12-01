/**
 * Event dispatch (replaces Gwen::Event::Caller / Gwen::Event::Handler).
 *
 * A listener is `fn(control, info)`, optionally bound to an `owner`. Owners
 * that derive from `Listener` are unsubscribed automatically when disposed,
 * which is what the C++ Handler destructor did by hand.
 */

/** Payload handed to listeners (Gwen::Event::Information). */
export class EventInfo {
	constructor(init) {
		this.controlCaller = null;
		this.control = null;
		this.data = undefined;
		this.string = '';
		this.point = null;
		this.integer = 0;
		this.controlList = null;
		if (init) Object.assign(this, init);
	}
}

const NONE = Object.freeze([]);

export class Event {
	#listeners = NONE;

	/**
	 * @param {(control: any, info: EventInfo & Record<string, any>) => void} fn
	 * @param {any} [owner] `this` for the call; also the handle used by removeOwner()
	 * @param {*} [data] delivered as `info.data`
	 */
	add(fn, owner = null, data = undefined) {
		// Copy on write so that a listener may subscribe or unsubscribe during dispatch.
		this.#listeners = [...this.#listeners, { fn, owner, data }];
		owner?._linkEvent?.(this);
		return this;
	}

	remove(fn, owner = null) {
		this.#listeners = this.#listeners.filter(l => l.fn !== fn || l.owner !== owner);
		return this;
	}

	removeOwner(owner) {
		if (this.#listeners.some(l => l.owner === owner)) {
			this.#listeners = this.#listeners.filter(l => l.owner !== owner);
		}
		return this;
	}

	clear() {
		for (const l of this.#listeners) l.owner?._unlinkEvent?.(this);
		this.#listeners = NONE;
	}

	get hasListeners() { return this.#listeners.length > 0; }

	call(control, init) {
		const listeners = this.#listeners;
		if (listeners.length === 0) return;
		const info = init instanceof EventInfo ? init : new EventInfo(init);
		info.controlCaller = control;
		info.control ??= control;
		for (const l of listeners) {
			info.data = l.data;
			l.fn.call(l.owner, control, info);
		}
	}
}

/** Base class for anything that subscribes to events and has a lifetime. */
export class Listener {
	#links = null;

	_linkEvent(event) { (this.#links ??= new Set()).add(event); }
	_unlinkEvent(event) { this.#links?.delete(event); }

	/** Drops every subscription this object owns. */
	unlinkEvents() {
		if (!this.#links) return;
		const links = this.#links;
		this.#links = null;
		for (const event of links) event.removeOwner(this);
	}
}
