import { Event } from '../core/Event.js';
import { Base } from './Base.js';
import { Label } from './Label.js';
/**
 * A short notification that slides in at a corner of the canvas and goes away
 * by itself (or when clicked). Create them with Toast.show().
 *
 *     Toast.show(canvas, 'Saved scene.json');
 *     Toast.show(canvas, 'Shader failed to compile', { kind: 'error', title: 'Error', duration: 0 });
 */
export declare class Toast extends Base {
    kind: string;
    onClose: Event;
    cursor: 9;
    _closing: boolean;
    _depressed: boolean;
    _title: Label;
    _message: Label;
    _action: Label;
    /**
     * @param {import('./Canvas.js').Canvas} canvas
     * @param {string} message
     * @param {{ kind?: 'info'|'success'|'warning'|'error', title?: string, duration?: number,
     *           action?: { text: string, fn: () => void }, corner?: 'top-right'|'bottom-right'|'top-left'|'bottom-left' }} [options]
     *   duration in seconds; 0 keeps the toast until it is clicked
     */
    static show(canvas: import('./Canvas.js').Canvas, message: string, options?: {
        kind?: 'info' | 'success' | 'warning' | 'error';
        title?: string;
        duration?: number;
        action?: {
            text: string;
            fn: () => void;
        };
        corner?: 'top-right' | 'bottom-right' | 'top-left' | 'bottom-left';
    }): Toast;
    constructor(stack: any, message: any, { kind, title, duration, action }?: {
        action?: any;
        duration?: number;
        kind?: string;
        title?: string;
    });
    updateColours(): void;
    render(skin: any): void;
    layout(skin: any): void;
    onCaptureLost(): void;
    onMouseClickLeft(x: any, y: any, down: any): void;
    close(): void;
    get closing(): boolean;
}
