// The gallery's file operations. Every removal goes to the OS trash (shell.trashItem), never
// unlink: a capture the user deletes, renames to another format or resizes stays recoverable.
// The editable document in Originals/ follows its image through every rename, move and trash.
import { existsSync } from "node:fs";
import { copyFile, mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
	BrowserWindow,
	clipboard,
	dialog,
	type NativeImage,
	nativeImage,
	type SaveDialogOptions,
	shell,
} from "electron";
import { stitchImages } from "../../src/lib/capture/stitch";
import type {
	GalleryDocumentOptions,
	GalleryEntry,
	GalleryResize,
	GalleryThumbnail,
} from "../../src/native/iprint/gallery";
import { renameWithRetry } from "../atomic-rename";
import type { CaptureSettings } from "../capture/captureSettings";
import {
	decodeToPng,
	encodeImage,
	FORMAT_EXTENSIONS,
	formatFromExtension,
	runFfmpeg,
} from "../capture/imageEncode";
import {
	documentPathFor,
	ensureWorkspace,
	formatFileName,
	thumbnailsDir,
	uniquePath,
} from "../capture/workspace";
import { resolveFfmpeg } from "../media/audioPeaks";
import { bitmapToRgba, rgbaToBitmap } from "./bitmap";
import {
	buildDocumentHtml,
	type DocumentImage,
	gifConcatList,
	gifFfmpegArgs,
	pdfMargins,
} from "./document";
import {
	isGalleryName,
	isImageName,
	isVideoName,
	parseThumbnailFileName,
	renumberNames,
	resizedSize,
	samePath,
	selectExpired,
	thumbnailFileName,
	thumbnailKey,
	validNewName,
	videoCompanions,
} from "./library";

const THUMBNAIL_WIDTH = 256;

const fileUrl = (file: string, mtimeMs: number) =>
	`${pathToFileURL(file).href}?v=${Math.floor(mtimeMs)}`;

/** Any image we can read: nativeImage directly, ffmpeg for the formats it cannot decode. */
async function loadImage(file: string): Promise<NativeImage> {
	const direct = nativeImage.createFromPath(file);
	if (!direct.isEmpty()) return direct;
	const image = nativeImage.createFromBuffer(await decodeToPng(file));
	if (image.isEmpty()) throw new Error(`Cannot read ${path.basename(file)}`);
	return image;
}

async function imageFiles(workspace: string) {
	const dirents = await readdir(workspace, { withFileTypes: true });
	const files = await Promise.all(
		dirents
			.filter((d) => d.isFile() && isGalleryName(d.name))
			.map(async (d) => {
				const file = path.join(workspace, d.name);
				try {
					const s = await stat(file);
					const kind = isVideoName(d.name) ? ("video" as const) : ("image" as const);
					return { path: file, name: d.name, kind, size: s.size, mtimeMs: s.mtimeMs };
				} catch {
					return null; // Removed while listing.
				}
			}),
	);
	return files.filter((f) => f !== null);
}

/** Top-level images and videos of the workspace, with their cached thumbnails. Drops stale thumbnails. */
export async function listWorkspace(workspace: string): Promise<GalleryEntry[]> {
	// Not on every refresh: on Windows it spawns `attrib` to hide the subfolders.
	if (!existsSync(workspace)) ensureWorkspace(workspace);
	const thumbDir = thumbnailsDir(workspace);
	const thumbs = new Map<string, { file: string; width: number; height: number }>();
	for (const name of await readdir(thumbDir).catch(() => [] as string[])) {
		const key = parseThumbnailFileName(name);
		if (key) thumbs.set(thumbnailKey(key.imageName, key.mtimeMs), { file: name, ...key });
	}
	const used = new Set<string>();
	const entries = (await imageFiles(workspace)).map((f): GalleryEntry => {
		const thumb = thumbs.get(thumbnailKey(f.name, f.mtimeMs));
		if (thumb) used.add(thumb.file);
		return {
			...f,
			width: thumb?.width,
			height: thumb?.height,
			thumbnailUrl: thumb ? pathToFileURL(path.join(thumbDir, thumb.file)).href : null,
			fileUrl: fileUrl(f.path, f.mtimeMs),
		};
	});
	for (const { file } of thumbs.values()) {
		// Our own cache: a stale thumbnail is deleted outright, not trashed.
		if (!used.has(file)) void rm(path.join(thumbDir, file), { force: true }).catch(() => undefined);
	}
	return entries;
}

/** Makes the thumbnail of one image. null when it cannot be read (e.g. WebP without ffmpeg). */
export async function makeThumbnail(file: string): Promise<GalleryThumbnail | null> {
	try {
		const { mtimeMs } = await stat(file);
		const image = await loadImage(file);
		const { width, height } = image.getSize();
		// shortcut: nativeImage decodes on the main thread; move to a worker if big folders stutter.
		const small = width > THUMBNAIL_WIDTH ? image.resize({ width: THUMBNAIL_WIDTH }) : image;
		const dir = thumbnailsDir(path.dirname(file));
		await mkdir(dir, { recursive: true });
		const out = path.join(dir, thumbnailFileName(path.basename(file), mtimeMs, width, height));
		await writeFile(out, small.toPNG());
		return { url: pathToFileURL(out).href, width, height };
	} catch {
		return null;
	}
}

async function trashWithDocument(file: string) {
	await shell.trashItem(file);
	const companions = isVideoName(file) ? videoCompanions(file) : [documentPathFor(file)];
	for (const companion of companions) {
		if (existsSync(companion)) await shell.trashItem(companion);
	}
}

export async function trashFiles(files: readonly string[]) {
	for (const file of files) await trashWithDocument(file);
}

/** Selection for the automatic cleanup is `selectExpired`; this applies it, to the trash. */
export async function cleanupOldCaptures(workspace: string, maxAgeDays: number, now: number) {
	const expired = selectExpired(await imageFiles(workspace), maxAgeDays, now);
	await trashFiles(expired);
	return expired.length;
}

async function moveDocument(from: string, to: string) {
	const doc = documentPathFor(from);
	if (!existsSync(doc)) return;
	await mkdir(path.dirname(documentPathFor(to)), { recursive: true });
	await renameWithRetry(doc, documentPathFor(to));
}

/** Renames; a different image type converts, and the old file goes to the trash. */
export async function renameImage(file: string, newName: string, quality: number) {
	if (!validNewName(newName)) throw new Error(`Invalid name: ${newName}`);
	const target = path.join(path.dirname(file), newName.trim());
	if (target === file) return file;
	if (existsSync(target) && !samePath(target, file)) throw new Error(`${newName} already exists`);
	const from = formatFromExtension(file);
	const to = formatFromExtension(target);
	if (!to) throw new Error(`Invalid name: ${newName}`);
	if (from === to) {
		await renameWithRetry(file, target);
	} else {
		await writeFile(target, await encodeImage(await decodeToPng(file), to, quality));
		await shell.trashItem(file);
	}
	await moveDocument(file, target);
	return target;
}

export async function moveImages(files: readonly string[], workspace: string) {
	ensureWorkspace(workspace);
	for (const file of files) {
		if (samePath(path.dirname(file), workspace)) continue;
		const ext = path.extname(file);
		const target = uniquePath(workspace, path.basename(file, ext), ext);
		await renameWithRetry(file, target);
		await moveDocument(file, target);
	}
}

function saveDialog(win: BrowserWindow | null, options: SaveDialogOptions) {
	return win ? dialog.showSaveDialog(win, options) : dialog.showSaveDialog(options);
}

const SAVE_FILTERS = [
	{ name: "PNG", extensions: ["png"] },
	{ name: "JPEG", extensions: ["jpg", "jpeg"] },
	{ name: "WebP", extensions: ["webp"] },
	{ name: "BMP", extensions: ["bmp"] },
	{ name: "TIFF", extensions: ["tiff", "tif"] },
	{ name: "GIF", extensions: ["gif"] },
];

/** Save a copy anywhere; the chosen extension is the format. null when cancelled. */
export async function saveImageAs(file: string, win: BrowserWindow | null, quality: number) {
	const { canceled, filePath } = await saveDialog(win, {
		defaultPath: file,
		filters: SAVE_FILTERS,
	});
	if (canceled || !filePath) return null;
	const format = formatFromExtension(filePath);
	const target = format ? filePath : `${filePath}.png`;
	if (format === formatFromExtension(file)) {
		if (!samePath(target, file)) await copyFile(file, target);
	} else {
		await writeFile(target, await encodeImage(await decodeToPng(file), format ?? "png", quality));
	}
	return target;
}

/** Resizes in place; the original goes to the trash first. */
export async function resizeImages(files: readonly string[], spec: GalleryResize, quality: number) {
	for (const file of files) {
		const image = await loadImage(file);
		const size = image.getSize();
		const next = resizedSize(size, spec);
		if (next.width === size.width && next.height === size.height) continue;
		const format = formatFromExtension(file) ?? "png";
		const bytes = await encodeImage(
			image.resize({ ...next, quality: "best" }).toPNG(),
			format,
			quality,
		);
		await shell.trashItem(file);
		await writeFile(file, bytes);
	}
}

/** `<prefix> 1..n` in the given order. Two passes, so names inside the selection can swap. */
export async function renumberImages(files: readonly string[], prefix: string) {
	const names = renumberNames(files, prefix);
	const parked = files.map((file, i) => `${file}.${process.pid}-${i}.renumber`);
	for (const [i, file] of files.entries()) {
		await renameWithRetry(file, parked[i]);
		await moveDocument(file, parked[i]);
	}
	for (const [i, temp] of parked.entries()) {
		const ext = path.extname(names[i]);
		const target = uniquePath(path.dirname(temp), path.basename(names[i], ext), ext);
		await renameWithRetry(temp, target);
		await moveDocument(temp, target);
	}
}

export async function copyImage(file: string) {
	clipboard.writeImage(await loadImage(file));
}

/** A PNG saved as a new capture, in the format the user chose (PNG when that needs ffmpeg and
 *  there is none). */
async function saveNewCapture(workspace: string, png: Buffer, settings: CaptureSettings) {
	ensureWorkspace(workspace);
	let format = settings.imageFormat;
	let bytes: Buffer;
	try {
		bytes = await encodeImage(png, format, settings.jpegQuality);
	} catch {
		format = "png";
		bytes = png;
	}
	const target = uniquePath(
		workspace,
		formatFileName(settings.fileNamePattern, new Date()),
		FORMAT_EXTENSIONS[format],
	);
	await writeFile(target, bytes);
	return target;
}

/** The clipboard image as a new capture; null when the clipboard holds none. */
export async function pasteImage(workspace: string, settings: CaptureSettings) {
	const image = clipboard.readImage();
	if (image.isEmpty()) return null;
	return saveNewCapture(workspace, image.toPNG(), settings);
}

/** Copies dropped image files in; other files and files already there are skipped. */
export async function importFiles(files: readonly string[], workspace: string) {
	ensureWorkspace(workspace);
	let count = 0;
	for (const file of files) {
		if (!isImageName(file) || samePath(path.dirname(file), workspace)) continue;
		const ext = path.extname(file);
		await copyFile(file, uniquePath(workspace, path.basename(file, ext), ext));
		count++;
	}
	return count;
}

export function dragIcon(file: string): NativeImage {
	const image = nativeImage.createFromPath(file);
	if (!image.isEmpty()) return image.resize({ width: 64 });
	// startDrag refuses an empty icon; a grey square stands in for formats nativeImage can't read.
	return nativeImage.createFromBitmap(Buffer.alloc(32 * 32 * 4, 160), { width: 32, height: 32 });
}

export async function stitchFiles(
	files: readonly string[],
	direction: "vertical" | "horizontal",
	workspace: string,
	settings: CaptureSettings,
) {
	const images = [];
	for (const file of files) {
		const image = await loadImage(file);
		const { width, height } = image.getSize();
		images.push(bitmapToRgba(image.toBitmap(), width, height));
	}
	const out = stitchImages(images, direction, { align: "center" });
	const joined = nativeImage.createFromBitmap(rgbaToBitmap(out), {
		width: out.width,
		height: out.height,
	});
	return saveNewCapture(workspace, joined.toPNG(), settings);
}

/** MIME types an HTML page shows natively; anything else is embedded as PNG. */
const BROWSER_MIME: Record<string, string> = {
	png: "image/png",
	jpg: "image/jpeg",
	gif: "image/gif",
	webp: "image/webp",
	bmp: "image/bmp",
};

async function dataUrl(file: string): Promise<string> {
	const mime = BROWSER_MIME[formatFromExtension(file) ?? ""];
	const bytes = mime ? await readFile(file) : await decodeToPng(file);
	return `data:${mime ?? "image/png"};base64,${bytes.toString("base64")}`;
}

async function printToPdf(html: string, options: GalleryDocumentOptions): Promise<Buffer> {
	const dir = await mkdtemp(path.join(os.tmpdir(), "iprint-doc-"));
	const win = new BrowserWindow({ show: false, webPreferences: { javascript: false } });
	try {
		const page = path.join(dir, "document.html");
		await writeFile(page, html);
		await win.loadFile(page);
		return await win.webContents.printToPDF({
			pageSize: options.pageSize,
			printBackground: true,
			preferCSSPageSize: true,
			margins: pdfMargins(options.marginMm),
		});
	} finally {
		win.destroy();
		await rm(dir, { recursive: true, force: true });
	}
}

async function makeGif(files: readonly string[], output: string, frameMs: number, ffmpeg: string) {
	const dir = await mkdtemp(path.join(os.tmpdir(), "iprint-gif-"));
	try {
		const frames: string[] = [];
		let width = 1;
		let height = 1;
		for (const [i, file] of files.entries()) {
			const image = await loadImage(file);
			const size = image.getSize();
			width = Math.max(width, size.width);
			height = Math.max(height, size.height);
			const frame = path.join(dir, `frame-${String(i).padStart(5, "0")}.png`);
			await writeFile(frame, image.toPNG());
			frames.push(frame);
		}
		const list = path.join(dir, "frames.txt");
		await writeFile(list, gifConcatList(frames, frameMs));
		await runFfmpeg(ffmpeg, gifFfmpegArgs(list, output, width, height));
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
}

/** Builds the document and saves it where the user picks. null when cancelled. */
export async function makeDocument(
	files: readonly string[],
	options: GalleryDocumentOptions,
	win: BrowserWindow | null,
) {
	const ffmpeg = options.kind === "gif" ? resolveFfmpeg() : null;
	if (options.kind === "gif" && !ffmpeg) {
		throw new Error("An animated GIF needs ffmpeg, which was not found");
	}
	const ext = options.kind;
	const base = options.title.trim().replace(/[<>:"/\\|?*]/g, "_") || "document";
	const { canceled, filePath } = await saveDialog(win, {
		defaultPath: path.join(path.dirname(files[0]), `${base}.${ext}`),
		filters: [{ name: ext.toUpperCase(), extensions: [ext] }],
	});
	if (canceled || !filePath) return null;
	if (ffmpeg) {
		await makeGif(files, filePath, options.frameMs, ffmpeg);
		return filePath;
	}
	const images: DocumentImage[] = [];
	for (const file of files) images.push({ src: await dataUrl(file), caption: path.basename(file) });
	const html = buildDocumentHtml(images, options);
	await writeFile(filePath, options.kind === "pdf" ? await printToPdf(html, options) : html);
	return filePath;
}
