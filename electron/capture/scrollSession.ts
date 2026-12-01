// One scrolling capture (plan 7.4): a frame around the chosen region, a small control window
// beside it, and frames collected until the user finishes.
//
// Manual: Electron sees no global mouse-up, so instead of hooking the mouse the region is grabbed
// again every POLL_MS and a grab becomes a frame once the content has settled after a scroll
// (shouldKeepFrame). On Wayland every grab can raise the portal, so there is no polling: the
// control window's "Add frame" button is the trigger. Automatic: wheel events are injected
// (nativeInput.ts) until the content stops changing.
import { BrowserWindow, ipcMain, type NativeImage, screen } from "electron";
import { findVerticalOverlap, stitchImages } from "../../src/lib/capture/stitch";
import {
	CAPTURE_CHANNELS,
	type ScrollCommand,
	type ScrollState,
} from "../../src/native/iprint/capture";
import { loadRenderer, rendererWebPreferences } from "../rendererWindow";
import type { Bitmap } from "./bitmap";
import type { CaptureRegion } from "./captureSettings";
import { getScrollInjector, type ScrollInjector } from "./nativeInput";
import { createRecordingAreaFrame, protectFromCapture, regionToScreen } from "./recordingAreaFrame";
import { cropGrab, fromBitmap, grabDisplays, toBitmap } from "./screens";
import { autoScrollFrames, notchesFor, shouldKeepFrame, stitchScrollFrames } from "./scrollCapture";
import { isWayland } from "./windowRects";

const POLL_MS = 400;
const CONTROL_SIZE = { width: 480, height: 56 };

interface Session {
	state: ScrollState;
	command(command: ScrollCommand): void;
}

let active: Session | null = null;

function createControlWindow(region: CaptureRegion): BrowserWindow {
	const rect = regionToScreen(region);
	const work = screen.getDisplayMatching(rect).workArea;
	const below = rect.y + rect.height + 12;
	const y =
		below + CONTROL_SIZE.height <= work.y + work.height
			? below
			: Math.max(work.y, rect.y - CONTROL_SIZE.height - 12);
	const x = Math.min(
		Math.max(work.x, rect.x + rect.width / 2 - CONTROL_SIZE.width / 2),
		work.x + work.width - CONTROL_SIZE.width,
	);
	const win = new BrowserWindow({
		...CONTROL_SIZE,
		x: Math.round(x),
		y: Math.round(y),
		frame: false,
		transparent: true,
		backgroundColor: "#00000000",
		resizable: false,
		maximizable: false,
		minimizable: false,
		fullscreenable: false,
		skipTaskbar: true,
		alwaysOnTop: true,
		// Clicking a button must not take focus from the page being scrolled.
		focusable: false,
		hasShadow: false,
		show: false,
		webPreferences: rendererWebPreferences({ backgroundThrottling: false }),
	});
	win.setAlwaysOnTop(true, "screen-saver");
	protectFromCapture(win);
	win.once("ready-to-show", () => win.showInactive());
	void loadRenderer(win, { windowType: "scroll-control" });
	return win;
}

function toRgba(bitmap: Bitmap) {
	const { data } = bitmap;
	return {
		width: bitmap.width,
		height: bitmap.height,
		data: new Uint8ClampedArray(data.buffer, data.byteOffset, data.byteLength),
	};
}

/** Frames as one image: stitch.ts finds the overlaps and stacks them. Channel order does not
 *  matter to either, so Electron's BGRA goes through untouched. */
function stitch(frames: Bitmap[]): NativeImage {
	const image = stitchScrollFrames(
		frames,
		(top, bottom) => findVerticalOverlap(toRgba(top), toRgba(bottom)),
		(pieces) => {
			const out = stitchImages(pieces.map(toRgba), "vertical");
			return {
				width: out.width,
				height: out.height,
				data: new Uint8Array(out.data.buffer, out.data.byteOffset, out.data.byteLength),
			};
		},
	);
	return fromBitmap(image);
}

/** Runs a scrolling capture of `region`; resolves with the stitched image, or null when the user
 *  cancels or nothing was captured. */
export async function runScrollSession(region: CaptureRegion): Promise<NativeImage | null> {
	if (active) return null;
	const injector: ScrollInjector | null = await getScrollInjector();
	const polling = !isWayland();
	const frames: Bitmap[] = [];
	let previousPoll: Bitmap | undefined;
	let busy = false;
	let done = false;

	const grabRegion = async (): Promise<Bitmap | null> => {
		const grab = await grabDisplays([region.displayId]);
		const image = cropGrab(grab, region.displayId, region, false);
		return image ? toBitmap(image) : null;
	};

	const closeFrame = createRecordingAreaFrame(region);
	const control = createControlWindow(region);
	const state: ScrollState = { phase: "manual", frames: 0, autoAvailable: injector !== null };
	const publish = () => {
		state.frames = frames.length;
		if (!control.isDestroyed()) control.webContents.send(CAPTURE_CHANNELS.scrollState, state);
	};

	return new Promise((resolve) => {
		let timer: NodeJS.Timeout | undefined;
		const end = (result: NativeImage | null) => {
			done = true;
			clearInterval(timer);
			active = null;
			closeFrame();
			if (!control.isDestroyed()) control.close();
			resolve(result);
		};
		const exclusive = async (work: () => Promise<void>) => {
			if (busy || done) return;
			busy = true;
			try {
				await work();
			} catch (error) {
				console.warn("[capture] scrolling capture step failed:", error);
				state.phase = "manual";
			} finally {
				busy = false;
				publish();
			}
		};
		const poll = () =>
			exclusive(async () => {
				const current = await grabRegion();
				if (!current) return;
				if (shouldKeepFrame(frames[frames.length - 1], previousPoll, current)) {
					frames.push(current);
				}
				previousPoll = current;
			});
		const runAuto = () =>
			exclusive(async () => {
				if (!injector) return;
				state.phase = "auto";
				publish();
				const rect = regionToScreen(region);
				const center = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
				const last = frames.pop();
				const collected = await autoScrollFrames(
					{
						grab: async () => {
							const bitmap = await grabRegion();
							if (!bitmap) throw new Error("The region is no longer on screen");
							return bitmap;
						},
						scroll: () => injector(center, notchesFor(region.height)),
						wait: (ms) => new Promise((r) => setTimeout(r, ms)),
						isCancelled: () => done,
						onFrame: (count) => {
							state.frames = frames.length + count;
							if (!control.isDestroyed()) {
								control.webContents.send(CAPTURE_CHANNELS.scrollState, state);
							}
						},
					},
					last,
				);
				frames.push(...collected);
				previousPoll = frames[frames.length - 1];
				state.phase = "manual";
			});
		const finish = async () => {
			if (done) return;
			while (busy) await new Promise((r) => setTimeout(r, 50));
			state.phase = "stitching";
			publish();
			clearInterval(timer);
			try {
				end(frames.length > 0 ? stitch(frames) : null);
			} catch (error) {
				console.warn("[capture] stitching failed:", error);
				end(null);
			}
		};

		active = {
			state,
			command(command) {
				if (command === "cancel") end(null);
				else if (command === "finish") void finish();
				else if (command === "auto") void runAuto();
				else if (command === "addFrame") {
					void exclusive(async () => {
						const current = await grabRegion();
						if (current && shouldKeepFrame(frames[frames.length - 1], current, current)) {
							frames.push(current);
						}
						previousPoll = current ?? undefined;
					});
				}
			},
		};
		control.on("closed", () => {
			if (!done) end(null);
		});
		// The first frame right away, then poll where grabbing is silent.
		void poll();
		if (polling) {
			timer = setInterval(() => {
				if (state.phase === "manual") void poll();
			}, POLL_MS);
		}
	});
}

export function registerScrollIpc(): void {
	ipcMain.handle(CAPTURE_CHANNELS.scrollGetState, () => active?.state ?? null);
	ipcMain.on(CAPTURE_CHANNELS.scrollCommand, (_event, command: unknown) => {
		if (
			command === "finish" ||
			command === "cancel" ||
			command === "addFrame" ||
			command === "auto"
		) {
			active?.command(command);
		}
	});
}
