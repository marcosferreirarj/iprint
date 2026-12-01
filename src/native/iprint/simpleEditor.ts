// The simple video editor (docs/screenpresso-parity.md, section 3.3): a <video> preview, trim and
// cut, save as MP4 or GIF with the ffmpeg CLI. No compositor, so it works in the simple edition.

/** A span of the recording, in seconds on the screen video's clock. */
export interface TimeRange {
	start: number;
	end: number;
}

/**
 * The area of an area recording (plan 7.2: the whole display is recorded and this rectangle is
 * cropped when saving). DIP, relative to the recorded display's top-left corner, plus that
 * display's DIP size, so the crop scales to whatever pixel size the video actually has.
 */
export interface CaptureArea {
	x: number;
	y: number;
	width: number;
	height: number;
	displayWidth: number;
	displayHeight: number;
}

/** What the window edits: the screen video plus what was recorded beside it. */
export interface SimpleEditorRecording {
	screenVideoPath: string;
	webcamVideoPath?: string;
	/** Same meaning as `ProjectMedia.webcamOffsetMs` (src/lib/recordingSession.ts). */
	webcamOffsetMs?: number;
	area?: CaptureArea;
}

export type SimpleExportFormat = "mp4" | "gif";

export interface GifOptions {
	fps: number;
	/** Output width in pixels; never upscaled past the source. */
	width: number;
}

export interface SimpleExportRequest {
	format: SimpleExportFormat;
	/** The parts to keep, in order. Everything else is cut. */
	segments: TimeRange[];
	/** Overlay the webcam bottom-right, when one was recorded. */
	includeWebcam: boolean;
	gif?: GifOptions;
}

export type SimpleExportResult =
	| { status: "saved"; path: string }
	| { status: "cancelled" }
	| { status: "error"; message: string };

export interface SimpleExportProgress {
	/** 0..1 of the output written so far. */
	fraction: number;
}

export interface SimpleEditorApi {
	/** The recording this window was opened on, or null when it was opened without one. */
	load(): Promise<SimpleEditorRecording | null>;
	/** Asks for a video file and makes it this window's recording; null when the user cancels. */
	openFile(): Promise<SimpleEditorRecording | null>;
	/** Asks where to save, then renders. Resolves when done, cancelled or failed. */
	export(request: SimpleExportRequest): Promise<SimpleExportResult>;
	cancelExport(): Promise<void>;
	onExportProgress(listener: (progress: SimpleExportProgress) => void): () => void;
	showInFolder(filePath: string): Promise<void>;
}

export const SIMPLE_EDITOR_CHANNELS = {
	load: "simple-editor:load",
	openFile: "simple-editor:open-file",
	export: "simple-editor:export",
	cancelExport: "simple-editor:cancel-export",
	exportProgress: "simple-editor:export-progress",
	showInFolder: "simple-editor:show-in-folder",
} as const;

declare module "./api" {
	interface IprintApi {
		simpleEditor: SimpleEditorApi;
	}
}
