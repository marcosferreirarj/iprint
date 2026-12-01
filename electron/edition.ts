// Simple edition vs full video editor (docs/screenpresso-parity.md, section 3).
//
// The full editor's native payload (compositor addon, speech-to-text, webcam segmentation) ships
// under `<resources>/full/`. The Windows installer deletes that folder when its "Full video editor"
// box is unchecked; on Linux it comes from the separate `iprint-editor-completo` package. Its
// manifest, written at pack time by scripts/before-pack.cjs, is what says it is there.
import path from "node:path";

export const FULL_EDITION_DIR_NAME = "full";
export const FULL_EDITION_MANIFEST = "manifest.json";

/** `<resources>/full`: the base that holds the full editor's copy of `electron/native/bin/<tag>`
 *  and `mediapipe/`, mirroring the layout of `<resources>` itself. */
export function fullEditionDir(resourcesPath: string): string {
	return path.join(resourcesPath, FULL_EDITION_DIR_NAME);
}

export interface EditionProbe {
	isPackaged: boolean;
	resourcesPath: string;
	appVersion: string;
	/** The file's text, or null when it cannot be read. */
	readText: (file: string) => string | null;
}

/**
 * A dev checkout always has everything; a packaged app has the full editor when its manifest is on
 * disk AND was written for this very version. On Linux the full editor is a second package that
 * electron-updater does not update with the base one: a stale `full/` from the previous version
 * would load an addon built against other sources, so it counts as absent until it is updated.
 */
export function isFullEditionInstalled({
	isPackaged,
	resourcesPath,
	appVersion,
	readText,
}: EditionProbe): boolean {
	if (!isPackaged) return true;
	const text = readText(path.join(fullEditionDir(resourcesPath), FULL_EDITION_MANIFEST));
	if (text === null) return false;
	try {
		return (JSON.parse(text) as { version?: unknown }).version === appVersion;
	} catch {
		return false;
	}
}
