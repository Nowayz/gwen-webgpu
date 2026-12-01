import { Base } from '../controls/Base.js';
/**
 * Reflection over controls for editors and serialisation (Gwen::ControlFactory).
 *
 * A factory knows how to create one kind of control and which of its
 * properties can be read and written as strings. Factories chain to a base
 * factory, so a Button also exposes Label and Base properties.
 */
/** Key under which a control created by a factory remembers that factory in `userData`. */
export declare const FACTORY_KEY = "ControlFactory";
/** One string-typed property of a control. */
export declare class FactoryProperty {
    name: string;
    description: string;
    getValue: (c: any) => string;
    setValue: (c: any, v: string) => void;
    /** The allowed values, for enumerated properties. */
    options: string[];
    /** Names of the numeric components, for properties such as "x y". */
    numNames: string[];
    numGet: (c: any, i: number) => number;
    numSet: (c: any, i: number, v: number) => void;
    /**
     * @param {string} name
     * @param {string} description
     * @param {{ get: (c: any) => string, set: (c: any, v: string) => void,
     *           options?: string[], nums?: string[],
     *           numGet?: (c: any, i: number) => number, numSet?: (c: any, i: number, v: number) => void }} def
     */
    constructor(name: string, description: string, def: {
        get: (c: any) => string;
        set: (c: any, v: string) => void;
        options?: string[];
        nums?: string[];
        numGet?: (c: any, i: number) => number;
        numSet?: (c: any, i: number, v: number) => void;
    });
    get numCount(): number;
    numSetByName(control: any, name: any, value: any): void;
}
export declare class ControlFactoryBase {
    name: string;
    baseName: string;
    createInstance: (parent: Base) => Base | null;
    properties: FactoryProperty[];
    /**
     * @param {string} name type name; also what ImportExport writes as "Type"
     * @param {string} baseName name of the factory whose properties are inherited
     * @param {(parent: Base) => Base|null} create
     * @param {FactoryProperty[]} [properties]
     */
    constructor(name: string, baseName: string, create: (parent: Base) => Base | null, properties?: FactoryProperty[]);
    get baseFactory(): ControlFactoryBase;
    /** Own properties followed by inherited ones. */
    get allProperties(): any[];
    getProperty(name: any): any;
    setControlValue(control: any, name: any, value: any): void;
    /** Parents `child` to `control`; `where` is a drop Point or a page number. */
    addChild(control: any, child: any, _where?: number): void;
    /** Lets a container react to a click on one of its own parts in an editor. */
    childTouched(_control: any, _child: any): boolean;
    setParentPage(control: any, page: any): void;
    getParentPage(control: any): any;
}
export declare const ControlFactory: {
    /** @type {ControlFactoryBase[]} */
    list: ControlFactoryBase[];
    register(factory: any): any;
    find(name: any): ControlFactoryBase;
    /** Creates a control through its factory and tags it so that it can be exported. */
    create(name: any, parent: any): Base;
    /** Creates a sibling of `source` with the same property values. */
    clone(source: any, factory?: any): any;
};
