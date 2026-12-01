import path from "node:path";
import { describe, expect, it } from "vitest";
import { documentPathFor, formatFileName, uniquePath } from "./workspace";

describe("formatFileName", () => {
	const date = new Date(2026, 0, 5, 9, 7, 3);

	it("expands the date tokens", () => {
		expect(formatFileName("iprint_{yyyy}-{MM}-{dd}_{HH}-{mm}-{ss}", date)).toBe(
			"iprint_2026-01-05_09-07-03",
		);
	});

	it("replaces characters Windows refuses in a file name", () => {
		expect(formatFileName("a:b/c*{dd}?", date)).toBe("a_b_c_05_");
	});

	it("never returns an empty name", () => {
		expect(formatFileName("   ", date)).toBe("capture");
	});
});

describe("uniquePath", () => {
	it("returns the plain name when it is free", () => {
		expect(uniquePath("/w", "shot", "png", () => false)).toBe(path.join("/w", "shot.png"));
	});

	it("numbers the name until it is free", () => {
		const taken = new Set([path.join("/w", "shot.png"), path.join("/w", "shot (2).png")]);
		expect(uniquePath("/w", "shot", ".png", (p) => taken.has(p))).toBe(
			path.join("/w", "shot (3).png"),
		);
	});
});

describe("documentPathFor", () => {
	it("puts the document in Originals/ beside the image", () => {
		expect(documentPathFor(path.join("/w", "shot.png"))).toBe(
			path.join("/w", "Originals", "shot.iprint.json"),
		);
	});
});
