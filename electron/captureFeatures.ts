// Wires the capture features (screenshots, gallery, image editor, simple editor, codes, Android)
// into the app: their IPC, the actions behind the tray, global shortcuts and the floating
// button. main.ts calls `registerCaptureFeatures` once, after app ready.
import { app, type MenuItemConstructorOptions } from "electron";
import { registerAndroidIpc } from "./android/ipc";
import { createAndroidCaptureWindow } from "./android/window";
import {
	captureFullscreen,
	capturePreviousRegion,
	captureRegion,
	captureRegionFor,
	captureScrolling,
	captureWindowUnderCursor,
	pickColor,
	postProcessCapture,
	registerCaptureIpc,
	selectRecordingArea,
} from "./capture/captureService";
import type { CaptureAction, CaptureRegion, CaptureSettingsStore } from "./capture/captureSettings";
import {
	beginFloatingButtonDragFromHud,
	endFloatingButtonDragFromHud,
	floatingButtonDockRect,
	hideFloatingButton,
	hideFloatingButtonWhile,
	isFloatingButtonEnabled,
	onFloatingButtonMoved,
	restoreFloatingButton,
	showFloatingButton,
} from "./capture/floatingButton";
import { registerCodesIpc } from "./codes/ipc";
import { showCodesForImage } from "./codes/window";
import { registerEditionIpc } from "./edition/ipc";
import { registerGalleryIpc } from "./gallery/ipc";
import { createGalleryWindow } from "./gallery/window";
import { mainT } from "./i18n";
import { registerImageEditorIpc } from "./image-editor/ipc";
import { createImageEditorWindow } from "./image-editor/window";
import { resolveFfmpeg } from "./media/audioPeaks";
import { registerSimpleEditorIpc } from "./simple-editor/ipc";
import { dockHudTo, redockHud } from "./windows";

export interface CaptureFeatureHost {
	settings: CaptureSettingsStore;
	notify(title: string, body: string): void;
	/** Starts a recording through the HUD; `area` records that part of a display. */
	startRecording(options: { area?: CaptureRegion }): void;
	showMainWindow(): void;
	/** Opens a recording from the gallery in the edition's video editor; false when it cannot now. */
	openVideoInEditor(file: string): Promise<boolean>;
	/** The capture settings changed: shortcuts and the tray menu follow. */
	onSettingsChanged(): void;
}

/** Fire-and-forget: every capture flow reports its own failures as a notification. */
const run = (flow: () => Promise<void>) => () => void flow();

export function captureActionHandlers(host: CaptureFeatureHost): Record<CaptureAction, () => void> {
	return {
		captureRegion: run(captureRegion),
		captureFullscreen: run(captureFullscreen),
		capturePreviousRegion: run(capturePreviousRegion),
		captureScrolling: run(captureScrolling),
		recordVideo: () => host.startRecording({}),
		recordArea: run(selectRecordingArea),
		openGallery: () => createGalleryWindow(),
		openApp: () => host.showMainWindow(),
	};
}

export function registerCaptureFeatures(host: CaptureFeatureHost): void {
	const picturesDir = app.getPath("pictures");
	const openImageEditor = (file: string) => {
		createImageEditorWindow(file);
	};
	const openGallery = () => {
		createGalleryWindow();
	};
	registerCaptureIpc({
		settings: host.settings,
		picturesDir,
		openImageEditor,
		openGallery,
		notify: host.notify,
		startRecording: host.startRecording,
		hideFloatingButtonWhile,
		onSettingsChanged: host.onSettingsChanged,
	});
	registerGalleryIpc({
		settings: host.settings,
		picturesDir,
		openImageEditor,
		openVideo: host.openVideoInEditor,
		onWorkspaceChanged: host.onSettingsChanged,
	});
	registerImageEditorIpc({ settings: host.settings, openWindow: openImageEditor });
	registerSimpleEditorIpc({ resolveFfmpeg: () => resolveFfmpeg() });
	registerEditionIpc();
	registerCodesIpc();
	registerAndroidIpc({
		saveCapture: async (png) => (await postProcessCapture(png)) ?? "",
	});
	dockHudTo({
		rect: floatingButtonDockRect,
		beginDrag: beginFloatingButtonDragFromHud,
		endDrag: endFloatingButtonDragFromHud,
	});
	onFloatingButtonMoved(redockHud);
	restoreFloatingButton();
}

/** The capture section of the tray menu, shown while not recording. */
export function captureTrayItems(host: CaptureFeatureHost): MenuItemConstructorOptions[] {
	const actions = captureActionHandlers(host);
	const label = (key: string, fallback: string) => mainT("tray", key) || fallback;
	return [
		{ label: label("captureRegion", "Capture region"), click: actions.captureRegion },
		{ label: label("captureFullscreen", "Capture full screen"), click: actions.captureFullscreen },
		{
			label: label("capturePreviousRegion", "Capture previous region"),
			click: actions.capturePreviousRegion,
		},
		{ label: label("captureWindow", "Capture window"), click: run(captureWindowUnderCursor) },
		{ label: label("captureScrolling", "Scrolling capture"), click: actions.captureScrolling },
		{ label: label("pickColor", "Pick a colour"), click: run(pickColor) },
		{
			label: label("readCodes", "Read QR code or barcode"),
			click: run(() => captureRegionFor(showCodesForImage)),
		},
		{
			label: label("captureAndroid", "Capture Android screen"),
			click: () => createAndroidCaptureWindow(),
		},
		{ type: "separator" },
		{ label: label("recordVideo", "Record video"), click: actions.recordVideo },
		{ label: label("recordArea", "Record an area"), click: actions.recordArea },
		{ type: "separator" },
		{ label: label("openGallery", "Open gallery"), click: actions.openGallery },
		{
			label: label("showCaptureButton", "Show capture button"),
			type: "checkbox",
			checked: isFloatingButtonEnabled(),
			click: (item) => {
				if (item.checked) showFloatingButton();
				else hideFloatingButton();
				host.onSettingsChanged();
			},
		},
	];
}
