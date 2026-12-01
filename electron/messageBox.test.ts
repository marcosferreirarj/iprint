import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("electron", () => ({
	dialog: { showMessageBox: vi.fn(), showSaveDialog: vi.fn(), showOpenDialog: vi.fn() },
}));

import { type BrowserWindow, dialog } from "electron";
import { messageBoxOwner, showOpenDialogOver, showSaveDialogOver } from "./messageBox";

function fakeWindow(destroyed = false) {
	return { isDestroyed: () => destroyed } as unknown as BrowserWindow;
}

describe("messageBoxOwner", () => {
	it("keeps the window as owner, where an unowned dialog opens behind the overlays", () => {
		const hud = fakeWindow();

		expect(messageBoxOwner(hud)).toBe(hud);
	});

	it("never attaches to a missing or destroyed window", () => {
		expect(messageBoxOwner(null)).toBeNull();
		expect(messageBoxOwner(fakeWindow(true))).toBeNull();
	});
});

describe("file dialogs (#743)", () => {
	const realPlatform = process.platform;
	const pinPlatform = (platform: NodeJS.Platform) =>
		Object.defineProperty(process, "platform", { value: platform, configurable: true });

	afterEach(() => {
		pinPlatform(realPlatform);
		vi.clearAllMocks();
	});

	it("attaches open panels to their window on Windows and Linux", async () => {
		const editor = fakeWindow();
		for (const platform of ["win32", "linux"] as const) {
			pinPlatform(platform);
			await showOpenDialogOver(editor, {});
			expect(dialog.showOpenDialog).toHaveBeenLastCalledWith(editor, {});
		}
	});

	it("shows the panel unowned with no window", async () => {
		await showSaveDialogOver(null, {});

		expect(dialog.showSaveDialog).toHaveBeenCalledWith({});
	});
});
