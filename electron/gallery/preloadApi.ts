// `window.iprintAPI.gallery`, built in the preload from ipcRenderer alone.
import { GALLERY_CHANNELS as C, type GalleryApi } from "../../src/native/iprint/gallery";
import type { PreloadIpc } from "../../src/native/iprint/preloadIpc";

export function createGalleryApi(ipc: PreloadIpc): GalleryApi {
	return {
		list: (workspace) => ipc.invoke(C.list, workspace),
		thumbnail: (file) => ipc.invoke(C.thumbnail, file),
		workspaces: () => ipc.invoke(C.workspaces),
		addWorkspace: () => ipc.invoke(C.addWorkspace),
		removeWorkspace: (workspace) => ipc.invoke(C.removeWorkspace, workspace),
		switchWorkspace: (workspace) => ipc.invoke(C.switchWorkspace, workspace),
		trash: (files) => ipc.invoke(C.trash, files),
		rename: (file, newName) => ipc.invoke(C.rename, file, newName),
		move: (files, workspace) => ipc.invoke(C.move, files, workspace),
		saveAs: (file) => ipc.invoke(C.saveAs, file),
		resize: (files, resize) => ipc.invoke(C.resize, files, resize),
		renumber: (files, prefix) => ipc.invoke(C.renumber, files, prefix),
		copy: (file) => ipc.invoke(C.copy, file),
		paste: (workspace) => ipc.invoke(C.paste, workspace),
		importFiles: (files, workspace) => ipc.invoke(C.importFiles, files, workspace),
		startDrag: (files) => ipc.send(C.startDrag, files),
		openInEditor: (file) => ipc.invoke(C.openInEditor, file),
		openFolder: (workspace) => ipc.invoke(C.openFolder, workspace),
		stitch: (files, direction, workspace) => ipc.invoke(C.stitch, files, direction, workspace),
		makeDocument: (files, options) => ipc.invoke(C.makeDocument, files, options),
		watch: (workspace, onChange) => {
			const listener = () => onChange();
			ipc.on(C.changed, listener);
			void ipc.invoke(C.watch, workspace);
			return () => {
				ipc.removeListener(C.changed, listener);
				void ipc.invoke(C.unwatch);
			};
		},
	};
}
