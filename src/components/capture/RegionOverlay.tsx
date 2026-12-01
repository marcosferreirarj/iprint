import {
	type PointerEvent as ReactPointerEvent,
	useCallback,
	useEffect,
	useRef,
	useState,
} from "react";
import { bgraToRgba } from "@/lib/capture/bgra";
import {
	dragHandle,
	type Handle,
	handleAt,
	moveRect,
	nudge,
	type Point,
	type Rect,
	rectFromPoints,
	toHex,
	windowAt,
} from "@/lib/capture/selection";
import type { OverlayInit } from "@/native/iprint/capture";
import { iprint } from "@/native/iprint/runtime";
import { useCaptureT } from "./useCaptureT";

type Drag =
	| { kind: "new"; origin: Point; moved: boolean; hadSelection: boolean }
	| { kind: "move"; origin: Point; start: Rect }
	| { kind: "handle"; handle: Handle; start: Rect };

const MAG_CELLS = 15;
const MAG_ZOOM = 8;
const MAG_SIZE = MAG_CELLS * MAG_ZOOM;
const HANDLES: Handle[] = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];
const HANDLE_CURSOR: Record<Handle, string> = {
	nw: "nwse-resize",
	se: "nwse-resize",
	ne: "nesw-resize",
	sw: "nesw-resize",
	n: "ns-resize",
	s: "ns-resize",
	e: "ew-resize",
	w: "ew-resize",
};

function handleCenter(rect: Rect, handle: Handle): Point {
	const x = handle.includes("w")
		? rect.x
		: handle.includes("e")
			? rect.x + rect.width
			: rect.x + rect.width / 2;
	const y = handle.includes("n")
		? rect.y
		: handle.includes("s")
			? rect.y + rect.height
			: rect.y + rect.height / 2;
	return { x, y };
}

const api = () => iprint().capture;

/** One display's region overlay (windowType `region-overlay`, query `displayId` and `mode`). */
export function RegionOverlayWindow() {
	const t = useCaptureT();
	const [displayId] = useState(() =>
		Number(new URLSearchParams(window.location.search).get("displayId")),
	);
	const [init, setInit] = useState<OverlayInit | null>(null);
	const sourceRef = useRef<HTMLCanvasElement | null>(null);
	const frameRef = useRef<HTMLCanvasElement>(null);
	const pixelsRef = useRef<ImageData | null>(null);
	const magnifierRef = useRef<HTMLCanvasElement>(null);
	const [selection, setSelection] = useState<Rect | null>(null);
	const [drag, setDrag] = useState<Drag | null>(null);
	const [cursor, setCursor] = useState<Point | null>(null);
	const [includeCursor, setIncludeCursor] = useState(false);
	const [showHelp, setShowHelp] = useState(false);

	useEffect(() => {
		let cancelled = false;
		api()
			.getOverlayInit(displayId)
			.then((data) => {
				if (cancelled) return;
				const pixels = new ImageData(
					bgraToRgba(data.frame, data.frameWidth * data.frameHeight),
					data.frameWidth,
					data.frameHeight,
				);
				const canvas = document.createElement("canvas");
				canvas.width = pixels.width;
				canvas.height = pixels.height;
				canvas.getContext("2d")?.putImageData(pixels, 0, 0);
				sourceRef.current = canvas;
				pixelsRef.current = pixels;
				setIncludeCursor(data.includeCursor);
				setInit(data);
			})
			.catch(() => api().overlayCancel());
		return () => {
			cancelled = true;
		};
	}, [displayId]);

	// The window stays hidden until the frame is on screen, so the screens never flash black.
	useEffect(() => {
		const source = sourceRef.current;
		if (!init || !source) return;
		frameRef.current?.getContext("2d")?.drawImage(source, 0, 0);
		// Not after a requestAnimationFrame: a window that was never shown gets throttled frames,
		// which held some displays back by a second.
		api().overlayReady();
	}, [init]);

	const bounds = init ? { width: init.width, height: init.height } : { width: 0, height: 0 };

	const pixelAt = useCallback(
		(p: Point) => {
			const pixels = pixelsRef.current;
			if (!pixels || !init) return null;
			const px = Math.min(pixels.width - 1, Math.max(0, Math.floor(p.x * init.scaleFactor)));
			const py = Math.min(pixels.height - 1, Math.max(0, Math.floor(p.y * init.scaleFactor)));
			const i = (py * pixels.width + px) * 4;
			const d = pixels.data;
			return { px, py, hex: toHex(d[i], d[i + 1], d[i + 2]) };
		},
		[init],
	);

	const confirm = useCallback(
		(rect: Rect) => {
			if (rect.width < 1 || rect.height < 1) return;
			api().overlayDone({ kind: "region", displayId, rect, includeCursor });
		},
		[displayId, includeCursor],
	);

	useEffect(() => {
		const onKey = (e: KeyboardEvent) => {
			if (e.key === "Escape") {
				api().overlayCancel();
			} else if (e.key === "Enter") {
				if (selection) confirm(selection);
			} else if (e.key === "m" || e.key === "M") {
				setIncludeCursor((value) => !value);
			} else if (e.key === "h" || e.key === "H") {
				setShowHelp((value) => !value);
			} else if (selection) {
				const next = nudge(
					selection,
					e.key,
					{ shift: e.shiftKey, resize: e.altKey || e.ctrlKey },
					{ width: init?.width ?? 0, height: init?.height ?? 0 },
				);
				if (next) {
					e.preventDefault();
					setSelection(next);
				}
			}
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [selection, confirm, init]);

	// Magnifier: the pixels around the cursor, zoomed, with the centre pixel outlined.
	useEffect(() => {
		const ctx = magnifierRef.current?.getContext("2d");
		const source = sourceRef.current;
		if (!ctx || !source || !cursor || !init) return;
		const half = Math.floor(MAG_CELLS / 2);
		const px = Math.floor(cursor.x * init.scaleFactor);
		const py = Math.floor(cursor.y * init.scaleFactor);
		ctx.imageSmoothingEnabled = false;
		ctx.fillStyle = "#000";
		ctx.fillRect(0, 0, MAG_SIZE, MAG_SIZE);
		ctx.drawImage(source, px - half, py - half, MAG_CELLS, MAG_CELLS, 0, 0, MAG_SIZE, MAG_SIZE);
		const centre = half * MAG_ZOOM;
		ctx.fillStyle = "rgba(255, 59, 48, 0.35)";
		ctx.fillRect(centre, 0, MAG_ZOOM, centre);
		ctx.fillRect(centre, centre + MAG_ZOOM, MAG_ZOOM, MAG_SIZE - centre - MAG_ZOOM);
		ctx.fillRect(0, centre, centre, MAG_ZOOM);
		ctx.fillRect(centre + MAG_ZOOM, centre, MAG_SIZE - centre - MAG_ZOOM, MAG_ZOOM);
		ctx.strokeStyle = "#ff3b30";
		ctx.lineWidth = 1;
		ctx.strokeRect(centre + 0.5, centre + 0.5, MAG_ZOOM - 1, MAG_ZOOM - 1);
	}, [cursor, init]);

	if (!init) return <div className="fixed inset-0 bg-black" />;

	const mode = init.mode;
	const point = (e: ReactPointerEvent) => ({ x: e.clientX, y: e.clientY });
	const picking = !selection && (!drag || (drag.kind === "new" && !drag.moved));
	const hovered = mode !== "color" && picking && cursor ? windowAt(init.windows, cursor) : null;
	const highlight = selection ?? hovered;
	const hit = selection && cursor && !drag ? handleAt(selection, cursor) : null;
	const cursorStyle =
		hit === "inside" || drag?.kind === "move"
			? "move"
			: hit
				? HANDLE_CURSOR[hit]
				: drag?.kind === "handle"
					? HANDLE_CURSOR[drag.handle]
					: "crosshair";

	const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
		if (e.button !== 0 || mode === "color") return;
		e.currentTarget.setPointerCapture(e.pointerId);
		const p = point(e);
		const at = selection ? handleAt(selection, p) : null;
		if (selection && at) {
			setDrag(
				at === "inside"
					? { kind: "move", origin: p, start: selection }
					: { kind: "handle", handle: at, start: selection },
			);
		} else setDrag({ kind: "new", origin: p, moved: false, hadSelection: selection !== null });
	};

	const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
		const p = point(e);
		setCursor(p);
		if (!drag) return;
		if (drag.kind === "new") {
			const far = Math.hypot(p.x - drag.origin.x, p.y - drag.origin.y) >= 3;
			if (mode === "window" || (!drag.moved && !far)) return;
			if (!drag.moved) setDrag({ ...drag, moved: true });
			setSelection(rectFromPoints(drag.origin, p, bounds));
		} else if (drag.kind === "move") {
			setSelection(moveRect(drag.start, p.x - drag.origin.x, p.y - drag.origin.y, bounds));
		} else {
			setSelection(dragHandle(drag.start, drag.handle, p, bounds));
		}
	};

	const onPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
		if (e.button !== 0) return;
		const p = point(e);
		const ended = drag;
		setDrag(null);
		if (mode === "color") {
			const pixel = pixelAt(p);
			if (pixel) api().overlayDone({ kind: "color", hex: pixel.hex });
			return;
		}
		if (ended?.kind !== "new") return;
		// Releasing a dragged region captures it at once, without Enter.
		if (ended.moved) {
			confirm(rectFromPoints(ended.origin, p, bounds));
			return;
		}
		// A click: on a window captures it; anywhere else drops the selection.
		const win = ended.hadSelection ? null : windowAt(init.windows, p);
		if (win) confirm({ x: win.x, y: win.y, width: win.width, height: win.height });
		else setSelection(null);
	};

	const pixel = cursor ? pixelAt(cursor) : null;
	const sizeRect = selection ?? hovered;
	const magnifierLeft =
		cursor && cursor.x + 24 + MAG_SIZE > init.width
			? cursor.x - 24 - MAG_SIZE
			: (cursor?.x ?? 0) + 24;
	const magnifierTop =
		cursor && cursor.y + 24 + MAG_SIZE + 64 > init.height
			? cursor.y - 24 - MAG_SIZE - 64
			: (cursor?.y ?? 0) + 24;

	return (
		<div
			className="fixed inset-0 select-none overflow-hidden"
			style={{ cursor: cursorStyle }}
			onPointerDown={onPointerDown}
			onPointerMove={onPointerMove}
			onPointerUp={onPointerUp}
			onPointerLeave={() => setCursor(null)}
			onDoubleClick={(e) => {
				if (selection && handleAt(selection, { x: e.clientX, y: e.clientY }) === "inside") {
					confirm(selection);
				}
			}}
			onContextMenu={(e) => {
				e.preventDefault();
				api().overlayCancel();
			}}
		>
			<canvas
				ref={frameRef}
				width={init.frameWidth}
				height={init.frameHeight}
				className="pointer-events-none absolute inset-0 h-full w-full"
			/>
			{highlight ? (
				<div
					className="pointer-events-none absolute"
					style={{
						left: highlight.x,
						top: highlight.y,
						width: highlight.width,
						height: highlight.height,
						boxShadow: "0 0 0 100000px rgba(0, 0, 0, 0.45)",
						outline: selection ? "1px solid #ffffff" : "2px solid #3b82f6",
					}}
				/>
			) : (
				<div className="pointer-events-none absolute inset-0 bg-black/30" />
			)}
			{selection &&
				HANDLES.map((handle) => {
					const c = handleCenter(selection, handle);
					return (
						<div
							key={handle}
							className="pointer-events-none absolute h-2 w-2 border border-black/60 bg-white"
							style={{ left: c.x - 4, top: c.y - 4 }}
						/>
					);
				})}
			<div className="pointer-events-none absolute left-1/2 top-3 -translate-x-1/2 rounded-md bg-black/75 px-3 py-1.5 text-xs text-white">
				{t(`overlay.hint.${mode}`)} · {t(includeCursor ? "overlay.cursorOn" : "overlay.cursorOff")}{" "}
				· {t("overlay.helpKey")}
			</div>
			{cursor && pixel && (
				<div
					className="pointer-events-none absolute flex flex-col overflow-hidden rounded-md border border-white/70 bg-black/80 text-[11px] text-white shadow-lg"
					style={{ left: magnifierLeft, top: magnifierTop, width: MAG_SIZE }}
				>
					<canvas ref={magnifierRef} width={MAG_SIZE} height={MAG_SIZE} />
					<div className="flex flex-col gap-0.5 px-2 py-1 font-mono tabular-nums">
						<span>
							{pixel.px}, {pixel.py}
						</span>
						{sizeRect && (
							<span>
								{Math.round(sizeRect.width * init.scaleFactor)} ×{" "}
								{Math.round(sizeRect.height * init.scaleFactor)}
							</span>
						)}
						<span className="flex items-center gap-1">
							<span
								className="inline-block h-3 w-3 border border-white/60"
								style={{ background: pixel.hex }}
							/>
							{pixel.hex}
						</span>
					</div>
				</div>
			)}
			{showHelp && (
				<div className="pointer-events-none absolute bottom-6 left-1/2 w-[360px] -translate-x-1/2 rounded-lg bg-black/85 p-4 text-xs leading-6 text-white">
					<div className="mb-1 font-semibold">{t("overlay.help.title")}</div>
					{["drag", "click", "cursor", "cancel"].map((key) => (
						<div key={key}>{t(`overlay.help.${key}`)}</div>
					))}
				</div>
			)}
		</div>
	);
}
