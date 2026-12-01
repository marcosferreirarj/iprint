import { readFileSync } from "node:fs";
import { app, ipcMain } from "electron";
import { EDITION_CHANNELS } from "../../src/native/iprint/edition";
import { isFullEditionInstalled } from "../edition";

/** Whether this installation has the full video editor. Cheap (one small read); callers may cache it. */
export function fullEditionInstalled(): boolean {
	return isFullEditionInstalled({
		isPackaged: app.isPackaged,
		resourcesPath: process.resourcesPath,
		appVersion: app.getVersion(),
		readText: (file) => {
			try {
				return readFileSync(file, "utf8");
			} catch {
				return null;
			}
		},
	});
}

export function registerEditionIpc(): void {
	ipcMain.handle(EDITION_CHANNELS.isFull, () => fullEditionInstalled());
}
