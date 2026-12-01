// The image editor's renderer API (`window.iprintAPI.imageEditor`), its IPC channels and the
// preload factory. Types and constants only, plus a factory built from `ipc.invoke`, so both the
// main process and the renderer can import it.
import type { DocumentImage, ImageDocument } from "../../lib/image-document/schema";
import type { PreloadIpc } from "./preloadIpc";

export const IMAGE_EDITOR_CHANNELS = {
	load: "image-editor:load",
	readImage: "image-editor:read-image",
	save: "image-editor:save",
	saveAs: "image-editor:save-as",
	copyImage: "image-editor:copy-image",
	print: "image-editor:print",
	pickFile: "image-editor:pick-file",
	openWindow: "image-editor:open-window",
	close: "image-editor:close",
} as const;

export interface ImageEditorLoadResult {
	file: string;
	fileUrl: string;
	width: number;
	height: number;
	/** The saved document from `Originals/`, or a fresh one built from the image. */
	document: ImageDocument;
	/** Every image in the file's folder, sorted by name, the file included. */
	siblings: string[];
}

export interface ImageEditorApi {
	load(file: string): Promise<ImageEditorLoadResult>;
	/** Any image we can decode, as PNG: for stamps and for replacing the base image. */
	readImage(file: string): Promise<DocumentImage>;
	/** Writes the flattened PNG in the format of `file`'s extension, and the document beside it. */
	save(file: string, png: Uint8Array, document: ImageDocument): Promise<void>;
	/** Asks where to save; the path written, or null when cancelled. */
	saveAs(file: string, png: Uint8Array, document: ImageDocument): Promise<string | null>;
	copyImage(png: Uint8Array): Promise<void>;
	/** Prints this window (the editor shows only the image while printing). */
	print(): Promise<boolean>;
	/** An image picked in the open dialog, or null. */
	pickFile(): Promise<string | null>;
	/** Opens `file` in another editor window. */
	openWindow(file: string): Promise<void>;
	close(): Promise<void>;
}

declare module "./api" {
	interface IprintApi {
		imageEditor: ImageEditorApi;
	}
}

export function createImageEditorApi(ipc: PreloadIpc): ImageEditorApi {
	const c = IMAGE_EDITOR_CHANNELS;
	return {
		load: (file) => ipc.invoke(c.load, file),
		readImage: (file) => ipc.invoke(c.readImage, file),
		save: (file, png, document) => ipc.invoke(c.save, file, png, document),
		saveAs: (file, png, document) => ipc.invoke(c.saveAs, file, png, document),
		copyImage: (png) => ipc.invoke(c.copyImage, png),
		print: () => ipc.invoke(c.print),
		pickFile: () => ipc.invoke(c.pickFile),
		openWindow: (file) => ipc.invoke(c.openWindow, file),
		close: () => ipc.invoke(c.close),
	};
}
