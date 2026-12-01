import { describe, expect, it, vi } from "vitest";

vi.mock("electron", () => ({ nativeImage: {} }));
vi.mock("../media/audioPeaks", () => ({ resolveFfmpeg: () => null }));

const { encodeImage, ffmpegImageArgs, formatFromExtension } = await import("./imageEncode");

describe("formatFromExtension", () => {
	it("maps every extension we write, case-insensitively, with the usual aliases", () => {
		expect(formatFromExtension("a.PNG")).toBe("png");
		expect(formatFromExtension("a.jpeg")).toBe("jpg");
		expect(formatFromExtension("a.tif")).toBe("tiff");
		expect(formatFromExtension("dir/a.webp")).toBe("webp");
		expect(formatFromExtension("a.psd")).toBeNull();
	});
});

describe("ffmpegImageArgs", () => {
	it("writes one frame to the output, last", () => {
		for (const format of ["webp", "bmp", "tiff", "gif"] as const) {
			const args = ffmpegImageArgs(format, "in.png", "out.x", 80);
			expect(args.at(-1)).toBe("out.x");
			expect(args).toContain("-frames:v");
			expect(args.slice(args.indexOf("-i"), args.indexOf("-i") + 2)).toEqual(["-i", "in.png"]);
		}
	});

	it("builds a GIF palette from the image", () => {
		expect(ffmpegImageArgs("gif", "i", "o", 90).join(" ")).toContain("palettegen");
	});
});

describe("encodeImage", () => {
	it("returns PNG bytes untouched", async () => {
		const png = Buffer.from([1, 2, 3]);
		await expect(encodeImage(png, "png")).resolves.toBe(png);
	});

	it("refuses a format that needs ffmpeg when there is none", async () => {
		await expect(encodeImage(Buffer.from([1]), "webp")).rejects.toThrow(/ffmpeg/);
	});
});
