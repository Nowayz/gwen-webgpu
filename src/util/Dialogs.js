import { Platform } from '../core/State.js';
import { MessageBox } from '../controls/MessageBox.js';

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
export const Dialogs = {
	fileOpen(name, startPath, extension, callback) { return Platform.fileOpen(name, startPath, extension, callback); },
	fileSave(name, startPath, extension, callback) { return Platform.fileSave(name, startPath, extension, callback); },
	folderOpen(name, startPath, callback) { return Platform.folderOpen(name, startPath, callback); },

	/** Shows a message with an OK button. */
	async alert(canvas, message, { title = 'Message', ok = 'OK' } = {}) {
		await new MessageBox(canvas, { title, message, buttons: [ok] }).result;
	},

	/** Asks a yes/no question; resolves true for OK. */
	async confirm(canvas, message, { title = 'Confirm', ok = 'OK', cancel = 'Cancel' } = {}) {
		const { button } = await new MessageBox(canvas, { title, message, buttons: [ok, cancel], cancelButton: 1 }).result;
		return button === 0;
	},

	/** Asks for a line of text; resolves to it, or null when cancelled. */
	async prompt(canvas, message, defaultValue = '', { title = 'Input', ok = 'OK', cancel = 'Cancel', placeholder = '' } = {}) {
		const box = new MessageBox(canvas, { title, message, buttons: [ok, cancel], cancelButton: 1, input: String(defaultValue), placeholder });
		const { button, value } = await box.result;
		return button === 0 ? value : null;
	},

	/** A message with any buttons; resolves to the index of the one pressed. */
	async choose(canvas, message, buttons, { title = '', defaultButton = 0, cancelButton = buttons.length - 1 } = {}) {
		const { button } = await new MessageBox(canvas, { title, message, buttons, defaultButton, cancelButton }).result;
		return button;
	},
};
