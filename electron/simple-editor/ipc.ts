import { type ChildProcess, spawn } from "node:child_process";
import { readFile, unlink } from "node:fs/promises";
import path from "node:path";
import { app, BrowserWindow, dialog, ipcMain, shell, type WebContents } from "electron";
import {
	SIMPLE_EDITOR_CHANNELS,
	type SimpleEditorRecording,
	type SimpleExportResult,
} from "../../src/native/iprint/simpleEditor";
import {
	buildExportArgs,
	type ExportPlan,
	type ProbeInfo,
	parseProbe,
	parseProgressSeconds,
	totalDuration,
	validateExportRequest,
} from "./ffmpegArgs";
import { readRecording } from "./recording";
import { recordingPathFor, setRecordingPathFor } from "./window";

export interface SimpleEditorDeps {
	/** The ffmpeg CLI (`resolveFfmpeg` from electron/media/audioPeaks.ts); null when absent. */
	resolveFfmpeg: () => string | null;
}

const PROBE_TIMEOUT_MS = 10_000;
const VIDEO_EXTENSIONS = ["mp4", "webm", "mov", "mkv", "m4v"];

const readText = (file: string) => readFile(file, "utf-8");

function probe(ffmpeg: string, file: string): Promise<ProbeInfo | null> {
	return new Promise((resolve) => {
		let listing = "";
		const child = spawn(ffmpeg, ["-hide_banner", "-i", file], {
			stdio: ["ignore", "ignore", "pipe"],
			timeout: PROBE_TIMEOUT_MS,
			windowsHide: true,
		});
		child.stderr.on("data", (c: Buffer) => {
			listing += c.toString();
		});
		child.once("error", () => resolve(null));
		// `ffmpeg -i` with no output always exits non-zero; the listing is what matters.
		child.once("close", () => resolve(parseProbe(listing)));
	});
}

async function recordingOf(sender: WebContents): Promise<SimpleEditorRecording> {
	const recordingPath = recordingPathFor(sender.id);
	if (!recordingPath) throw new Error("This window has no recording");
	return readRecording(recordingPath, readText);
}

export function registerSimpleEditorIpc(deps: SimpleEditorDeps): void {
	const running = new Map<number, { child: ChildProcess; cancelled: boolean }>();
	const saved = new Map<number, string>();

	ipcMain.handle(SIMPLE_EDITOR_CHANNELS.load, async (event) =>
		recordingPathFor(event.sender.id) ? recordingOf(event.sender) : null,
	);

	ipcMain.handle(SIMPLE_EDITOR_CHANNELS.openFile, async (event) => {
		const win = BrowserWindow.fromWebContents(event.sender);
		const options = {
			properties: ["openFile" as const],
			filters: [{ name: "Video", extensions: VIDEO_EXTENSIONS }],
		};
		const picked = win
			? await dialog.showOpenDialog(win, options)
			: await dialog.showOpenDialog(options);
		if (picked.canceled || !picked.filePaths[0]) return null;
		setRecordingPathFor(event.sender.id, picked.filePaths[0]);
		return recordingOf(event.sender);
	});

	ipcMain.handle(
		SIMPLE_EDITOR_CHANNELS.export,
		async (event, raw: unknown): Promise<SimpleExportResult> => {
			const sender = event.sender;
			if (running.has(sender.id))
				return { status: "error", message: "An export is already running" };
			try {
				const request = validateExportRequest(raw);
				const recording = await recordingOf(sender);
				const ffmpeg = deps.resolveFfmpeg();
				if (!ffmpeg)
					return { status: "error", message: "ffmpeg is missing from this installation" };
				const info = await probe(ffmpeg, recording.screenVideoPath);
				if (!info) return { status: "error", message: "Could not read the recording" };

				const win = BrowserWindow.fromWebContents(sender);
				const ext = request.format;
				const options = {
					defaultPath: path.join(
						app.getPath("videos"),
						`${path.parse(recording.screenVideoPath).name}.${ext}`,
					),
					filters: [{ name: ext.toUpperCase(), extensions: [ext] }],
				};
				const target = win
					? await dialog.showSaveDialog(win, options)
					: await dialog.showSaveDialog(options);
				if (target.canceled || !target.filePath) return { status: "cancelled" };

				const plan: ExportPlan = {
					screenPath: recording.screenVideoPath,
					...(request.includeWebcam && recording.webcamVideoPath
						? { webcamPath: recording.webcamVideoPath, webcamOffsetMs: recording.webcamOffsetMs }
						: {}),
					...(recording.area ? { area: recording.area } : {}),
					format: request.format,
					segments: request.segments,
					...(request.gif ? { gif: request.gif } : {}),
					probe: info,
					outputPath: target.filePath,
				};
				const result = await run(ffmpeg, plan, sender, running);
				if (result.status === "saved") saved.set(sender.id, result.path);
				return result;
			} catch (error) {
				return { status: "error", message: error instanceof Error ? error.message : String(error) };
			}
		},
	);

	ipcMain.handle(SIMPLE_EDITOR_CHANNELS.cancelExport, (event) => {
		const job = running.get(event.sender.id);
		if (!job) return;
		job.cancelled = true;
		job.child.kill();
	});

	ipcMain.handle(SIMPLE_EDITOR_CHANNELS.showInFolder, (event, filePath: unknown) => {
		// Only a file this window saved: the renderer does not get to reveal arbitrary paths.
		if (typeof filePath === "string" && saved.get(event.sender.id) === filePath) {
			shell.showItemInFolder(filePath);
		}
	});
}

function run(
	ffmpeg: string,
	plan: ExportPlan,
	sender: WebContents,
	running: Map<number, { child: ChildProcess; cancelled: boolean }>,
): Promise<SimpleExportResult> {
	const total = totalDuration(plan.segments);
	const child = spawn(ffmpeg, buildExportArgs(plan), {
		stdio: ["ignore", "pipe", "pipe"],
		windowsHide: true,
	});
	const job = { child, cancelled: false };
	running.set(sender.id, job);
	// A closed window cancels its export rather than leaving ffmpeg running headless.
	const onDestroyed = () => {
		job.cancelled = true;
		child.kill();
	};
	sender.once("destroyed", onDestroyed);

	return new Promise((resolve) => {
		let stderr = "";
		child.stdout?.on("data", (chunk: Buffer) => {
			const done = parseProgressSeconds(chunk.toString());
			if (done !== null && total > 0 && !sender.isDestroyed()) {
				sender.send(SIMPLE_EDITOR_CHANNELS.exportProgress, {
					fraction: Math.min(1, done / total),
				});
			}
		});
		child.stderr?.on("data", (chunk: Buffer) => {
			stderr = (stderr + chunk.toString()).slice(-2048);
		});
		const finish = async (result: SimpleExportResult) => {
			running.delete(sender.id);
			if (!sender.isDestroyed()) sender.removeListener("destroyed", onDestroyed);
			// A partial file is worse than none: it plays, and stops short.
			if (result.status !== "saved") await unlink(plan.outputPath).catch(() => undefined);
			resolve(result);
		};
		child.once("error", (error) => void finish({ status: "error", message: error.message }));
		child.once("close", (code) => {
			if (job.cancelled) void finish({ status: "cancelled" });
			else if (code === 0) void finish({ status: "saved", path: plan.outputPath });
			else void finish({ status: "error", message: stderr.trim() || `ffmpeg exited ${code}` });
		});
	});
}
