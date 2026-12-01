import { describe, expect, it } from "vitest";
import { bitmapToRgba, rgbaToBitmap, swapRedBlue } from "./bitmap";

describe("bitmap channel order", () => {
	it("reads nativeImage's BGRA as RGBA", () => {
		// One pure-red pixel and one half-transparent blue one, as Skia stores them.
		const bgra = Uint8Array.from([0, 0, 255, 255, 255, 0, 0, 128]);
		const image = bitmapToRgba(bgra, 2, 1);
		expect(Array.from(image.data)).toEqual([255, 0, 0, 255, 0, 0, 255, 128]);
	});

	it("round-trips", () => {
		const rgba = Uint8ClampedArray.from([1, 2, 3, 4, 5, 6, 7, 8]);
		const bitmap = rgbaToBitmap({ width: 2, height: 1, data: rgba });
		expect(Array.from(bitmap)).toEqual([3, 2, 1, 4, 7, 6, 5, 8]);
		expect(Array.from(swapRedBlue(bitmap))).toEqual(Array.from(rgba));
	});

	it("refuses a buffer that does not match the size", () => {
		expect(() => bitmapToRgba(new Uint8Array(12), 2, 2)).toThrow();
	});
});
