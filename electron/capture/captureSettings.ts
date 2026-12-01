// Settings of the screenshot side of the app: where captures go, what happens after one, the
// floating button, global shortcuts and the tray behaviour. Kept apart from app-settings.ts
// (recording preferences) so a corrupt file here can never cost the user their recording setup:
// every field falls back to its default on its own.
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { renameSyncWithFallback } from "../atomic-rename";
import { CAPTURE_ACTIONS, type CaptureAction, IMAGE_FORMATS } from "./captureConstants";

export {
	CAPTURE_ACTIONS,
	type CaptureAction,
	IMAGE_FORMATS,
	type ImageFormat,
} from "./captureConstants";

/** Electron accelerators; "" means no shortcut. Ctrl+F10 is the plan's capture key (decision 6). */
export const DEFAULT_SHORTCUTS: Record<CaptureAction, string> = {
	captureRegion: "Control+F10",
	captureFullscreen: "Control+Shift+F10",
	capturePreviousRegion: "",
	captureScrolling: "",
	recordVideo: "",
	recordArea: "",
	openGallery: "",
	openApp: "CommandOrControl+Shift+O",
};

export const DEFAULT_FILE_NAME_PATTERN = "iprint_{yyyy}-{MM}-{dd}_{HH}-{mm}-{ss}";

const regionSchema = z.object({
	displayId: z.number(),
	x: z.number(),
	y: z.number(),
	width: z.number().positive(),
	height: z.number().positive(),
});
export type CaptureRegion = z.infer<typeof regionSchema>;

const pointSchema = z.object({ x: z.number(), y: z.number() });

const settingsSchema = z.object({
	/** Workspace folders the gallery can switch between. Empty: only the default one. */
	workspaces: z.array(z.string()).catch([]).default([]),
	/** null: the default workspace, Pictures/iprint. */
	activeWorkspace: z.string().nullable().catch(null).default(null),
	imageFormat: z.enum(IMAGE_FORMATS).catch("png").default("png"),
	jpegQuality: z.number().int().min(1).max(100).catch(90).default(90),
	fileNamePattern: z
		.string()
		.min(1)
		.catch(DEFAULT_FILE_NAME_PATTERN)
		.default(DEFAULT_FILE_NAME_PATTERN),
	includeCursor: z.boolean().catch(false).default(false),
	/** Full-screen capture: every display stitched side by side, or only the one under the cursor. */
	fullscreenAllDisplays: z.boolean().catch(false).default(false),
	afterCapture: z
		.object({
			save: z.boolean().catch(true).default(true),
			copyToClipboard: z.boolean().catch(true).default(true),
			/** Clipboard only: nothing is written to the workspace. Wins over `save`. */
			clipboardOnly: z.boolean().catch(false).default(false),
			open: z.enum(["editor", "gallery", "none"]).catch("editor").default("editor"),
			resize: z
				.object({
					enabled: z.boolean().catch(false).default(false),
					maxWidth: z.number().int().positive().catch(1920).default(1920),
					maxHeight: z.number().int().positive().catch(1080).default(1080),
				})
				.catch({ enabled: false, maxWidth: 1920, maxHeight: 1080 })
				.prefault({}),
			border: z
				.object({
					enabled: z.boolean().catch(false).default(false),
					width: z.number().int().min(1).max(50).catch(2).default(2),
					color: z.string().catch("#000000").default("#000000"),
				})
				.catch({ enabled: false, width: 2, color: "#000000" })
				.prefault({}),
			watermark: z
				.object({
					enabled: z.boolean().catch(false).default(false),
					text: z.string().catch("").default(""),
				})
				.catch({ enabled: false, text: "" })
				.prefault({}),
		})
		.catch({
			save: true,
			copyToClipboard: true,
			clipboardOnly: false,
			open: "editor",
			resize: { enabled: false, maxWidth: 1920, maxHeight: 1080 },
			border: { enabled: false, width: 2, color: "#000000" },
			watermark: { enabled: false, text: "" },
		})
		.prefault({}),
	lastRegion: regionSchema.nullable().catch(null).default(null),
	floatingButton: z
		.object({
			visible: z.boolean().catch(true).default(true),
			/** Last position per display, keyed by display id. */
			positions: z.record(z.string(), pointSchema).catch({}).default({}),
		})
		.catch({ visible: true, positions: {} })
		.prefault({}),
	shortcuts: z
		.record(z.string(), z.string())
		.catch({})
		.default({})
		.transform((stored) => {
			const merged = { ...DEFAULT_SHORTCUTS };
			for (const action of CAPTURE_ACTIONS) {
				if (typeof stored[action] === "string") merged[action] = stored[action];
			}
			return merged;
		}),
	/** Closing the last window leaves the app in the tray (decision 6.8). On by default everywhere. */
	keepInTrayOnClose: z.boolean().catch(true).default(true),
	/** The one-time "still running in the tray" notification was shown. */
	trayNoticeShown: z.boolean().catch(false).default(false),
	galleryCleanup: z
		.object({
			enabled: z.boolean().catch(false).default(false),
			maxAgeDays: z.number().int().min(1).catch(30).default(30),
		})
		.catch({ enabled: false, maxAgeDays: 30 })
		.prefault({}),
	/** Floating webcam preview while recording (plan 3.4). */
	showWebcamPreview: z.boolean().catch(true).default(true),
});

export type CaptureSettings = z.infer<typeof settingsSchema>;

export function parseCaptureSettings(raw: unknown): CaptureSettings {
	const parsed = settingsSchema.safeParse(raw && typeof raw === "object" ? raw : {});
	return parsed.success ? parsed.data : settingsSchema.parse({});
}

export const DEFAULT_CAPTURE_SETTINGS: CaptureSettings = parseCaptureSettings({});

export class CaptureSettingsStore {
	private cache: CaptureSettings | null = null;
	private readonly file: string;

	constructor(userDataDir: string) {
		this.file = path.join(userDataDir, "capture-settings.json");
	}

	get(): CaptureSettings {
		if (!this.cache) {
			let raw: unknown = {};
			try {
				raw = JSON.parse(readFileSync(this.file, "utf8"));
			} catch {
				// Missing or unreadable: defaults. The next write replaces it.
			}
			this.cache = parseCaptureSettings(raw);
		}
		return this.cache;
	}

	update(change: (current: CaptureSettings) => CaptureSettings): CaptureSettings {
		const next = parseCaptureSettings(change(this.get()));
		const temporary = `${this.file}.${process.pid}.tmp`;
		try {
			writeFileSync(temporary, JSON.stringify(next, null, "\t"));
			renameSyncWithFallback(temporary, this.file);
		} finally {
			rmSync(temporary, { force: true });
		}
		this.cache = next;
		return next;
	}
}
