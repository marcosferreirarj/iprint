// IPC of the gallery window. Thin: the work is in ops.ts (IO) and library.ts (decisions).
import { type FSWatcher, watch } from "node:fs";
import path from "node:path";
import {
	BrowserWindow,
	dialog,
	type IpcMainInvokeEvent,
	ipcMain,
	type OpenDialogOptions,
	shell,
} from "electron";
import {
	GALLERY_CHANNELS as C,
	type GalleryDocumentOptions,
	type GalleryResize,
	type GalleryResult,
} from "../../src/native/iprint/gallery";
import type { CaptureSettingsStore } from "../capture/captureSettings";
import { ensureWorkspace } from "../capture/workspace";
import { isGalleryName, isVideoName, samePath, workspaceState } from "./library";
import {
	cleanupOldCaptures,
	copyImage,
	dragIcon,
	importFiles,
	listWorkspace,
	makeDocument,
	makeThumbnail,
	moveImages,
	pasteImage,
	renameImage,
	renumberImages,
	resizeImages,
	saveImageAs,
	stitchFiles,
	trashFiles,
} from "./ops";

export interface GalleryDeps {
	settings: CaptureSettingsStore;
	picturesDir: string;
	openImageEditor(file: string): void;
	/** Opens a recording in the video editor; false when it cannot now (see GalleryApi). */
	openVideo(file: string): Promise<boolean>;
	/** The active workspace changed: new recordings follow it. */
	onWorkspaceChanged(): void;
}

const WATCH_DEBOUNCE_MS = 300;

async function result<T>(work: () => Promise<T>): Promise<GalleryResult<T>> {
	try {
		return { ok: true, value: await work() };
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		return { ok: false, error: message, needsFfmpeg: /ffmpeg/i.test(message) };
	}
}

export function registerGalleryIpc(deps: GalleryDeps): void {
	const state = () => workspaceState(deps.settings.get(), deps.picturesDir);
	const quality = () => deps.settings.get().jpegQuality;
	const isWorkspace = (dir: string) => {
		const s = state();
		return samePath(dir, s.active) || s.workspaces.some((w) => samePath(dir, w.path));
	};
	// The renderer only ever names files of a workspace; anything else is refused.
	const known = (files: unknown): string[] => {
		if (!Array.isArray(files) || files.length === 0) throw new Error("No files");
		for (const file of files) {
			if (typeof file !== "string" || !isWorkspace(path.dirname(file))) {
				throw new Error(`Not in a workspace: ${String(file)}`);
			}
		}
		return files;
	};
	// Converting, resizing, copying, stitching and moving are image operations; a recording's
	// companion files would not follow it.
	const knownImages = (files: unknown): string[] => {
		const paths = known(files);
		const video = paths.find((file) => isVideoName(file));
		if (video) throw new Error(`Not an image: ${path.basename(video)}`);
		return paths;
	};
	const workspace = (dir: unknown): string => {
		if (typeof dir !== "string" || !isWorkspace(dir)) throw new Error("Unknown workspace");
		return dir;
	};
	const windowOf = (event: IpcMainInvokeEvent) => BrowserWindow.fromWebContents(event.sender);

	ipcMain.handle(C.list, (_e, dir: string) => listWorkspace(workspace(dir)));
	ipcMain.handle(C.thumbnail, (_e, file: string) => makeThumbnail(known([file])[0]));

	ipcMain.handle(C.workspaces, () => state());
	ipcMain.handle(C.addWorkspace, async (event) => {
		const win = windowOf(event);
		const options: OpenDialogOptions = { properties: ["openDirectory", "createDirectory"] };
		const picked = await (win
			? dialog.showOpenDialog(win, options)
			: dialog.showOpenDialog(options));
		const dir = picked.filePaths[0];
		if (picked.canceled || !dir) return null;
		ensureWorkspace(dir);
		deps.settings.update((s) => ({
			...s,
			workspaces: s.workspaces.some((w) => samePath(w, dir))
				? s.workspaces
				: [...s.workspaces, dir],
			activeWorkspace: dir,
		}));
		deps.onWorkspaceChanged();
		return state();
	});
	ipcMain.handle(C.removeWorkspace, (_e, dir: string) => {
		// Only forgets the folder: its files stay where they are.
		deps.settings.update((s) => ({
			...s,
			workspaces: s.workspaces.filter((w) => !samePath(w, dir)),
			activeWorkspace:
				s.activeWorkspace && samePath(s.activeWorkspace, dir) ? null : s.activeWorkspace,
		}));
		deps.onWorkspaceChanged();
		return state();
	});
	ipcMain.handle(C.switchWorkspace, (_e, dir: string) => {
		const target = state().workspaces.find((w) => samePath(w.path, dir));
		if (!target) throw new Error("Unknown workspace");
		ensureWorkspace(target.path);
		deps.settings.update((s) => ({ ...s, activeWorkspace: target.isDefault ? null : target.path }));
		deps.onWorkspaceChanged();
		return state();
	});

	ipcMain.handle(C.trash, (_e, files: string[]) => result(() => trashFiles(known(files))));
	ipcMain.handle(C.rename, (_e, file: string, name: string) =>
		result(() => renameImage(knownImages([file])[0], String(name), quality())),
	);
	ipcMain.handle(C.move, (_e, files: string[], dir: string) =>
		result(() => moveImages(knownImages(files), workspace(dir))),
	);
	ipcMain.handle(C.saveAs, (event, file: string) =>
		result(() => saveImageAs(knownImages([file])[0], windowOf(event), quality())),
	);
	ipcMain.handle(C.resize, (_e, files: string[], spec: GalleryResize) =>
		result(() => resizeImages(knownImages(files), spec, quality())),
	);
	ipcMain.handle(C.renumber, (_e, files: string[], prefix: string) =>
		result(() => renumberImages(knownImages(files), String(prefix))),
	);
	ipcMain.handle(C.copy, (_e, file: string) => result(() => copyImage(knownImages([file])[0])));
	ipcMain.handle(C.paste, (_e, dir: string) =>
		result(() => pasteImage(workspace(dir), deps.settings.get())),
	);
	ipcMain.handle(C.importFiles, (_e, files: string[], dir: string) =>
		result(() => importFiles(files.map(String), workspace(dir))),
	);
	ipcMain.on(C.startDrag, (event, files: string[]) => {
		try {
			const paths = known(files);
			event.sender.startDrag({ file: paths[0], files: paths, icon: dragIcon(paths[0]) });
		} catch (error) {
			console.warn("[gallery] drag refused:", error);
		}
	});
	ipcMain.handle(C.openInEditor, async (_e, file: string) => {
		const target = known([file])[0];
		if (isVideoName(target)) return deps.openVideo(target);
		deps.openImageEditor(target);
		return true;
	});
	ipcMain.handle(C.openFolder, async (_e, dir: string) => {
		await shell.openPath(workspace(dir));
	});
	ipcMain.handle(
		C.stitch,
		(_e, files: string[], direction: "vertical" | "horizontal", dir: string) =>
			result(() => stitchFiles(knownImages(files), direction, workspace(dir), deps.settings.get())),
	);
	ipcMain.handle(C.makeDocument, (event, files: string[], options: GalleryDocumentOptions) =>
		result(() => makeDocument(knownImages(files), options, windowOf(event))),
	);

	// One folder watcher per gallery window, replaced when it switches workspace.
	const watchers = new Map<number, { watcher: FSWatcher; timer?: NodeJS.Timeout }>();
	const stopWatching = (id: number) => {
		const current = watchers.get(id);
		if (!current) return;
		clearTimeout(current.timer);
		current.watcher.close();
		watchers.delete(id);
	};
	ipcMain.handle(C.unwatch, (event) => stopWatching(event.sender.id));
	ipcMain.handle(C.watch, async (event, dir: string) => {
		const root = workspace(dir);
		const sender = event.sender;
		stopWatching(sender.id);
		ensureWorkspace(root);
		const entry: { watcher: FSWatcher; timer?: NodeJS.Timeout } = {
			watcher: watch(root, (_type, name) => {
				// Thumbnails/ and Originals/ change on every thumbnail made: never a reason to reload.
				if (name && !isGalleryName(name)) return;
				clearTimeout(entry.timer);
				entry.timer = setTimeout(() => {
					if (!sender.isDestroyed()) sender.send(C.changed);
				}, WATCH_DEBOUNCE_MS);
			}),
		};
		entry.watcher.on("error", () => stopWatching(sender.id));
		watchers.set(sender.id, entry);
		sender.once("destroyed", () => stopWatching(sender.id));

		const { galleryCleanup } = deps.settings.get();
		if (galleryCleanup.enabled) {
			await cleanupOldCaptures(root, galleryCleanup.maxAgeDays, Date.now()).catch((error) =>
				console.warn("[gallery] cleanup failed:", error),
			);
		}
	});
}
