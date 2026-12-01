import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	loadRenderer: vi.fn(async () => undefined),
	showMessageBoxSync: vi.fn(),
	listeners: new Map<string, (event: { preventDefault(): void }) => void>(),
}));
vi.mock("electron", () => ({
	BrowserWindow: class {
		webContents = {
			on: (name: string, listener: (event: { preventDefault(): void }) => void) =>
				mocks.listeners.set(name, listener),
		};
		once = vi.fn();
	},
	dialog: { showMessageBoxSync: mocks.showMessageBoxSync },
}));
vi.mock("../rendererWindow", () => ({
	rendererWebPreferences: () => ({}),
	loadRenderer: mocks.loadRenderer,
}));
vi.mock("../i18n", () => ({ mainT: (_ns: string, key: string) => key }));

const { createImageEditorWindow } = await import("./window");

beforeEach(() => {
	vi.clearAllMocks();
	mocks.listeners.clear();
});

describe("createImageEditorWindow", () => {
	it("routes the renderer to the image editor with the file", () => {
		const win = createImageEditorWindow("C:/shots/a.png");
		expect(mocks.loadRenderer).toHaveBeenCalledWith(win, {
			windowType: "image-editor",
			file: "C:/shots/a.png",
		});
	});

	it("closes over unsaved edits only when the user chooses to discard them", () => {
		createImageEditorWindow("C:/shots/a.png");
		const onPrevent = mocks.listeners.get("will-prevent-unload");
		const event = { preventDefault: vi.fn() };

		mocks.showMessageBoxSync.mockReturnValueOnce(1);
		onPrevent?.(event);
		expect(event.preventDefault).not.toHaveBeenCalled();

		mocks.showMessageBoxSync.mockReturnValueOnce(0);
		onPrevent?.(event);
		expect(event.preventDefault).toHaveBeenCalled();
	});
});
