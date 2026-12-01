import { Camera } from "lucide-react";
import { useEffect, useRef } from "react";
import type { FloatingDragPhase } from "@/native/iprint/capture";
import { iprint } from "@/native/iprint/runtime";
import { useCaptureT } from "./useCaptureT";

/** The floating capture button (windowType `capture-button`). It reports press and release; main
 *  follows the OS cursor in between and decides click (region capture) vs drag (move the window).
 *  A right-click opens the menu. */
export function FloatingButtonWindow() {
	const t = useCaptureT();
	const pressed = useRef(false);

	useEffect(() => {
		for (const el of [document.documentElement, document.body]) el.style.background = "transparent";
		document.body.style.overflow = "hidden";
	}, []);

	const send = (phase: FloatingDragPhase) => iprint().capture.floatingDrag(phase);

	// The button fills the window and only the inner circle is round: Blink hit-tests the
	// border radius, so a rounded button left the window's corners dead to clicks.
	return (
		<button
			type="button"
			title={t("floating.tooltip")}
			aria-label={t("floating.tooltip")}
			className="flex h-12 w-12 items-center justify-center"
			onPointerDown={(e) => {
				if (e.button !== 0) return;
				e.currentTarget.setPointerCapture(e.pointerId);
				pressed.current = true;
				send("start");
			}}
			onPointerMove={(e) => {
				// The release happened where this window could not hear it.
				if (pressed.current && e.buttons === 0) {
					pressed.current = false;
					send("end");
				}
			}}
			onPointerUp={(e) => {
				if (e.button !== 0) return;
				// Always: on Windows main may have taken the press itself (see floatingButton.ts),
				// so this page never saw it. Main ignores a release with no press.
				pressed.current = false;
				send("end");
			}}
			onContextMenu={(e) => {
				e.preventDefault();
				send("menu");
			}}
		>
			<span className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-on)] shadow-lg">
				<Camera size={22} />
			</span>
		</button>
	);
}
