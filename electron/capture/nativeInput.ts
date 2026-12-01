// Mouse-wheel injection for the automatic scrolling capture (plan 7.4.2). Windows: the
// wgc-capture helper's `--scroll x y delta` (SendInput at a point, physical pixels). X11: xdotool
// when installed. Anywhere else there is no injector and only the manual mode is offered.
import { screen } from "electron";
import { findCaptureHelper, isWayland, run } from "./windowRects";

/** Scrolls the window under `point` (screen DIPs) down by `notches` wheel notches. */
export type ScrollInjector = (point: { x: number; y: number }, notches: number) => Promise<void>;

const WHEEL_DELTA = 120;

export async function getScrollInjector(): Promise<ScrollInjector | null> {
	if (process.platform === "win32") {
		const helper = findCaptureHelper();
		if (!helper) return null;
		return async (point, notches) => {
			const p = screen.dipToScreenPoint(point);
			await run(helper, ["--scroll", String(p.x), String(p.y), String(-WHEEL_DELTA * notches)]);
		};
	}
	if (process.platform === "linux" && !isWayland()) {
		try {
			await run("xdotool", ["version"]);
		} catch {
			return null;
		}
		return async (point, notches) => {
			const scale = screen.getPrimaryDisplay().scaleFactor;
			await run("xdotool", [
				"mousemove",
				String(Math.round(point.x * scale)),
				String(Math.round(point.y * scale)),
				"click",
				"--repeat",
				String(notches),
				"5",
			]);
		};
	}
	return null;
}
