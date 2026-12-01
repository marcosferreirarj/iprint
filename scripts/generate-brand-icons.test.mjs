import { describe, expect, it } from "vitest";
import { packIco } from "./generate-brand-icons.mjs";

describe("packIco", () => {
	it("writes an ICO directory that points at each PNG payload", () => {
		const small = Buffer.from("small-png");
		const large = Buffer.from("large-png-bytes");
		const ico = packIco([
			{ size: 16, png: small },
			{ size: 256, png: large },
		]);

		expect(ico.readUInt16LE(0)).toBe(0);
		expect(ico.readUInt16LE(2)).toBe(1);
		expect(ico.readUInt16LE(4)).toBe(2);

		// 16 px entry
		expect(ico.readUInt8(6)).toBe(16);
		expect(ico.readUInt16LE(6 + 6)).toBe(32);
		expect(ico.readUInt32LE(6 + 8)).toBe(small.length);
		const firstOffset = ico.readUInt32LE(6 + 12);
		expect(firstOffset).toBe(6 + 16 * 2);
		expect(ico.subarray(firstOffset, firstOffset + small.length)).toEqual(small);

		// 256 px is stored as 0 in the directory
		expect(ico.readUInt8(22)).toBe(0);
		const secondOffset = ico.readUInt32LE(22 + 12);
		expect(ico.subarray(secondOffset, secondOffset + large.length)).toEqual(large);
		expect(ico.length).toBe(secondOffset + large.length);
	});
});
