import { Color } from '../core/types.js';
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
            classic: boolean;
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
            classic: boolean;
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
            classic: boolean;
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
    classic: {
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
            classic: boolean;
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
        colors: {
            window: {
                titleActive: string;
                titleInactive: string;
            };
            button: {
                normal: string;
                hover: string;
                down: string;
                disabled: string;
            };
            tab: {
                active: {
                    normal: string;
                    hover: string;
                    down: string;
                    disabled: string;
                };
                inactive: {
                    normal: string;
                    hover: string;
                    down: string;
                    disabled: string;
                };
            };
            tree: {
                lines: string;
                normal: string;
                hover: string;
                selected: string;
            };
            properties: {
                lineNormal: string;
                lineSelected: string;
                lineHover: string;
                title: string;
                columnNormal: string;
                columnSelected: string;
                columnHover: string;
                border: string;
                labelNormal: string;
                labelSelected: string;
                labelHover: string;
            };
            category: {
                header: string;
                headerClosed: string;
                line: {
                    text: string;
                    textHover: string;
                    textSelected: string;
                    button: string;
                    buttonHover: string;
                    buttonSelected: string;
                };
                lineAlt: {
                    text: string;
                    textHover: string;
                    textSelected: string;
                    button: string;
                    buttonHover: string;
                    buttonSelected: string;
                };
            };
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
    _toggleFill: any;
    _toggleHover: any;
    _toggleDown: any;
    _focusRing: any;
    _kbdHighlight: any;
    _menuHover: any;
    _rowSelDim: any;
    _rowHover: any;
    _rowAlt: any;
    _cPanelBorder: any;
    _cPanelTop: any;
    _cGroupBorder: any;
    _cBtnTop: any;
    _cBtnBot: any;
    _cBtnHi: any;
    _cBtnHovTop: any;
    _cBtnHovBot: any;
    _cBtnHovHi: any;
    _cBtnHovBorder: any;
    _cBtnDownTop: any;
    _cBtnDownBot: any;
    _cBtnDownHi: any;
    _cBtnDisTop: any;
    _cBtnDisBot: any;
    _cBtnDisHi: any;
    _cBtnDisBorder: any;
    _cComboFill: any;
    _cComboZone: any;
    _cComboHi: any;
    _cComboHov: any;
    _cComboHovHi: any;
    _cComboDown: any;
    _cComboDownHi: any;
    _cComboDis: any;
    _cComboDisHi: any;
    _cComboDisBorder: any;
    _cUpDownHov: any;
    _cUpDownDown: any;
    _cTextFill: any;
    _cTextInset: any;
    _cTextFocusInset: any;
    _cTextDisFill: any;
    _cTextDisInset: any;
    _cTextDisBorder: any;
    _cProgBackTop: any;
    _cProgBackBot: any;
    _cProgBackHi: any;
    _cProgBorder: any;
    _cProgFrontTop: any;
    _cProgFrontMid: any;
    _cProgFrontBot: any;
    _cProgFrontBorder: any;
    _cValFrontTop: any;
    _cValFrontBot: any;
    _cCheckMark: any;
    _cCheckBorder: any;
    _cRadioBorder: any;
    _cDisBoxFill: any;
    _cDisBoxHi: any;
    _cDisBoxBorder: any;
    _cDisMark: any;
    _cNotch: Color;
    _cSlideNorm: Color;
    _cSlideNormHi: Color;
    _cSlideNormBorder: Color;
    _cSlideHov: any;
    _cSlideHovHi: any;
    _cSlideHovBorder: any;
    _cSlideDown: any;
    _cSlideDownHi: any;
    _cSlideDownBorder: any;
    _cSlideDis: Color;
    _cSlideDisHi: Color;
    _cSlideDisBorder: Color;
    _cScrollTrack: any;
    _cScrollThumbHi: any;
    _cScrollHovHi: any;
    _cScrollDown: any;
    _cScrollDownHi: any;
    _cScrollBtn: any;
    _cScrollBtnHi: any;
    _cScrollBtnHov: any;
    _cScrollBtnBorder: any;
    _cScrollArrow: any;
    _cTabBorder: any;
    _cTabActBorder: any;
    _cTabActTop: any;
    _cTabHi: any;
    _cStripTop: any;
    _cStripBot: any;
    _cStripBorder: any;
    _cStatusFill: any;
    _cStatusBorder: any;
    _cMenuBg: any;
    _cMenuGutter: any;
    _cMenuGutterLine: any;
    _cMenuBorder: any;
    _cMenuHovFill: any;
    _cMenuHovBorder: any;
    _cMenuCheck: Color;
    _cListSel: any;
    _cListSelDim: any;
    _cListHov: any;
    _cListAlt: any;
    _cListBot: any;
    _cListInset: any;
    _cListBorder: any;
    _cTreeBorder: any;
    _cTreeSelFill: any;
    _cTreeSelBorder: any;
    _cTreeBtnBorder: Color;
    _cWinBody: any;
    _cWinBodyBot: any;
    _cWinBodyInact: any;
    _cWinBodyInactBot: any;
    _cWinBorder: any;
    _cWinTitleL: any;
    _cWinTitleM: any;
    _cWinTitleR: any;
    _cWinTitleInactL: any;
    _cWinTitleInactM: any;
    _cWinTitleInactR: any;
    _cWinTitleHi: any;
    _cWinTitleInactHi: any;
    _cWinDiv: Color;
    _cWinBodyHi: any;
    _cWinBtnNorm: Color;
    _cWinBtnHov: Color;
    _cWinBtnDown: Color;
    _cWinBtnSym: Color;
    _cWinBtnShadow: Color;
    _cCatOpenHdr: any;
    _cCatOpenHi: any;
    _cCatOpenBorder: Color;
    _cCatClosedHdr: any;
    _cCatClosedHi: any;
    _cCatClosedBorder: Color;
    _cTooltipBorder: any;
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
    drawComboDownArrow(c: any, _hovered: any, down: any, open: any, disabled: any, colorOverride?: any): void;
    drawNumericUpDownButton(c: any, depressed: any, up: any): void;
    drawMenuStrip(c: any): void;
    drawMenu(c: any, paddingDisabled: any): void;
    drawMenuItem(c: any, submenuOpen: any, checked: any): void;
    drawMenuRightArrow(c: any): void;
    drawMenuDivider(c: any): void;
    drawToolTip(c: any): void;
    drawScrollBar(c: any, _horizontal: any, _depressed: any): void;
    drawScrollBarBar(c: any, depressed: any, hovered: any, horizontal: any): void;
    drawScrollButton(c: any, direction: any, depressed: any, hovered: any, disabled: any): void;
    drawProgressBar(c: any, horizontal: any, progress: any): void;
    drawToggleSwitch(c: any, t: any, hovered: any, disabled: any): void;
    drawSlider(c: any, horizontal: any, numNotches: any, barSize: any): void;
    drawSlideButton(c: any, depressed: any, horizontal: any): void;
    drawColumnHeader(c: any, hovered: any, depressed: any, sort: any): void;
    drawValueBar(c: any, fraction: any, hovered: any, focused: any, disabled: any): void;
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
