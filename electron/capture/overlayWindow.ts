// The region overlay (plan 7.3): one frameless, always-on-top window per display showing that
// display's frozen frame. The frame travels as raw BGRA pixels over IPC when the overlay asks for it
// (no file:// URL, no relaxed web security). One session at a time; confirming or cancelling on
// any display closes them all.
import { BrowserWindow, type Display, ipcMain } from "electron";
import {
	CAPTURE_CHANNELS,
	type OverlayInit,
	type OverlayMode,
	type OverlayResult,
	type WindowRect,
} from "../../src/native/iprint/capture";
import { loadRenderer, rendererWebPreferences } from "../rendererWindow";
import { clampRect } from "./geometry";
import type { Grab } from "./screens";

interface Session {
	mode: OverlayMode;
	grab: Grab;
	windows: WindowRect[];
	includeCursor: boolean;
	overlays: BrowserWindow[];
	finish(result: OverlayResult | null): void;
}

let session: Session | null = null;
const reveals = new Map<number, () => void>();
const REVEAL_FALLBACK_MS = 3000;

function createOverlayWindow(display: Display, mode: OverlayMode, focus: boolean): BrowserWindow {
	const win = new BrowserWindow({
		...display.bounds,
		frame: false,
		transparent: false,
		backgroundColor: "#000000",
		resizable: false,
		movable: false,
		minimizable: false,
		maximizable: false,
		skipTaskbar: true,
		alwaysOnTop: true,
		hasShadow: false,
		enableLargerThanScreen: true,
		show: false,
		webPreferences: rendererWebPreferences({ backgroundThrottling: false }),
	});
	win.setAlwaysOnTop(true, "screen-saver");
	let shown = false;
	const reveal = () => {
		if (shown || win.isDestroyed()) return;
		shown = true;
		// Again after creation: on mixed-DPI desktops Windows rescales the initial bounds.
		win.setBounds(display.bounds);
		// Linux panels stay above an always-on-top window unless it is full screen.
		if (process.platform === "linux") win.setFullScreen(true);
		win.show();
		if (focus) win.focus();
	};
	// Shown once the renderer has painted the frozen frame (overlayReady): showing it any earlier
	// flashes every screen black while the frame is still being encoded and decoded.
	const contentsId = win.webContents.id;
	reveals.set(contentsId, reveal);
	win.on("closed", () => reveals.delete(contentsId));
	// Fallback so a frame that never paints cannot leave an invisible overlay holding the session.
	win.once("ready-to-show", () => setTimeout(reveal, REVEAL_FALLBACK_MS));
	void loadRenderer(win, { windowType: "region-overlay", displayId: String(display.id), mode });
	return win;
}

export function isOverlayOpen(): boolean {
	return session !== null;
}

/** Opens the overlays on every grabbed display; resolves with the choice, or null on cancel. */
export function openOverlay(options: {
	mode: OverlayMode;
	grab: Grab;
	windows: WindowRect[];
	includeCursor: boolean;
}): Promise<OverlayResult | null> {
	if (session) return Promise.resolve(null);
	return new Promise((resolve) => {
		const current: Session = {
			...options,
			overlays: [],
			finish(result) {
				if (session !== current) return;
				session = null;
				for (const win of current.overlays) if (!win.isDestroyed()) win.close();
				resolve(result);
			},
		};
		session = current;
		const { cursor } = options.grab;
		for (const { display } of options.grab.displays) {
			const b = display.bounds;
			const underCursor =
				cursor.x >= b.x && cursor.y >= b.y && cursor.x < b.x + b.width && cursor.y < b.y + b.height;
			const win = createOverlayWindow(display, options.mode, underCursor);
			// Closed any other way (Alt+F4, the OS): that is a cancel.
			win.on("closed", () => current.finish(null));
			current.overlays.push(win);
		}
	});
}

function overlayInit(displayId: number): OverlayInit {
	if (!session) throw new Error("No capture overlay is open");
	const grabbed = session.grab.displays.find((g) => g.display.id === displayId);
	if (!grabbed) throw new Error(`Display ${displayId} was not captured`);
	const { bounds, scaleFactor } = grabbed.display;
	const local = { x: 0, y: 0, width: bounds.width, height: bounds.height };
	const windows = session.windows.flatMap((w) => {
		const rect = clampRect({ ...w, x: w.x - bounds.x, y: w.y - bounds.y }, local);
		return rect ? [{ ...rect, title: w.title }] : [];
	});
	return {
		displayId,
		mode: session.mode,
		width: bounds.width,
		height: bounds.height,
		scaleFactor,
		frame: grabbed.image.toBitmap(),
		frameWidth: grabbed.image.getSize().width,
		frameHeight: grabbed.image.getSize().height,
		includeCursor: session.includeCursor,
		windows,
	};
}

const isFiniteNumber = (value: unknown): value is number =>
	typeof value === "number" && Number.isFinite(value);

/** The renderer's answer, checked: it crosses a trust boundary. */
export function parseOverlayResult(raw: unknown): OverlayResult | null {
	if (!raw || typeof raw !== "object") return null;
	const value = raw as Record<string, unknown>;
	if (value.kind === "color") {
		return typeof value.hex === "string" && /^#[0-9a-f]{6}$/i.test(value.hex)
			? { kind: "color", hex: value.hex }
			: null;
	}
	if (value.kind !== "region" || !isFiniteNumber(value.displayId)) return null;
	const rect = value.rect as Record<string, unknown> | undefined;
	if (
		!rect ||
		!isFiniteNumber(rect.x) ||
		!isFiniteNumber(rect.y) ||
		!isFiniteNumber(rect.width) ||
		!isFiniteNumber(rect.height) ||
		rect.width <= 0 ||
		rect.height <= 0
	) {
		return null;
	}
	return {
		kind: "region",
		displayId: value.displayId,
		rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
		includeCursor: value.includeCursor === true,
	};
}

export function registerOverlayIpc(): void {
	ipcMain.handle(CAPTURE_CHANNELS.overlayInit, (_event, displayId: unknown) =>
		overlayInit(Number(displayId)),
	);
	ipcMain.on(CAPTURE_CHANNELS.overlayDone, (_event, raw: unknown) => {
		session?.finish(parseOverlayResult(raw));
	});
	ipcMain.on(CAPTURE_CHANNELS.overlayCancel, () => session?.finish(null));
	ipcMain.on(CAPTURE_CHANNELS.overlayReady, (event) => reveals.get(event.sender.id)?.());
}
