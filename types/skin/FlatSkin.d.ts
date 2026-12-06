import { Skin } from './Skin.js';
/**
 * Built-in themes for FlatSkin. A theme is plain data (see Skin.applyTheme);
 * these can be serialised with JSON.stringify, edited and loaded back.
 */
export declare const FlatThemes: {
    light: {
        name: string;
        font: {
            face: string;
            size: number;
        };
        metrics: {
            radius: number;
            frameRadius: number;
            windowRadius: number;
            tabStyle: string;
        };
        palette: {
            background: string;
            panel: string;
            panelAlt: string;
            surface: string;
            surfaceHover: string;
            surfaceDown: string;
            input: string;
            border: string;
            borderStrong: string;
            text: string;
            textDim: string;
            textDisabled: string;
            accent: string;
            accentText: string;
            titleBar: string;
            titleBarInactive: string;
            tabInactive: string;
            tabInactiveHover: string;
            track: string;
            thumb: string;
            thumbHover: string;
            tooltip: string;
            tooltipText: string;
            shadow: string;
            modal: string;
            danger: string;
            success: string;
            warning: string;
        };
    };
    dark: {
        name: string;
        font: {
            face: string;
            size: number;
        };
        metrics: {
            radius: number;
            frameRadius: number;
            windowRadius: number;
            tabStyle: string;
        };
        palette: {
            background: string;
            panel: string;
            panelAlt: string;
            surface: string;
            surfaceHover: string;
            surfaceDown: string;
            input: string;
            border: string;
            borderStrong: string;
            text: string;
            textDim: string;
            textDisabled: string;
            accent: string;
            accentText: string;
            titleBar: string;
            titleBarInactive: string;
            tabInactive: string;
            tabInactiveHover: string;
            track: string;
            thumb: string;
            thumbHover: string;
            tooltip: string;
            tooltipText: string;
            shadow: string;
            modal: string;
            danger: string;
            success: string;
            warning: string;
        };
    };
    studioLight: {
        name: string;
        font: {
            face: string;
            size: number;
        };
        metrics: {
            radius: number;
            frameRadius: number;
            windowRadius: number;
            tabStyle: string;
        };
        palette: {
            background: string;
            panel: string;
            panelAlt: string;
            surface: string;
            surfaceHover: string;
            surfaceDown: string;
            input: string;
            border: string;
            borderStrong: string;
            text: string;
            textDim: string;
            textDisabled: string;
            accent: string;
            accentText: string;
            titleBar: string;
            titleBarInactive: string;
            tabInactive: string;
            tabInactiveHover: string;
            track: string;
            thumb: string;
            thumbHover: string;
            tooltip: string;
            tooltipText: string;
            shadow: string;
            modal: string;
            danger: string;
            success: string;
            warning: string;
        };
    };
};
/**
 * A modern, texture-free skin drawn with the renderer's anti-aliased shapes:
 * rounded corners, soft shadows and crisp symbols at any scale. Colours come
 * from a palette, so it can be re-themed at runtime — `FlatThemes.light` and
 * `FlatThemes.dark` are included, and any theme JSON can be applied.
 */
export declare class FlatSkin extends Skin {
    #private;
    /** Suggested canvas background. */
    background: any;
    _accentDown: any;
    _focusRing: any;
    _kbdHighlight: any;
    _menuHover: any;
    _rowSelDim: any;
    _rowHover: any;
    _rowAlt: any;
    /**
     * @param {import('../render/Renderer.js').Renderer} renderer
     * @param {object|string} [theme] a theme object, or the name of a built-in one
     */
    constructor(renderer: import('../render/Renderer.js').Renderer, theme?: object | string);
    /** Derives every control colour from the palette. */
    derivePalette(): void;
    drawGenericPanel(c: any): void;
    drawWindow(c: any, topHeight: any, inFocus: any): void;
    drawShadow(c: any): void;
    drawModalControl(control: any): void;
    drawWindowCloseButton(c: any, depressed: any, hovered: any, disabled: any): void;
    drawWindowMaximizeButton(c: any, depressed: any, hovered: any, disabled: any, maximized: any): void;
    drawWindowMinimizeButton(c: any, depressed: any, hovered: any, disabled: any): void;
    drawGroupBox(c: any, textStart: any, textHeight: any, textWidth: any): void;
    drawStatusBar(c: any): void;
    drawTabControl(c: any): void;
    drawTabTitleBar(c: any): void;
    drawTabButton(c: any, active: any, dir: any): void;
    drawButton(c: any, depressed: any, hovered: any, disabled: any): void;
    drawRadioButton(c: any, selected: any, depressed: any): void;
    drawCheckBox(c: any, selected: any, depressed: any): void;
    drawTextBox(c: any): void;
    drawKeyboardHighlight(_c: any, x: any, y: any, w: any, h: any, offset: any): void;
    drawHighlight(control: any): void;
    drawComboBox(c: any, down: any, menuOpen: any): void;
    drawComboDownArrow(c: any, _hovered: any, down: any, open: any, disabled: any): void;
    drawNumericUpDownButton(c: any, depressed: any, up: any): void;
    drawMenuStrip(c: any): void;
    drawMenu(c: any, _paddingDisabled: any): void;
    drawMenuItem(c: any, submenuOpen: any, checked: any): void;
    drawMenuRightArrow(c: any): void;
    drawMenuDivider(c: any): void;
    drawToolTip(c: any): void;
    drawScrollBar(c: any, _horizontal: any, _depressed: any): void;
    drawScrollBarBar(c: any, depressed: any, hovered: any, horizontal: any): void;
    drawScrollButton(c: any, direction: any, depressed: any, hovered: any, disabled: any): void;
    drawProgressBar(c: any, horizontal: any, progress: any): void;
    drawSlider(c: any, horizontal: any, numNotches: any, barSize: any): void;
    drawSlideButton(c: any, depressed: any, _horizontal: any): void;
    drawListBox(c: any): void;
    drawListBoxLine(c: any, selected: any, even: any): void;
    drawTreeControl(c: any): void;
    drawTreeButton(c: any, open: any): void;
    drawTreeNode(c: any, open: any, selected: any, labelHeight: any, labelWidth: any, halfWay: any, lastBranch: any, isRoot: any): void;
    drawCategoryHolder(c: any): void;
    drawCategoryInner(c: any, collapsed: any): void;
    drawColorDisplay(control: any, color: any): void;
    drawPropertyRow(control: any, width: any, beingEdited: any, hovered: any): void;
}
