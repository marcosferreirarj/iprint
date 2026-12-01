import { ipcMain, shell } from "electron";
import { ANDROID_CHANNELS, PLATFORM_TOOLS_URL } from "../../src/native/iprint/android";
import { findAdb, listDevices, screencap } from "./adb";

export interface AndroidDeps {
	/** The post-capture pipeline (save, clipboard, open editor …); resolves to the saved path. */
	saveCapture(png: Buffer): Promise<string>;
}

function requireAdb(): string {
	const adb = findAdb();
	if (!adb) throw new Error("adb not found");
	return adb;
}

export function registerAndroidIpc(deps: AndroidDeps): void {
	ipcMain.handle(ANDROID_CHANNELS.listDevices, async () => {
		const adb = findAdb();
		return { adbFound: adb !== null, devices: adb ? await listDevices(adb) : [] };
	});
	ipcMain.handle(ANDROID_CHANNELS.capture, async (_event, serial: string) => {
		const png = await screencap(requireAdb(), String(serial));
		return { path: await deps.saveCapture(png), png };
	});
	ipcMain.handle(ANDROID_CHANNELS.openPlatformToolsPage, () =>
		shell.openExternal(PLATFORM_TOOLS_URL),
	);
}
