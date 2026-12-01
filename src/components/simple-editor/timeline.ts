// Trim and cut arithmetic for the simple editor: the in/out points and the removed ranges reduce
// to the ordered list of kept segments the export takes.
import type { TimeRange } from "@/native/iprint/simpleEditor";

/** Ranges shorter than this are slips of the mouse, not cuts. */
export const MIN_RANGE_SEC = 0.05;

/** Adds `range` to `cuts`, merging whatever it overlaps or touches. Result is sorted. */
export function addCut(cuts: TimeRange[], range: TimeRange): TimeRange[] {
	const start = Math.min(range.start, range.end);
	const end = Math.max(range.start, range.end);
	if (end - start < MIN_RANGE_SEC) return cuts;
	const merged: TimeRange[] = [];
	let current = { start, end };
	for (const cut of [...cuts].sort((a, b) => a.start - b.start)) {
		if (cut.end < current.start || cut.start > current.end) {
			merged.push(cut);
		} else {
			current = { start: Math.min(cut.start, current.start), end: Math.max(cut.end, current.end) };
		}
	}
	merged.push(current);
	return merged.sort((a, b) => a.start - b.start);
}

/** What survives: [inPoint, outPoint] minus every cut, dropping slivers. */
export function keptSegments(inPoint: number, outPoint: number, cuts: TimeRange[]): TimeRange[] {
	const kept: TimeRange[] = [];
	let cursor = inPoint;
	for (const cut of [...cuts].sort((a, b) => a.start - b.start)) {
		if (cut.end <= cursor) continue;
		if (cut.start >= outPoint) break;
		if (cut.start - cursor >= MIN_RANGE_SEC) kept.push({ start: cursor, end: cut.start });
		cursor = Math.max(cursor, cut.end);
	}
	if (outPoint - cursor >= MIN_RANGE_SEC) kept.push({ start: cursor, end: outPoint });
	return kept;
}

/** Where playback should be at `t`: `t` itself inside a kept segment, the start of the next one
 *  in a gap, null past the last one. */
export function playableTime(t: number, segments: TimeRange[]): number | null {
	for (const s of segments) {
		if (t < s.start) return s.start;
		if (t < s.end) return t;
	}
	return null;
}

export function formatTime(totalSec: number): string {
	const safe = Number.isFinite(totalSec) && totalSec > 0 ? totalSec : 0;
	const minutes = Math.floor(safe / 60);
	const seconds = Math.floor(safe % 60);
	const tenths = Math.floor((safe * 10) % 10);
	return `${minutes}:${String(seconds).padStart(2, "0")}.${tenths}`;
}
