/** `nativeImage.toBitmap()` pixels (BGRA on Windows and Linux) as opaque RGBA for an ImageData. */
export function bgraToRgba(bgra: Uint8Array, pixelCount: number): Uint8ClampedArray<ArrayBuffer> {
	const rgba = new Uint8ClampedArray(pixelCount * 4);
	for (let i = 0; i < rgba.length; i += 4) {
		rgba[i] = bgra[i + 2];
		rgba[i + 1] = bgra[i + 1];
		rgba[i + 2] = bgra[i];
		rgba[i + 3] = 255;
	}
	return rgba;
}
