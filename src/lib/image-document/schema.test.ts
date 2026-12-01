import { describe, expect, it } from "vitest";
import { createImageDocument, parseImageDocument } from "./schema";

const image = { data: "iVBORw0KGgo=", width: 100, height: 50 };

const arrow = {
	id: "a1",
	kind: "arrow",
	points: [
		{ x: 1, y: 2 },
		{ x: 30, y: 40 },
		{ x: 15, y: 21 },
	],
	style: { color: "#00ff00", thickness: 6, headStart: "circle" },
};

describe("parseImageDocument", () => {
	it("round-trips a document through JSON", () => {
		const document = createImageDocument(image);
		document.items.push(parseImageDocument({ version: 1, image, items: [arrow] })!.items[0]);
		document.operations.push({ type: "rotate", angle: 90 });
		document.effects.border.enabled = true;

		const back = parseImageDocument(JSON.stringify(document));

		expect(back).toEqual(document);
	});

	it("fills style defaults field by field", () => {
		const item = parseImageDocument({ version: 1, image, items: [arrow] })!.items[0];

		expect(item.style.color).toBe("#00ff00");
		expect(item.style.headStart).toBe("circle");
		expect(item.style.headEnd).toBe("triangle");
		expect(item.style.opacity).toBe(1);
	});

	it("keeps a field's default when only that field is bad", () => {
		const item = parseImageDocument({
			version: 1,
			image,
			items: [{ ...arrow, style: { color: "#123456", opacity: 7, headEnd: "banana" } }],
		})!.items[0];

		expect(item.style).toMatchObject({ color: "#123456", opacity: 1, headEnd: "triangle" });
	});

	it("drops unknown or broken items and keeps the rest", () => {
		const document = parseImageDocument({
			version: 1,
			image,
			items: [
				arrow,
				{ ...arrow, id: "x", kind: "hologram" },
				{ ...arrow, id: "y", points: [{ x: 1, y: 1 }] },
				{ ...arrow, id: "z", points: [{ x: "a", y: 1 }, ...arrow.points] },
			],
			operations: [
				{ type: "rotate", angle: 45 },
				{ type: "crop", x: 0, y: 0, width: 5, height: 5 },
			],
		});

		expect(document?.items.map((item) => item.id)).toEqual(["a1"]);
		expect(document?.operations).toEqual([{ type: "crop", x: 0, y: 0, width: 5, height: 5 }]);
	});

	it("reads a document without a version as version 1", () => {
		expect(parseImageDocument({ image })?.version).toBe(1);
	});

	it.each([
		["not JSON", "{"],
		["null", null],
		["no image", { version: 1 }],
		["an empty image", { version: 1, image: { ...image, data: "" } }],
		["a newer version", { version: 2, image }],
	])("rejects %s", (_, raw) => {
		expect(parseImageDocument(raw)).toBeNull();
	});
});
