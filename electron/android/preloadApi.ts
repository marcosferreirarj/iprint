import { ANDROID_CHANNELS, type AndroidApi } from "../../src/native/iprint/android";
import type { PreloadIpc } from "../../src/native/iprint/preloadIpc";

export function createAndroidApi(ipc: PreloadIpc): AndroidApi {
	return {
		listDevices: () => ipc.invoke(ANDROID_CHANNELS.listDevices),
		capture: (serial) => ipc.invoke(ANDROID_CHANNELS.capture, serial),
		openPlatformToolsPage: () => ipc.invoke(ANDROID_CHANNELS.openPlatformToolsPage),
	};
}
