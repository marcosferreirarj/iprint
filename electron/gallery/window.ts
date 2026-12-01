import { BrowserWindow } from "electron";
import { loadRenderer, rendererWebPreferences } from "../rendererWindow";

let galleryWindow: BrowserWindow | null = null;

/** The gallery, one at a time: a second call brings the open one forward. */
export function createGalleryWindow(): BrowserWindow {
	if (galleryWindow && !galleryWindow.isDestroyed()) {
		if (galleryWindow.isMinimized()) galleryWindow.restore();
		galleryWindow.show();
		galleryWindow.focus();
		return galleryWindow;
	}
	const win = new BrowserWindow({
		width: 1100,
		height: 750,
		minWidth: 640,
		minHeight: 420,
		resizable: true,
		title: "iprint",
		backgroundColor: "#09090b",
		autoHideMenuBar: true,
		show: false,
		// Thumbnails and previews are file:// URLs, which the dev server's http origin may not
		// load otherwise; the editor window does the same.
		webPreferences: rendererWebPreferences({ webSecurity: false }),
	});
	galleryWindow = win;
	win.once("ready-to-show", () => win.show());
	win.on("closed", () => {
		if (galleryWindow === win) galleryWindow = null;
	});
	void loadRenderer(win, { windowType: "gallery" });
	return win;
}
