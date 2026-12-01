import { existsSync, mkdirSync, readFileSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const trashItem = vi.fn(async (_file: string) => undefined);
vi.mock("electron", () => ({
	shell: { trashItem: (file: string) => trashItem(file) },
	nativeImage: {},
	clipboard: {},
	dialog: {},
	BrowserWindow: class {},
}));
vi.mock("../media/audioPeaks", () => ({ resolveFfmpeg: () => null }));

const { documentPathFor, ensureWorkspace, thumbnailsDir } = await import("../capture/workspace");
const { cleanupOldCaptures, importFiles, listWorkspace, renameImage, renumberImages, trashFiles } =
	await import("./ops");
const { thumbnailFileName } = await import("./library");

let dir: string;
const file = (name: string, content = name) => {
	const p = path.join(dir, name);
	writeFileSync(p, content);
	return p;
};
const doc = (image: string, content: string) => {
	mkdirSync(path.dirname(documentPathFor(image)), { recursive: true });
	writeFileSync(documentPathFor(image), content);
};

beforeEach(async () => {
	dir = await mkdtemp(path.join(os.tmpdir(), "iprint-gallery-"));
	ensureWorkspace(dir, "linux");
	trashItem.mockClear();
});
afterEach(async () => {
	await rm(dir, { recursive: true, force: true });
});

describe("listWorkspace", () => {
	it("lists top-level images only, with cached thumbnails, and drops stale ones", async () => {
		const a = file("a.png");
		file("notes.txt");
		writeFileSync(path.join(dir, "Originals", "x.png"), "");
		const { mtimeMs } = statSync(a);
		const thumbs = thumbnailsDir(dir);
		writeFileSync(path.join(thumbs, thumbnailFileName("a.png", mtimeMs, 800, 600)), "");
		const stale = path.join(thumbs, thumbnailFileName("gone.png", 1, 10, 10));
		writeFileSync(stale, "");

		const entries = await listWorkspace(dir);
		expect(entries.map((e) => e.name)).toEqual(["a.png"]);
		expect(entries[0]).toMatchObject({ width: 800, height: 600 });
		expect(entries[0].thumbnailUrl).toMatch(/^file:/);
		await vi.waitFor(() => expect(existsSync(stale)).toBe(false));
	});
});

describe("trash", () => {
	it("trashes each image with its editable document, never unlinking", async () => {
		const a = file("a.png");
		const b = file("b.png");
		doc(a, "{}");
		await trashFiles([a, b]);
		expect(trashItem.mock.calls.map((c) => c[0])).toEqual([a, documentPathFor(a), b]);
		expect(existsSync(a)).toBe(true);
	});

	it("cleans up only captures past the age limit", async () => {
		const old = file("old.png");
		file("new.png");
		const now = Date.now();
		const longAgo = (now - 40 * 24 * 60 * 60 * 1000) / 1000;
		utimesSync(old, longAgo, longAgo);
		expect(await cleanupOldCaptures(dir, 30, now)).toBe(1);
		expect(trashItem.mock.calls.map((c) => c[0])).toEqual([old]);
	});
});

describe("renameImage", () => {
	it("renames within a format and takes the document along", async () => {
		const a = file("a.png", "A");
		doc(a, "doc-a");
		const target = await renameImage(a, "Login.png", 90);
		expect(target).toBe(path.join(dir, "Login.png"));
		expect(readFileSync(target, "utf8")).toBe("A");
		expect(readFileSync(documentPathFor(target), "utf8")).toBe("doc-a");
		expect(existsSync(documentPathFor(a))).toBe(false);
	});

	it("refuses to overwrite and refuses bad names", async () => {
		const a = file("a.png");
		file("b.png");
		await expect(renameImage(a, "b.png", 90)).rejects.toThrow(/exists/);
		await expect(renameImage(a, "../b.png", 90)).rejects.toThrow(/Invalid/);
		await expect(renameImage(a, "b.txt", 90)).rejects.toThrow(/Invalid/);
	});
});

describe("renumberImages", () => {
	it("numbers in the given order, even when names swap inside the selection", async () => {
		const one = file("step 1.png", "first");
		const two = file("step 2.png", "second");
		doc(two, "doc-second");
		file("step 3.png", "outsider");
		await renumberImages([two, one], "step");
		expect(readFileSync(path.join(dir, "step 1.png"), "utf8")).toBe("second");
		expect(readFileSync(path.join(dir, "step 2.png"), "utf8")).toBe("first");
		expect(readFileSync(documentPathFor(path.join(dir, "step 1.png")), "utf8")).toBe("doc-second");
		// A file outside the selection is never overwritten.
		expect(readFileSync(path.join(dir, "step 3.png"), "utf8")).toBe("outsider");
	});
});

describe("importFiles", () => {
	it("copies dropped images in, skipping other files", async () => {
		const outside = await mkdtemp(path.join(os.tmpdir(), "iprint-drop-"));
		try {
			const img = path.join(outside, "shot.png");
			const txt = path.join(outside, "readme.txt");
			writeFileSync(img, "png");
			writeFileSync(txt, "txt");
			file("shot.png", "existing");
			expect(await importFiles([img, txt], dir)).toBe(1);
			expect(readFileSync(path.join(dir, "shot (2).png"), "utf8")).toBe("png");
			expect(existsSync(img)).toBe(true);
		} finally {
			await rm(outside, { recursive: true, force: true });
		}
	});
});
