import { WebGPURenderer } from '../render/WebGPURenderer.js';
/**
 * Draws a GWEN canvas into the frames of a three.js WebGPURenderer, on
 * three's own GPUDevice and canvas: no second canvas, no copies, and GUI
 * controls can show three's render targets directly (TextureView).
 *
 *     const renderer = new THREE.WebGPURenderer({ antialias: true });
 *     await renderer.init();
 *     const gui = await ThreeOverlay.create(renderer, { skin: r => new FlatSkin(r, 'dark') });
 *     const panel = new TweakPanel(gui.canvas, { title: 'Scene' });
 *     renderer.setAnimationLoop(() => {
 *       renderer.render(scene, camera);
 *       gui.render();                  // after three, every frame
 *     });
 *
 * Input that the GUI does not use (the pointer over the scene, keys while no
 * control has the keyboard) still reaches three's controls, such as
 * OrbitControls, on the same element. This module does not import three.js.
 */
export declare class ThreeOverlay {
    #private;
    three: any;
    /** The GWEN renderer, sharing three's device. */
    renderer: any;
    /** The GWEN canvas: parent your controls to it. */
    canvas: any;
    host: any;
    _restoreConfigure: any;
    _size: string;
    /**
     * @param {any} threeRenderer a THREE.WebGPURenderer (initialised, or it is initialised here)
     * @param {{ skin?: (renderer: WebGPURenderer) => import('../skin/Skin.js').Skin | Promise<import('../skin/Skin.js').Skin>,
     *           passThrough?: boolean, scale?: number, defaultFonts?: boolean, fontBaseUrl?: string|URL,
     *           fonts?: Record<string, any>, fallbackFonts?: any[], slugWeight?: boolean|'auto', slugSupersample?: boolean }} [options]
     */
    static create(threeRenderer: any, { skin, passThrough, scale, defaultFonts, fontBaseUrl, fonts, fallbackFonts, slugWeight, slugSupersample, }?: {
        skin?: (renderer: WebGPURenderer) => import('../skin/Skin.js').Skin | Promise<import('../skin/Skin.js').Skin>;
        passThrough?: boolean;
        scale?: number;
        defaultFonts?: boolean;
        fontBaseUrl?: string | URL;
        fonts?: Record<string, any>;
        fallbackFonts?: any[];
        slugWeight?: boolean | 'auto';
        slugSupersample?: boolean;
    }): Promise<ThreeOverlay>;
    constructor(threeRenderer: any, renderer: any, canvas: any, host: any, restoreConfigure?: any);
    /**
     * Draws the GUI over what three rendered this frame. Call it right after
     * `threeRenderer.render()`, in the same animation frame.
     */
    render(): void;
    /** Removes the GUI's listeners and GPU resources (three's are left alone). */
    dispose(): void;
}
