// One place that turns a PNG into the format the user chose. PNG and JPEG come from Electron's
// nativeImage; WebP, BMP, TIFF and GIF go through the bundled ffmpeg CLI (resolveFfmpeg), which
// both editions ship (plan 3.2). Shared by capture, the image editor and the gallery.
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { nativeImage } from "electron";
import { resolveFfmpeg } from "../media/audioPeaks";
import type { ImageFormat } from "./captureSettings";

export const FORMAT_EXTENSIONS: Record<ImageFormat, string> = {
	png: ".png",
	jpg: ".jpg",
	webp: ".webp",
	bmp: ".bmp",
	tiff: ".tiff",
	gif: ".gif",
};

/** The format a file extension stands for, or null when it is not an image we write. */
export function formatFromExtension(fileName: string): ImageFormat | null {
	const ext = path.extname(fileName).toLowerCase();
	if (ext === ".jpeg") return "jpg";
	if (ext === ".tif") return "tiff";
	const hit = (Object.entries(FORMAT_EXTENSIONS) as [ImageFormat, string][]).find(
		([, e]) => e === ext,
	);
	return hit ? hit[0] : null;
}

/** ffmpeg arguments converting `input` (PNG) to `output` in `format`. Pure, for tests. */
export function ffmpegImageArgs(
	format: Exclude<ImageFormat, "png" | "jpg">,
	input: string,
	output: string,
	quality: number,
): string[] {
	const base = ["-hide_banner", "-loglevel", "error", "-y", "-i", input];
	switch (format) {
		case "webp":
			return [...base, "-c:v", "libwebp", "-quality", String(quality), "-frames:v", "1", output];
		case "bmp":
			return [...base, "-frames:v", "1", output];
		case "tiff":
			return [...base, "-compression_algo", "lzw", "-frames:v", "1", output];
		case "gif":
			// A palette built from the image itself: the default 256-colour web palette bands badly.
			return [
				...base,
				"-filter_complex",
				"[0:v]split[a][b];[a]palettegen=reserve_transparent=1[p];[b][p]paletteuse",
				"-frames:v",
				"1",
				output,
			];
	}
}

export function runFfmpeg(ffmpeg: string, args: string[]): Promise<void> {
	return new Promise((resolve, reject) => {
		let stderr = "";
		const child = spawn(ffmpeg, args, { stdio: ["ignore", "ignore", "pipe"], windowsHide: true });
		child.stderr.on("data", (chunk) => {
			stderr += String(chunk);
		});
		child.on("error", reject);
		child.on("close", (code) =>
			code === 0 ? resolve() : reject(new Error(`ffmpeg exited ${code}: ${stderr.trim()}`)),
		);
	});
}

/** Encodes PNG bytes as `format`. Throws when ffmpeg is needed and absent, so callers can fall
 *  back to PNG and say so instead of writing a file with the wrong content. */
export async function encodeImage(png: Buffer, format: ImageFormat, quality = 90): Promise<Buffer> {
	if (format === "png") return png;
	if (format === "jpg") return nativeImage.createFromBuffer(png).toJPEG(quality);
	const ffmpeg = resolveFfmpeg();
	if (!ffmpeg)
		throw new Error(`Saving as ${format.toUpperCase()} needs ffmpeg, which was not found`);
	const dir = await mkdtemp(path.join(os.tmpdir(), "iprint-encode-"));
	try {
		const input = path.join(dir, "in.png");
		const output = path.join(dir, `out${FORMAT_EXTENSIONS[format]}`);
		await writeFile(input, png);
		await runFfmpeg(ffmpeg, ffmpegImageArgs(format, input, output, quality));
		return await readFile(output);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
}

/** Decodes any image we can read into PNG bytes: nativeImage for PNG/JPEG (and BMP/GIF on
 *  Windows), ffmpeg for the rest. */
export async function decodeToPng(file: string): Promise<Buffer> {
	const image = nativeImage.createFromPath(file);
	if (!image.isEmpty()) return image.toPNG();
	const ffmpeg = resolveFfmpeg();
	if (!ffmpeg) throw new Error(`Cannot read ${path.basename(file)} without ffmpeg`);
	const dir = await mkdtemp(path.join(os.tmpdir(), "iprint-decode-"));
	try {
		const output = path.join(dir, "out.png");
		await runFfmpeg(ffmpeg, [
			"-hide_banner",
			"-loglevel",
			"error",
			"-y",
			"-i",
			file,
			"-frames:v",
			"1",
			output,
		]);
		return await readFile(output);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
}
