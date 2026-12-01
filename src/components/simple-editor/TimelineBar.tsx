import { type KeyboardEvent, type PointerEvent, useRef } from "react";
import type { TimeRange } from "@/native/iprint/simpleEditor";
import { MIN_RANGE_SEC } from "./timeline";
import { useSimpleEditorT } from "./useT";

interface TimelineBarProps {
	duration: number;
	currentTime: number;
	inPoint: number;
	outPoint: number;
	cuts: TimeRange[];
	selection: TimeRange | null;
	onSeek: (t: number) => void;
	onSelect: (range: TimeRange | null) => void;
	onInPoint: (t: number) => void;
	onOutPoint: (t: number) => void;
}

type Drag = { mode: "select"; from: number; x: number } | { mode: "in" | "out" };

/** Clicks narrower than this are a seek, not a selection. */
const CLICK_SLOP_PX = 4;

export function TimelineBar({
	duration,
	currentTime,
	inPoint,
	outPoint,
	cuts,
	selection,
	onSeek,
	onSelect,
	onInPoint,
	onOutPoint,
}: TimelineBarProps) {
	const t = useSimpleEditorT();
	const barRef = useRef<HTMLDivElement>(null);
	const drag = useRef<Drag | null>(null);
	const pct = (time: number) => `${(duration > 0 ? time / duration : 0) * 100}%`;
	const span = (r: TimeRange) => ({ left: pct(r.start), width: pct(r.end - r.start) });

	const timeAt = (clientX: number) => {
		const rect = barRef.current?.getBoundingClientRect();
		if (!rect || rect.width === 0) return 0;
		return Math.min(duration, Math.max(0, ((clientX - rect.left) / rect.width) * duration));
	};

	const begin = (event: PointerEvent, next: Drag) => {
		event.stopPropagation();
		barRef.current?.setPointerCapture(event.pointerId);
		drag.current = next;
	};

	const move = (event: PointerEvent) => {
		const d = drag.current;
		if (!d) return;
		const time = timeAt(event.clientX);
		if (d.mode === "select") {
			if (Math.abs(event.clientX - d.x) >= CLICK_SLOP_PX) onSelect({ start: d.from, end: time });
		} else if (d.mode === "in") onInPoint(Math.min(time, outPoint - MIN_RANGE_SEC));
		else onOutPoint(Math.max(time, inPoint + MIN_RANGE_SEC));
	};

	const end = (event: PointerEvent) => {
		const d = drag.current;
		drag.current = null;
		if (d && d.mode === "select" && Math.abs(event.clientX - d.x) < CLICK_SLOP_PX) {
			onSelect(null);
			onSeek(d.from);
		}
	};

	const handleClass =
		"absolute top-0 bottom-0 w-3 -ml-1.5 cursor-ew-resize rounded-sm bg-[var(--accent)] focus-visible:outline focus-visible:outline-2";
	const nudge = (event: KeyboardEvent, value: number, set: (v: number) => void) => {
		if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
		event.preventDefault();
		event.stopPropagation();
		set(value + (event.key === "ArrowLeft" ? -0.1 : 0.1));
	};

	return (
		<div
			ref={barRef}
			role="group"
			aria-label={t("timeline")}
			className="relative h-14 select-none rounded-md bg-[var(--surface-2)] touch-none"
			onPointerDown={(e) => begin(e, { mode: "select", from: timeAt(e.clientX), x: e.clientX })}
			onPointerMove={move}
			onPointerUp={end}
			onPointerCancel={() => {
				drag.current = null;
			}}
		>
			{/* Outside [in, out] and every cut are dimmed: that is what the export leaves out. */}
			<div className="absolute inset-y-0 left-0 bg-black/60" style={{ width: pct(inPoint) }} />
			<div
				className="absolute inset-y-0 right-0 bg-black/60"
				style={{ width: pct(duration - outPoint) }}
			/>
			{cuts.map((cut) => (
				<div
					key={`${cut.start}-${cut.end}`}
					className="absolute inset-y-0 bg-red-500/40 [background-image:repeating-linear-gradient(45deg,transparent_0_6px,rgba(0,0,0,.35)_6px_12px)]"
					style={span(cut)}
				/>
			))}
			{selection && (
				<div
					className="absolute inset-y-0 border-x-2 border-sky-400 bg-sky-400/30"
					style={span({
						start: Math.min(selection.start, selection.end),
						end: Math.max(selection.start, selection.end),
					})}
				/>
			)}
			<div
				className="pointer-events-none absolute inset-y-0 w-0.5 bg-white"
				style={{ left: pct(currentTime) }}
			/>
			<div
				role="slider"
				tabIndex={0}
				aria-label={t("startHandle")}
				aria-valuemin={0}
				aria-valuemax={duration}
				aria-valuenow={inPoint}
				className={handleClass}
				style={{ left: pct(inPoint) }}
				onPointerDown={(e) => begin(e, { mode: "in" })}
				onKeyDown={(e) => nudge(e, inPoint, onInPoint)}
			/>
			<div
				role="slider"
				tabIndex={0}
				aria-label={t("endHandle")}
				aria-valuemin={0}
				aria-valuemax={duration}
				aria-valuenow={outPoint}
				className={handleClass}
				style={{ left: pct(outPoint) }}
				onPointerDown={(e) => begin(e, { mode: "out" })}
				onKeyDown={(e) => nudge(e, outPoint, onOutPoint)}
			/>
		</div>
	);
}
