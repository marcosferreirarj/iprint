// Loading images for the canvas, the bundled cursor stamps, and flattening a document to PNG.
import { getAssetPath } from "@/lib/assetPath";
import { renderBase, renderDocument } from "@/lib/image-document/render";
import type { ImageDocument } from "@/lib/image-document/schema";
import type { Stamp } from "./creation";
import { imageEditorApi } from "./useImageEditorT";

export function loadImage(src: string): Promise<HTMLImageElement> {
	return new Promise((resolve, reject) => {
		const image = new Image();
		image.onload = () => resolve(image);
		image.onerror = () => reject(new Error("Image failed to load"));
		image.src = src;
	});
}

export const pngDataUrl = (base64: string) => `data:image/png;base64,${base64}`;

/** The ready-made stamps: the cursors that ship with the app (public/cursors/default). */
const CURSOR_NAMES = [
	"arrow",
	"pointer",
	"text",
	"crosshair",
	"move",
	"open-hand",
	"closed-hand",
	"help",
	"wait",
	"app-starting",
	"not-allowed",
	"up-arrow",
	"resize-ew",
	"resize-ns",
	"resize-nesw",
	"resize-nwse",
];

/** Resolved on use, not at import: the asset base comes from the preload. */
export const cursorStampUrls = () =>
	CURSOR_NAMES.map((name) => getAssetPath(`cursors/default/${name}.png`));

/** A stamp from any image URL, embedded as a data URL so the document stays self-contained. */
export async function stampFromUrl(url: string): Promise<Stamp> {
	if (url.startsWith("file:")) {
		// A file:// image taints the canvas in a packaged build; the main process reads it instead.
		const path = decodeURIComponent(new URL(url).pathname).replace(/^\/([A-Za-z]:)/, "$1");
		const image = await imageEditorApi().readImage(path);
		return { src: pngDataUrl(image.data), width: image.width, height: image.height };
	}
	const image = await loadImage(url);
	const canvas = document.createElement("canvas");
	canvas.width = image.naturalWidth;
	canvas.height = image.naturalHeight;
	canvas.getContext("2d")?.drawImage(image, 0, 0);
	return { src: canvas.toDataURL("image/png"), width: canvas.width, height: canvas.height };
}

/** Every stamp image the document uses, loaded; the ones that fail are left out. */
export async function loadStamps(document: ImageDocument): Promise<Map<string, HTMLImageElement>> {
	const sources = [
		...new Set(document.items.filter((i) => i.kind === "stamp" && i.src).map((i) => i.src)),
	];
	const loaded = await Promise.all(sources.map((src) => loadImage(src).catch(() => null)));
	const map = new Map<string, HTMLImageElement>();
	sources.forEach((src, i) => {
		const image = loaded[i];
		if (image) map.set(src, image);
	});
	return map;
}

export function canvasToPng(canvas: HTMLCanvasElement): Promise<Uint8Array> {
	return new Promise((resolve, reject) => {
		canvas.toBlob((blob) => {
			if (!blob) {
				reject(new Error("Could not encode the image"));
				return;
			}
			blob.arrayBuffer().then((buffer) => resolve(new Uint8Array(buffer)), reject);
		}, "image/png");
	});
}

/** The document as the PNG that gets saved, copied and printed. */
export async function flattenDocument(document: ImageDocument): Promise<HTMLCanvasElement> {
	const [image, stamps] = await Promise.all([
		loadImage(pngDataUrl(document.image.data)),
		loadStamps(document),
	]);
	return renderDocument(document, renderBase(image, document), stamps);
}
