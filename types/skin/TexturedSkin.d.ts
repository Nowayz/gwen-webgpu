import { Color } from '../core/types.js';
import { Skin } from './Skin.js';
/** One sprite on the skin sheet. Coordinates are in layout units. */
declare class Single {
    texture: any;
    u0: number;
    v0: number;
    u1: number;
    v1: number;
    width: any;
    height: any;
    constructor(texture: any, scale: any, x: any, y: any, w: any, h: any);
    draw(r: any, x: any, y: any, w: any, h: any, color?: Color): void;
    /** Draws at natural size, centred inside the given bounds. */
    drawCenter(r: any, b: any, color?: Color): void;
}
/** A nine-slice sprite: corners keep their size, edges and centre stretch. */
declare class Bordered {
    texture: any;
    us: number[];
    vs: number[];
    margin: any;
    constructor(texture: any, scale: any, x: any, y: any, w: any, h: any, margin: any, drawMarginScale?: number);
    /** @param mask bit i draws slice i (row-major, 0 = top-left … 8 = bottom-right) */
    draw(r: any, x: any, y: any, w: any, h: any, color?: Color, mask?: number): void;
}
/**
 * Takes the colour out of pixels, in place (see grayLevel): what a skin sheet goes through for
 * `TexturedSkin.load(…, { grayscale: true })`.
 * @param {{ data: Uint8ClampedArray|Uint8Array }} pixels RGBA bytes, as in ImageData
 * @param {number} [emphasis] how much darker saturated colours come out; 0 keeps every pixel as bright as it was
 */
export declare function grayscalePixels(pixels: {
    data: Uint8ClampedArray | Uint8Array;
}, emphasis?: number): void;
/**
 * Skin driven by a GWEN skin sheet such as DefaultSkin.png
 * (Gwen::Skin::TexturedBase). Any sheet that follows the GWEN layout works.
 */
export declare class TexturedSkin extends Skin {
    #private;
    texture: any;
    /** The skin is drawn without colour (see load()). */
    grayscale: boolean;
    _emphasis: number;
    /** Sheet pixels per layout unit (2 for a 1024-wide sheet). */
    sheetScale: number;
    textures: {
        shadow: Bordered;
        tooltip: Bordered;
        statusBar: Bordered;
        selection: Bordered;
        groupBox: Bordered;
        panel: {
            normal: Bordered;
            bright: Bordered;
            dark: Bordered;
            highlight: Bordered;
        };
        window: {
            normal: Bordered;
            inactive: Bordered;
            close: Single;
            closeHover: Single;
            closeDown: Single;
            mini: Single;
            miniHover: Single;
            miniDown: Single;
            maxi: Single;
            maxiHover: Single;
            maxiDown: Single;
            restore: Single;
            restoreHover: Single;
            restoreDown: Single;
        };
        checkbox: {
            active: {
                checked: Single;
                normal: Single;
            };
            disabled: {
                checked: Single;
                normal: Single;
            };
        };
        radioButton: {
            active: {
                checked: Single;
                normal: Single;
            };
            disabled: {
                checked: Single;
                normal: Single;
            };
        };
        textBox: {
            normal: Bordered;
            focus: Bordered;
            disabled: Bordered;
        };
        tree: {
            background: Bordered;
            plus: Single;
            minus: Single;
        };
        progressBar: {
            back: Bordered;
            front: Bordered;
        };
        scroller: {
            trackV: Bordered;
            barV: {
                normal: any;
                hover: any;
                down: any;
                disabled: any;
            };
            trackH: Bordered;
            barH: {
                normal: any;
                hover: any;
                down: any;
                disabled: any;
            };
            button: {
                normal: Bordered[];
                hover: Bordered[];
                down: Bordered[];
                disabled: Bordered[];
            };
        };
        menu: {
            rightArrow: Single;
            check: Single;
            strip: Bordered;
            backgroundWithMargin: Bordered;
            background: Bordered;
            hover: Bordered;
        };
        input: {
            button: {
                normal: Bordered;
                hovered: Bordered;
                disabled: Bordered;
                pressed: Bordered;
            };
            listBox: {
                background: Bordered;
                hovered: Bordered;
                evenLine: Bordered;
                oddLine: Bordered;
                evenLineSelected: Bordered;
                oddLineSelected: Bordered;
            };
            upDown: {
                up: {
                    normal: any;
                    hover: any;
                    down: any;
                    disabled: any;
                };
                down: {
                    normal: any;
                    hover: any;
                    down: any;
                    disabled: any;
                };
            };
            comboBox: {
                normal: any;
                hover: any;
                down: any;
                disabled: any;
                button: {
                    normal: any;
                    hover: any;
                    down: any;
                    disabled: any;
                };
            };
            slider: {
                h: {
                    normal: any;
                    hover: any;
                    down: any;
                    disabled: any;
                };
                v: {
                    normal: any;
                    hover: any;
                    down: any;
                    disabled: any;
                };
            };
        };
        tab: {
            control: Bordered;
            headerBar: Bordered;
            top: {
                active: Bordered;
                inactive: Bordered;
            };
            bottom: {
                active: Bordered;
                inactive: Bordered;
            };
            left: {
                active: Bordered;
                inactive: Bordered;
            };
            right: {
                active: Bordered;
                inactive: Bordered;
            };
        };
        categoryList: {
            outer: Bordered;
            inner: Bordered;
            header: Bordered;
        };
    };
    /**
     * Loads a sheet and builds the skin.
     *
     * A sheet may be drawn at any resolution: its width relative to the 512
     * unit GWEN layout gives its scale, so a 1024×1024 sheet is a 2× sheet
     * that stays sharp on high-density displays. Pass `{ 1: url, 2: url2x }`
     * to choose by the renderer's current density (scale × pixel ratio).
     *
     * With `grayscale`, the sheet is drawn without its colour: the same shading and gradients in
     * grays, and the colours the skin adds for the newer controls in gray as well. The sheet
     * marks selections, headers and highlights with colour, so those come out darker than their
     * brightness alone would make them (`emphasis`, 0.45 unless given; 0 keeps every pixel
     * exactly as bright as it was, and white text on a selection hard to read). What a control
     * shows of your data keeps its colours: plot lines, colour swatches, the red of an error.
     *
     * @param {import('../render/Renderer.js').Renderer} renderer
     * @param {string|ImageBitmap|HTMLImageElement|Blob|Record<number, string|ImageBitmap|Blob>} source
     * @param {{ grayscale?: boolean, emphasis?: number }} [options]
     */
    static load(renderer: import('../render/Renderer.js').Renderer, source: string | ImageBitmap | HTMLImageElement | Blob | Record<number, string | ImageBitmap | Blob>, options?: {
        grayscale?: boolean;
        emphasis?: number;
    }): Promise<TexturedSkin>;
    /**
     * @param renderer
     * @param texture the sheet, loaded readable (and through grayscalePixels for a gray skin: see load())
     * @param {{ grayscale?: boolean, emphasis?: number }} [options]
     */
    constructor(renderer: any, texture: any, options?: {
        grayscale?: boolean;
        emphasis?: number;
    });
    dispose(): void;
    drawButton(c: any, depressed: any, hovered: any, disabled: any): void;
    drawMenuItem(c: any, submenuOpen: any, checked: any): void;
    drawMenuStrip(c: any): void;
    drawMenu(c: any, paddingDisabled: any): void;
    drawMenuRightArrow(c: any): void;
    drawShadow(c: any): void;
    drawRadioButton(c: any, selected: any, _depressed: any): void;
    drawCheckBox(c: any, selected: any, _depressed: any): void;
    drawGroupBox(c: any, textStart: any, textHeight: any, textWidth: any): void;
    drawTextBox(c: any): void;
    drawTabButton(c: any, active: any, dir: any): void;
    drawTabControl(c: any): void;
    drawTabTitleBar(c: any): void;
    drawGenericPanel(c: any): void;
    drawWindow(c: any, _topHeight: any, inFocus: any): void;
    drawScrollBar(c: any, horizontal: any, _depressed: any): void;
    drawScrollBarBar(c: any, depressed: any, hovered: any, horizontal: any): void;
    /** A column header: a button without its ends, so that the cells of a header join into one bar. */
    drawColumnHeader(c: any, hovered: any, depressed: any, sort: any): void;
    /** A value bar: a text box, inset as they are, filled up to the value as a progress bar is. */
    drawValueBar(c: any, fraction: any, _hovered: any, focused: any, disabled: any): void;
    /** A switch: the well of a progress bar, filled when it is on, with the handle of a slider in it. */
    drawToggleSwitch(c: any, t: any, hovered: any, disabled: any): void;
    drawProgressBar(c: any, horizontal: any, progress: any): void;
    drawListBox(c: any): void;
    drawListBoxLine(c: any, selected: any, even: any): void;
    drawSlider(c: any, horizontal: any, numNotches: any, barSize: any): void;
    drawSlideButton(c: any, depressed: any, horizontal: any): void;
    drawComboBox(c: any, down: any, menuOpen: any): void;
    drawComboDownArrow(c: any, hovered: any, down: any, open: any, disabled: any): void;
    drawToolTip(c: any): void;
    drawScrollButton(c: any, direction: any, depressed: any, hovered: any, disabled: any): void;
    drawNumericUpDownButton(c: any, depressed: any, up: any): void;
    drawStatusBar(c: any): void;
    drawTreeButton(c: any, open: any): void;
    drawTreeControl(c: any): void;
    drawTreeNode(c: any, open: any, selected: any, labelHeight: any, labelWidth: any, halfWay: any, lastBranch: any, isRoot: any): void;
    drawMenuDivider(c: any): void;
    drawWindowCloseButton(c: any, depressed: any, hovered: any, disabled: any): void;
    drawWindowMaximizeButton(c: any, depressed: any, hovered: any, disabled: any, maximized: any): void;
    drawWindowMinimizeButton(c: any, depressed: any, hovered: any, disabled: any): void;
    drawCategoryHolder(c: any): void;
    drawCategoryInner(c: any, collapsed: any): void;
}
export {};
