import { clipboard, ipcMain, shell } from "electron";
import { CODES_CHANNELS } from "../../src/native/iprint/codes";
import { decodeToPng } from "../capture/imageEncode";
import { isOpenableUrl, readCodes } from "./readCodes";
import { pendingResults } from "./window";

// Takes no deps: the reader needs nothing from the rest of the app.
export function registerCodesIpc(): void {
	ipcMain.handle(CODES_CHANNELS.readPng, (_event, png: Uint8Array) => readCodes(png));
	ipcMain.handle(CODES_CHANNELS.readFile, async (_event, file: string) =>
		readCodes(await decodeToPng(file)),
	);
	ipcMain.handle(CODES_CHANNELS.getResult, (event) => pendingResults.get(event.sender.id) ?? null);
	ipcMain.handle(CODES_CHANNELS.openUrl, async (_event, url: string) => {
		// Trust boundary: a decoded code is attacker-controlled text; only web links reach the OS.
		if (!isOpenableUrl(url)) return false;
		await shell.openExternal(new URL(url.trim()).toString());
		return true;
	});
	ipcMain.handle(CODES_CHANNELS.copyText, (_event, text: string) => {
		clipboard.writeText(String(text));
	});
}
