import { describe, expect, it, vi } from "vitest";
import { GALLERY_CHANNELS as C } from "../../src/native/iprint/gallery";
import type { PreloadIpc } from "../../src/native/iprint/preloadIpc";
import { createGalleryApi } from "./preloadApi";

function fakeIpc() {
	return {
		invoke: vi.fn(async () => undefined),
		on: vi.fn(),
		removeListener: vi.fn(),
		send: vi.fn(),
	};
}

describe("createGalleryApi", () => {
	it("invokes the channel with the arguments", async () => {
		const ipc = fakeIpc();
		const api = createGalleryApi(ipc as unknown as PreloadIpc);
		await api.rename("/w/a.png", "b.png");
		expect(ipc.invoke).toHaveBeenCalledWith(C.rename, "/w/a.png", "b.png");
		api.startDrag(["/w/a.png"]);
		expect(ipc.send).toHaveBeenCalledWith(C.startDrag, ["/w/a.png"]);
	});

	it("watch subscribes to changes and the returned function undoes it", () => {
		const ipc = fakeIpc();
		const api = createGalleryApi(ipc as unknown as PreloadIpc);
		const onChange = vi.fn();
		const stop = api.watch("/w", onChange);
		expect(ipc.invoke).toHaveBeenCalledWith(C.watch, "/w");
		const listener = ipc.on.mock.calls[0][1] as () => void;
		listener();
		expect(onChange).toHaveBeenCalledOnce();
		stop();
		expect(ipc.removeListener).toHaveBeenCalledWith(C.changed, listener);
		expect(ipc.invoke).toHaveBeenCalledWith(C.unwatch);
	});
});
