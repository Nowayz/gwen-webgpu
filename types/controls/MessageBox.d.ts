import { Button } from './Button.js';
import { Base } from './Base.js';
import { Label } from './Label.js';
import { TextBox } from './TextBox.js';
import { WindowControl } from './Window.js';
/**
 * A modal message window with buttons and, optionally, a text field. Its
 * `result` promise settles when it closes: `{ button, value }`, where
 * `button` is the index of the button pressed (the cancel button's index
 * for Escape or the close button) and `value` the field's text.
 *
 * Dialogs.alert / confirm / prompt wrap it in one call.
 */
export declare class MessageBox extends WindowControl {
    #private;
    cancelButton: number;
    _settled: boolean;
    result: Promise<any>;
    _resolve: (value: any) => void;
    _message: Label;
    _input: TextBox;
    _buttonRow: Base;
    _buttons: Button[];
    /**
     * @param {import('./Canvas.js').Canvas} canvas
     * @param {{ title?: string, message?: string, buttons?: string[], defaultButton?: number, cancelButton?: number,
     *           input?: string|null, placeholder?: string, width?: number }} [options]
     *   input: initial text of a text field (null for none)
     */
    constructor(canvas: import('./Canvas.js').Canvas, { title, message, buttons, defaultButton, cancelButton, input, placeholder, width }?: {
        title?: string;
        message?: string;
        buttons?: string[];
        defaultButton?: number;
        cancelButton?: number;
        input?: string | null;
        placeholder?: string;
        width?: number;
    });
    /** The text field's contents ('' without a field). */
    get value(): string;
    postLayout(skin: any): void;
    closeButtonPressed(): void;
    onDispose(): void;
}
