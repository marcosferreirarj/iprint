// File side of the image editor: open an image with its editable document, save both back.
// Kept out of ipc.ts so it is tested without registering handlers.
import { readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { nativeImage } from "electron";
import { documentSize } from "../../src/lib/image-document/geometry";
import {
	createImageDocument,
	type DocumentImage,
	type ImageDocument,
	parseImageDocument,
} from "../../src/lib/image-document/schema";
import type { ImageEditorLoadResult } from "../../src/native/iprint/imageEditor";
import { renameWithRetry } from "../atomic-rename";
import { decodeToPng, encodeImage, formatFromExtension } from "../capture/imageEncode";
import { documentPathFor, ensureWorkspace } from "../capture/workspace";

/** Extensions the editor opens: the ones we write, plus their aliases. */
export const IMAGE_EXTENSIONS = ["png", "jpg", "jpeg", "webp", "bmp", "tif", "tiff", "gif"];

/** The images among a folder's entries, as full paths, in the order a file manager lists them. */
export function siblingImages(dir: string, entries: readonly string[]): string[] {
	return entries
		.filter((name) => IMAGE_EXTENSIONS.includes(path.extname(name).slice(1).toLowerCase()))
		.sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }))
		.map((name) => path.join(dir, name));
}

export async function readImage(file: string): Promise<DocumentImage> {
	const png = await decodeToPng(file);
	const { width, height } = nativeImage.createFromBuffer(png).getSize();
	if (!width || !height) throw new Error(`Cannot read ${path.basename(file)} as an image`);
	return { data: png.toString("base64"), width, height };
}

async function readDocument(file: string): Promise<ImageDocument | null> {
	try {
		return parseImageDocument(await readFile(documentPathFor(file), "utf8"));
	} catch {
		return null; // No document yet: a plain image.
	}
}

export async function loadForEditor(file: string): Promise<ImageEditorLoadResult> {
	const dir = path.dirname(file);
	const [stored, entries] = await Promise.all([
		readDocument(file),
		readdir(dir).catch(() => [] as string[]),
	]);
	// A document that does not parse is left on disk untouched until the next save replaces it.
	const document = stored ?? createImageDocument(await readImage(file));
	const size = documentSize(document);
	return {
		file,
		fileUrl: pathToFileURL(file).href,
		width: size.width,
		height: size.height,
		document,
		siblings: siblingImages(dir, entries),
	};
}

/** Temp-then-rename, so a failed write never leaves the user's image half written. */
async function writeAtomic(file: string, bytes: Buffer | string): Promise<void> {
	const temporary = `${file}.${process.pid}.tmp`;
	try {
		await writeFile(temporary, bytes);
		await renameWithRetry(temporary, file);
	} finally {
		await rm(temporary, { force: true });
	}
}

export async function saveEdited(
	file: string,
	png: Uint8Array,
	rawDocument: unknown,
	quality: number,
): Promise<void> {
	const format = formatFromExtension(file);
	if (!format) throw new Error(`Unsupported image format: ${path.basename(file)}`);
	const document = parseImageDocument(rawDocument);
	if (!document) throw new Error("Invalid image document");
	// Encode before touching the disk: a missing ffmpeg must not cost the existing file.
	const bytes = await encodeImage(Buffer.from(png), format, quality);
	ensureWorkspace(path.dirname(file));
	await writeAtomic(file, bytes);
	await writeAtomic(documentPathFor(file), JSON.stringify(document));
}
