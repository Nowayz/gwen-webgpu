/**
 * Event dispatch (replaces Gwen::Event::Caller / Gwen::Event::Handler).
 *
 * A listener is `fn(control, info)`, optionally bound to an `owner`. Owners
 * that derive from `Listener` are unsubscribed automatically when disposed,
 * which is what the C++ Handler destructor did by hand.
 */
/** Payload handed to listeners (Gwen::Event::Information). */
export declare class EventInfo {
    controlCaller: any;
    control: any;
    data: any;
    string: string;
    point: any;
    integer: number;
    controlList: any;
    constructor(init: any);
}
export declare class Event {
    #private;
    /**
     * @param {(control: any, info: EventInfo & Record<string, any>) => void} fn
     * @param {any} [owner] `this` for the call; also the handle used by removeOwner()
     * @param {*} [data] delivered as `info.data`
     */
    add(fn: (control: any, info: EventInfo & Record<string, any>) => void, owner?: any, data?: any): this;
    remove(fn: any, owner?: any): this;
    removeOwner(owner: any): this;
    clear(): void;
    get hasListeners(): boolean;
    call(control: any, init: any): void;
}
/** Base class for anything that subscribes to events and has a lifetime. */
export declare class Listener {
    #private;
    _linkEvent(event: any): void;
    _unlinkEvent(event: any): void;
    /** Drops every subscription this object owns. */
    unlinkEvents(): void;
}
