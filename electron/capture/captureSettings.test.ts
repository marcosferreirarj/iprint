import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	CaptureSettingsStore,
	DEFAULT_CAPTURE_SETTINGS,
	DEFAULT_SHORTCUTS,
	parseCaptureSettings,
} from "./captureSettings";

const dirs: string[] = [];
afterEach(() => {
	for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});
const tempDir = () => {
	const dir = mkdtempSync(path.join(os.tmpdir(), "iprint-capture-settings-"));
	dirs.push(dir);
	return dir;
};

describe("parseCaptureSettings", () => {
	it("fills every default from nothing", () => {
		const settings = parseCaptureSettings(undefined);
		expect(settings.imageFormat).toBe("png");
		expect(settings.afterCapture.open).toBe("editor");
		expect(settings.afterCapture.resize.enabled).toBe(false);
		expect(settings.floatingButton.visible).toBe(true);
		expect(settings.keepInTrayOnClose).toBe(true);
		expect(settings.shortcuts).toEqual(DEFAULT_SHORTCUTS);
	});

	it("keeps the valid fields of a partly corrupt file", () => {
		const settings = parseCaptureSettings({
			imageFormat: "jpg",
			jpegQuality: 500,
			afterCapture: { open: "nowhere", copyToClipboard: false },
			lastRegion: { displayId: 1, x: 0, y: 0, width: -5, height: 10 },
		});
		expect(settings.imageFormat).toBe("jpg");
		expect(settings.jpegQuality).toBe(90);
		expect(settings.afterCapture.open).toBe("editor");
		expect(settings.afterCapture.copyToClipboard).toBe(false);
		expect(settings.lastRegion).toBeNull();
	});

	it("merges stored shortcuts over the defaults and ignores unknown actions", () => {
		const settings = parseCaptureSettings({ shortcuts: { captureRegion: "F10", bogus: "F1" } });
		expect(settings.shortcuts.captureRegion).toBe("F10");
		expect(settings.shortcuts.openApp).toBe(DEFAULT_SHORTCUTS.openApp);
		expect(settings.shortcuts).not.toHaveProperty("bogus");
	});
});

describe("CaptureSettingsStore", () => {
	it("reads defaults when the file is missing, and persists an update", () => {
		const dir = tempDir();
		const store = new CaptureSettingsStore(dir);
		expect(store.get()).toEqual(DEFAULT_CAPTURE_SETTINGS);
		store.update((s) => ({ ...s, imageFormat: "webp" }));
		const onDisk = JSON.parse(readFileSync(path.join(dir, "capture-settings.json"), "utf8"));
		expect(onDisk.imageFormat).toBe("webp");
		expect(new CaptureSettingsStore(dir).get().imageFormat).toBe("webp");
	});

	it("survives a file that is not JSON", () => {
		const dir = tempDir();
		writeFileSync(path.join(dir, "capture-settings.json"), "{ not json");
		expect(new CaptureSettingsStore(dir).get()).toEqual(DEFAULT_CAPTURE_SETTINGS);
	});
});
