// Types and IPC channel names of the gallery window (plan 7.6), shared by the main process
// (electron/gallery/) and the renderer (src/components/gallery/). Pure types and constants only.

export const GALLERY_CHANNELS = {
	list: "gallery:list",
	thumbnail: "gallery:thumbnail",
	workspaces: "gallery:workspaces",
	addWorkspace: "gallery:add-workspace",
	removeWorkspace: "gallery:remove-workspace",
	switchWorkspace: "gallery:switch-workspace",
	trash: "gallery:trash",
	rename: "gallery:rename",
	move: "gallery:move",
	saveAs: "gallery:save-as",
	resize: "gallery:resize",
	renumber: "gallery:renumber",
	copy: "gallery:copy",
	paste: "gallery:paste",
	importFiles: "gallery:import",
	startDrag: "gallery:start-drag",
	openInEditor: "gallery:open-in-editor",
	openFolder: "gallery:open-folder",
	watch: "gallery:watch",
	unwatch: "gallery:unwatch",
	changed: "gallery:changed",
	stitch: "gallery:stitch",
	makeDocument: "gallery:make-document",
} as const;

export interface GalleryEntry {
	path: string;
	name: string;
	/** A video is a recording: it opens in the video editor and only some actions apply. */
	kind: "image" | "video";
	size: number;
	mtimeMs: number;
	/** Known once a thumbnail was made (it is read from the thumbnail's cache name). */
	width?: number;
	height?: number;
	/** The cached thumbnail, or null when none was made yet: ask `thumbnail(path)`. */
	thumbnailUrl: string | null;
	/** file:// URL of the file itself, cache-busted by mtime. */
	fileUrl: string;
}

export interface GalleryThumbnail {
	url: string;
	width: number;
	height: number;
}

export interface GalleryWorkspace {
	path: string;
	isDefault: boolean;
}

export interface GalleryWorkspaces {
	active: string;
	workspaces: GalleryWorkspace[];
}

/** Batch resize: a percentage, or fit inside a box (never enlarges). */
export type GalleryResize =
	| { mode: "percent"; percent: number }
	| { mode: "fit"; maxWidth: number; maxHeight: number };

export interface GalleryDocumentOptions {
	kind: "pdf" | "html" | "gif";
	title: string;
	/** pdf/html: one image per page, or images flowing one after another. */
	layout: "page" | "flow";
	pageSize: "A4" | "Letter";
	marginMm: number;
	/** gif: how long each image stays. */
	frameMs: number;
}

/** What a failed operation reports; `needsFfmpeg` lets the UI say why. */
export interface GalleryResult<T = void> {
	ok: boolean;
	value?: T;
	error?: string;
	needsFfmpeg?: boolean;
}

export interface GalleryApi {
	list(workspace: string): Promise<GalleryEntry[]>;
	/** Makes (or reuses) the cached thumbnail; null when the image cannot be read. */
	thumbnail(file: string): Promise<GalleryThumbnail | null>;
	workspaces(): Promise<GalleryWorkspaces>;
	/** Opens a folder picker; null when cancelled. */
	addWorkspace(): Promise<GalleryWorkspaces | null>;
	removeWorkspace(workspace: string): Promise<GalleryWorkspaces>;
	switchWorkspace(workspace: string): Promise<GalleryWorkspaces>;
	/** Moves to the OS trash, with their editable documents. Never deletes. */
	trash(files: string[]): Promise<GalleryResult>;
	/** A new name with an extension; a different extension converts the image. */
	rename(file: string, newName: string): Promise<GalleryResult<string>>;
	move(files: string[], workspace: string): Promise<GalleryResult>;
	/** Opens a save dialog; the chosen extension decides the format. */
	saveAs(file: string): Promise<GalleryResult<string | null>>;
	resize(files: string[], resize: GalleryResize): Promise<GalleryResult>;
	/** Renames `files`, in this order, to `<prefix> 1`, `<prefix> 2`... */
	renumber(files: string[], prefix: string): Promise<GalleryResult>;
	copy(file: string): Promise<GalleryResult>;
	/** Saves the clipboard image as a new capture; value null when it holds no image. */
	paste(workspace: string): Promise<GalleryResult<string | null>>;
	importFiles(files: string[], workspace: string): Promise<GalleryResult<number>>;
	/** Call from a dragstart handler after preventDefault(). */
	startDrag(files: string[]): void;
	/** An image opens in the image editor, a video in the video editor. false when a video cannot
	 *  open now: a recording is running or the open editor has unsaved changes. */
	openInEditor(file: string): Promise<boolean>;
	openFolder(workspace: string): Promise<void>;
	stitch(
		files: string[],
		direction: "vertical" | "horizontal",
		workspace: string,
	): Promise<GalleryResult<string>>;
	/** Opens a save dialog; value null when cancelled. */
	makeDocument(
		files: string[],
		options: GalleryDocumentOptions,
	): Promise<GalleryResult<string | null>>;
	/** Watches the workspace folder; returns the unsubscribe. Also runs the automatic cleanup. */
	watch(workspace: string, onChange: () => void): () => void;
}

declare module "./api" {
	interface IprintApi {
		gallery: GalleryApi;
	}
}
