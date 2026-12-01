import { BrowserWindow } from "electron";
import type { DecodedCode } from "../../src/native/iprint/codes";
import { loadRenderer, rendererWebPreferences } from "../rendererWindow";
import { readCodes } from "./readCodes";

/** Decoded codes per result window (webContents id), handed over on request by `codes:get-result`. */
export const pendingResults = new Map<number, DecodedCode[]>();

export function createCodesResultWindow(codes: DecodedCode[]): BrowserWindow {
	const win = new BrowserWindow({
		width: 460,
		height: 360,
		minWidth: 320,
		minHeight: 200,
		alwaysOnTop: true,
		autoHideMenuBar: true,
		show: false,
		webPreferences: rendererWebPreferences(),
	});
	const id = win.webContents.id;
	pendingResults.set(id, codes);
	win.on("closed", () => pendingResults.delete(id));
	win.once("ready-to-show", () => win.show());
	void loadRenderer(win, { windowType: "codes-result" });
	return win;
}

/** The QR/barcode capture action: decode a captured region and show what it holds. */
export async function showCodesForImage(png: Buffer): Promise<void> {
	createCodesResultWindow(await readCodes(png));
}
