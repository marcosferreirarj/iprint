// Pure ffmpeg command building for the simple editor's MP4 and GIF export. Everything here is
// string in, string out, so the whole filter graph is unit-tested without running ffmpeg.
import path from "node:path";
import type {
	CaptureArea,
	GifOptions,
	SimpleExportFormat,
	SimpleExportRequest,
	TimeRange,
} from "../../src/native/iprint/simpleEditor";
import { countAudioStreams } from "../media/audioPeaks";

/** What `ffmpeg -i <screen video>` says about it. */
export interface ProbeInfo {
	width: number;
	height: number;
	/** Null when the container does not say (a MediaRecorder WebM that was never repaired). */
	durationSec: number | null;
	audioStreams: number;
}

/** Reads the stream listing ffmpeg prints to stderr for `ffmpeg -i <file>`. Null without video. */
export function parseProbe(listing: string): ProbeInfo | null {
	const size = /^\s*Stream #0:\d+\S*: Video:[^\n]*?\b(\d{2,5})x(\d{2,5})\b/m.exec(listing);
	if (!size) return null;
	const duration = /Duration: (\d+):(\d{2}):(\d{2}(?:\.\d+)?)/.exec(listing);
	return {
		width: Number(size[1]),
		height: Number(size[2]),
		durationSec: duration
			? Number(duration[1]) * 3600 + Number(duration[2]) * 60 + Number(duration[3])
			: null,
		audioStreams: countAudioStreams(listing),
	};
}

export interface ExportPlan {
	screenPath: string;
	/** Only when the webcam was recorded AND the user kept it. */
	webcamPath?: string;
	webcamOffsetMs?: number;
	area?: CaptureArea;
	format: SimpleExportFormat;
	segments: TimeRange[];
	gif?: GifOptions;
	probe: ProbeInfo;
	outputPath: string;
}

export const DEFAULT_GIF: GifOptions = { fps: 15, width: 800 };

/** A cut closer than this to the edge of the recording is no cut. */
const EDGE_EPSILON_SEC = 0.05;
/** Webcam overlay: fixed bottom-right, a quarter of the frame wide (plan 3.3). */
const WEBCAM_WIDTH_RATIO = 0.25;
const WEBCAM_MARGIN_RATIO = 0.02;

/** Largest even number not above `n`, at least 2: H.264 in yuv420p needs even dimensions. */
function even(n: number): number {
	return Math.max(2, Math.floor(n / 2) * 2);
}

export function totalDuration(segments: TimeRange[]): number {
	return segments.reduce((sum, s) => sum + (s.end - s.start), 0);
}

/** The area rectangle in the video's own pixels, scaled from DIP by the display's size rather
 *  than by a scale factor, so a recording the helper downscaled still crops the right place. */
export function cropRect(
	area: CaptureArea,
	videoWidth: number,
	videoHeight: number,
): { x: number; y: number; width: number; height: number } {
	const sx = videoWidth / area.displayWidth;
	const sy = videoHeight / area.displayHeight;
	const x = Math.min(Math.max(0, Math.floor(area.x * sx)), videoWidth - 2);
	const y = Math.min(Math.max(0, Math.floor(area.y * sy)), videoHeight - 2);
	return {
		x,
		y,
		width: even(Math.min(area.width * sx, videoWidth - x)),
		height: even(Math.min(area.height * sy, videoHeight - y)),
	};
}

function isUncut(segments: TimeRange[], durationSec: number | null): boolean {
	return (
		segments.length === 1 &&
		durationSec !== null &&
		segments[0].start <= EDGE_EPSILON_SEC &&
		segments[0].end >= durationSec - EDGE_EPSILON_SEC
	);
}

/** MP4 that needs no re-encode: an uncut MP4 recording with nothing drawn over it and at most one
 *  audio track. Everything else goes through the filter graph. */
export function canStreamCopy(plan: ExportPlan): boolean {
	return (
		plan.format === "mp4" &&
		!plan.area &&
		!plan.webcamPath &&
		plan.probe.audioStreams <= 1 &&
		[".mp4", ".m4v", ".mov"].includes(path.extname(plan.screenPath).toLowerCase()) &&
		isUncut(plan.segments, plan.probe.durationSec)
	);
}

/** Roughly 4 bits per pixel per second, never under 2 Mb/s: plenty for screen content. */
function videoBitrate(width: number, height: number): string {
	return `${Math.round(Math.max(2_000_000, width * height * 4) / 1000)}k`;
}

const seconds = (value: number) => value.toFixed(3);

/** The `-filter_complex` graph: crop, webcam overlay, audio mix, then cut and join the segments,
 *  then the format's tail (yuv420p for MP4, palette for GIF). Composing before cutting keeps the
 *  webcam on the screen's clock without trimming it separately. */
export function buildFilterGraph(plan: ExportPlan): { graph: string; hasAudio: boolean } {
	const chains: string[] = [];
	let video = "[0:v]";
	let width = plan.probe.width;

	if (plan.area) {
		const crop = cropRect(plan.area, plan.probe.width, plan.probe.height);
		chains.push(`[0:v]crop=${crop.width}:${crop.height}:${crop.x}:${crop.y}[base]`);
		video = "[base]";
		width = crop.width;
	}

	if (plan.webcamPath) {
		const margin = even(width * WEBCAM_MARGIN_RATIO);
		chains.push(`[1:v]scale=${even(width * WEBCAM_WIDTH_RATIO)}:-2[cam]`);
		chains.push(
			`${video}[cam]overlay=x=main_w-overlay_w-${margin}:y=main_h-overlay_h-${margin}:eof_action=pass[comp]`,
		);
		video = "[comp]";
	}

	const hasAudio = plan.format === "mp4" && plan.probe.audioStreams > 0;
	if (hasAudio) {
		// Each track on the media clock first (late audio padded, not pulled to zero), then summed
		// like electron/media/audioPeaks.ts does, so mic and system audio both survive.
		const streams = plan.probe.audioStreams;
		if (streams === 1) {
			chains.push("[0:a:0]aresample=first_pts=0[aud]");
		} else {
			const labels = Array.from({ length: streams }, (_, i) => `[a${i}]`);
			for (let i = 0; i < streams; i++) chains.push(`[0:a:${i}]aresample=first_pts=0${labels[i]}`);
			chains.push(`${labels.join("")}amix=inputs=${streams}:normalize=0[aud]`);
		}
	}

	const n = plan.segments.length;
	const trim = (s: TimeRange) =>
		`trim=start=${seconds(s.start)}:end=${seconds(s.end)},setpts=PTS-STARTPTS`;
	const atrim = (s: TimeRange) =>
		`atrim=start=${seconds(s.start)}:end=${seconds(s.end)},asetpts=PTS-STARTPTS`;
	const videoOut = "[joined]";

	if (n === 1) {
		chains.push(`${video}${trim(plan.segments[0])}${videoOut}`);
		if (hasAudio) chains.push(`[aud]${atrim(plan.segments[0])}[outa]`);
	} else {
		const vs = plan.segments.map((_, i) => `[vs${i}]`);
		chains.push(`${video}split=${n}${vs.join("")}`);
		plan.segments.forEach((s, i) => {
			chains.push(`${vs[i]}${trim(s)}[v${i}]`);
		});
		if (hasAudio) {
			const as = plan.segments.map((_, i) => `[as${i}]`);
			chains.push(`[aud]asplit=${n}${as.join("")}`);
			plan.segments.forEach((s, i) => {
				chains.push(`${as[i]}${atrim(s)}[a${i}]`);
			});
		}
		const inputs = plan.segments.map((_, i) => `[v${i}]${hasAudio ? `[a${i}]` : ""}`).join("");
		chains.push(
			`${inputs}concat=n=${n}:v=1:a=${hasAudio ? 1 : 0}${videoOut}${hasAudio ? "[outa]" : ""}`,
		);
	}

	if (plan.format === "mp4") {
		// A window recording can be any size; H.264 in yuv420p wants it even.
		chains.push("[joined]crop=trunc(iw/2)*2:trunc(ih/2)*2,format=yuv420p[outv]");
	} else {
		const gif = plan.gif ?? DEFAULT_GIF;
		chains.push(
			`[joined]fps=${gif.fps},scale=${Math.min(gif.width, width)}:-1:flags=lanczos,split[g0][g1];` +
				"[g0]palettegen=stats_mode=diff[pal];[g1][pal]paletteuse=dither=bayer:bayer_scale=5[outv]",
		);
	}
	return { graph: chains.join(";"), hasAudio };
}

/** Full ffmpeg argv (without the executable). `-progress pipe:1` reports on stdout. */
export function buildExportArgs(plan: ExportPlan): string[] {
	const head = ["-hide_banner", "-loglevel", "error", "-nostats", "-progress", "pipe:1", "-y"];
	if (canStreamCopy(plan)) {
		return [
			...head,
			...["-i", plan.screenPath, "-map", "0:v:0", "-map", "0:a?", "-c", "copy"],
			...["-movflags", "+faststart", plan.outputPath],
		];
	}

	const inputs = ["-i", plan.screenPath];
	if (plan.webcamPath) {
		if (plan.webcamOffsetMs) inputs.push("-itsoffset", seconds(plan.webcamOffsetMs / 1000));
		inputs.push("-i", plan.webcamPath);
	}
	const { graph, hasAudio } = buildFilterGraph(plan);
	const maps = ["-map", "[outv]", ...(hasAudio ? ["-map", "[outa]"] : [])];

	if (plan.format === "gif") {
		return [...head, ...inputs, "-filter_complex", graph, ...maps, "-loop", "0", plan.outputPath];
	}
	const size = plan.area
		? cropRect(plan.area, plan.probe.width, plan.probe.height)
		: { width: plan.probe.width, height: plan.probe.height };
	return [
		...head,
		...inputs,
		"-filter_complex",
		graph,
		...maps,
		// libopenh264: the vendored ffmpeg is the LGPL build, so libx264 is not in it.
		...["-c:v", "libopenh264", "-b:v", videoBitrate(size.width, size.height)],
		...(hasAudio ? ["-c:a", "aac", "-b:a", "160k"] : []),
		...["-movflags", "+faststart", plan.outputPath],
	];
}

/** Seconds of output written, from the newest `out_time_us=` line of a `-progress` chunk. */
export function parseProgressSeconds(chunk: string): number | null {
	const all = [...chunk.matchAll(/^out_time_us=(\d+)$/gm)];
	const last = all.at(-1);
	return last ? Number(last[1]) / 1_000_000 : null;
}

const MAX_SEGMENTS = 500;

/** The renderer's request, checked at the IPC boundary. Throws with a reason. */
export function validateExportRequest(raw: unknown): SimpleExportRequest {
	if (!raw || typeof raw !== "object") throw new Error("Invalid export request");
	const req = raw as Partial<SimpleExportRequest>;
	if (req.format !== "mp4" && req.format !== "gif") throw new Error("Unknown export format");
	if (!Array.isArray(req.segments) || req.segments.length === 0) {
		throw new Error("Nothing to export: every part of the recording was cut");
	}
	if (req.segments.length > MAX_SEGMENTS) throw new Error("Too many segments");
	let previousEnd = 0;
	const segments = req.segments.map((s: unknown) => {
		const { start, end } = (s ?? {}) as Partial<TimeRange>;
		if (
			typeof start !== "number" ||
			typeof end !== "number" ||
			!Number.isFinite(start) ||
			!Number.isFinite(end) ||
			start < previousEnd ||
			end <= start
		) {
			throw new Error("Segments must be ordered, non-overlapping ranges");
		}
		previousEnd = end;
		return { start, end };
	});
	let gif: GifOptions | undefined;
	if (req.format === "gif") {
		const fps = req.gif?.fps ?? DEFAULT_GIF.fps;
		const width = req.gif?.width ?? DEFAULT_GIF.width;
		if (!Number.isInteger(fps) || fps < 1 || fps > 50) throw new Error("GIF fps must be 1-50");
		if (!Number.isInteger(width) || width < 16 || width > 7680) {
			throw new Error("GIF width must be 16-7680");
		}
		gif = { fps, width };
	}
	return { format: req.format, segments, includeWebcam: req.includeWebcam === true, gif };
}
