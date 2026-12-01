import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { prepareZXingModule, type WriteInputBarcodeFormat, writeBarcode } from "zxing-wasm/writer";
import { isOpenableUrl, readCodes } from "./readCodes";

const require = createRequire(import.meta.url);
const writerWasm = readFileSync(require.resolve("zxing-wasm/writer/zxing_writer.wasm"));
prepareZXingModule({
	overrides: {
		wasmBinary: writerWasm.buffer.slice(
			writerWasm.byteOffset,
			writerWasm.byteOffset + writerWasm.byteLength,
		) as ArrayBuffer,
	},
});

async function encode(text: string, format: WriteInputBarcodeFormat): Promise<Uint8Array> {
	const result = await writeBarcode(text, { format, scale: 4 });
	if (!result.image) throw new Error(result.error);
	return new Uint8Array(await result.image.arrayBuffer());
}

describe("readCodes", () => {
	it.each([
		["QRCode", "https://example.com/a?b=1", "QRCode"],
		["DataMatrix", "iprint data matrix", "DataMatrix"],
		["Code128", "IPRINT-128", "Code128"],
		["EAN13", "4006381333931", "EAN13"],
		["PDF417", "iprint pdf417", "PDF417"],
		["AztecCode", "iprint aztec", "Aztec"],
		["Code39", "IPRINT39", "Code39"],
	] as const)("decodes a generated %s PNG", async (format, text, expected) => {
		const codes = await readCodes(await encode(text, format));
		expect(codes).toHaveLength(1);
		expect(codes[0].text).toBe(text);
		expect(codes[0].format.replace(/[^A-Za-z0-9]/g, "")).toContain(
			expected.replace(/[^A-Za-z0-9]/g, ""),
		);
		expect(codes[0].position?.topLeft).toEqual({ x: expect.any(Number), y: expect.any(Number) });
	});

	it("returns an empty list when the image holds no code", async () => {
		const onePixelPng = Buffer.from(
			"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==",
			"base64",
		);
		await expect(readCodes(onePixelPng)).resolves.toEqual([]);
	});
});

describe("isOpenableUrl", () => {
	it.each([
		["https://example.com", true],
		["http://example.com/x", true],
		["  https://example.com  ", true],
		["javascript:alert(1)", false],
		["file:///C:/Windows", false],
		["mailto:a@b.c", false],
		["plain text", false],
	])("%s -> %s", (text, expected) => {
		expect(isOpenableUrl(text)).toBe(expected);
	});
});
