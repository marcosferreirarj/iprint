import { describe, expect, it } from "vitest";
import { bgraToRgba } from "./bgra";

describe("bgraToRgba", () => {
	it("swaps blue and red and makes every pixel opaque", () => {
		const bgra = new Uint8Array([1, 2, 3, 0, 10, 20, 30, 128]);
		expect(Array.from(bgraToRgba(bgra, 2))).toEqual([3, 2, 1, 255, 30, 20, 10, 255]);
	});
});
