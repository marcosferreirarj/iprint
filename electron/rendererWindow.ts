// Shared plumbing for the windows the capture features open (region overlay, floating button,
// image editor, gallery, simple editor). Each one is the same renderer bundle routed by the
// `windowType` query, exactly like the HUD and the editor in windows.ts.
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { BrowserWindow, WebPreferences } from "electron";
import { ASSET_BASE_URL_ARG } from "./windows";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const RENDERER_DIST = path.join(__dirname, "..", "dist");

export function rendererWebPreferences(extra: WebPreferences = {}): WebPreferences {
	return {
		preload: path.join(__dirname, "preload.mjs"),
		additionalArguments: [ASSET_BASE_URL_ARG],
		nodeIntegration: false,
		contextIsolation: true,
		...extra,
	};
}

export function loadRenderer(win: BrowserWindow, query: Record<string, string>): Promise<void> {
	const devServer = process.env["VITE_DEV_SERVER_URL"];
	if (devServer) return win.loadURL(`${devServer}?${new URLSearchParams(query)}`);
	return win.loadFile(path.join(RENDERER_DIST, "index.html"), { query });
}
