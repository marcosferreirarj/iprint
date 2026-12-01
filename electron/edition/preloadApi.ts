import type { EditionApi } from "../../src/native/iprint/edition";
import { EDITION_CHANNELS } from "../../src/native/iprint/edition";
import type { PreloadIpc } from "../../src/native/iprint/preloadIpc";

export function createEditionApi(ipc: PreloadIpc): EditionApi {
	return {
		isFull: () => ipc.invoke(EDITION_CHANNELS.isFull),
	};
}
