// The top-level windows under the cursor, for the overlay's window highlight (plan 7.3).
// Windows: the wgc-capture helper's `--list-windows` (EnumWindows + DWM frame bounds). X11: the
// EWMH stacking list plus one `xwininfo -tree`. Wayland: impossible (plan 4.2). Any failure is an
// empty list: the highlight is simply off, never an error the user sees.
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { app, screen } from "electron";
import { usesWaylandBackend } from "../wayland";
import { pixelRectToDip, type Rect } from "./geometry";

export interface WindowRect extends Rect {
	title: string;
}

/** Same search order as the recorder's helper lookup in ipc/handlers.ts. */
export function findCaptureHelper(): string | null {
	if (process.platform !== "win32") return null;
	const arch = process.arch === "arm64" ? "win32-arm64" : "win32-x64";
	const unpacked = (...segments: string[]) => {
		const resolved = path.join(app.getAppPath(), ...segments);
		return app.isPackaged ? resolved.replace(/\.asar([/\\])/, ".asar.unpacked$1") : resolved;
	};
	const candidates = [
		process.env.OPENSCREEN_WGC_CAPTURE_EXE?.trim(),
		unpacked("electron", "native", "wgc-capture", "build", "Release", "wgc-capture.exe"),
		unpacked("electron", "native", "wgc-capture", "build", "wgc-capture.exe"),
		unpacked("electron", "native", "bin", arch, "wgc-capture.exe"),
		app.isPackaged
			? path.join(process.resourcesPath, "electron", "native", "bin", arch, "wgc-capture.exe")
			: undefined,
	];
	return candidates.find((c): c is string => Boolean(c) && existsSync(c as string)) ?? null;
}

export function run(command: string, args: string[], timeoutMs = 3000): Promise<string> {
	return new Promise((resolve, reject) => {
		execFile(command, args, { timeout: timeoutMs, windowsHide: true }, (error, stdout) =>
			error ? reject(error) : resolve(String(stdout)),
		);
	});
}

export function isWayland(): boolean {
	return usesWaylandBackend(process.platform, app.commandLine, process.env);
}

/** The helper's JSON lines, physical pixels, minus the windows of `ownPid`. */
export function parseHelperWindows(output: string, ownPid: number): WindowRect[] {
	const rects: WindowRect[] = [];
	for (const line of output.split(/\r?\n/)) {
		if (!line.startsWith("{")) continue;
		try {
			const w = JSON.parse(line) as Partial<WindowRect & { pid: number }>;
			if (
				w.pid === ownPid ||
				typeof w.x !== "number" ||
				typeof w.y !== "number" ||
				!(Number(w.width) > 0) ||
				!(Number(w.height) > 0)
			) {
				continue;
			}
			rects.push({
				x: w.x,
				y: w.y,
				width: Number(w.width),
				height: Number(w.height),
				title: String(w.title ?? ""),
			});
		} catch {
			// A torn line: skip it, the rest is still good.
		}
	}
	return rects;
}

/** `xprop -root _NET_CLIENT_LIST_STACKING`: client ids, bottom to top as EWMH defines it. */
export function parseStackingIds(output: string): string[] {
	const list = output.split("#")[1] ?? "";
	return list.match(/0x[0-9a-f]+/gi)?.map((id) => id.toLowerCase()) ?? [];
}

const TREE_LINE =
	/^(\s*)(0x[0-9a-f]+) (?:"(.*)"|\(has no name\)): \([^()]*\)\s+(\d+)x(\d+)\+-?\d+\+-?\d+\s+\+(-?\d+)\+(-?\d+)\s*$/i;

/** `xwininfo -root -tree`: for every window id, the absolute rect of its top-level ancestor
 *  (the WM frame, so the title bar is included) and the nearest title. */
export function parseXwininfoTree(output: string): Map<string, WindowRect> {
	const windows = new Map<string, WindowRect>();
	let topIndent = -1;
	let top = null as WindowRect | null;
	for (const line of output.split(/\r?\n/)) {
		const m = TREE_LINE.exec(line);
		if (!m) continue;
		const [, indent, id, title, width, height, x, y] = m;
		const rect = { x: +x, y: +y, width: +width, height: +height, title: title ?? "" };
		if (topIndent < 0) topIndent = indent.length;
		if (indent.length <= topIndent || !top) top = rect;
		// Frames have no name: the first titled window inside one names the whole subtree.
		else if (!top.title) top = { ...top, title: rect.title };
		windows.set(id.toLowerCase(), { ...top, title: rect.title || top.title });
	}
	return windows;
}

async function listWindowsWin32(): Promise<WindowRect[]> {
	const helper = findCaptureHelper();
	if (!helper) return [];
	const physical = parseHelperWindows(await run(helper, ["--list-windows"]), process.pid);
	return physical.map((r) => ({ ...screen.screenToDipRect(null, r), title: r.title }));
}

async function listWindowsX11(): Promise<WindowRect[]> {
	const [stacking, tree] = await Promise.all([
		run("xprop", ["-root", "_NET_CLIENT_LIST_STACKING"]),
		run("xwininfo", ["-root", "-tree"]),
	]);
	const geometry = parseXwininfoTree(tree);
	const ids = parseStackingIds(stacking).reverse().slice(0, 64);
	const states = await Promise.all(
		ids.map((id) => run("xprop", ["-id", id, "_NET_WM_STATE", "_NET_WM_PID"]).catch(() => "")),
	);
	const scale = screen.getPrimaryDisplay().scaleFactor;
	return ids.flatMap((id, i) => {
		const rect = geometry.get(id);
		const state = states[i];
		const pid = /_NET_WM_PID\(CARDINAL\) = (\d+)/.exec(state)?.[1];
		if (!rect || state.includes("_NET_WM_STATE_HIDDEN") || Number(pid) === process.pid) return [];
		return [{ ...pixelRectToDip(rect, scale), title: rect.title }];
	});
}

/** Top-level windows in screen DIPs, top first, without ours. */
export async function listWindowRects(): Promise<WindowRect[]> {
	try {
		if (process.platform === "win32") return await listWindowsWin32();
		if (process.platform === "linux" && !isWayland()) return await listWindowsX11();
	} catch (error) {
		console.warn("[capture] window list unavailable:", error);
	}
	return [];
}
