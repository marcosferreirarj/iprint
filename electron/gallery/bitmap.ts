// nativeImage's raw bitmap is Skia's native 32-bit layout, BGRA on Windows and Linux (the
// platforms iprint ships on), while stitch.ts works on RGBA. Swapping red and blue converts
// either way.
import type { RgbaImage } from "../../src/lib/capture/stitch";

/** BGRA <-> RGBA, into a new buffer. */
export function swapRedBlue(source: Uint8Array | Uint8ClampedArray): Uint8ClampedArray {
	const out = new Uint8ClampedArray(source.length);
	for (let i = 0; i < source.length; i += 4) {
		out[i] = source[i + 2];
		out[i + 1] = source[i + 1];
		out[i + 2] = source[i];
		out[i + 3] = source[i + 3];
	}
	return out;
}

/** `nativeImage.toBitmap()` plus its size, as RGBA. */
export function bitmapToRgba(bitmap: Uint8Array, width: number, height: number): RgbaImage {
	if (bitmap.length !== width * height * 4) throw new Error("Bitmap size does not match");
	return { width, height, data: swapRedBlue(bitmap) };
}

/** RGBA back to the BGRA buffer `nativeImage.createFromBitmap` takes. */
export function rgbaToBitmap(image: RgbaImage): Buffer {
	return Buffer.from(swapRedBlue(image.data).buffer);
}
