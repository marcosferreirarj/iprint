// The canvas-free parts of the renderer. Canvas drawing itself is checked in the running app.
import { describe, expect, it } from "vitest";
import { balloonTailBase, bracketPath, effectsLayout, tornEdgePoints, wrapText } from "./render";
import { defaultEffects } from "./schema";

const measure = (s: string) => s.length * 10;

describe("wrapText", () => {
	it("breaks at spaces within the width and keeps explicit newlines", () => {
		expect(wrapText("aaa bbb ccc\nd", 75, measure)).toEqual(["aaa bbb", "ccc", "d"]);
	});

	it("breaks CJK between characters", () => {
		expect(wrapText("日本語です", 30, measure)).toEqual(["日本語", "です"]);
	});

	it("keeps an over-long word whole on its own line", () => {
		expect(wrapText("abcdefgh", 30, measure)).toEqual(["abcdefgh"]);
	});
});

describe("effectsLayout", () => {
	const size = { width: 100, height: 50 };

	it("is the image itself without shadow or reflection", () => {
		expect(effectsLayout(defaultEffects(), size)).toEqual({ width: 100, height: 50, x: 0, y: 0 });
	});

	it("makes room for the shadow on the side it falls and for the reflection below", () => {
		const effects = defaultEffects();
		effects.shadow = { enabled: true, blur: 10, offsetX: 4, offsetY: 4, color: "#000" };
		effects.reflection = { enabled: true, size: 0.5, opacity: 0.3 };

		expect(effectsLayout(effects, size)).toEqual({
			width: 120,
			height: 50 + 6 + 14 + 25,
			x: 6,
			y: 6,
		});
	});
});

describe("tornEdgePoints", () => {
	it("stays inside the image, tears only the chosen sides, and is the same every time", () => {
		const torn = { enabled: true, size: 8, top: false, right: false, bottom: true, left: false };
		const points = tornEdgePoints({ width: 100, height: 60 }, torn);

		for (const p of points) {
			expect(p.x).toBeGreaterThanOrEqual(0);
			expect(p.x).toBeLessThanOrEqual(100);
			expect(p.y).toBeGreaterThanOrEqual(0);
			expect(p.y).toBeLessThanOrEqual(60);
		}
		expect(points.filter((p) => p.y > 0 && p.y < 52 && p.x > 0 && p.x < 100)).toEqual([]);
		expect(points.length).toBeGreaterThan(4);
		expect(tornEdgePoints({ width: 100, height: 60 }, torn)).toEqual(points);
	});
});

describe("bracketPath", () => {
	it("spans the longer side and points toward the drag end", () => {
		const right = bracketPath({ x: 0, y: 0 }, { x: 10, y: 100 }, "square");
		expect(right).toEqual([
			["M", 0, 0],
			["L", 10, 0],
			["L", 10, 100],
			["L", 0, 100],
		]);
		const curly = bracketPath({ x: 0, y: 10 }, { x: 100, y: 0 }, "curly");
		expect(curly[0]).toEqual(["M", 0, 10]);
		expect(curly.some((c) => c[0] === "Q" && c[4] === 0)).toBe(true); // the tip reaches y = 0
	});
});

describe("balloonTailBase", () => {
	it("puts the tail on the edge facing its tip", () => {
		const box = { x: 0, y: 0, width: 100, height: 50 };
		expect(balloonTailBase(box, { x: 50, y: 200 }).a.y).toBe(50);
		expect(balloonTailBase(box, { x: 400, y: 25 }).a.x).toBe(100);
	});
});
