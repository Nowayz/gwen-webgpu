/**
 * Dialogs (Gwen::Dialogs).
 *
 * File dialogs defer to the host; `callback` receives
 * `{ string: chosenName, data: hostObject }` (a File or a file-system handle
 * in the browser). They return false when the host has no such dialog.
 *
 * Message dialogs are modal windows on a canvas and return promises:
 *
 *     await Dialogs.alert(canvas, 'Export finished.');
 *     if (await Dialogs.confirm(canvas, 'Discard changes?')) discard();
 *     const name = await Dialogs.prompt(canvas, 'Name of the new layer:', 'Layer 1'); // null if cancelled
 */
export declare const Dialogs: {
    fileOpen(name: any, startPath: any, extension: any, callback: any): boolean;
    fileSave(name: any, startPath: any, extension: any, callback: any): boolean;
    folderOpen(name: any, startPath: any, callback: any): boolean;
    /** Shows a message with an OK button. */
    alert(canvas: any, message: any, { title, ok }?: {
        ok?: string;
        title?: string;
    }): Promise<void>;
    /** Asks a yes/no question; resolves true for OK. */
    confirm(canvas: any, message: any, { title, ok, cancel }?: {
        cancel?: string;
        ok?: string;
        title?: string;
    }): Promise<boolean>;
    /** Asks for a line of text; resolves to it, or null when cancelled. */
    prompt(canvas: any, message: any, defaultValue?: string, { title, ok, cancel, placeholder }?: {
        cancel?: string;
        ok?: string;
        placeholder?: string;
        title?: string;
    }): Promise<any>;
    /** A message with any buttons; resolves to the index of the one pressed. */
    choose(canvas: any, message: any, buttons: any, { title, defaultButton, cancelButton }?: {
        cancelButton?: number;
        defaultButton?: number;
        title?: string;
    }): Promise<any>;
};
