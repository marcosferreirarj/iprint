import path from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("electron", () => ({ nativeImage: {} }));
vi.mock("../media/audioPeaks", () => ({ resolveFfmpeg: () => null }));

const {
	isGalleryName,
	isImageName,
	isVideoName,
	parseThumbnailFileName,
	renumberNames,
	resizedSize,
	samePath,
	selectExpired,
	thumbnailFileName,
	validNewName,
	videoCompanions,
	workspaceState,
} = await import("./library");

describe("isImageName", () => {
	it("accepts the formats we write and their aliases only", () => {
		expect(
			["a.png", "b.JPG", "c.jpeg", "d.webp", "e.tif", "f.gif", "g.bmp"].every(isImageName),
		).toBe(true);
		expect(isImageName("a.iprint.json")).toBe(false);
		expect(isImageName("notes.txt")).toBe(false);
	});
});

describe("videos", () => {
	it("lists a take's screen video, not its webcam track nor its sidecars", () => {
		expect(["recording-1.mp4", "b.WEBM", "c.mov", "d.mkv"].every(isVideoName)).toBe(true);
		expect(isVideoName("recording-1-webcam.mp4")).toBe(false);
		expect(isGalleryName("recording-1.mp4.cursor.json")).toBe(false);
		expect(isGalleryName("recording-1.session.json")).toBe(false);
		expect(isGalleryName("a.png")).toBe(true);
	});

	it("names every file a recording writes beside its video", () => {
		const video = path.join("w", "recording-1.mp4");
		expect(videoCompanions(video)).toEqual([
			path.join("w", "recording-1.mp4.cursor.json"),
			path.join("w", "recording-1.session.json"),
			path.join("w", "recording-1-webcam.mp4"),
			path.join("w", "recording-1-webcam.webm"),
		]);
	});
});

describe("thumbnail cache names", () => {
	it("round-trip, including names with dots", () => {
		const name = thumbnailFileName("shot.v2.png", 1700000000123.7, 1920, 1080);
		expect(name).toBe("shot.v2.png.1700000000123.1920x1080.png");
		expect(parseThumbnailFileName(name)).toEqual({
			imageName: "shot.v2.png",
			mtimeMs: 1700000000123,
			width: 1920,
			height: 1080,
		});
	});

	it("ignore foreign files", () => {
		expect(parseThumbnailFileName("desktop.ini")).toBeNull();
		expect(parseThumbnailFileName("a.png")).toBeNull();
	});
});

describe("selectExpired", () => {
	const day = 24 * 60 * 60 * 1000;
	const now = 100 * day;

	it("takes only the files older than the limit", () => {
		const files = [
			{ path: "old", mtimeMs: now - 31 * day },
			{ path: "edge", mtimeMs: now - 30 * day },
			{ path: "new", mtimeMs: now - day },
		];
		expect(selectExpired(files, 30, now)).toEqual(["old"]);
	});

	it("takes nothing from an empty folder", () => {
		expect(selectExpired([], 1, now)).toEqual([]);
	});
});

describe("renumberNames", () => {
	it("numbers in order and keeps each extension", () => {
		expect(renumberNames(["/w/x.png", "/w/y.jpg", "/w/z.png"], "Step")).toEqual([
			"Step 1.png",
			"Step 2.jpg",
			"Step 3.png",
		]);
	});

	it("never produces a path from the prefix", () => {
		expect(renumberNames(["a.png"], "../x")).toEqual([".._x 1.png"]);
		expect(renumberNames(["a.png"], "  ")).toEqual(["capture 1.png"]);
	});
});

describe("resizedSize", () => {
	it("scales by percent", () => {
		expect(resizedSize({ width: 200, height: 101 }, { mode: "percent", percent: 50 })).toEqual({
			width: 100,
			height: 51,
		});
	});

	it("fits a box keeping the aspect ratio, never enlarging", () => {
		const fit = { mode: "fit", maxWidth: 800, maxHeight: 800 } as const;
		expect(resizedSize({ width: 1600, height: 900 }, fit)).toEqual({ width: 800, height: 450 });
		expect(resizedSize({ width: 100, height: 50 }, fit)).toEqual({ width: 100, height: 50 });
	});

	it("never reaches zero", () => {
		expect(resizedSize({ width: 3, height: 1 }, { mode: "percent", percent: 1 })).toEqual({
			width: 1,
			height: 1,
		});
	});
});

describe("workspaceState", () => {
	const pictures = path.resolve("/pics");
	const fallback = path.join(pictures, "iprint");

	it("lists the default first and drops duplicates", () => {
		const extra = path.resolve("/sync/Dropbox/shots");
		const state = workspaceState(
			{ workspaces: [extra, fallback, extra], activeWorkspace: null },
			pictures,
		);
		expect(state).toEqual({
			active: fallback,
			workspaces: [
				{ path: fallback, isDefault: true },
				{ path: extra, isDefault: false },
			],
		});
	});

	it("keeps the active one", () => {
		const extra = path.resolve("/x");
		expect(workspaceState({ workspaces: [extra], activeWorkspace: extra }, pictures).active).toBe(
			extra,
		);
	});
});

describe("samePath", () => {
	it("ignores case on Windows only", () => {
		expect(samePath("/A/b", "/a/B", "win32")).toBe(true);
		expect(samePath("/A/b", "/a/B", "linux")).toBe(false);
	});
});

describe("validNewName", () => {
	it("accepts a plain image file name", () => {
		expect(validNewName("Login bug.jpg")).toBe(true);
	});

	it("refuses folders, reserved characters, empty names and other types", () => {
		for (const bad of ["", "a/b.png", "..\\x.png", "a:b.png", ".png", "a.txt", "a"]) {
			expect(validNewName(bad)).toBe(false);
		}
	});
});
