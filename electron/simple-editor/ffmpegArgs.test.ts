import { describe, expect, it } from "vitest";
import {
	buildExportArgs,
	buildFilterGraph,
	canStreamCopy,
	cropRect,
	type ExportPlan,
	parseProbe,
	parseProgressSeconds,
	validateExportRequest,
} from "./ffmpegArgs";

const LISTING_MP4 = `Input #0, mov,mp4,m4a,3gp,3g2,mj2, from 'C:\\rec\\take.mp4':
  Duration: 00:01:02.50, start: 0.000000, bitrate: 6000 kb/s
  Stream #0:0[0x1](und): Video: h264 (High) (avc1 / 0x31637661), yuv420p(tv, bt709, progressive), 1920x1080, 5800 kb/s, 60 fps
  Stream #0:1[0x2](und): Audio: aac (LC) (mp4a / 0x6134706D), 48000 Hz, stereo, fltp, 160 kb/s
At least one output file must be specified`;

const LISTING_WEBM_TWO_AUDIO = `Input #0, matroska,webm, from 'take.webm':
  Duration: N/A, start: 0.000000, bitrate: N/A
  Stream #0:0: Video: vp9 (Profile 0), yuv420p(tv, progressive), 2560x1440, SAR 1:1 DAR 16:9, 60 fps
  Stream #0:1: Audio: opus, 48000 Hz, stereo, fltp
  Stream #0:2: Audio: opus, 48000 Hz, mono, fltp`;

function plan(overrides: Partial<ExportPlan> = {}): ExportPlan {
	return {
		screenPath: "C:\\rec\\take.mp4",
		format: "mp4",
		segments: [{ start: 0, end: 62.5 }],
		probe: { width: 1920, height: 1080, durationSec: 62.5, audioStreams: 1 },
		outputPath: "C:\\out\\take.mp4",
		...overrides,
	};
}

describe("parseProbe", () => {
	it("reads size, duration and audio tracks", () => {
		expect(parseProbe(LISTING_MP4)).toEqual({
			width: 1920,
			height: 1080,
			durationSec: 62.5,
			audioStreams: 1,
		});
	});

	it("counts every audio track and tolerates a missing duration", () => {
		expect(parseProbe(LISTING_WEBM_TWO_AUDIO)).toEqual({
			width: 2560,
			height: 1440,
			durationSec: null,
			audioStreams: 2,
		});
	});

	it("is null for a file with no video", () => {
		expect(parseProbe("  Stream #0:0: Audio: aac, 48000 Hz")).toBeNull();
	});
});

describe("canStreamCopy", () => {
	it("copies an uncut MP4 with one audio track", () => {
		expect(canStreamCopy(plan())).toBe(true);
		expect(buildExportArgs(plan())).toContain("copy");
	});

	it("re-encodes as soon as anything changes the picture or the timeline", () => {
		expect(canStreamCopy(plan({ segments: [{ start: 1, end: 62.5 }] }))).toBe(false);
		expect(canStreamCopy(plan({ webcamPath: "cam.webm" }))).toBe(false);
		expect(
			canStreamCopy(
				plan({
					area: { x: 0, y: 0, width: 10, height: 10, displayWidth: 100, displayHeight: 100 },
				}),
			),
		).toBe(false);
		expect(canStreamCopy(plan({ probe: { ...plan().probe, audioStreams: 2 } }))).toBe(false);
		expect(canStreamCopy(plan({ screenPath: "take.webm" }))).toBe(false);
		expect(canStreamCopy(plan({ format: "gif" }))).toBe(false);
	});

	it("re-encodes when the duration is unknown, since it cannot tell the recording is uncut", () => {
		expect(canStreamCopy(plan({ probe: { ...plan().probe, durationSec: null } }))).toBe(false);
	});
});

describe("cropRect", () => {
	it("maps DIP to the video's pixels through the display size", () => {
		// 1280x720 DIP display recorded at 2560x1440 (scale 2).
		const area = { x: 100, y: 50, width: 641, height: 361, displayWidth: 1280, displayHeight: 720 };
		expect(cropRect(area, 2560, 1440)).toEqual({ x: 200, y: 100, width: 1282, height: 722 });
	});

	it("keeps the rectangle inside the frame and even", () => {
		const area = {
			x: 1200,
			y: 700,
			width: 500,
			height: 500,
			displayWidth: 1280,
			displayHeight: 720,
		};
		const r = cropRect(area, 1280, 720);
		expect(r.x + r.width).toBeLessThanOrEqual(1280);
		expect(r.y + r.height).toBeLessThanOrEqual(720);
		expect(r.width % 2).toBe(0);
		expect(r.height % 2).toBe(0);
	});
});

describe("buildFilterGraph", () => {
	it("trims a single kept range without split or concat", () => {
		const { graph, hasAudio } = buildFilterGraph(plan({ segments: [{ start: 2, end: 10 }] }));
		expect(hasAudio).toBe(true);
		expect(graph).toBe(
			[
				"[0:a:0]aresample=first_pts=0[aud]",
				"[0:v]trim=start=2.000:end=10.000,setpts=PTS-STARTPTS[joined]",
				"[aud]atrim=start=2.000:end=10.000,asetpts=PTS-STARTPTS[outa]",
				"[joined]crop=trunc(iw/2)*2:trunc(ih/2)*2,format=yuv420p[outv]",
			].join(";"),
		);
	});

	it("cuts the middle out with split, trim and concat", () => {
		const { graph } = buildFilterGraph(
			plan({
				segments: [
					{ start: 0, end: 5 },
					{ start: 8, end: 12.25 },
				],
			}),
		);
		expect(graph).toContain("[0:v]split=2[vs0][vs1]");
		expect(graph).toContain("[vs1]trim=start=8.000:end=12.250,setpts=PTS-STARTPTS[v1]");
		expect(graph).toContain("[aud]asplit=2[as0][as1]");
		expect(graph).toContain("[v0][a0][v1][a1]concat=n=2:v=1:a=1[joined][outa]");
	});

	it("mixes mic and system audio when they are separate tracks", () => {
		const { graph } = buildFilterGraph(plan({ probe: { ...plan().probe, audioStreams: 2 } }));
		expect(graph).toContain("[0:a:0]aresample=first_pts=0[a0]");
		expect(graph).toContain("[0:a:1]aresample=first_pts=0[a1]");
		expect(graph).toContain("[a0][a1]amix=inputs=2:normalize=0[aud]");
	});

	it("has no audio chain for a silent recording", () => {
		const { graph, hasAudio } = buildFilterGraph(
			plan({
				probe: { ...plan().probe, audioStreams: 0 },
				segments: [
					{ start: 0, end: 1 },
					{ start: 2, end: 3 },
				],
			}),
		);
		expect(hasAudio).toBe(false);
		expect(graph).not.toContain("[0:a");
		expect(graph).toContain("[v0][v1]concat=n=2:v=1:a=0[joined]");
	});

	it("crops an area recording before anything else", () => {
		const { graph } = buildFilterGraph(
			plan({
				area: { x: 0, y: 0, width: 960, height: 540, displayWidth: 1920, displayHeight: 1080 },
			}),
		);
		expect(graph.startsWith("[0:v]crop=960:540:0:0[base]")).toBe(true);
		expect(graph).toContain("[base]trim=");
	});

	it("overlays the webcam bottom-right at a quarter of the (cropped) width", () => {
		const { graph } = buildFilterGraph(plan({ webcamPath: "cam.webm" }));
		expect(graph).toContain("[1:v]scale=480:-2[cam]");
		expect(graph).toContain(
			"[0:v][cam]overlay=x=main_w-overlay_w-38:y=main_h-overlay_h-38:eof_action=pass[comp]",
		);
		expect(graph).toContain("[comp]trim=");
	});

	it("ends a GIF with a palette, never upscaled, and without audio", () => {
		const { graph, hasAudio } = buildFilterGraph(
			plan({ format: "gif", gif: { fps: 12, width: 4000 } }),
		);
		expect(hasAudio).toBe(false);
		expect(graph).toContain(
			"[joined]fps=12,scale=1920:-1:flags=lanczos,split[g0][g1];[g0]palettegen=stats_mode=diff[pal];[g1][pal]paletteuse",
		);
		expect(graph).not.toContain("[0:a");
	});
});

describe("buildExportArgs", () => {
	it("encodes MP4 with libopenh264 and AAC, reporting progress on stdout", () => {
		const args = buildExportArgs(plan({ segments: [{ start: 1, end: 2 }] }));
		expect(args).toEqual(expect.arrayContaining(["-progress", "pipe:1", "-c:v", "libopenh264"]));
		expect(args).toEqual(expect.arrayContaining(["-c:a", "aac", "-map", "[outa]"]));
		expect(args.at(-1)).toBe("C:\\out\\take.mp4");
	});

	it("shifts the webcam input by its recorded offset", () => {
		const args = buildExportArgs(plan({ webcamPath: "cam.webm", webcamOffsetMs: -250 }));
		const i = args.indexOf("-itsoffset");
		expect(args.slice(i, i + 4)).toEqual(["-itsoffset", "-0.250", "-i", "cam.webm"]);
	});

	it("writes a looping GIF with no audio map", () => {
		const args = buildExportArgs(plan({ format: "gif", outputPath: "out.gif" }));
		expect(args).toEqual(expect.arrayContaining(["-loop", "0"]));
		expect(args).not.toContain("[outa]");
		expect(args).not.toContain("libopenh264");
	});
});

describe("parseProgressSeconds", () => {
	it("takes the newest out_time_us of the chunk", () => {
		expect(
			parseProgressSeconds("out_time_us=1000000\nprogress=continue\nout_time_us=2500000\n"),
		).toBe(2.5);
	});

	it("ignores N/A and chunks without a time", () => {
		expect(parseProgressSeconds("out_time_us=N/A\nprogress=continue\n")).toBeNull();
	});
});

describe("validateExportRequest", () => {
	it("accepts a well-formed request and fills GIF defaults", () => {
		expect(
			validateExportRequest({
				format: "gif",
				segments: [{ start: 0, end: 1 }],
				includeWebcam: true,
			}),
		).toEqual({
			format: "gif",
			segments: [{ start: 0, end: 1 }],
			includeWebcam: true,
			gif: { fps: 15, width: 800 },
		});
	});

	it("refuses overlapping, reversed or empty segment lists", () => {
		const bad = [
			[],
			[{ start: 2, end: 1 }],
			[
				{ start: 0, end: 5 },
				{ start: 4, end: 6 },
			],
			[{ start: Number.NaN, end: 1 }],
		];
		for (const segments of bad) {
			expect(() => validateExportRequest({ format: "mp4", segments })).toThrow();
		}
	});

	it("refuses unknown formats and out-of-range GIF options", () => {
		expect(() =>
			validateExportRequest({ format: "avi", segments: [{ start: 0, end: 1 }] }),
		).toThrow();
		expect(() =>
			validateExportRequest({
				format: "gif",
				segments: [{ start: 0, end: 1 }],
				gif: { fps: 500, width: 800 },
			}),
		).toThrow();
	});
});
