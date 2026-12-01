import { describe, expect, it, vi } from "vitest";

vi.mock("electron", () => ({ BrowserWindow: class {}, clipboard: {}, nativeImage: {} }));
vi.mock("../media/audioPeaks", () => ({ resolveFfmpeg: () => null }));
vi.mock("./i18n", () => ({ captureT: (key: string) => key }));

const { DEFAULT_CAPTURE_SETTINGS } = await import("./captureSettings");
const { planPostCapture } = await import("./postCapture");

type Settings = typeof DEFAULT_CAPTURE_SETTINGS;
const withAfter = (after: Partial<Settings["afterCapture"]>): Settings => ({
	...DEFAULT_CAPTURE_SETTINGS,
	afterCapture: { ...DEFAULT_CAPTURE_SETTINGS.afterCapture, ...after },
});
const kinds = (settings: Settings) => planPostCapture(settings).map((s) => s.kind);

describe("planPostCapture", () => {
	it("by default saves, copies and opens the editor", () => {
		expect(planPostCapture(DEFAULT_CAPTURE_SETTINGS)).toEqual([
			{ kind: "save" },
			{ kind: "clipboard" },
			{ kind: "open", target: "editor" },
		]);
	});

	it("runs the image steps first, in order", () => {
		const settings = withAfter({
			resize: { enabled: true, maxWidth: 800, maxHeight: 600 },
			border: { enabled: true, width: 3, color: "#ff0000" },
			watermark: { enabled: true, text: "  draft " },
			open: "gallery",
		});
		expect(planPostCapture(settings)).toEqual([
			{ kind: "resize", maxWidth: 800, maxHeight: 600 },
			{ kind: "border", width: 3, color: "#ff0000" },
			{ kind: "watermark", text: "draft" },
			{ kind: "save" },
			{ kind: "clipboard" },
			{ kind: "open", target: "gallery" },
		]);
	});

	it("skips an empty watermark", () => {
		expect(kinds(withAfter({ watermark: { enabled: true, text: "  " } }))).not.toContain(
			"watermark",
		);
	});

	it("clipboard only: no file, so nothing to open", () => {
		expect(kinds(withAfter({ clipboardOnly: true, save: true, copyToClipboard: false }))).toEqual([
			"clipboard",
		]);
	});

	it("never throws a capture away: neither saved nor copied means saved", () => {
		expect(kinds(withAfter({ save: false, copyToClipboard: false, open: "none" }))).toEqual([
			"save",
		]);
	});

	it("copy without save opens nothing", () => {
		expect(kinds(withAfter({ save: false, copyToClipboard: true }))).toEqual(["clipboard"]);
	});
});
