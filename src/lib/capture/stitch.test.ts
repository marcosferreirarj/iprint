import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { findVerticalOverlap, type RgbaImage, stitchImages } from "./stitch";

function solid(width: number, height: number, rgba: [number, number, number, number]): RgbaImage {
	const data = new Uint8ClampedArray(width * height * 4);
	for (let i = 0; i < data.length; i += 4) data.set(rgba, i);
	return { width, height, data };
}

function pixel(image: RgbaImage, x: number, y: number): number[] {
	const p = (y * image.width + x) * 4;
	return Array.from(image.data.subarray(p, p + 4));
}

/** Deterministic pseudo-random page: every row distinct, like real content. */
function page(width: number, height: number, seed: number): RgbaImage {
	const data = new Uint8ClampedArray(width * height * 4);
	let s = seed >>> 0 || 1;
	for (let i = 0; i < data.length; i++) {
		s ^= s << 13;
		s ^= s >>> 17;
		s ^= s << 5;
		data[i] = (i & 3) === 3 ? 255 : s & 255;
	}
	return { width, height, data };
}

function rows(image: RgbaImage, from: number, count: number): RgbaImage {
	const bytes = image.width * 4;
	return {
		width: image.width,
		height: count,
		data: image.data.slice(from * bytes, (from + count) * bytes),
	};
}

function concatRows(...parts: RgbaImage[]): RgbaImage {
	return stitchImages(parts, "vertical");
}

function withNoise(image: RgbaImage, amount: number, seed: number): RgbaImage {
	const data = new Uint8ClampedArray(image.data);
	let s = seed >>> 0 || 7;
	for (let i = 0; i < data.length; i++) {
		if ((i & 3) === 3) continue;
		s = (s * 1103515245 + 12345) >>> 0;
		data[i] += ((s >>> 16) % (2 * amount + 1)) - amount;
	}
	return { ...image, data };
}

describe("stitchImages", () => {
	it("stacks vertically, padding narrower images with the background", () => {
		const out = stitchImages(
			[solid(4, 2, [255, 0, 0, 255]), solid(2, 3, [0, 255, 0, 255])],
			"vertical",
			{ background: [0, 0, 0, 0] },
		);
		expect([out.width, out.height]).toEqual([4, 5]);
		expect(pixel(out, 3, 1)).toEqual([255, 0, 0, 255]);
		expect(pixel(out, 1, 2)).toEqual([0, 255, 0, 255]);
		expect(pixel(out, 2, 2)).toEqual([0, 0, 0, 0]);
	});

	it("places side by side and centres when asked", () => {
		const out = stitchImages(
			[solid(2, 4, [255, 0, 0, 255]), solid(3, 2, [0, 0, 255, 255])],
			"horizontal",
			{ align: "center" },
		);
		expect([out.width, out.height]).toEqual([5, 4]);
		expect(pixel(out, 2, 0)).toEqual([255, 255, 255, 255]);
		expect(pixel(out, 2, 1)).toEqual([0, 0, 255, 255]);
		expect(pixel(out, 4, 2)).toEqual([0, 0, 255, 255]);
		expect(pixel(out, 4, 3)).toEqual([255, 255, 255, 255]);
	});

	it("refuses an empty list", () => {
		expect(() => stitchImages([], "vertical")).toThrow();
	});

	it("keeps every source pixel at its offset (randomized)", () => {
		const size = fc.record({
			w: fc.integer({ min: 1, max: 9 }),
			h: fc.integer({ min: 1, max: 9 }),
		});
		fc.assert(
			fc.property(
				fc.array(size, { minLength: 1, maxLength: 5 }),
				fc.constantFrom("vertical" as const, "horizontal" as const),
				fc.constantFrom("start" as const, "center" as const),
				(sizes, direction, align) => {
					const images = sizes.map((s, i) => page(s.w, s.h, i + 1));
					const out = stitchImages(images, direction, { align });
					const vertical = direction === "vertical";
					expect(out.data.length).toBe(out.width * out.height * 4);
					let offset = 0;
					for (const image of images) {
						const across = vertical ? out.width - image.width : out.height - image.height;
						const shift = align === "center" ? Math.floor(across / 2) : 0;
						const x = image.width - 1;
						const y = image.height - 1;
						const outX = (vertical ? shift : offset) + x;
						const outY = (vertical ? offset : shift) + y;
						expect(pixel(out, outX, outY)).toEqual(pixel(image, x, y));
						offset += vertical ? image.height : image.width;
					}
					expect(offset).toBe(vertical ? out.height : out.width);
				},
			),
		);
	});
});

describe("findVerticalOverlap", () => {
	it("finds the band a scroll repeated", () => {
		const doc = page(40, 300, 3);
		const top = rows(doc, 0, 100);
		const bottom = rows(doc, 70, 100);
		expect(findVerticalOverlap(top, bottom)).toBe(30);
	});

	it("returns 0 for unrelated frames, even with the same blank margins", () => {
		const margin = solid(40, 10, [255, 255, 255, 255]);
		const top = concatRows(margin, page(40, 80, 1), margin);
		const bottom = concatRows(margin, page(40, 80, 2), margin);
		expect(findVerticalOverlap(top, bottom)).toBe(0);
	});

	it("returns the whole height when nothing scrolled", () => {
		const frame = page(40, 60, 9);
		expect(findVerticalOverlap(frame, frame)).toBe(60);
	});

	it("returns 0 when the widths differ", () => {
		expect(findVerticalOverlap(page(40, 50, 1), page(41, 50, 1))).toBe(0);
	});

	it("counts a fixed header as repeated", () => {
		const header = page(40, 12, 77);
		const doc = page(40, 300, 5);
		const top = concatRows(header, rows(doc, 0, 88));
		const bottom = concatRows(header, rows(doc, 50, 88));
		// Content overlap: 88 - 50 = 38 rows, after the 12 header rows.
		expect(findVerticalOverlap(top, bottom)).toBe(12 + 38);
	});

	it("tolerates a few differing rows inside the overlap", () => {
		const doc = page(40, 300, 4);
		const top = rows(doc, 0, 120);
		const bottom = rows(doc, 40, 120);
		// A caret blinked on one row of the overlap.
		bottom.data.fill(0, 10 * 40 * 4, 11 * 40 * 4);
		expect(findVerticalOverlap(top, bottom)).toBe(80);
	});

	it("matches the scroll offset for any page, viewport, scroll, header and noise (randomized)", () => {
		fc.assert(
			fc.property(
				fc.integer({ min: 1, max: 1_000_000 }),
				fc.integer({ min: 8, max: 64 }),
				fc.integer({ min: 20, max: 90 }),
				fc.integer({ min: 1, max: 120 }),
				fc.integer({ min: 0, max: 15 }),
				fc.integer({ min: 0, max: 3 }),
				(seed, width, viewport, scroll, headerRows, noise) => {
					const content = viewport - headerRows;
					const doc = page(width, content + scroll + 1, seed);
					const header = page(width, headerRows, seed + 1);
					const parts = (from: number) =>
						headerRows > 0
							? concatRows(header, rows(doc, from, content))
							: rows(doc, from, content);
					const top = parts(0);
					const bottom = withNoise(parts(scroll), noise, seed);
					const overlap = content - scroll;
					const expected = overlap >= 4 ? headerRows + overlap : 0;
					expect(findVerticalOverlap(top, bottom)).toBe(expected);
				},
			),
			{ numRuns: 200 },
		);
	});
});
