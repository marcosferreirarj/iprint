import type { IpcRendererEvent } from "electron";
import type { PreloadIpc } from "../../src/native/iprint/preloadIpc";
import {
	SIMPLE_EDITOR_CHANNELS,
	type SimpleEditorApi,
	type SimpleExportProgress,
} from "../../src/native/iprint/simpleEditor";

export function createSimpleEditorApi(ipc: PreloadIpc): SimpleEditorApi {
	return {
		load: () => ipc.invoke(SIMPLE_EDITOR_CHANNELS.load),
		openFile: () => ipc.invoke(SIMPLE_EDITOR_CHANNELS.openFile),
		export: (request) => ipc.invoke(SIMPLE_EDITOR_CHANNELS.export, request),
		cancelExport: () => ipc.invoke(SIMPLE_EDITOR_CHANNELS.cancelExport),
		showInFolder: (filePath) => ipc.invoke(SIMPLE_EDITOR_CHANNELS.showInFolder, filePath),
		onExportProgress: (listener) => {
			const handler = (_event: IpcRendererEvent, progress: SimpleExportProgress) =>
				listener(progress);
			ipc.on(SIMPLE_EDITOR_CHANNELS.exportProgress, handler);
			return () => {
				ipc.removeListener(SIMPLE_EDITOR_CHANNELS.exportProgress, handler);
			};
		},
	};
}
