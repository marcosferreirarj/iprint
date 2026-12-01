import { BrowserWindow } from "electron";
import { loadRenderer, rendererWebPreferences } from "../rendererWindow";

/**
 * The recording each simple-editor window edits, keyed by its webContents id. Kept here rather
 * than taken from the renderer so the IPC never reads or renders a path the renderer chose: only
 * the one main opened the window on, or one the user picked in an open dialog.
 */
const recordings = new Map<number, string | null>();

export function recordingPathFor(webContentsId: number): string | null {
	return recordings.get(webContentsId) ?? null;
}

export function setRecordingPathFor(webContentsId: number, recordingPath: string): void {
	if (recordings.has(webContentsId)) recordings.set(webContentsId, recordingPath);
}

/** `recordingPath` is the screen video or its `.session.json`; null opens an empty editor that
 *  offers to open a video file. */
export function createSimpleEditorWindow(recordingPath: string | null): BrowserWindow {
	const win = new BrowserWindow({
		width: 1100,
		height: 760,
		minWidth: 720,
		minHeight: 520,
		show: false,
		title: "iprint",
		backgroundColor: "#0b0b0f",
		autoHideMenuBar: true,
		// Same relaxation as the full editor: the <video> preview loads the recording via file://,
		// which the dev server's http:// origin may not otherwise reach.
		webPreferences: rendererWebPreferences({ webSecurity: false }),
	});
	const id = win.webContents.id;
	recordings.set(id, recordingPath);
	win.on("closed", () => recordings.delete(id));
	win.once("ready-to-show", () => win.show());
	void loadRenderer(win, { windowType: "simple-editor" });
	return win;
}
