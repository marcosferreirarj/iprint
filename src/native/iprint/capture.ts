// Renderer-facing API of the screenshot capture core (region overlay, floating button, scrolling
// capture, capture settings). Pure types and channel names: imported by main, preload and renderer.
import type { CaptureAction, CaptureSettings } from "../../../electron/capture/captureSettings";

export type { CaptureAction, CaptureSettings };

export type OverlayMode = "region" | "color" | "window" | "scroll" | "recordArea";

export interface Rect {
	x: number;
	y: number;
	width: number;
	height: number;
}

/** A top-level window, in screen DIPs, as the overlay highlights it. */
export interface WindowRect extends Rect {
	title: string;
}

/** What one display's overlay needs to draw itself. Rects are display-relative DIPs. */
export interface OverlayInit {
	displayId: number;
	mode: OverlayMode;
	/** The display size in DIPs (the overlay window covers exactly this). */
	width: number;
	height: number;
	scaleFactor: number;
	/** The frozen frame of this display, raw BGRA pixels (`nativeImage.toBitmap()`): encoding a
	 *  PNG per display blocked main for up to ~0.9 s each, and the overlay showed black meanwhile. */
	frame: Uint8Array;
	frameWidth: number;
	frameHeight: number;
	includeCursor: boolean;
	/** Windows under the cursor, top first, already made relative to this display. */
	windows: WindowRect[];
}

export type OverlayResult =
	| { kind: "region"; displayId: number; rect: Rect; includeCursor: boolean }
	| { kind: "color"; hex: string };

export type ScrollPhase = "manual" | "auto" | "stitching";

export interface ScrollState {
	phase: ScrollPhase;
	frames: number;
	/** Automatic scrolling can be offered on this system (Windows helper, X11 with xdotool). */
	autoAvailable: boolean;
}

export type ShortcutStatus = "free" | "ours" | "taken" | "invalid";

export type FloatingDragPhase = "start" | "end" | "menu";

export const CAPTURE_CHANNELS = {
	overlayInit: "capture:overlay-init",
	overlayDone: "capture:overlay-done",
	overlayCancel: "capture:overlay-cancel",
	overlayReady: "capture:overlay-ready",
	runAction: "capture:run-action",
	getSettings: "capture:get-settings",
	updateSettings: "capture:update-settings",
	checkShortcut: "capture:check-shortcut",
	scrollState: "capture:scroll-state",
	scrollGetState: "capture:scroll-get-state",
	scrollCommand: "capture:scroll-command",
	floatingDrag: "capture:floating-drag",
	clipboardWriteImage: "clipboard:write-image",
	clipboardReadImage: "clipboard:read-image",
} as const;

/** Actions another window (HUD, gallery) can start. */
export const CAPTURE_RUNNABLE_ACTIONS = [
	"captureRegion",
	"captureFullscreen",
	"capturePreviousRegion",
	"captureWindow",
	"pickColor",
	"captureScrolling",
	"recordArea",
] as const;
export type CaptureRunnableAction = (typeof CAPTURE_RUNNABLE_ACTIONS)[number];

export type ScrollCommand = "finish" | "cancel" | "addFrame" | "auto";

export interface CaptureApi {
	runAction(action: CaptureRunnableAction): Promise<void>;
	getSettings(): Promise<CaptureSettings>;
	/** Replaces the given top-level keys; nested objects are replaced whole. */
	updateSettings(patch: Partial<CaptureSettings>): Promise<CaptureSettings>;
	/** Whether an accelerator can be registered as a global shortcut. */
	checkShortcut(accelerator: string): Promise<ShortcutStatus>;
	/** Overlay windows: their display's frozen frame and context. */
	getOverlayInit(displayId: number): Promise<OverlayInit>;
	overlayDone(result: OverlayResult): void;
	overlayCancel(): void;
	/** The frozen frame is painted: main shows the overlay only then, so it never flashes black. */
	overlayReady(): void;
	/** Scrolling-capture control window. */
	getScrollState(): Promise<ScrollState | null>;
	onScrollState(listener: (state: ScrollState) => void): () => void;
	scrollCommand(command: ScrollCommand): void;
	/** Floating button: press, release and right-click. Main follows the OS cursor in between. */
	floatingDrag(phase: FloatingDragPhase): void;
	writeImageToClipboard(png: Uint8Array): Promise<void>;
	readImageFromClipboard(): Promise<Uint8Array | null>;
}

declare module "./api" {
	interface IprintApi {
		capture: CaptureApi;
	}
}
