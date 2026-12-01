import { describe, expect, it } from "vitest";
import { captureFileName, layoutTiles, planScrollPositions } from "./plan.js";

describe("planScrollPositions", () => {
	it("steps one viewport at a time and clamps the last step to the page end", () => {
		expect(planScrollPositions(2500, 1000)).toEqual([0, 1000, 1500]);
	});
	it("needs one frame when the page fits the viewport", () => {
		expect(planScrollPositions(600, 1000)).toEqual([0]);
	});
	it("does not add a duplicate step when the page is an exact multiple", () => {
		expect(planScrollPositions(3000, 1000)).toEqual([0, 1000, 2000]);
	});
});

describe("layoutTiles", () => {
	it("stitches frames at device scale and takes the overlap from the last frame", () => {
		const frames = [0, 1000, 1500].map((scrollY) => ({ scrollY, height: 2000 }));
		expect(layoutTiles(frames, { pageHeight: 2500, scale: 2, width: 800 })).toEqual([
			{
				height: 5000,
				draws: [
					{ frame: 0, sy: 0, sh: 2000, dy: 0 },
					{ frame: 1, sy: 0, sh: 1000, dy: 2000 },
					{ frame: 2, sy: 0, sh: 2000, dy: 3000 },
				],
			},
		]);
	});

	it("splits into several images past the canvas limit", () => {
		const positions = planScrollPositions(20000, 1000);
		const frames = positions.map((scrollY) => ({ scrollY, height: 1000 }));
		const images = layoutTiles(frames, { pageHeight: 20000, scale: 1, width: 1000 });
		expect(images.map((i) => i.height)).toEqual([16384, 3616]);
		// The frame straddling the boundary is drawn into both images.
		expect(images[0].draws.at(-1)).toEqual({ frame: 16, sy: 0, sh: 384, dy: 16000 });
		expect(images[1].draws[0]).toEqual({ frame: 16, sy: 384, sh: 616, dy: 0 });
		const drawn = images.flatMap((i) => i.draws).reduce((sum, d) => sum + d.sh, 0);
		expect(drawn).toBe(20000);
	});

	it("also respects the canvas area limit for very wide pages", () => {
		const frames = [{ scrollY: 0, height: 20000 }];
		const images = layoutTiles(frames, { pageHeight: 20000, scale: 1, width: 32768 });
		expect(images[0].height).toBe(Math.floor(268_435_456 / 32768));
	});
});

describe("captureFileName", () => {
	const date = new Date(2026, 0, 5, 9, 7, 3);
	it("names a single image", () => {
		expect(captureFileName("page", "www.example.com", date)).toBe(
			"iprint/iprint_page_www.example.com_2026-01-05_09-07-03.png",
		);
	});
	it("numbers the parts and sanitizes the host", () => {
		expect(captureFileName("page", "localhost:3000", date, 1, 3)).toBe(
			"iprint/iprint_page_localhost_3000_2026-01-05_09-07-03_2of3.png",
		);
		expect(captureFileName("visible", "", date)).toBe(
			"iprint/iprint_visible_local_2026-01-05_09-07-03.png",
		);
	});
});
