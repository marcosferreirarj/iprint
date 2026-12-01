// A thin frame drawn just OUTSIDE a screen area: around the area being recorded (plan 7.2) and
// around the region of a scrolling capture. Outside, so it never lands in the cropped result even
// where content protection does not exist (Linux); click-through, so it never gets in the way.
import { BrowserWindow, screen } from "electron";
import type { CaptureRegion } from "./captureSettings";

const THICKNESS = 3;

/** Keeps a helper window out of screenshots and recordings, unless the test escape hatch
 *  (OPENSCREEN_DISABLE_CONTENT_PROTECTION=1, see AGENTS.md) asks to see it. */
export function protectFromCapture(win: BrowserWindow): void {
	if (process.env.OPENSCREEN_DISABLE_CONTENT_PROTECTION === "1") return;
	win.setContentProtection(true);
}

/** Screen DIP rect of a display-relative region; the primary display when it is gone. */
export function regionToScreen(region: CaptureRegion) {
	const display =
		screen.getAllDisplays().find((d) => d.id === region.displayId) ?? screen.getPrimaryDisplay();
	return {
		x: display.bounds.x + region.x,
		y: display.bounds.y + region.y,
		width: region.width,
		height: region.height,
	};
}

/** Shows the frame; the returned function removes it. */
export function createRecordingAreaFrame(area: CaptureRegion): () => void {
	const rect = regionToScreen(area);
	const win = new BrowserWindow({
		x: Math.round(rect.x - THICKNESS),
		y: Math.round(rect.y - THICKNESS),
		width: Math.round(rect.width + THICKNESS * 2),
		height: Math.round(rect.height + THICKNESS * 2),
		frame: false,
		transparent: true,
		backgroundColor: "#00000000",
		resizable: false,
		movable: false,
		focusable: false,
		skipTaskbar: true,
		alwaysOnTop: true,
		hasShadow: false,
		enableLargerThanScreen: true,
		show: false,
		webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
	});
	win.setIgnoreMouseEvents(true);
	win.setAlwaysOnTop(true, "screen-saver");
	protectFromCapture(win);
	const html =
		'<!DOCTYPE html><html><body style="margin:0;height:100vh;box-sizing:border-box;' +
		`border:${THICKNESS}px dashed #ff3b30;background:transparent\"></body></html>`;
	win.once("ready-to-show", () => win.showInactive());
	void win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
	return () => {
		if (!win.isDestroyed()) win.close();
	};
}
