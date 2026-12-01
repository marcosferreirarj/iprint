import { describe, expect, it } from "vitest";
import {
	applyOperation,
	constrainDrag,
	documentSize,
	duplicateItems,
	fitCanvas,
	hitTest,
	itemBounds,
	refitCanvas,
	resizeFrame,
	snapMove,
	stepNumbers,
	translateItem,
} from "./geometry";
import { createImageDocument, type ImageItem, type ItemKind, parseItemStyle } from "./schema";

let nextId = 0;
function item(kind: ItemKind, points: [number, number][], style = {}): ImageItem {
	nextId++;
	return {
		id: `i${nextId}`,
		kind,
		points: points.map(([x, y]) => ({ x, y })),
		text: "",
		src: "",
		style: parseItemStyle(style),
	};
}

const image = { data: "x", width: 200, height: 100 };

describe("stepNumbers", () => {
	it("numbers steps in document order, skipping other items", () => {
		const a = item("step", [
			[0, 0],
			[0, 0],
		]);
		const r = item("rectangle", [
			[0, 0],
			[5, 5],
		]);
		const b = item("step", [
			[9, 9],
			[0, 0],
		]);

		expect([...stepNumbers([a, r, b]).entries()]).toEqual([
			[a.id, 1],
			[b.id, 2],
		]);
		expect(stepNumbers([b]).get(b.id)).toBe(1);
	});
});

describe("applyOperation", () => {
	it("crop moves items by the crop origin and records the operation", () => {
		const r = item("rectangle", [
			[50, 40],
			[70, 60],
		]);
		const doc = { ...createImageDocument(image), items: [r] };

		const cropped = applyOperation(doc, { type: "crop", x: 20, y: 10, width: 100, height: 80 });

		expect(cropped.items[0].points).toEqual([
			{ x: 30, y: 30 },
			{ x: 50, y: 50 },
		]);
		expect(documentSize(cropped)).toEqual({ width: 100, height: 80 });
		expect(doc.items[0].points[0]).toEqual({ x: 50, y: 40 });
	});

	it("cut-out of rows shifts what is below the band up and collapses what is inside it", () => {
		const below = item("rectangle", [
			[0, 70],
			[10, 90],
		]);
		const inside = item("rectangle", [
			[0, 35],
			[10, 45],
		]);
		const above = item("rectangle", [
			[0, 5],
			[10, 15],
		]);
		const doc = { ...createImageDocument(image), items: [below, inside, above] };

		const cut = applyOperation(doc, { type: "cutout", axis: "rows", from: 30, to: 50 });

		expect(cut.items[0].points.map((p) => p.y)).toEqual([50, 70]);
		expect(cut.items[1].points.map((p) => p.y)).toEqual([30, 30]);
		expect(cut.items[2].points.map((p) => p.y)).toEqual([5, 15]);
		expect(documentSize(cut)).toEqual({ width: 200, height: 80 });
	});

	it("cut-out of columns works on x", () => {
		const r = item("rectangle", [
			[150, 0],
			[160, 10],
		]);
		const cut = applyOperation(
			{ ...createImageDocument(image), items: [r] },
			{ type: "cutout", axis: "columns", from: 100, to: 120 },
		);

		expect(cut.items[0].points.map((p) => p.x)).toEqual([130, 140]);
		expect(documentSize(cut).width).toBe(180);
	});

	it("rotations keep items on the same pixels", () => {
		const r = item("rectangle", [
			[10, 20],
			[10, 20],
		]);
		const doc = { ...createImageDocument(image), items: [r] };

		expect(applyOperation(doc, { type: "rotate", angle: 90 }).items[0].points[0]).toEqual({
			x: 80,
			y: 10,
		});
		expect(applyOperation(doc, { type: "rotate", angle: 180 }).items[0].points[0]).toEqual({
			x: 190,
			y: 80,
		});
		expect(applyOperation(doc, { type: "rotate", angle: 270 }).items[0].points[0]).toEqual({
			x: 20,
			y: 190,
		});
		expect(documentSize(applyOperation(doc, { type: "rotate", angle: 90 }))).toEqual({
			width: 100,
			height: 200,
		});
	});

	it("resize scales and canvas offsets", () => {
		const r = item("rectangle", [
			[100, 50],
			[100, 50],
		]);
		const doc = { ...createImageDocument(image), items: [r] };

		expect(
			applyOperation(doc, { type: "resize", width: 100, height: 50 }).items[0].points[0],
		).toEqual({ x: 50, y: 25 });
		const canvas = applyOperation(doc, {
			type: "canvas",
			width: 300,
			height: 200,
			offsetX: 10,
			offsetY: 5,
			background: "#fff",
		});
		expect(canvas.items[0].points[0]).toEqual({ x: 110, y: 55 });
	});
});

describe("hitTest", () => {
	it("returns the topmost item under the point", () => {
		const bottom = item("rectangle", [
			[0, 0],
			[100, 100],
		]);
		const top = item("ellipse", [
			[40, 40],
			[60, 60],
		]);

		expect(hitTest([bottom, top], { x: 50, y: 50 })?.id).toBe(top.id);
		expect(hitTest([bottom, top], { x: 41, y: 41 }, 0)?.id).toBe(bottom.id);
		expect(hitTest([bottom, top], { x: 200, y: 200 })).toBeNull();
	});

	it("hits an arrow near its shaft only", () => {
		const arrow = item(
			"arrow",
			[
				[0, 0],
				[100, 0],
				[50, 0],
			],
			{ thickness: 4 },
		);

		expect(hitTest([arrow], { x: 50, y: 5 })).not.toBeNull();
		expect(hitTest([arrow], { x: 50, y: 20 })).toBeNull();
	});

	it("follows a curved arrow", () => {
		const arrow = item(
			"arrow",
			[
				[0, 0],
				[100, 0],
				[50, 100],
			],
			{ curved: true, thickness: 2 },
		);

		expect(hitTest([arrow], { x: 50, y: 50 })).not.toBeNull();
		expect(hitTest([arrow], { x: 50, y: 2 })).toBeNull();
	});

	it("hits a step's circle and its connector when on", () => {
		const step = item(
			"step",
			[
				[50, 50],
				[150, 50],
			],
			{ fontSize: 20, connector: true },
		);

		expect(hitTest([step], { x: 55, y: 55 })).not.toBeNull();
		expect(hitTest([step], { x: 120, y: 51 })).not.toBeNull();
		expect(
			hitTest([{ ...step, style: { ...step.style, connector: false } }], { x: 120, y: 51 }),
		).toBeNull();
	});

	it("hits inside a polygon", () => {
		const triangle = item(
			"polygon",
			[
				[0, 0],
				[100, 0],
				[0, 100],
			],
			{ thickness: 2 },
		);

		expect(hitTest([triangle], { x: 20, y: 20 })).not.toBeNull();
		expect(hitTest([triangle], { x: 90, y: 90 })).toBeNull();
	});
});

describe("snapMove", () => {
	it("pulls the closest edge or centre onto a target line within the threshold", () => {
		const moving = { x: 0, y: 0, width: 20, height: 20 };
		const target = { x: 100, y: 300, width: 50, height: 50 };

		const snapped = snapMove(moving, 77, 10, [target], 5);

		expect(snapped.dx).toBe(80); // right edge 97 → target left 100
		expect(snapped.dy).toBe(10);
		expect(snapped.guides).toEqual({ x: [100], y: [] });
	});

	it("leaves the move alone out of range", () => {
		expect(
			snapMove(
				{ x: 0, y: 0, width: 10, height: 10 },
				50,
				50,
				[{ x: 200, y: 200, width: 5, height: 5 }],
				4,
			),
		).toEqual({
			dx: 50,
			dy: 50,
			guides: { x: [], y: [] },
		});
	});

	it("aligns centres", () => {
		const snapped = snapMove(
			{ x: 0, y: 0, width: 10, height: 10 },
			0,
			93,
			[{ x: 0, y: 0, width: 200, height: 200 }],
			4,
		);
		expect(snapped.dy).toBe(95); // centre 98 → 100
	});
});

describe("duplicateItems", () => {
	it("copies the selected items with new ids, offset, in document order", () => {
		const a = item("rectangle", [
			[0, 0],
			[5, 5],
		]);
		const b = item("ellipse", [
			[10, 10],
			[20, 20],
		]);
		let n = 0;

		const copies = duplicateItems(
			[a, b],
			new Set([b.id, a.id]),
			{ x: 10, y: 10 },
			() => `new${++n}`,
		);

		expect(copies.map((c) => c.id)).toEqual(["new1", "new2"]);
		expect(copies[0].kind).toBe("rectangle");
		expect(copies[1].points[0]).toEqual({ x: 20, y: 20 });
		expect(b.points[0]).toEqual({ x: 10, y: 10 });
	});
});

describe("constrainDrag", () => {
	it("makes boxes square and arrows 45°", () => {
		expect(constrainDrag("rectangle", { x: 0, y: 0 }, { x: 30, y: -10 })).toEqual({
			x: 30,
			y: -30,
		});
		const end = constrainDrag("arrow", { x: 0, y: 0 }, { x: 100, y: 10 });
		expect(end.y).toBeCloseTo(0);
		expect(end.x).toBeCloseTo(Math.hypot(100, 10));
	});
});

describe("resizeFrame and itemBounds", () => {
	it("maps every path point onto the new frame", () => {
		const path = item(
			"freehand",
			[
				[0, 0],
				[10, 20],
			],
			{ thickness: 2 },
		);

		const resized = resizeFrame(path, { x: 100, y: 100, width: 20, height: 10 });

		expect(resized.points).toEqual([
			{ x: 100, y: 100 },
			{ x: 120, y: 110 },
		]);
		expect(itemBounds(resized)).toEqual({ x: 99, y: 99, width: 22, height: 12 });
	});

	it("moves only the box corners of a balloon, not its tail", () => {
		const balloon = item("balloon", [
			[0, 0],
			[10, 10],
			[50, 50],
		]);

		const resized = resizeFrame(balloon, { x: 0, y: 0, width: 20, height: 20 });

		expect(resized.points[1]).toEqual({ x: 20, y: 20 });
		expect(resized.points[2]).toEqual({ x: 50, y: 50 });
	});
});

describe("fitCanvas", () => {
	const pasted = (x: number, y: number, w: number, h: number) =>
		item("stamp", [
			[x, y],
			[x + w, y + h],
		]);

	it("grows the canvas to hold a pasted image below, filled white", () => {
		const doc = fitCanvas({ ...createImageDocument(image), items: [pasted(0, 100, 150, 80)] });
		expect(documentSize(doc)).toEqual({ width: 200, height: 180 });
		expect(doc.operations).toEqual([
			{
				type: "canvas",
				width: 200,
				height: 180,
				offsetX: 0,
				offsetY: 0,
				background: "#ffffff",
				auto: true,
			},
		]);
	});

	it("redoes its own canvas op as the image moves, shifting items when it grows left", () => {
		const stamp = pasted(0, 100, 150, 80);
		const below = fitCanvas({ ...createImageDocument(image), items: [stamp] });
		const moved = { ...below, items: [translateItem(below.items[0], -50, -100)] };
		const left = fitCanvas(moved);
		expect(left.operations).toHaveLength(1);
		expect(documentSize(left)).toEqual({ width: 250, height: 100 });
		expect(left.items[0].points[0]).toEqual({ x: 0, y: 0 });
		// Mid-drag the origin must not move under the pointer.
		expect(fitCanvas(moved, true)).toBe(moved);
	});

	it("drops its canvas op once the images fit, and leaves plain documents alone", () => {
		const below = fitCanvas({ ...createImageDocument(image), items: [pasted(0, 100, 150, 80)] });
		const back = refitCanvas({ ...below, items: [] });
		expect(back.operations).toEqual([]);
		const plain = { ...createImageDocument(image), items: [pasted(190, 0, 50, 50)] };
		expect(refitCanvas(plain)).toBe(plain);
	});
});
