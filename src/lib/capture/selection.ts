// Pure selection math of the region overlay: drag, handles, keyboard nudges, window hit-test.
// Everything is in the overlay's own coordinates (display-relative DIPs).

export interface Point {
	x: number;
	y: number;
}

export interface Rect {
	x: number;
	y: number;
	width: number;
	height: number;
}

export interface Bounds {
	width: number;
	height: number;
}

export type Handle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

/** The rect spanned by two corners, clamped to the bounds. */
export function rectFromPoints(a: Point, b: Point, bounds: Bounds): Rect {
	const x1 = clamp(Math.min(a.x, b.x), 0, bounds.width);
	const y1 = clamp(Math.min(a.y, b.y), 0, bounds.height);
	const x2 = clamp(Math.max(a.x, b.x), 0, bounds.width);
	const y2 = clamp(Math.max(a.y, b.y), 0, bounds.height);
	return { x: x1, y: y1, width: x2 - x1, height: y2 - y1 };
}

/** Same size, moved by (dx, dy), kept inside the bounds. */
export function moveRect(rect: Rect, dx: number, dy: number, bounds: Bounds): Rect {
	return {
		...rect,
		x: clamp(rect.x + dx, 0, bounds.width - rect.width),
		y: clamp(rect.y + dy, 0, bounds.height - rect.height),
	};
}

/** Width and height changed by (dw, dh), at least 1, not past the bounds. */
export function resizeRect(rect: Rect, dw: number, dh: number, bounds: Bounds): Rect {
	return {
		...rect,
		width: clamp(rect.width + dw, 1, bounds.width - rect.x),
		height: clamp(rect.height + dh, 1, bounds.height - rect.y),
	};
}

/** The resize handle under `p`, "inside" when on the body, null outside. */
export function handleAt(rect: Rect, p: Point, tolerance = 6): Handle | "inside" | null {
	const right = rect.x + rect.width;
	const bottom = rect.y + rect.height;
	if (
		p.x < rect.x - tolerance ||
		p.x > right + tolerance ||
		p.y < rect.y - tolerance ||
		p.y > bottom + tolerance
	) {
		return null;
	}
	const west = Math.abs(p.x - rect.x) <= tolerance;
	const east = Math.abs(p.x - right) <= tolerance;
	const north = Math.abs(p.y - rect.y) <= tolerance;
	const south = Math.abs(p.y - bottom) <= tolerance;
	const vertical = north ? "n" : south ? "s" : "";
	const horizontal = west ? "w" : east ? "e" : "";
	const handle = `${vertical}${horizontal}`;
	if (handle) return handle as Handle;
	return p.x >= rect.x && p.x <= right && p.y >= rect.y && p.y <= bottom ? "inside" : null;
}

/** `start` with the edges of `handle` dragged to `p`; flipping past the opposite edge works. */
export function dragHandle(start: Rect, handle: Handle, p: Point, bounds: Bounds): Rect {
	let x1 = start.x;
	let y1 = start.y;
	let x2 = start.x + start.width;
	let y2 = start.y + start.height;
	if (handle.includes("w")) x1 = p.x;
	if (handle.includes("e")) x2 = p.x;
	if (handle.includes("n")) y1 = p.y;
	if (handle.includes("s")) y2 = p.y;
	return rectFromPoints({ x: x1, y: y1 }, { x: x2, y: y2 }, bounds);
}

/** Arrow keys: move by 1 (Shift: 10); with Alt or Ctrl, resize instead. Null for other keys. */
export function nudge(
	rect: Rect,
	key: string,
	modifiers: { shift: boolean; resize: boolean },
	bounds: Bounds,
): Rect | null {
	const step = modifiers.shift ? 10 : 1;
	const delta: Record<string, Point> = {
		ArrowLeft: { x: -step, y: 0 },
		ArrowRight: { x: step, y: 0 },
		ArrowUp: { x: 0, y: -step },
		ArrowDown: { x: 0, y: step },
	};
	const d = delta[key];
	if (!d) return null;
	return modifiers.resize ? resizeRect(rect, d.x, d.y, bounds) : moveRect(rect, d.x, d.y, bounds);
}

/** The first (topmost) window containing `p`. */
export function windowAt<T extends Rect>(windows: T[], p: Point): T | null {
	return (
		windows.find((w) => p.x >= w.x && p.y >= w.y && p.x < w.x + w.width && p.y < w.y + w.height) ??
		null
	);
}

export function toHex(r: number, g: number, b: number): string {
	return `#${[r, g, b].map((c) => c.toString(16).padStart(2, "0")).join("")}`;
}
