// The image editor window: a normal framed, resizable window, one per open image.
import path from "node:path";
import { BrowserWindow, dialog } from "electron";
import { mainT } from "../i18n";
import { loadRenderer, rendererWebPreferences } from "../rendererWindow";

export function createImageEditorWindow(file: string): BrowserWindow {
	const win = new BrowserWindow({
		width: 1200,
		height: 800,
		minWidth: 720,
		minHeight: 480,
		show: false,
		title: path.basename(file),
		backgroundColor: "#111318",
		autoHideMenuBar: true,
		webPreferences: rendererWebPreferences(),
	});
	win.once("ready-to-show", () => win.show());
	// The renderer blocks unload while there are unsaved edits; the user decides here.
	win.webContents.on("will-prevent-unload", (event) => {
		const choice = dialog.showMessageBoxSync(win, {
			type: "question",
			title: mainT("dialogs", "unsavedChanges.title"),
			message: mainT("dialogs", "unsavedChanges.message"),
			buttons: [
				mainT("dialogs", "unsavedChanges.discardAndClose"),
				mainT("common", "actions.cancel"),
			],
			defaultId: 1,
			cancelId: 1,
		});
		if (choice === 0) event.preventDefault();
	});
	void loadRenderer(win, { windowType: "image-editor", file });
	return win;
}
