import { ControlList } from '../core/ControlList.js';
/**
 * Serialises control trees built through ControlFactory (Gwen::ImportExport).
 * Only controls created by a factory are saved; anything in between (inner
 * panels, internal parts of composite controls) is looked through.
 */
/** The nearest descendants of `root` that were created by a factory. */
export declare function getExportableChildren(root: any, list?: ControlList): ControlList;
/** The GWEN Designer JSON layout: { Controls: { Type, Properties, Children: [...] } }. */
export declare const DesignerFormat: {
    name: string;
    canImport: boolean;
    canExport: boolean;
    /** @returns a plain object ready for JSON.stringify */
    exportTree(root: any): {
        Type: any;
    };
    export(root: any): string;
    /** Applies `tree` to `root` and recreates its children. */
    importTree(root: any, tree: any): void;
    /** @param {string|object} json text produced by export(), or the parsed object */
    import(root: any, json: string | object): void;
};
export declare const ImportExport: {
    list: {
        name: string;
        canImport: boolean;
        canExport: boolean;
        /** @returns a plain object ready for JSON.stringify */
        exportTree(root: any): {
            Type: any;
        };
        export(root: any): string;
        /** Applies `tree` to `root` and recreates its children. */
        importTree(root: any, tree: any): void;
        /** @param {string|object} json text produced by export(), or the parsed object */
        import(root: any, json: string | object): void;
    }[];
    register(format: any): void;
    find(name: any): {
        name: string;
        canImport: boolean;
        canExport: boolean;
        /** @returns a plain object ready for JSON.stringify */
        exportTree(root: any): {
            Type: any;
        };
        export(root: any): string;
        /** Applies `tree` to `root` and recreates its children. */
        importTree(root: any, tree: any): void;
        /** @param {string|object} json text produced by export(), or the parsed object */
        import(root: any, json: string | object): void;
    };
};
