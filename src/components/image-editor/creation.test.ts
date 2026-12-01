import { describe, expect, it } from "vitest";
import { parseItemStyle } from "@/lib/image-document/schema";
import {
	clampRegion,
	dragItem,
	finishItem,
	finishPolygon,
	resizeRect,
	startItem,
} from "./creation";
import { presetStyle, savePreset } from "./tools";

const style = parseItemStyle({ fontSize: 20 });
const at = { x: 10, y: 10 };

describe("drawing a new item", () => {
	it("an arrow goes from press to release, with its control point in the middle", () => {
		const item = dragItem(startItem("arrow", at, style, "a", null), at, { x: 50, y: 30 }, false);
		expect(item.points).toEqual([at, { x: 50, y: 30 }, { x: 30, y: 20 }]);
	});

	it("the constraint key makes a square", () => {
		const item = dragItem(startItem("rectangle", at, style, "r", null), at, { x: 40, y: 20 }, true);
		expect(item.points[1]).toEqual({ x: 40, y: 40 });
	});

	it("freehand accumulates points", () => {
		let item = startItem("freehand", at, style, "f", null);
		item = dragItem(item, at, { x: 20, y: 10 }, false);
		item = dragItem(item, at, { x: 20.5, y: 10 }, false);
		item = dragItem(item, at, { x: 30, y: 10 }, false);
		expect(item.points).toHaveLength(3);
	});

	it("a step gets a connector only when dragged far enough", () => {
		const step = startItem("step", at, style, "s", null);
		expect(dragItem(step, at, { x: 14, y: 10 }, false).style.connector).toBe(false);
		expect(dragItem(step, at, { x: 200, y: 10 }, false).style.connector).toBe(true);
	});

	it("a click gives text kinds and stamps a default size, and drops a tiny shape", () => {
		const text = finishItem(startItem("textbox", at, style, "t", null), at, false, null);
		expect(text?.points[1].x).toBe(230);
		const stamp = { src: "data:x", width: 32, height: 24 };
		expect(
			finishItem(startItem("stamp", at, style, "s", stamp), at, false, stamp)?.points[1],
		).toEqual({
			x: 42,
			y: 34,
		});
		expect(finishItem(startItem("rectangle", at, style, "r", null), at, false, null)).toBeNull();
	});

	it("a polygon drops the repeated points of its closing double-click", () => {
		const polygon = {
			...startItem("polygon", at, style, "p", null),
			points: [at, { x: 50, y: 10 }, { x: 50, y: 50 }, { x: 50, y: 50 }],
		};
		expect(finishPolygon(polygon)?.points).toHaveLength(3);
		expect(finishPolygon({ ...polygon, points: [at, at] })).toBeNull();
	});
});

describe("resizeRect and clampRegion", () => {
	it("moves only the edges of the dragged handle", () => {
		const rect = { x: 0, y: 0, width: 100, height: 50 };
		expect(resizeRect(rect, "e", { x: 150, y: 999 })).toEqual({
			x: 0,
			y: 0,
			width: 150,
			height: 50,
		});
		expect(resizeRect(rect, "nw", { x: 10, y: 5 })).toEqual({ x: 10, y: 5, width: 90, height: 45 });
	});

	it("keeps a region inside the image in whole pixels", () => {
		expect(
			clampRegion({ x: -5, y: 10.4 }, { x: 500, y: 2.6 }, { width: 200, height: 100 }),
		).toEqual({
			x: 0,
			y: 3,
			width: 200,
			height: 7,
		});
	});
});

describe("presets", () => {
	function memoryStorage(): Storage {
		const data = new Map<string, string>();
		return {
			getItem: (key) => data.get(key) ?? null,
			setItem: (key, value) => void data.set(key, value),
			removeItem: (key) => void data.delete(key),
			clear: () => data.clear(),
			key: () => null,
			get length() {
				return data.size;
			},
		};
	}

	it("starts from the kind's default and remembers the last style per tool", () => {
		const storage = memoryStorage();
		expect(presetStyle("highlighter", storage).color).toBe("#facc15");

		savePreset(
			"highlighter",
			{ ...presetStyle("highlighter", storage), color: "#00ff00" },
			storage,
		);

		expect(presetStyle("highlighter", storage).color).toBe("#00ff00");
		expect(presetStyle("arrow", storage).color).toBe("#ef4444");
	});

	it("survives a corrupt store", () => {
		const storage = memoryStorage();
		storage.setItem("iprint.imageEditor.presets", "{oops");
		expect(presetStyle("text", storage).fontSize).toBe(28);
	});
});
