import { beforeEach, describe, expect, it, vi } from "vitest";
import { IMAGE_EDITOR_CHANNELS as C } from "../../src/native/iprint/imageEditor";

const electron = vi.hoisted(() => ({
	handle: vi.fn(),
	showSaveDialog: vi.fn(),
	writeImage: vi.fn(),
	close: vi.fn(),
}));
vi.mock("electron", () => ({
	ipcMain: { handle: electron.handle },
	dialog: { showSaveDialog: electron.showSaveDialog },
	clipboard: { writeImage: electron.writeImage },
	nativeImage: { createFromBuffer: (buffer: Buffer) => ({ buffer }) },
	BrowserWindow: { fromWebContents: () => ({ close: electron.close }) },
}));
const files = vi.hoisted(() => ({
	loadForEditor: vi.fn(),
	readImage: vi.fn(),
	saveEdited: vi.fn(async () => undefined),
	IMAGE_EXTENSIONS: ["png"],
}));
vi.mock("./files", () => files);
vi.mock("../capture/imageEncode", () => ({
	formatFromExtension: (name: string) => (name.endsWith(".png") ? "png" : null),
}));

const { registerImageEditorIpc } = await import("./ipc");

const openWindow = vi.fn();
const handlers = new Map<string, (event: unknown, ...args: unknown[]) => unknown>();
const event = { sender: {} };

beforeEach(() => {
	vi.clearAllMocks();
	handlers.clear();
	electron.handle.mockImplementation((channel: string, handler) => handlers.set(channel, handler));
	registerImageEditorIpc({
		settings: { get: () => ({ jpegQuality: 55 }) } as never,
		openWindow,
	});
});

describe("registerImageEditorIpc", () => {
	it("registers every channel", () => {
		expect([...handlers.keys()].sort()).toEqual(Object.values(C).sort());
	});

	it("saves with the configured quality and refuses a non-path", async () => {
		await handlers.get(C.save)?.(event, "C:/a.png", new Uint8Array([1]), { doc: 1 });
		expect(files.saveEdited).toHaveBeenCalledWith("C:/a.png", new Uint8Array([1]), { doc: 1 }, 55);

		expect(() => handlers.get(C.save)?.(event, 42, new Uint8Array([1]), {})).toThrow(/path/);
	});

	it("save as adds the current extension to a typed name without one, and returns null on cancel", async () => {
		electron.showSaveDialog.mockResolvedValueOnce({ canceled: false, filePath: "C:/out/copy" });
		await expect(
			handlers.get(C.saveAs)?.(event, "C:/in/a.png", new Uint8Array([1]), {}),
		).resolves.toBe("C:/out/copy.png");
		expect(files.saveEdited).toHaveBeenCalledWith("C:/out/copy.png", new Uint8Array([1]), {}, 55);

		electron.showSaveDialog.mockResolvedValueOnce({ canceled: true, filePath: "" });
		await expect(
			handlers.get(C.saveAs)?.(event, "C:/in/a.png", new Uint8Array([1]), {}),
		).resolves.toBeNull();
	});

	it("copies the image to the clipboard, opens other windows and closes its own", () => {
		handlers.get(C.copyImage)?.(event, new Uint8Array([7]).buffer);
		expect(electron.writeImage).toHaveBeenCalledWith({ buffer: Buffer.from([7]) });

		handlers.get(C.openWindow)?.(event, "C:/b.png");
		expect(openWindow).toHaveBeenCalledWith("C:/b.png");

		handlers.get(C.close)?.(event);
		expect(electron.close).toHaveBeenCalled();
	});
});
