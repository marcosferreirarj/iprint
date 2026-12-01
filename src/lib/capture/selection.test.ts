import { describe, expect, it } from "vitest";
import {
	dragHandle,
	handleAt,
	moveRect,
	nudge,
	rectFromPoints,
	resizeRect,
	toHex,
	windowAt,
} from "./selection";

const bounds = { width: 100, height: 80 };

describe("selection math", () => {
	it("normalizes and clamps a drag", () => {
		expect(rectFromPoints({ x: 50, y: 60 }, { x: -10, y: 10 }, bounds)).toEqual({
			x: 0,
			y: 10,
			width: 50,
			height: 50,
		});
	});

	it("moves inside the bounds and resizes to at least 1", () => {
		const rect = { x: 10, y: 10, width: 20, height: 20 };
		expect(moveRect(rect, 500, -500, bounds)).toEqual({ x: 80, y: 0, width: 20, height: 20 });
		expect(resizeRect(rect, -50, 500, bounds)).toEqual({ x: 10, y: 10, width: 1, height: 70 });
	});

	it("finds handles, the body, and nothing", () => {
		const rect = { x: 10, y: 10, width: 40, height: 30 };
		expect(handleAt(rect, { x: 11, y: 9 })).toBe("nw");
		expect(handleAt(rect, { x: 50, y: 40 })).toBe("se");
		expect(handleAt(rect, { x: 30, y: 40 })).toBe("s");
		expect(handleAt(rect, { x: 30, y: 25 })).toBe("inside");
		expect(handleAt(rect, { x: 80, y: 25 })).toBeNull();
	});

	it("drags an edge, flipping past the opposite one", () => {
		const rect = { x: 10, y: 10, width: 40, height: 30 };
		expect(dragHandle(rect, "e", { x: 70, y: 0 }, bounds)).toEqual({
			x: 10,
			y: 10,
			width: 60,
			height: 30,
		});
		expect(dragHandle(rect, "w", { x: 60, y: 0 }, bounds)).toEqual({
			x: 50,
			y: 10,
			width: 10,
			height: 30,
		});
	});

	it("nudges with arrows: move, Shift for 10, resize with the modifier", () => {
		const rect = { x: 10, y: 10, width: 20, height: 20 };
		expect(nudge(rect, "ArrowLeft", { shift: false, resize: false }, bounds)?.x).toBe(9);
		expect(nudge(rect, "ArrowDown", { shift: true, resize: false }, bounds)?.y).toBe(20);
		expect(nudge(rect, "ArrowRight", { shift: false, resize: true }, bounds)?.width).toBe(21);
		expect(nudge(rect, "a", { shift: false, resize: false }, bounds)).toBeNull();
	});

	it("hit-tests windows top first", () => {
		const windows = [
			{ x: 10, y: 10, width: 10, height: 10, title: "top" },
			{ x: 0, y: 0, width: 100, height: 100, title: "below" },
		];
		expect(windowAt(windows, { x: 15, y: 15 })?.title).toBe("top");
		expect(windowAt(windows, { x: 50, y: 50 })?.title).toBe("below");
		expect(windowAt(windows, { x: 150, y: 50 })).toBeNull();
	});

	it("formats hex colours", () => {
		expect(toHex(255, 8, 0)).toBe("#ff0800");
	});
});
