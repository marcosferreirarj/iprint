import { describe, expect, it } from "vitest";
import {
	allDisplaysLayout,
	clampRect,
	dipRectToPixels,
	fitInside,
	matchSourcesToDisplays,
	pixelRectToDip,
	snapToEdge,
	thumbnailSizeFor,
} from "./geometry";

const display = (id: number, x: number, y: number, width: number, height: number, scale = 1) => ({
	id,
	bounds: { x, y, width, height },
	scaleFactor: scale,
});

describe("matchSourcesToDisplays", () => {
	it("matches by display_id, in display order", () => {
		const displays = [display(1, 0, 0, 10, 10), display(2, 10, 0, 10, 10)];
		const sources = [
			{ display_id: "2", name: "b" },
			{ display_id: "1", name: "a" },
		];
		expect(matchSourcesToDisplays(sources, displays).map((m) => m.source.name)).toEqual(["a", "b"]);
	});

	it("falls back to position when display_id is empty (Linux)", () => {
		const displays = [display(7, 0, 0, 10, 10), display(8, 10, 0, 10, 10)];
		const sources = [{ display_id: "" }, { display_id: "" }];
		const matched = matchSourcesToDisplays(sources, displays);
		expect(matched.map((m) => m.display.id)).toEqual([7, 8]);
		expect(matched[0].source).toBe(sources[0]);
	});

	it("never gives one source to two displays", () => {
		const displays = [display(1, 0, 0, 10, 10), display(2, 10, 0, 10, 10)];
		const sources = [{ display_id: "1" }];
		expect(matchSourcesToDisplays(sources, displays)).toHaveLength(1);
	});
});

describe("pixel geometry", () => {
	it("asks for the largest display's pixels", () => {
		expect(
			thumbnailSizeFor([display(1, 0, 0, 1920, 1080), display(2, 0, 0, 1280, 1440, 1.5)]),
		).toEqual({ width: 1920, height: 2160 });
	});

	it("converts a DIP rect with the scale factor and clamps it to the frame", () => {
		expect(
			dipRectToPixels({ x: 10, y: 20, width: 100, height: 50 }, 1.5, { width: 300, height: 300 }),
		).toEqual({ x: 15, y: 30, width: 150, height: 75 });
		expect(
			dipRectToPixels({ x: 190, y: 0, width: 50, height: 10 }, 1, { width: 200, height: 100 }),
		).toEqual({ x: 190, y: 0, width: 10, height: 10 });
		expect(
			dipRectToPixels({ x: 300, y: 0, width: 5, height: 5 }, 1, { width: 200, height: 100 }),
		).toBeNull();
	});

	it("clamps and rejects rects outside", () => {
		expect(
			clampRect({ x: -5, y: -5, width: 10, height: 10 }, { x: 0, y: 0, width: 4, height: 4 }),
		).toEqual({ x: 0, y: 0, width: 4, height: 4 });
		expect(
			clampRect({ x: 5, y: 5, width: 1, height: 1 }, { x: 0, y: 0, width: 4, height: 4 }),
		).toBeNull();
	});

	it("divides X11 pixels by the scale", () => {
		expect(pixelRectToDip({ x: 20, y: 40, width: 200, height: 100 }, 2)).toEqual({
			x: 10,
			y: 20,
			width: 100,
			height: 50,
		});
	});
});

describe("allDisplaysLayout", () => {
	it("keeps the desktop arrangement at the largest scale", () => {
		const layout = allDisplaysLayout([display(1, 0, 0, 100, 50), display(2, -50, 50, 50, 50, 2)]);
		expect(layout.size).toEqual({ width: 300, height: 200 });
		expect(layout.placements).toEqual([
			{ id: 1, rect: { x: 100, y: 0, width: 200, height: 100 } },
			{ id: 2, rect: { x: 0, y: 100, width: 100, height: 100 } },
		]);
	});

	it("is empty without displays", () => {
		expect(allDisplaysLayout([]).size).toEqual({ width: 0, height: 0 });
	});
});

describe("fitInside", () => {
	it("shrinks keeping aspect, never enlarges", () => {
		expect(fitInside({ width: 4000, height: 1000 }, { width: 2000, height: 2000 })).toEqual({
			width: 2000,
			height: 500,
		});
		expect(fitInside({ width: 100, height: 50 }, { width: 2000, height: 2000 })).toEqual({
			width: 100,
			height: 50,
		});
	});
});

describe("snapToEdge", () => {
	const work = { x: 0, y: 0, width: 1000, height: 800 };
	const size = { width: 48, height: 48 };

	it("glues to the nearest edge within the threshold", () => {
		expect(snapToEdge({ x: 940, y: 300 }, size, work)).toEqual({ x: 952, y: 300 });
		expect(snapToEdge({ x: 10, y: 790 }, size, work)).toEqual({ x: 0, y: 752 });
	});

	it("leaves a position away from the edges alone", () => {
		expect(snapToEdge({ x: 400, y: 300 }, size, work)).toEqual({ x: 400, y: 300 });
	});

	it("pulls a window dropped off screen back inside", () => {
		expect(snapToEdge({ x: -200, y: 5000 }, size, { ...work, x: 1000 })).toEqual({
			x: 1000,
			y: 752,
		});
	});
});
