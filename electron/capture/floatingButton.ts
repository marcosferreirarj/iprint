// The floating capture button (plan 7.7): a 48x48 always-on-top window that never takes focus
// from the program being captured. A click starts a region capture, a right-click opens a native
// menu with the other actions; a drag moves it, glues it to the
// nearest screen edge and remembers where it was on that display. Hidden during captures and
// recordings. On Wayland the compositor places it and keeps no promise about staying on top.
import { BrowserWindow, ipcMain, Menu, type MenuItemConstructorOptions, screen } from "electron";
import { CAPTURE_CHANNELS } from "../../src/native/iprint/capture";
import { keepAlwaysOnTop } from "../keepOnTop";
import { loadRenderer, rendererWebPreferences } from "../rendererWindow";
import type { CaptureSettingsStore } from "./captureSettings";
import { snapToEdge } from "./geometry";
import { protectFromCapture } from "./recordingAreaFrame";

const SIZE = 48;
const CLICK_SLOP = 4;
const DRAG_POLL_MS = 16;
const WM_MOUSEACTIVATE = 0x21;
const WM_LBUTTONDOWN = 0x201;
// Time for the compositor to repaint without the button before a screen grab.
const HIDE_SETTLE_MS = 120;

let win: BrowserWindow | null = null;
let store: CaptureSettingsStore | null = null;
let buildMenu: (() => MenuItemConstructorOptions[]) | null = null;
let onClick: (() => void) | null = null;
// The HUD sits docked under the button and follows it (see dockHudTo in windows.ts).
let onMoved: (() => void) | null = null;
const suppressed = new Set<string>();
let drag: {
	offsetX: number;
	offsetY: number;
	startX: number;
	startY: number;
	moved: boolean;
	/** Started from the HUD's drag handle: a release that did not move is no click. */
	fromHud: boolean;
	timer: NodeJS.Timeout;
} | null = null;

export function initFloatingButton(
	settings: CaptureSettingsStore,
	menu: () => MenuItemConstructorOptions[],
	click: () => void,
): void {
	store = settings;
	buildMenu = menu;
	onClick = click;
}

function savedPosition(): { x: number; y: number } {
	const positions = store?.get().floatingButton.positions ?? {};
	const displays = [screen.getPrimaryDisplay(), ...screen.getAllDisplays()];
	for (const display of displays) {
		const saved = positions[String(display.id)];
		if (saved) {
			const { workArea } = display;
			return snapToEdge(
				{ x: workArea.x + saved.x, y: workArea.y + saved.y },
				{ width: SIZE, height: SIZE },
				workArea,
			);
		}
	}
	const { workArea } = screen.getPrimaryDisplay();
	return {
		x: workArea.x + workArea.width - SIZE,
		y: Math.round(workArea.y + workArea.height * 0.3),
	};
}

function create(): BrowserWindow {
	const created = new BrowserWindow({
		...savedPosition(),
		width: SIZE,
		height: SIZE,
		frame: false,
		transparent: true,
		backgroundColor: "#00000000",
		resizable: false,
		maximizable: false,
		minimizable: false,
		fullscreenable: false,
		skipTaskbar: true,
		alwaysOnTop: true,
		focusable: false,
		hasShadow: false,
		show: false,
		webPreferences: rendererWebPreferences({ backgroundThrottling: false }),
	});
	keepAlwaysOnTop(created);
	protectFromCapture(created);
	queueMicrotask(() => onMoved?.());
	created.once("ready-to-show", () => {
		if (suppressed.size === 0 && isEnabled()) created.showInactive();
	});
	created.on("closed", () => {
		if (win !== created) return;
		win = null;
		clearInterval(drag?.timer);
		drag = null;
	});
	// Whenever one of the app's own windows is in front (the HUD, the image editor a capture
	// opens, the overlay that just closed), Windows sends this never-activated window
	// WM_MOUSEACTIVATE on a press, and Chromium answers it by discarding the press: the page
	// only ever sees the release, and the click did nothing. So the press is taken from here.
	if (process.platform === "win32") {
		created.hookWindowMessage(WM_MOUSEACTIVATE, (_wParam, lParam) => {
			if (lParam.readUInt32LE(0) >>> 16 === WM_LBUTTONDOWN) onDrag("start");
		});
	}
	void loadRenderer(created, { windowType: "capture-button" });
	return created;
}

const isEnabled = () => store?.get().floatingButton.visible ?? false;

function refresh(): void {
	const shouldShow = isEnabled() && suppressed.size === 0;
	if (shouldShow) {
		if (!win || win.isDestroyed()) win = create();
		else if (!win.isVisible()) win.showInactive();
	} else if (win && !win.isDestroyed() && win.isVisible()) {
		win.hide();
	}
}

function setEnabled(visible: boolean): void {
	store?.update((s) => ({ ...s, floatingButton: { ...s.floatingButton, visible } }));
	refresh();
	onMoved?.();
}

/** Shows the button if the settings say so. Call once the app is ready. */
export const restoreFloatingButton = refresh;

/** The button's window while it is open, so main can tell it from a window the user works in. */
export function getFloatingButtonWindow(): BrowserWindow | null {
	return win && !win.isDestroyed() ? win : null;
}
/** Tray toggle and settings: turns the button on and remembers it. */
export const showFloatingButton = () => setEnabled(true);
/** Tray toggle, settings and the button's own menu: turns it off and remembers it. */
export const hideFloatingButton = () => setEnabled(false);
export const isFloatingButtonEnabled = isEnabled;

/** Hidden for as long as a recording runs. */
export function setFloatingButtonRecording(recording: boolean): void {
	if (recording) suppressed.add("recording");
	else suppressed.delete("recording");
	refresh();
}

/** Runs `fn` (a screen grab) with the button off screen. */
export async function hideFloatingButtonWhile<T>(fn: () => Promise<T>): Promise<T> {
	const wasVisible = !!win && !win.isDestroyed() && win.isVisible();
	const reason = `capture-${Math.random()}`;
	suppressed.add(reason);
	refresh();
	if (wasVisible) await new Promise((r) => setTimeout(r, HIDE_SETTLE_MS));
	try {
		return await fn();
	} finally {
		suppressed.delete(reason);
		refresh();
	}
}

// The drag follows the OS cursor, polled here, rather than the renderer's pointer events: a
// renderer's screenX lags behind a window that is moving under it, and once a fast drag leaves
// the 48px window the renderer stops hearing about it, so the button stalled mid-drag.
function followCursor(): void {
	if (!win || win.isDestroyed() || !drag) return;
	const p = screen.getCursorScreenPoint();
	if (!drag.moved && Math.hypot(p.x - drag.startX, p.y - drag.startY) > CLICK_SLOP) {
		drag.moved = true;
	}
	if (!drag.moved) return;
	// setBounds with the size, not setPosition, which grows the window under fractional scaling.
	win.setBounds({
		x: Math.round(p.x - drag.offsetX),
		y: Math.round(p.y - drag.offsetY),
		width: SIZE,
		height: SIZE,
	});
	onMoved?.();
}

function onDrag(phase: unknown, fromHud = false): void {
	if (!win || win.isDestroyed()) return;
	if (phase === "menu") {
		if (buildMenu) Menu.buildFromTemplate(buildMenu()).popup({ window: win });
		return;
	}
	if (phase === "start") {
		clearInterval(drag?.timer);
		const [x, y] = win.getPosition();
		const p = screen.getCursorScreenPoint();
		drag = {
			offsetX: p.x - x,
			offsetY: p.y - y,
			startX: p.x,
			startY: p.y,
			moved: false,
			fromHud,
			timer: setInterval(followCursor, DRAG_POLL_MS),
		};
		return;
	}
	if (phase !== "end" || !drag) return;
	followCursor();
	clearInterval(drag.timer);
	const { moved } = drag;
	const clicked = !moved && !drag.fromHud;
	drag = null;
	if (!moved) {
		if (clicked) onClick?.();
		return;
	}
	const [x, y] = win.getPosition();
	const display = screen.getDisplayNearestPoint({ x: x + SIZE / 2, y: y + SIZE / 2 });
	const snapped = snapToEdge({ x, y }, { width: SIZE, height: SIZE }, display.workArea);
	win.setBounds({ ...snapped, width: SIZE, height: SIZE });
	onMoved?.();
	store?.update((s) => ({
		...s,
		floatingButton: {
			...s.floatingButton,
			positions: {
				...s.floatingButton.positions,
				[String(display.id)]: {
					x: snapped.x - display.workArea.x,
					y: snapped.y - display.workArea.y,
				},
			},
		},
	}));
}

export function registerFloatingButtonIpc(): void {
	ipcMain.on(CAPTURE_CHANNELS.floatingDrag, (_event, phase: unknown) => onDrag(phase));
}

/** Where the HUD docks: the button's bounds while the button is turned on, even hidden for a
 *  recording, so the HUD stays put; null when it is off and the HUD is free. */
export function floatingButtonDockRect(): Electron.Rectangle | null {
	return isEnabled() && win && !win.isDestroyed() ? win.getBounds() : null;
}

/** Called whenever the button moves or appears, so the HUD docked under it can follow. */
export function onFloatingButtonMoved(listener: () => void): void {
	onMoved = listener;
}

/** The HUD's drag handle moves the pair: it drags the button, and the HUD follows. */
export const beginFloatingButtonDragFromHud = () => onDrag("start", true);
export const endFloatingButtonDragFromHud = () => onDrag("end");
