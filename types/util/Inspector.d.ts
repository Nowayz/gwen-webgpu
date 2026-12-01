import { Button } from '../controls/Button.js';
import { Label } from '../controls/Label.js';
import { PropertyTree } from '../controls/Properties.js';
import { TreeView } from '../controls/TreeView.js';
import { WindowControl } from '../controls/Window.js';
/**
 * A window for looking inside a running GUI: the control tree, the
 * properties of the selected control (editable where a ControlFactory knows
 * them), a picker that selects whatever is clicked, and renderer statistics.
 *
 *     Inspector.attach(canvas);   // Ctrl+Shift+I shows and hides it
 */
export declare class Inspector {
    #private;
    canvas: any;
    selected: any;
    picking: boolean;
    _hovered: any;
    window: WindowControl;
    _pick: Button;
    _stats: Label;
    tree: TreeView;
    props: PropertyTree;
    _hook: {
        onControlClicked: (control: any) => boolean;
    };
    _overlay: (skin: any) => void;
    _timer: any;
    /** Creates an inspector for `canvas`, toggled by `shortcut`. */
    static attach(canvas: any, { shortcut, visible }?: {
        shortcut?: string;
        visible?: boolean;
    }): Inspector;
    constructor(canvas: any);
    toggle(): void;
    /** Re-reads the control tree. */
    refresh(): void;
    /** Selects `control`, revealing it in the tree. */
    select(control: any): void;
    dispose(): void;
}
