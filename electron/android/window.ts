import { BrowserWindow } from "electron";
import { loadRenderer, rendererWebPreferences } from "../rendererWindow";

let androidWindow: BrowserWindow | null = null;

/** One Android capture window; a second call focuses the open one. */
export function createAndroidCaptureWindow(): BrowserWindow {
	if (androidWindow && !androidWindow.isDestroyed()) {
		androidWindow.focus();
		return androidWindow;
	}
	const win = new BrowserWindow({
		width: 520,
		height: 640,
		minWidth: 380,
		minHeight: 420,
		autoHideMenuBar: true,
		show: false,
		webPreferences: rendererWebPreferences(),
	});
	androidWindow = win;
	win.on("closed", () => {
		androidWindow = null;
	});
	win.once("ready-to-show", () => win.show());
	void loadRenderer(win, { windowType: "android-capture" });
	return win;
}
