import { CODES_CHANNELS, type CodesApi } from "../../src/native/iprint/codes";
import type { PreloadIpc } from "../../src/native/iprint/preloadIpc";

export function createCodesApi(ipc: PreloadIpc): CodesApi {
	return {
		readPng: (png) => ipc.invoke(CODES_CHANNELS.readPng, png),
		readFile: (path) => ipc.invoke(CODES_CHANNELS.readFile, path),
		getResult: () => ipc.invoke(CODES_CHANNELS.getResult),
		openUrl: (url) => ipc.invoke(CODES_CHANNELS.openUrl, url),
		copyText: (text) => ipc.invoke(CODES_CHANNELS.copyText, text),
	};
}
