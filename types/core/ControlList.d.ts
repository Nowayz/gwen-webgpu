/** A de-duplicated list of controls that can be manipulated as a group (Gwen::ControlList). */
export declare class ControlList {
    list: any[];
    constructor(controls?: any[]);
    /** @param control a control, an array of controls or another ControlList */
    add(control: any): this;
    remove(control: any): this;
    contains(control: any): boolean;
    clear(): void;
    get length(): number;
    [Symbol.iterator](): ArrayIterator<any>;
    enable(): void;
    disable(): void;
    show(): void;
    hide(): void;
    moveBy(dx: any, dy: any): void;
    doAction(): void;
    setAction(fn: any, owner: any, data: any): void;
    /** Value of the first control in the list. */
    get value(): any;
    set value(v: any);
}
