// `window.iprintAPI.capture`, built from ipcRenderer by the preload.
import {
	CAPTURE_CHANNELS as C,
	type CaptureApi,
	type ScrollState,
} from "../../src/native/iprint/capture";
import type { PreloadIpc } from "../../src/native/iprint/preloadIpc";

export function createCaptureApi(ipc: PreloadIpc): CaptureApi {
	return {
		runAction: (action) => ipc.invoke(C.runAction, action),
		getSettings: () => ipc.invoke(C.getSettings),
		updateSettings: (patch) => ipc.invoke(C.updateSettings, patch),
		checkShortcut: (accelerator) => ipc.invoke(C.checkShortcut, accelerator),
		getOverlayInit: (displayId) => ipc.invoke(C.overlayInit, displayId),
		overlayDone: (result) => ipc.send(C.overlayDone, result),
		overlayCancel: () => ipc.send(C.overlayCancel),
		overlayReady: () => ipc.send(C.overlayReady),
		getScrollState: () => ipc.invoke(C.scrollGetState),
		onScrollState: (listener) => {
			const handler = (_event: unknown, state: ScrollState) => listener(state);
			ipc.on(C.scrollState, handler);
			return () => {
				ipc.removeListener(C.scrollState, handler);
			};
		},
		scrollCommand: (command) => ipc.send(C.scrollCommand, command),
		floatingDrag: (phase) => ipc.send(C.floatingDrag, phase),
		writeImageToClipboard: (png) => ipc.invoke(C.clipboardWriteImage, png),
		readImageFromClipboard: () => ipc.invoke(C.clipboardReadImage),
	};
}
