// The demos draw their text in Ubuntu, which is packed with the repository (assets/fonts, under the
// Ubuntu Font Licence), so that they look the same on every machine and the screenshots made from them
// can be compared anywhere. The library itself asks for no font: a skin uses whatever its defaultFont
// names, and this is how an application gives it one of its own.

const FACES = [['Ubuntu', 'Ubuntu-Regular.ttf', '400'], ['Ubuntu', 'Ubuntu-Bold.ttf', '700'], ['Ubuntu Mono', 'UbuntuMono-Regular.ttf', '400']];

/** Loads the packed fonts; text measured before this resolves would be measured in a fallback font. */
export async function loadDemoFonts(base = new URL('../assets/fonts/', import.meta.url)) {
	await Promise.all(FACES.map(async ([family, file, weight]) => {
		const face = new FontFace(family, `url("${new URL(file, base)}")`, { weight });
		document.fonts.add(await face.load());
	}));
}

/** Gives a skin the packed fonts, at the sizes it had. Scripts Ubuntu lacks fall back to the system's fonts. */
export function useDemoFonts(skin) {
	skin.setDefaultFont('Ubuntu, sans-serif', skin.defaultFont.size);
	skin.monoFace = '"Ubuntu Mono", monospace';
	return skin;
}
