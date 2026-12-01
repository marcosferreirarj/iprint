import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("electron", () => ({
	nativeImage: { createFromBuffer: () => ({ getSize: () => ({ width: 4, height: 3 }) }) },
}));
const encode = vi.hoisted(() => ({
	decodeToPng: vi.fn(async () => Buffer.from("png-bytes")),
	encodeImage: vi.fn(async (png: Buffer, format: string) => Buffer.from(`${format}:${png}`)),
}));
vi.mock("../capture/imageEncode", async (importOriginal) => ({
	...(await importOriginal<typeof import("../capture/imageEncode")>()),
	...encode,
}));

const { loadForEditor, saveEdited, siblingImages } = await import("./files");
const { createImageDocument } = await import("../../src/lib/image-document/schema");
const { documentPathFor } = await import("../capture/workspace");

let dir: string;
beforeEach(() => {
	dir = mkdtempSync(path.join(os.tmpdir(), "iprint-image-editor-"));
	encode.encodeImage.mockClear();
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const image = { data: Buffer.from("png-bytes").toString("base64"), width: 4, height: 3 };

describe("siblingImages", () => {
	it("keeps images only, in natural name order", () => {
		expect(
			siblingImages("d", ["b.txt", "img10.PNG", "img2.jpg", "x.iprint.json", "a.webp"]),
		).toEqual([path.join("d", "a.webp"), path.join("d", "img2.jpg"), path.join("d", "img10.PNG")]);
	});
});

describe("loadForEditor", () => {
	it("builds a fresh document from the image when none is stored", async () => {
		const file = path.join(dir, "shot.png");
		writeFileSync(file, "x");
		writeFileSync(path.join(dir, "notes.txt"), "x");

		const loaded = await loadForEditor(file);

		expect(loaded.document.image).toEqual(image);
		expect(loaded.document.items).toEqual([]);
		expect(loaded).toMatchObject({ file, width: 4, height: 3, siblings: [file] });
		expect(loaded.fileUrl.startsWith("file://")).toBe(true);
	});

	it("reads the stored document, and falls back to the image when it is corrupt", async () => {
		const file = path.join(dir, "shot.png");
		writeFileSync(file, "x");
		const stored = createImageDocument({ ...image, data: "b3JpZ2luYWw=" });
		stored.operations.push({ type: "rotate", angle: 90 });
		await saveEdited(file, new Uint8Array([1]), stored, 90);

		const loaded = await loadForEditor(file);
		expect(loaded.document).toEqual(stored);
		expect({ width: loaded.width, height: loaded.height }).toEqual({ width: 3, height: 4 });

		writeFileSync(documentPathFor(file), "{ not json");
		expect((await loadForEditor(file)).document.image).toEqual(image);
	});
});

describe("saveEdited", () => {
	it("writes the image in the format of its extension and the document in Originals", async () => {
		const file = path.join(dir, "shot.jpg");
		const document = createImageDocument(image);

		await saveEdited(file, new Uint8Array([65]), document, 77);

		expect(encode.encodeImage).toHaveBeenCalledWith(Buffer.from([65]), "jpg", 77);
		expect(readFileSync(file, "utf8")).toBe("jpg:A");
		expect(JSON.parse(readFileSync(documentPathFor(file), "utf8"))).toEqual(document);
	});

	it("refuses an unknown extension or an invalid document without writing", async () => {
		const file = path.join(dir, "shot.psd");
		await expect(
			saveEdited(file, new Uint8Array([1]), createImageDocument(image), 90),
		).rejects.toThrow(/Unsupported/);
		await expect(
			saveEdited(path.join(dir, "a.png"), new Uint8Array([1]), { version: 9 }, 90),
		).rejects.toThrow(/Invalid/);
		expect(existsSync(file)).toBe(false);
		expect(existsSync(path.join(dir, "a.png"))).toBe(false);
	});

	it("keeps the existing file when encoding fails", async () => {
		const file = path.join(dir, "shot.webp");
		writeFileSync(file, "old");
		encode.encodeImage.mockRejectedValueOnce(new Error("needs ffmpeg"));

		await expect(
			saveEdited(file, new Uint8Array([1]), createImageDocument(image), 90),
		).rejects.toThrow(/ffmpeg/);
		expect(readFileSync(file, "utf8")).toBe("old");
	});
});
