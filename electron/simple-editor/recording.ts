// Which files make up a finished recording, read from the session manifest the recorder writes
// beside the screen video (`<name>.session.json`, see storeRecordedSessionFiles in
// electron/ipc/handlers.ts).
import path from "node:path";
import { normalizeProjectMedia } from "../../src/lib/recordingSession";
import type { CaptureArea, SimpleEditorRecording } from "../../src/native/iprint/simpleEditor";

export const SESSION_SUFFIX = ".session.json";

export function sessionManifestPathFor(screenVideoPath: string): string {
	const { dir, name } = path.parse(screenVideoPath);
	return path.join(dir, `${name}${SESSION_SUFFIX}`);
}

const positive = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v > 0;
const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** The session's `captureArea`, when it is a usable rectangle inside its display. */
export function normalizeCaptureArea(raw: unknown): CaptureArea | undefined {
	if (!raw || typeof raw !== "object") return undefined;
	const a = raw as Partial<CaptureArea>;
	if (
		!finite(a.x) ||
		!finite(a.y) ||
		!positive(a.width) ||
		!positive(a.height) ||
		!positive(a.displayWidth) ||
		!positive(a.displayHeight)
	) {
		return undefined;
	}
	return {
		x: a.x,
		y: a.y,
		width: a.width,
		height: a.height,
		displayWidth: a.displayWidth,
		displayHeight: a.displayHeight,
	};
}

/**
 * The recording for `inputPath`, which may be the screen video or its session manifest. A video
 * with no manifest (an imported file) is a recording of its own, with no webcam and no area.
 */
export async function readRecording(
	inputPath: string,
	readFile: (file: string) => Promise<string>,
): Promise<SimpleEditorRecording> {
	const manifestPath = inputPath.endsWith(SESSION_SUFFIX)
		? inputPath
		: sessionManifestPathFor(inputPath);
	let raw: unknown = null;
	try {
		raw = JSON.parse(await readFile(manifestPath));
	} catch {
		// No manifest: a plain video file.
	}
	const media = normalizeProjectMedia(raw);
	if (!media) {
		if (inputPath.endsWith(SESSION_SUFFIX)) throw new Error("Unreadable recording session");
		return { screenVideoPath: inputPath };
	}
	const area = normalizeCaptureArea((raw as { captureArea?: unknown }).captureArea);
	return {
		screenVideoPath: media.screenVideoPath,
		...(media.webcamVideoPath ? { webcamVideoPath: media.webcamVideoPath } : {}),
		...(media.webcamOffsetMs !== undefined ? { webcamOffsetMs: media.webcamOffsetMs } : {}),
		...(area ? { area } : {}),
	};
}
