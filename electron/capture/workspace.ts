// The workspace is a plain folder, as in the Screenpresso layout (§6.2): the final images at the
// top, the editable documents in a hidden `Originals/`, and the gallery's cached thumbnails in a
// hidden `Thumbnails/`. Every capture, edit and gallery operation goes through these paths.
import { execFile } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";

export const ORIGINALS_DIR = "Originals";
export const THUMBNAILS_DIR = "Thumbnails";
/** Suffix of the editable image document saved in Originals/ beside each image. */
export const DOCUMENT_EXTENSION = ".iprint.json";

export function defaultWorkspaceDir(picturesDir: string): string {
	return path.join(picturesDir, "iprint");
}

export function originalsDir(workspace: string): string {
	return path.join(workspace, ORIGINALS_DIR);
}

export function thumbnailsDir(workspace: string): string {
	return path.join(workspace, THUMBNAILS_DIR);
}

/** The editable document that belongs to an image of the workspace. */
export function documentPathFor(imagePath: string): string {
	const dir = path.dirname(imagePath);
	const base = path.basename(imagePath, path.extname(imagePath));
	return path.join(originalsDir(dir), `${base}${DOCUMENT_EXTENSION}`);
}

/** Creates the workspace and its two hidden folders. Hidden on Windows by attribute, on Linux
 *  they would need a leading dot, which would break the documented layout, so they stay visible. */
export function ensureWorkspace(workspace: string, platform: NodeJS.Platform = process.platform) {
	for (const dir of [workspace, originalsDir(workspace), thumbnailsDir(workspace)]) {
		if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
	}
	if (platform === "win32") {
		for (const dir of [originalsDir(workspace), thumbnailsDir(workspace)]) {
			execFile("attrib", ["+h", dir], { windowsHide: true }, () => {
				// Best effort: a visible folder is cosmetic, never a failure.
			});
		}
	}
}

const pad = (n: number, width = 2) => String(n).padStart(width, "0");

/** Expands {yyyy} {MM} {dd} {HH} {mm} {ss} in a file-name pattern. Characters Windows refuses in
 *  file names are replaced, so a user pattern can never produce an unwritable path. */
export function formatFileName(pattern: string, date: Date): string {
	const tokens: Record<string, string> = {
		yyyy: String(date.getFullYear()),
		MM: pad(date.getMonth() + 1),
		dd: pad(date.getDate()),
		HH: pad(date.getHours()),
		mm: pad(date.getMinutes()),
		ss: pad(date.getSeconds()),
	};
	const expanded = pattern.replace(
		/\{(yyyy|MM|dd|HH|mm|ss)\}/g,
		(_, token: string) => tokens[token],
	);
	const safe = expanded.replace(/[<>:"/\\|?*]/g, "_").trim();
	return safe || "capture";
}

/** `name.ext`, or `name (2).ext`, `name (3).ext`... the first one that does not exist. */
export function uniquePath(
	dir: string,
	name: string,
	ext: string,
	exists: (candidate: string) => boolean = existsSync,
): string {
	const dotted = ext.startsWith(".") ? ext : `.${ext}`;
	let candidate = path.join(dir, `${name}${dotted}`);
	for (let n = 2; exists(candidate); n++) {
		candidate = path.join(dir, `${name} (${n})${dotted}`);
	}
	return candidate;
}
