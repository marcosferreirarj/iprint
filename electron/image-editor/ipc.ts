// IPC of the image editor window. Thin: the file work is in files.ts.
import path from "node:path";
import { BrowserWindow, clipboard, dialog, ipcMain, nativeImage } from "electron";
import { IMAGE_EDITOR_CHANNELS as C } from "../../src/native/iprint/imageEditor";
import type { CaptureSettingsStore } from "../capture/captureSettings";
import { IMAGE_FORMATS } from "../capture/captureSettings";
import { formatFromExtension } from "../capture/imageEncode";
import { IMAGE_EXTENSIONS, loadForEditor, readImage, saveEdited } from "./files";

export interface ImageEditorDeps {
	settings: CaptureSettingsStore;
	openWindow(file: string): void;
}

function asString(value: unknown): string {
	if (typeof value !== "string" || !value) throw new Error("Expected a file path");
	return value;
}

function asBytes(value: unknown): Uint8Array {
	if (value instanceof Uint8Array) return value;
	if (value instanceof ArrayBuffer) return new Uint8Array(value);
	throw new Error("Expected image bytes");
}

const SAVE_FILTERS = IMAGE_FORMATS.map((format) => ({
	name: format.toUpperCase(),
	extensions: format === "jpg" ? ["jpg", "jpeg"] : format === "tiff" ? ["tiff", "tif"] : [format],
}));

export function registerImageEditorIpc(deps: ImageEditorDeps): void {
	const quality = () => deps.settings.get().jpegQuality;

	ipcMain.handle(C.load, (_event, file: unknown) => loadForEditor(asString(file)));
	ipcMain.handle(C.readImage, (_event, file: unknown) => readImage(asString(file)));

	ipcMain.handle(C.save, (_event, file: unknown, png: unknown, document: unknown) =>
		saveEdited(asString(file), asBytes(png), document, quality()),
	);

	ipcMain.handle(C.saveAs, async (event, file: unknown, png: unknown, document: unknown) => {
		const current = asString(file);
		const owner = BrowserWindow.fromWebContents(event.sender);
		const options = { defaultPath: current, filters: SAVE_FILTERS };
		const result = owner
			? await dialog.showSaveDialog(owner, options)
			: await dialog.showSaveDialog(options);
		if (result.canceled || !result.filePath) return null;
		const target = formatFromExtension(result.filePath)
			? result.filePath
			: `${result.filePath}${path.extname(current) || ".png"}`;
		await saveEdited(target, asBytes(png), document, quality());
		return target;
	});

	ipcMain.handle(C.copyImage, (_event, png: unknown) => {
		clipboard.writeImage(nativeImage.createFromBuffer(Buffer.from(asBytes(png))));
	});

	ipcMain.handle(
		C.print,
		(event) =>
			new Promise<boolean>((resolve) => {
				event.sender.print({}, (success) => resolve(success));
			}),
	);

	ipcMain.handle(C.pickFile, async (event) => {
		const owner = BrowserWindow.fromWebContents(event.sender);
		const options = {
			properties: ["openFile" as const],
			filters: [{ name: "Images", extensions: IMAGE_EXTENSIONS }],
		};
		const result = owner
			? await dialog.showOpenDialog(owner, options)
			: await dialog.showOpenDialog(options);
		return result.canceled ? null : (result.filePaths[0] ?? null);
	});

	ipcMain.handle(C.openWindow, (_event, file: unknown) => deps.openWindow(asString(file)));

	ipcMain.handle(C.close, (event) => {
		BrowserWindow.fromWebContents(event.sender)?.close();
	});
}
