// What happens to a capture once it exists (plan 7.3, Screenpresso §7.5): optional resize, border
// and watermark, then save to the workspace, copy, and open the editor or the gallery. The plan is
// a pure function of the settings; the executor below runs it.
//
// Border is plain pixel work in main (bitmap.ts). The watermark needs text rendering, which main
// does not have, so it is drawn by a canvas in a hidden window created only when it is enabled.
import { writeFile } from "node:fs/promises";
import { BrowserWindow, clipboard, type NativeImage, nativeImage } from "electron";
import { addBorder } from "./bitmap";
import type { CaptureSettings } from "./captureSettings";
import { fitInside } from "./geometry";
import { captureT } from "./i18n";
import { encodeImage, FORMAT_EXTENSIONS } from "./imageEncode";
import { fromBitmap, toBitmap } from "./screens";
import { defaultWorkspaceDir, ensureWorkspace, formatFileName, uniquePath } from "./workspace";

export type PostCaptureStep =
	| { kind: "resize"; maxWidth: number; maxHeight: number }
	| { kind: "border"; width: number; color: string }
	| { kind: "watermark"; text: string }
	| { kind: "save" }
	| { kind: "clipboard" }
	| { kind: "open"; target: "editor" | "gallery" };

export function planPostCapture(settings: CaptureSettings): PostCaptureStep[] {
	const after = settings.afterCapture;
	const steps: PostCaptureStep[] = [];
	if (after.resize.enabled) {
		steps.push({
			kind: "resize",
			maxWidth: after.resize.maxWidth,
			maxHeight: after.resize.maxHeight,
		});
	}
	if (after.border.enabled) {
		steps.push({ kind: "border", width: after.border.width, color: after.border.color });
	}
	if (after.watermark.enabled && after.watermark.text.trim()) {
		steps.push({ kind: "watermark", text: after.watermark.text.trim() });
	}
	const clipboardStep = after.copyToClipboard || after.clipboardOnly;
	// Neither saved nor copied would throw the capture away: save it instead.
	const save = !after.clipboardOnly && (after.save || !clipboardStep);
	if (save) steps.push({ kind: "save" });
	if (clipboardStep) steps.push({ kind: "clipboard" });
	// The editor opens a file, so it needs one; the gallery shows the workspace.
	if (save && after.open !== "none") steps.push({ kind: "open", target: after.open });
	return steps;
}

export interface PostCaptureDeps {
	settings: CaptureSettings;
	picturesDir: string;
	openImageEditor(file: string): void;
	openGallery(): void;
	notify(title: string, body: string): void;
}

/** Runs the plan on `image`. Returns the saved file, if any. */
export async function runPostCapture(
	image: NativeImage,
	deps: PostCaptureDeps,
	now = new Date(),
): Promise<string | null> {
	const { settings } = deps;
	let current = image;
	let saved: string | null = null;
	for (const step of planPostCapture(settings)) {
		switch (step.kind) {
			case "resize": {
				const size = current.getSize();
				const fitted = fitInside(size, { width: step.maxWidth, height: step.maxHeight });
				if (fitted.width !== size.width || fitted.height !== size.height) {
					current = current.resize({ ...fitted, quality: "best" });
				}
				break;
			}
			case "border":
				current = fromBitmap(addBorder(toBitmap(current), step.width, step.color));
				break;
			case "watermark":
				try {
					current = await drawWatermark(current, step.text);
				} catch (error) {
					console.warn("[capture] watermark skipped:", error);
				}
				break;
			case "save":
				saved = await save(current, deps, now);
				break;
			case "clipboard":
				clipboard.writeImage(current);
				break;
			case "open":
				if (step.target === "gallery") deps.openGallery();
				else if (saved) deps.openImageEditor(saved);
				break;
		}
	}
	return saved;
}

async function save(image: NativeImage, deps: PostCaptureDeps, now: Date): Promise<string | null> {
	const { settings } = deps;
	const png = image.toPNG();
	let bytes = png;
	let extension = FORMAT_EXTENSIONS[settings.imageFormat];
	try {
		bytes = await encodeImage(png, settings.imageFormat, settings.jpegQuality);
	} catch (error) {
		extension = FORMAT_EXTENSIONS.png;
		deps.notify(captureT("notify.formatFallbackTitle"), String(error));
	}
	try {
		const workspace = settings.activeWorkspace ?? defaultWorkspaceDir(deps.picturesDir);
		ensureWorkspace(workspace);
		const file = uniquePath(workspace, formatFileName(settings.fileNamePattern, now), extension);
		await writeFile(file, bytes);
		return file;
	} catch (error) {
		deps.notify(captureT("notify.saveFailedTitle"), String(error));
		return null;
	}
}

// Runs inside the hidden window; serialized with toString(), so it must be self-contained.
async function watermarkInCanvas(source: string, text: string): Promise<string> {
	const img = new Image();
	img.src = source;
	await img.decode();
	const canvas = document.createElement("canvas");
	canvas.width = img.naturalWidth;
	canvas.height = img.naturalHeight;
	const g = canvas.getContext("2d");
	if (!g) return source;
	g.drawImage(img, 0, 0);
	const size = Math.max(12, Math.round(Math.min(canvas.width, canvas.height) / 24));
	const pad = Math.round(size / 2);
	g.font = `bold ${size}px sans-serif`;
	g.textAlign = "right";
	g.textBaseline = "bottom";
	g.lineWidth = Math.max(2, size / 8);
	g.strokeStyle = "rgba(0, 0, 0, 0.55)";
	g.fillStyle = "rgba(255, 255, 255, 0.85)";
	g.strokeText(text, canvas.width - pad, canvas.height - pad);
	g.fillText(text, canvas.width - pad, canvas.height - pad);
	return canvas.toDataURL("image/png");
}

async function drawWatermark(image: NativeImage, text: string): Promise<NativeImage> {
	const win = new BrowserWindow({
		show: false,
		webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
	});
	try {
		await win.loadURL("about:blank");
		const result: unknown = await win.webContents.executeJavaScript(
			`(${watermarkInCanvas.toString()})(${JSON.stringify(image.toDataURL())}, ${JSON.stringify(text)})`,
		);
		const marked = typeof result === "string" ? nativeImage.createFromDataURL(result) : null;
		return marked && !marked.isEmpty() ? marked : image;
	} finally {
		win.destroy();
	}
}
