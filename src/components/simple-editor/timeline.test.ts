import { describe, expect, it } from "vitest";
import { addCut, formatTime, keptSegments, playableTime } from "./timeline";

describe("addCut", () => {
	it("keeps cuts sorted and merges overlaps", () => {
		let cuts = addCut([], { start: 10, end: 12 });
		cuts = addCut(cuts, { start: 2, end: 4 });
		expect(cuts).toEqual([
			{ start: 2, end: 4 },
			{ start: 10, end: 12 },
		]);
		expect(addCut(cuts, { start: 3, end: 11 })).toEqual([{ start: 2, end: 12 }]);
	});

	it("accepts a range dragged right to left, and ignores slivers", () => {
		expect(addCut([], { start: 5, end: 3 })).toEqual([{ start: 3, end: 5 }]);
		expect(addCut([], { start: 5, end: 5.01 })).toEqual([]);
	});
});

describe("keptSegments", () => {
	it("is [in, out] with no cuts", () => {
		expect(keptSegments(1, 9, [])).toEqual([{ start: 1, end: 9 }]);
	});

	it("removes middle cuts and clips cuts at the in and out points", () => {
		expect(
			keptSegments(2, 20, [
				{ start: 0, end: 3 },
				{ start: 8, end: 10 },
				{ start: 18, end: 25 },
			]),
		).toEqual([
			{ start: 3, end: 8 },
			{ start: 10, end: 18 },
		]);
	});

	it("is empty when everything is cut", () => {
		expect(keptSegments(0, 10, [{ start: 0, end: 10 }])).toEqual([]);
	});
});

describe("playableTime", () => {
	const segments = [
		{ start: 1, end: 3 },
		{ start: 5, end: 7 },
	];
	it("skips gaps and stops after the last segment", () => {
		expect(playableTime(0, segments)).toBe(1);
		expect(playableTime(2, segments)).toBe(2);
		expect(playableTime(4, segments)).toBe(5);
		expect(playableTime(7, segments)).toBeNull();
	});
});

describe("formatTime", () => {
	it("formats minutes, seconds and tenths", () => {
		expect(formatTime(65.47)).toBe("1:05.4");
		expect(formatTime(Number.NaN)).toBe("0:00.0");
	});
});
