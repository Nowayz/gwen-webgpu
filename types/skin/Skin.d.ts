import { Color, Font } from '../core/types.js';
/**
 * A skin decides how every control looks (Gwen::Skin::Base). Controls call the
 * draw* methods from their render(); the skin talks to the renderer.
 *
 * The base class implements the pieces that are identical across skins, and
 * shape-drawn defaults for the controls GWEN did not have, coloured from
 * `colors`; concrete skins override the per-control methods.
 *
 * Themes are data: applyTheme() takes a plain (JSON) object
 * `{ font: { face, size }, metrics: {...}, palette: {...}, colors: {...} }`
 * whose colours may be "#rrggbb[aa]", "rgba(...)", [r, g, b, a] or Colors, and
 * theme() returns the current one in that form. Canvases using the skin notice
 * the change and redraw by themselves.
 */
export declare class Skin {
    renderer: import("../index.js").Renderer;
    defaultFont: Font;
    /** The font family of monoFont. */
    monoFace: string;
    _monoFont: Font;
    _headingFont: Font;
    colors: {
        window: {
            titleActive: Color;
            titleInactive: Color;
        };
        label: {
            default: Color;
            bright: Color;
            dark: Color;
            highlight: Color;
        };
        tree: {
            lines: Color;
            normal: Color;
            hover: Color;
            selected: Color;
        };
        properties: {
            lineNormal: Color;
            lineSelected: Color;
            lineHover: Color;
            columnNormal: Color;
            columnSelected: Color;
            columnHover: Color;
            labelNormal: Color;
            labelSelected: Color;
            labelHover: Color;
            border: Color;
            title: Color;
        };
        button: {
            normal: Color;
            hover: Color;
            down: Color;
            disabled: Color;
        };
        tab: {
            active: {
                normal: Color;
                hover: Color;
                down: Color;
                disabled: Color;
            };
            inactive: {
                normal: Color;
                hover: Color;
                down: Color;
                disabled: Color;
            };
        };
        category: {
            header: Color;
            headerClosed: Color;
            line: {
                text: Color;
                textHover: Color;
                textSelected: Color;
                button: Color;
                buttonHover: Color;
                buttonSelected: Color;
            };
            lineAlt: {
                text: Color;
                textHover: Color;
                textSelected: Color;
                button: Color;
                buttonHover: Color;
                buttonSelected: Color;
            };
        };
        modalBackground: Color;
        tooltipText: Color;
        /** Selection, value fills, switches that are on. */
        accent: Color;
        /** Text drawn on the accent colour. */
        accentText: Color;
        /** Surfaces of the shape-drawn controls (knob face, switch knob, column header). */
        surface: Color;
        surfaceHover: Color;
        surfaceDown: Color;
        border: Color;
        /** Unfilled part of tracks: switch off, slider bar, knob ring. */
        track: Color;
        /** Text that is less important (placeholders, units, secondary columns). */
        textDim: Color;
        shadow: Color;
        selectionText: Color;
        graph: {
            background: Color;
            grid: Color;
            axis: Color;
            text: Color;
            series: Color[];
        };
        toast: {
            background: Color;
            text: Color;
            info: Color;
            success: Color;
            warning: Color;
            error: Color;
        };
        console: {
            info: Color;
            warn: Color;
            error: Color;
            debug: Color;
        };
    };
    /** Skin-specific named colours that `colors` is derived from (see FlatSkin). */
    palette: {};
    /** Skin-specific sizes, e.g. corner radii. */
    metrics: {};
    /** Bumped by every change of appearance; canvases watch it. */
    revision: number;
    themeName: any;
    /** @param {import('../render/Renderer.js').Renderer} renderer */
    constructor(renderer: import('../render/Renderer.js').Renderer);
    /**
     * A fixed-pitch font the size of the default one, for code and data (CodeEditor, BufferView).
     * Set `monoFace` for another family.
     */
    get monoFont(): Font;
    /**
     * Heading/title variant of `defaultFont` with OpenSlug optical weight enabled (`ShaderFlags.Weight`).
     */
    get headingFont(): Font;
    setDefaultFont(facename: any, size?: number): void;
    /**
     * Applies a theme (see class comment). Partial themes are fine: only what is
     * given changes.
     */
    applyTheme(theme: any): this;
    /** The current look as a JSON-serialisable theme. */
    theme(): {
        name: any;
        font: {
            face: string;
            size: number;
        };
        metrics: {};
        palette: {};
        colors: {};
    };
    /** Recomputes `colors` from `palette`; skins with a palette override this. */
    derivePalette(): void;
    drawGenericPanel(_c: any): void;
    drawButton(_c: any, _depressed: any, _hovered: any, _disabled: any): void;
    drawTabButton(_c: any, _active: any, _dir: any): void;
    drawTabControl(_c: any): void;
    drawTabTitleBar(_c: any): void;
    drawMenuItem(_c: any, _submenuOpen: any, _checked: any): void;
    drawMenuStrip(_c: any): void;
    drawMenu(_c: any, _paddingDisabled: any): void;
    drawMenuRightArrow(_c: any): void;
    drawRadioButton(_c: any, _selected: any, _depressed: any): void;
    drawCheckBox(_c: any, _selected: any, _depressed: any): void;
    drawGroupBox(_c: any, _textStart: any, _textHeight: any, _textWidth: any): void;
    drawTextBox(_c: any): void;
    drawWindow(_c: any, _topHeight: any, _inFocus: any): void;
    drawWindowCloseButton(_c: any, _depressed: any, _hovered: any, _disabled: any): void;
    drawWindowMaximizeButton(_c: any, _depressed: any, _hovered: any, _disabled: any, _maximized: any): void;
    drawWindowMinimizeButton(_c: any, _depressed: any, _hovered: any, _disabled: any): void;
    drawStatusBar(_c: any): void;
    drawShadow(_c: any): void;
    drawScrollBarBar(_c: any, _depressed: any, _hovered: any, _horizontal: any): void;
    drawScrollBar(_c: any, _horizontal: any, _depressed: any): void;
    drawScrollButton(_c: any, _direction: any, _depressed: any, _hovered: any, _disabled: any): void;
    drawProgressBar(_c: any, _horizontal: any, _progress: any): void;
    drawListBox(_c: any): void;
    drawListBoxLine(_c: any, _selected: any, _even: any): void;
    drawSlider(_c: any, _horizontal: any, _numNotches: any, _barSize: any): void;
    drawSlideButton(_c: any, _depressed: any, _horizontal: any): void;
    drawComboBox(_c: any, _down: any, _menuOpen: any): void;
    drawComboDownArrow(_c: any, _hovered: any, _down: any, _open: any, _disabled: any): void;
    drawToolTip(_c: any): void;
    drawNumericUpDownButton(_c: any, _depressed: any, _up: any): void;
    drawTreeButton(_c: any, _open: any): void;
    drawTreeControl(_c: any): void;
    drawMenuDivider(_c: any): void;
    drawCategoryHolder(_c: any): void;
    drawCategoryInner(_c: any, _collapsed: any): void;
    drawHighlight(control: any): void;
    drawKeyboardHighlight(_control: any, x: any, y: any, w: any, h: any, offset: any): void;
    /** Fills a rectangle with a checkerboard, the backdrop of translucent colours. */
    drawChecker(x: any, y: any, w: any, h: any, cell?: number): void;
    drawColorDisplay(control: any, color: any): void;
    drawModalControl(control: any): void;
    drawTreeNode(_control: any, open: any, _selected: any, labelHeight: any, _labelWidth: any, halfWay: any, lastBranch: any, isRoot: any): void;
    drawPropertyTreeNode(control: any, borderLeft: any, borderTop: any): void;
    drawPropertyRow(control: any, width: any, beingEdited: any, hovered: any): void;
    /**
     * Draws a toggle switch: a pill-shaped track and a round knob.
     * @param t knob position, 0 (off) to 1 (on); animated by the control
     */
    drawToggleSwitch(c: any, t: any, hovered: any, disabled: any): void;
    /**
     * Draws a rotary knob. The value arc runs clockwise over 270°, from
     * bottom-left to bottom-right.
     * @param fraction value position, 0 to 1
     */
    drawKnob(c: any, fraction: any, hovered: any, depressed: any, disabled: any): void;
    /**
     * Draws a value bar: the slider of tweak panels (dat.gui / lil-gui), a
     * field whose background fills up to the value.
     */
    drawValueBar(c: any, fraction: any, hovered: any, focused: any, disabled: any): void;
    /**
     * Draws a column header of a data grid.
     * @param sort 1 ascending, -1 descending, 0 not sorted on this column
     */
    drawColumnHeader(c: any, hovered: any, depressed: any, sort: any): void;
    /** Draws one day cell of a calendar. */
    drawCalendarDay(c: any, selected: any, today: any, inMonth: any, hovered: any): void;
    /**
     * Draws the panel of a toast notification.
     * @param kind 'info' | 'success' | 'warning' | 'error'
     */
    drawToast(c: any, kind: any): void;
    /** Background and grid of a plot, histogram or curve editor; `grid` is [xLines, yLines] in 0..1. */
    drawGraph(c: any, gridX?: any[], gridY?: any[]): void;
    /** Small round handle used by curve and gradient editors. */
    drawHandle(x: any, y: any, size: any, color: any, selected: any, hovered: any): void;
    /** Outline drawn around the control under the cursor by the inspector. */
    drawInspectorHighlight(x: any, y: any, w: any, h: any, picked: any): void;
    /** Anti-aliased chevron centred on (x, y). dir: 'up' | 'down' | 'left' | 'right'. */
    drawChevron(x: any, y: any, size: any, dir: any, color: any, width?: number): void;
    /** × symbol centred on (x, y). */
    drawCross(x: any, y: any, size: any, color: any, width?: number): void;
    /** Magnifying glass centred on (x, y). */
    drawSearchIcon(x: any, y: any, size: any, color: any, width?: number): void;
    /** Check mark fitted in the square at (x, y). */
    drawCheckMark(x: any, y: any, size: any, color: any, width?: number): void;
    drawArrowDown(x: any, y: any, w: any, h: any): void;
    drawArrowUp(x: any, y: any, w: any, h: any): void;
    drawArrowLeft(x: any, y: any, w: any, h: any): void;
    drawArrowRight(x: any, y: any, w: any, h: any): void;
    drawCheck(x: any, y: any, w: any, h: any): void;
}
