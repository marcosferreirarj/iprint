import path from "node:path";
import { describe, expect, it } from "vitest";
import { readRecording, sessionManifestPathFor } from "./recording";

const dir = path.join("rec");
const screen = path.join(dir, "recording-1.mp4");
const manifest = path.join(dir, "recording-1.session.json");

function files(map: Record<string, unknown>) {
	return async (file: string) => {
		if (!(file in map)) throw new Error("ENOENT");
		return JSON.stringify(map[file]);
	};
}

describe("readRecording", () => {
	it("finds the session manifest beside the screen video", async () => {
		expect(sessionManifestPathFor(screen)).toBe(manifest);
		const read = files({
			[manifest]: {
				screenVideoPath: screen,
				webcamVideoPath: path.join(dir, "recording-1-webcam.webm"),
				webcamOffsetMs: -120,
				createdAt: 1,
				captureArea: {
					x: 10,
					y: 20,
					width: 300,
					height: 200,
					displayWidth: 1920,
					displayHeight: 1080,
				},
			},
		});
		expect(await readRecording(screen, read)).toEqual({
			screenVideoPath: screen,
			webcamVideoPath: path.join(dir, "recording-1-webcam.webm"),
			webcamOffsetMs: -120,
			area: { x: 10, y: 20, width: 300, height: 200, displayWidth: 1920, displayHeight: 1080 },
		});
	});

	it("accepts the manifest path itself", async () => {
		const read = files({ [manifest]: { screenVideoPath: screen } });
		expect(await readRecording(manifest, read)).toEqual({ screenVideoPath: screen });
	});

	it("treats a video with no manifest as a recording on its own", async () => {
		expect(await readRecording(path.join(dir, "imported.mp4"), files({}))).toEqual({
			screenVideoPath: path.join(dir, "imported.mp4"),
		});
	});

	it("drops a capture area that is not a usable rectangle", async () => {
		const read = files({
			[manifest]: { screenVideoPath: screen, captureArea: { x: 0, y: 0, width: 0, height: 10 } },
		});
		expect(await readRecording(screen, read)).toEqual({ screenVideoPath: screen });
	});
});
