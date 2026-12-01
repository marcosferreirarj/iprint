import { describe, expect, it } from "vitest";
import {
	addBorder,
	type Bitmap,
	bitmapsDiffer,
	blendOver,
	blit,
	createBitmap,
	cropBitmap,
	hexToBgra,
} from "./bitmap";

const solid = (width: number, height: number, pixel: number[]): Bitmap => {
	const bitmap = createBitmap(width, height);
	for (let i = 0; i < bitmap.data.length; i += 4) bitmap.data.set(pixel, i);
	return bitmap;
};
const pixel = (b: Bitmap, x: number, y: number) =>
	Array.from(b.data.subarray((y * b.width + x) * 4, (y * b.width + x) * 4 + 4));

describe("blit and crop", () => {
	it("copies with clipping", () => {
		const dst = createBitmap(3, 3);
		blit(dst, solid(2, 2, [1, 2, 3, 255]), 2, -1);
		expect(pixel(dst, 2, 0)).toEqual([1, 2, 3, 255]);
		expect(pixel(dst, 1, 0)).toEqual([0, 0, 0, 0]);
		expect(pixel(dst, 2, 1)).toEqual([0, 0, 0, 0]);
	});

	it("crops a rect", () => {
		const src = createBitmap(3, 2);
		src.data.set([9, 9, 9, 9], (1 * 3 + 2) * 4);
		const out = cropBitmap(src, { x: 2, y: 1, width: 1, height: 1 });
		expect(out.width).toBe(1);
		expect(pixel(out, 0, 0)).toEqual([9, 9, 9, 9]);
	});
});

describe("blendOver", () => {
	it("keeps opaque pixels, skips transparent ones, mixes the rest (premultiplied)", () => {
		const dst = solid(3, 1, [100, 100, 100, 255]);
		const src = createBitmap(3, 1);
		src.data.set([200, 0, 0, 255], 0);
		src.data.set([0, 0, 0, 0], 4);
		src.data.set([50, 50, 50, 128], 8);
		blendOver(dst, src, 0, 0);
		expect(pixel(dst, 0, 0)).toEqual([200, 0, 0, 255]);
		expect(pixel(dst, 1, 0)).toEqual([100, 100, 100, 255]);
		expect(pixel(dst, 2, 0)).toEqual([100, 100, 100, 255]);
	});

	it("clips a sprite hanging off the edge", () => {
		const dst = solid(2, 2, [0, 0, 0, 255]);
		blendOver(dst, solid(2, 2, [255, 255, 255, 255]), -1, -1);
		expect(pixel(dst, 0, 0)).toEqual([255, 255, 255, 255]);
		expect(pixel(dst, 1, 1)).toEqual([0, 0, 0, 255]);
	});
});

describe("addBorder", () => {
	it("frames the image in the colour, BGRA", () => {
		expect(hexToBgra("#ff8000")).toEqual([0, 128, 255, 255]);
		expect(hexToBgra("nope")).toEqual([0, 0, 0, 255]);
		const out = addBorder(solid(1, 1, [1, 1, 1, 255]), 2, "#ff0000");
		expect([out.width, out.height]).toEqual([5, 5]);
		expect(pixel(out, 0, 0)).toEqual([0, 0, 255, 255]);
		expect(pixel(out, 2, 2)).toEqual([1, 1, 1, 255]);
	});
});

describe("bitmapsDiffer", () => {
	it("ignores a few changed pixels, notices real changes", () => {
		const a = solid(100, 100, [10, 10, 10, 255]);
		const b = solid(100, 100, [10, 10, 10, 255]);
		expect(bitmapsDiffer(a, b)).toBe(false);
		b.data.set([200, 200, 200, 255], 0);
		expect(bitmapsDiffer(a, b)).toBe(false);
		for (let i = 0; i < 400; i += 4) b.data.set([200, 200, 200, 255], i);
		expect(bitmapsDiffer(a, b)).toBe(true);
		expect(bitmapsDiffer(a, solid(100, 99, [10, 10, 10, 255]))).toBe(true);
	});
});
