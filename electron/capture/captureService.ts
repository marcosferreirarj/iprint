// The capture actions (plan 7.3) and their IPC. Every action is also exported as a plain
// function, so the tray, the global shortcuts and the floating button call the same code.
// One capture at a time: triggering another while the overlay is open is ignored.
import {
	clipboard,
	globalShortcut,
	ipcMain,
	type MenuItemConstructorOptions,
	type NativeImage,
	nativeImage,
	screen,
} from "electron";
import {
	CAPTURE_CHANNELS,
	CAPTURE_RUNNABLE_ACTIONS,
	type CaptureRunnableAction,
	type OverlayMode,
	type ShortcutStatus,
} from "../../src/native/iprint/capture";
import type { CaptureRegion, CaptureSettings, CaptureSettingsStore } from "./captureSettings";
import {
	hideFloatingButton,
	initFloatingButton,
	registerFloatingButtonIpc,
	setFloatingButtonRecording,
	showFloatingButton,
} from "./floatingButton";
import { captureT } from "./i18n";
import { openOverlay, registerOverlayIpc } from "./overlayWindow";
import { runPostCapture } from "./postCapture";
import { createRecordingAreaFrame } from "./recordingAreaFrame";
import { composeAllDisplays, cropGrab, grabDisplays } from "./screens";
import { registerScrollIpc, runScrollSession } from "./scrollSession";
import { listWindowRects } from "./windowRects";

export interface CaptureDeps {
	settings: CaptureSettingsStore;
	picturesDir: string;
	openImageEditor(file: string): void;
	openGallery(): void;
	notify(title: string, body: string): void;
	/** `area`: display-relative DIPs of the display `displayId` (multiply by its scaleFactor for
	 *  video pixels). Absent: an ordinary full recording. */
	startRecording(options: { area?: CaptureRegion }): void;
	hideFloatingButtonWhile<T>(fn: () => Promise<T>): Promise<T>;
	/** Called after the settings UI changed something, e.g. to re-register global shortcuts. */
	onSettingsChanged?(settings: CaptureSettings): void;
}

let deps: CaptureDeps | null = null;
let busy = false;
let closeAreaFrame: (() => void) | null = null;

function need(): CaptureDeps {
	if (!deps) throw new Error("registerCaptureIpc was not called");
	return deps;
}

/** Runs one capture flow; a second one while it runs is dropped, and failures become a
 *  notification instead of an unhandled rejection. */
async function exclusive(flow: (d: CaptureDeps) => Promise<void>): Promise<void> {
	const d = need();
	if (busy) return;
	busy = true;
	try {
		await flow(d);
	} catch (error) {
		console.error("[capture] failed:", error);
		d.notify(
			captureT("notify.failedTitle"),
			error instanceof Error ? error.message : String(error),
		);
	} finally {
		busy = false;
	}
}

function finish(d: CaptureDeps, image: NativeImage): Promise<string | null> {
	return runPostCapture(image, {
		settings: d.settings.get(),
		picturesDir: d.picturesDir,
		openImageEditor: d.openImageEditor,
		openGallery: d.openGallery,
		notify: d.notify,
	});
}

/** Freezes the screens, opens the overlay and waits for the user's choice. */
async function select(d: CaptureDeps, mode: OverlayMode) {
	const [grab, windows] = await d.hideFloatingButtonWhile(() =>
		Promise.all([
			grabDisplays(),
			mode === "region" || mode === "window" ? listWindowRects() : Promise.resolve([]),
		]),
	);
	const result = await openOverlay({
		mode,
		grab,
		windows,
		includeCursor: d.settings.get().includeCursor,
	});
	return result ? { result, grab } : null;
}

/** Overlay → region → remembered, cropped, post-processed. */
async function selectAndCapture(d: CaptureDeps, mode: "region" | "window"): Promise<void> {
	const chosen = await select(d, mode);
	if (chosen?.result.kind !== "region") return;
	const { displayId, rect, includeCursor } = chosen.result;
	d.settings.update((s) => ({ ...s, lastRegion: { displayId, ...rect }, includeCursor }));
	const image = cropGrab(chosen.grab, displayId, rect, includeCursor);
	if (image) await finish(d, image);
}

/** Region selection on the frozen screens (all-in-one: drag a region or click a window). */
export function captureRegion(): Promise<void> {
	return exclusive((d) => selectAndCapture(d, "region"));
}

/** The window under the cursor, picked on the overlay. */
export function captureWindowUnderCursor(): Promise<void> {
	return exclusive((d) => selectAndCapture(d, "window"));
}

/** The display under the cursor, or every display side by side (`fullscreenAllDisplays`). */
export function captureFullscreen(): Promise<void> {
	return exclusive(async (d) => {
		const settings = d.settings.get();
		const target = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
		const grab = await d.hideFloatingButtonWhile(() =>
			grabDisplays(settings.fullscreenAllDisplays ? undefined : [target.id]),
		);
		await finish(d, composeAllDisplays(grab, settings.includeCursor));
	});
}

/** The last region again, without the overlay; the overlay when there is none or its display
 *  is gone. */
export function capturePreviousRegion(): Promise<void> {
	return exclusive(async (d) => {
		const settings = d.settings.get();
		const last = settings.lastRegion;
		const display = last && screen.getAllDisplays().find((s) => s.id === last.displayId);
		if (!last || !display) return selectAndCapture(d, "region");
		const grab = await d.hideFloatingButtonWhile(() => grabDisplays([display.id]));
		const image = cropGrab(grab, display.id, last, settings.includeCursor);
		if (!image) return selectAndCapture(d, "region");
		await finish(d, image);
	});
}

/** A region picked on the overlay, handed to `use` instead of the post-capture pipeline (the
 *  QR/barcode reader). Nothing is saved or remembered. */
export function captureRegionFor(use: (png: Buffer) => Promise<void>): Promise<void> {
	return exclusive(async (d) => {
		const chosen = await select(d, "region");
		if (chosen?.result.kind !== "region") return;
		const { displayId, rect } = chosen.result;
		const image = cropGrab(chosen.grab, displayId, rect, false);
		if (image) await use(image.toPNG());
	});
}

/** An image captured elsewhere (an Android phone over adb) through the same post-capture
 *  pipeline as a screenshot. Resolves to the saved path, or null when nothing was saved. */
export function postProcessCapture(png: Buffer): Promise<string | null> {
	const d = need();
	const image = nativeImage.createFromBuffer(png);
	if (image.isEmpty()) return Promise.reject(new Error("Not a readable image"));
	return finish(d, image);
}

/** Color picker: the hex under the click goes to the clipboard. */
export function pickColor(): Promise<void> {
	return exclusive(async (d) => {
		const chosen = await select(d, "color");
		if (chosen?.result.kind !== "color") return;
		clipboard.writeText(chosen.result.hex);
		d.notify(captureT("notify.colorCopied"), chosen.result.hex);
	});
}

/** Scrolling capture: pick a region, then scroll it by hand or let the app scroll it. */
export function captureScrolling(): Promise<void> {
	return exclusive(async (d) => {
		const chosen = await select(d, "scroll");
		if (chosen?.result.kind !== "region") return;
		const region = { displayId: chosen.result.displayId, ...chosen.result.rect };
		const image = await d.hideFloatingButtonWhile(() => runScrollSession(region));
		if (image) await finish(d, image);
	});
}

/** Pick an area on the overlay, then record it: the area is handed to startRecording (first
 *  version records the full screen and crops at save, plan 7.2) and framed while recording. */
export function selectRecordingArea(): Promise<void> {
	return exclusive(async (d) => {
		const chosen = await select(d, "recordArea");
		if (chosen?.result.kind !== "region") return;
		const area = { displayId: chosen.result.displayId, ...chosen.result.rect };
		closeAreaFrame?.();
		closeAreaFrame = createRecordingAreaFrame(area);
		d.startRecording({ area });
	});
}

/** The lead calls this when a recording starts and stops: the floating button hides while
 *  recording, and the area frame goes away with the recording. */
export function onRecordingStateChanged(recording: boolean): void {
	setFloatingButtonRecording(recording);
	if (!recording) {
		closeAreaFrame?.();
		closeAreaFrame = null;
	}
}

function floatingMenu(d: CaptureDeps): MenuItemConstructorOptions[] {
	const run = (fn: () => Promise<void>) => () => void fn();
	return [
		{ label: captureT("menu.captureRegion"), click: run(captureRegion) },
		{ label: captureT("menu.captureFullscreen"), click: run(captureFullscreen) },
		{
			label: captureT("menu.capturePreviousRegion"),
			click: run(capturePreviousRegion),
			enabled: d.settings.get().lastRegion !== null,
		},
		{ type: "separator" },
		{ label: captureT("menu.recordVideo"), click: () => d.startRecording({}) },
		{ label: captureT("menu.recordArea"), click: run(selectRecordingArea) },
		{ type: "separator" },
		{ label: captureT("menu.openGallery"), click: () => d.openGallery() },
		{ label: captureT("menu.hideButton"), click: () => hideFloatingButton() },
	];
}

const ACTIONS: Record<CaptureRunnableAction, () => Promise<void>> = {
	captureRegion,
	captureFullscreen,
	capturePreviousRegion,
	captureWindow: captureWindowUnderCursor,
	pickColor,
	captureScrolling,
	recordArea: selectRecordingArea,
};

/** Whether `accelerator` can be a global shortcut: already ours, free, or held by another
 *  program (decision 6: Ctrl+F10 was taken on the reference machine). */
export function checkShortcut(accelerator: string): ShortcutStatus {
	if (!accelerator.trim()) return "invalid";
	try {
		if (globalShortcut.isRegistered(accelerator)) return "ours";
		// A probe: registered and released at once, so the callback never runs.
		if (!globalShortcut.register(accelerator, () => undefined)) return "taken";
		globalShortcut.unregister(accelerator);
		return "free";
	} catch {
		return "invalid";
	}
}

export function registerCaptureIpc(captureDeps: CaptureDeps): void {
	deps = captureDeps;
	initFloatingButton(
		captureDeps.settings,
		() => floatingMenu(captureDeps),
		() => void captureRegion(),
	);
	registerOverlayIpc();
	registerScrollIpc();
	registerFloatingButtonIpc();

	ipcMain.handle(CAPTURE_CHANNELS.runAction, async (_event, action: unknown) => {
		if (CAPTURE_RUNNABLE_ACTIONS.includes(action as CaptureRunnableAction)) {
			await ACTIONS[action as CaptureRunnableAction]();
		}
	});
	ipcMain.handle(CAPTURE_CHANNELS.getSettings, () => captureDeps.settings.get());
	ipcMain.handle(CAPTURE_CHANNELS.updateSettings, (_event, patch: unknown) => {
		if (!patch || typeof patch !== "object" || Array.isArray(patch)) {
			throw new Error("Invalid settings patch");
		}
		const before = captureDeps.settings.get().floatingButton.visible;
		// update() re-parses the result: a malformed field falls back to its default.
		const next = captureDeps.settings.update((s) => ({ ...s, ...(patch as object) }));
		if (next.floatingButton.visible !== before) {
			if (next.floatingButton.visible) showFloatingButton();
			else hideFloatingButton();
		}
		captureDeps.onSettingsChanged?.(next);
		return next;
	});
	ipcMain.handle(CAPTURE_CHANNELS.checkShortcut, (_event, accelerator: unknown) =>
		typeof accelerator === "string" ? checkShortcut(accelerator) : "invalid",
	);
	ipcMain.handle(CAPTURE_CHANNELS.clipboardWriteImage, (_event, png: unknown) => {
		if (!(png instanceof Uint8Array)) throw new Error("Expected PNG bytes");
		const image = nativeImage.createFromBuffer(Buffer.from(png));
		if (image.isEmpty()) throw new Error("Not a readable image");
		clipboard.writeImage(image);
	});
	ipcMain.handle(CAPTURE_CHANNELS.clipboardReadImage, () => {
		const image = clipboard.readImage();
		return image.isEmpty() ? null : image.toPNG();
	});
}
