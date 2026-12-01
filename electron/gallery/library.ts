// Pure decisions of the gallery: which files it shows, how thumbnails are cached, which captures
// the automatic cleanup takes, how renumbering and batch resize name and size things. The IO
// around them is in ops.ts.
import path from "node:path";
import type { GalleryResize, GalleryWorkspaces } from "../../src/native/iprint/gallery";
import { formatFromExtension } from "../capture/imageEncode";
import { defaultWorkspaceDir } from "../capture/workspace";

/** Images we can show: the formats we write, plus `.jpeg`/`.tif` spellings. */
export function isImageName(name: string): boolean {
	return formatFromExtension(name) !== null;
}

const VIDEO_EXTENSIONS = new Set([".mp4", ".webm", ".mov", ".mkv"]);

/** Videos the gallery shows. A take's webcam track is part of its screen video, not an entry. */
export function isVideoName(name: string): boolean {
	const ext = path.extname(name).toLowerCase();
	return VIDEO_EXTENSIONS.has(ext) && !path.basename(name, ext).endsWith("-webcam");
}

/** Every file the gallery lists. */
export function isGalleryName(name: string): boolean {
	return isImageName(name) || isVideoName(name);
}

/** The files a recording writes beside its screen video; they go wherever the video goes. */
export function videoCompanions(video: string): string[] {
	const { dir, name } = path.parse(video);
	return [
		`${video}.cursor.json`,
		path.join(dir, `${name}.session.json`),
		path.join(dir, `${name}-webcam.mp4`),
		path.join(dir, `${name}-webcam.webm`),
	];
}

/** Thumbnail cache name: the image's name, its mtime and its size, so an edit makes a new one
 *  and the list can tell an image's dimensions without decoding it. */
export function thumbnailFileName(
	imageName: string,
	mtimeMs: number,
	width: number,
	height: number,
): string {
	return `${imageName}.${Math.floor(mtimeMs)}.${width}x${height}.png`;
}

export interface ThumbnailKey {
	imageName: string;
	mtimeMs: number;
	width: number;
	height: number;
}

export function parseThumbnailFileName(fileName: string): ThumbnailKey | null {
	const match = /^(.+)\.(\d+)\.(\d+)x(\d+)\.png$/.exec(fileName);
	if (!match) return null;
	return {
		imageName: match[1],
		mtimeMs: Number(match[2]),
		width: Number(match[3]),
		height: Number(match[4]),
	};
}

/** The key the list matches a thumbnail by. */
export function thumbnailKey(imageName: string, mtimeMs: number): string {
	return `${imageName}\u0000${Math.floor(mtimeMs)}`;
}

/** Captures the automatic cleanup takes: older than `maxAgeDays` by modification time. */
export function selectExpired(
	files: readonly { path: string; mtimeMs: number }[],
	maxAgeDays: number,
	now: number,
): string[] {
	const cutoff = now - maxAgeDays * 24 * 60 * 60 * 1000;
	return files.filter((f) => f.mtimeMs < cutoff).map((f) => f.path);
}

/** `<prefix> 1.png`, `<prefix> 2.jpg`... each file keeps its extension. */
export function renumberNames(files: readonly string[], prefix: string): string[] {
	const clean = prefix.replace(/[<>:"/\\|?*]/g, "_").trim() || "capture";
	return files.map((file, i) => `${clean} ${i + 1}${path.extname(file)}`);
}

/** The size an image becomes; never smaller than 1x1, and "fit" never enlarges. */
export function resizedSize(
	size: { width: number; height: number },
	resize: GalleryResize,
): { width: number; height: number } {
	const scale =
		resize.mode === "percent"
			? resize.percent / 100
			: Math.min(1, resize.maxWidth / size.width, resize.maxHeight / size.height);
	return {
		width: Math.max(1, Math.round(size.width * scale)),
		height: Math.max(1, Math.round(size.height * scale)),
	};
}

/** The workspace list the gallery shows: the default first, then the added ones. */
export function workspaceState(
	settings: { workspaces: string[]; activeWorkspace: string | null },
	picturesDir: string,
): GalleryWorkspaces {
	const fallback = defaultWorkspaceDir(picturesDir);
	const extra = settings.workspaces.filter(
		(w, i, all) => !samePath(w, fallback) && all.findIndex((o) => samePath(o, w)) === i,
	);
	const active = settings.activeWorkspace ?? fallback;
	return {
		active,
		workspaces: [
			{ path: fallback, isDefault: true },
			...extra.map((w) => ({ path: w, isDefault: false })),
		],
	};
}

/** Windows paths are case-insensitive, Linux ones are not. */
export function samePath(a: string, b: string, platform: NodeJS.Platform = process.platform) {
	const norm = (p: string) =>
		platform === "win32" ? path.resolve(p).toLowerCase() : path.resolve(p);
	return norm(a) === norm(b);
}

/** A file name typed by the user: no folders, no characters Windows refuses, an image type. */
export function validNewName(name: string): boolean {
	const trimmed = name.trim();
	return (
		trimmed.length > 0 &&
		trimmed === path.basename(trimmed) &&
		!/[<>:"/\\|?*]/.test(trimmed) &&
		path.basename(trimmed, path.extname(trimmed)).length > 0 &&
		isImageName(trimmed)
	);
}
