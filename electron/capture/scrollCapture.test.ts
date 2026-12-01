import { describe, expect, it, vi } from "vitest";
import { type Bitmap, createBitmap } from "./bitmap";
import { autoScrollFrames, notchesFor, shouldKeepFrame, stitchScrollFrames } from "./scrollCapture";

// Values are spaced by 40 so that different rows really differ (bitmapsDiffer ignores noise).
const STEP = 40;

/** A 1-pixel-wide strip whose rows hold the given values. */
const strip = (...rows: number[]): Bitmap => {
	const bitmap = createBitmap(1, rows.length);
	rows.forEach((value, y) => bitmap.data.fill(value * STEP, y * 4, y * 4 + 3));
	return bitmap;
};
const rows = (b: Bitmap) => Array.from({ length: b.height }, (_, y) => b.data[y * 4] / STEP);

describe("shouldKeepFrame", () => {
	it("keeps the first grab", () => {
		expect(shouldKeepFrame(undefined, undefined, strip(1))).toBe(true);
	});

	it("waits for the content to settle, then keeps it once", () => {
		const kept = strip(1, 2);
		const moving = strip(5, 2);
		const settled = strip(5, 2);
		expect(shouldKeepFrame(kept, kept, moving)).toBe(false);
		expect(shouldKeepFrame(kept, strip(3, 2), moving)).toBe(false);
		expect(shouldKeepFrame(kept, moving, settled)).toBe(true);
		expect(shouldKeepFrame(settled, settled, strip(5, 2))).toBe(false);
	});
});

describe("autoScrollFrames", () => {
	const page = [strip(1, 2), strip(2, 3), strip(3, 4), strip(3, 4)];

	it("stops when a scroll changes nothing", async () => {
		let at = 0;
		const scroll = vi.fn(async () => {
			at = Math.min(at + 1, page.length - 1);
		});
		const frames = await autoScrollFrames({
			grab: async () => page[at],
			scroll,
			wait: () => Promise.resolve(),
		});
		expect(frames.map(rows)).toEqual([
			[1, 2],
			[2, 3],
			[3, 4],
		]);
		expect(scroll).toHaveBeenCalledTimes(3);
	});

	it("stops at the frame limit and when cancelled", async () => {
		let n = 0;
		const grab = async () => strip(n++);
		const limited = await autoScrollFrames({
			grab,
			scroll: () => Promise.resolve(),
			wait: () => Promise.resolve(),
			maxFrames: 3,
		});
		expect(limited).toHaveLength(3);
		const cancelled = await autoScrollFrames({
			grab,
			scroll: () => Promise.resolve(),
			wait: () => Promise.resolve(),
			isCancelled: () => true,
		});
		expect(cancelled).toHaveLength(1);
	});

	it("starts from a frame it is given", async () => {
		const first = strip(6);
		const frames = await autoScrollFrames(
			{
				grab: async () => strip(6),
				scroll: () => Promise.resolve(),
				wait: () => Promise.resolve(),
			},
			first,
		);
		expect(frames).toEqual([first]);
	});
});

describe("stitchScrollFrames", () => {
	it("drops the overlapping rows of every frame but the first", () => {
		const frames = [strip(1, 2, 3), strip(2, 3, 4), strip(4, 5, 6)];
		const overlap = vi.fn((_top: Bitmap, bottom: Bitmap) => (bottom.data[0] === 2 * STEP ? 2 : 1));
		const stack = (images: Bitmap[]) => strip(...images.flatMap(rows));
		expect(rows(stitchScrollFrames(frames, overlap, stack))).toEqual([1, 2, 3, 4, 5, 6]);
	});

	it("drops a frame that is entirely overlap and survives nonsense overlaps", () => {
		const stack = (images: Bitmap[]) => strip(...images.flatMap(rows));
		expect(rows(stitchScrollFrames([strip(1, 2), strip(1, 2)], () => 99, stack))).toEqual([1, 2]);
		expect(rows(stitchScrollFrames([strip(1), strip(2)], () => -3, stack))).toEqual([1, 2]);
	});
});

describe("notchesFor", () => {
	it("scrolls about half the region, at least one notch", () => {
		expect(notchesFor(50)).toBe(1);
		expect(notchesFor(800)).toBe(4);
	});
});
