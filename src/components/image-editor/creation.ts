// Pure rules of drawing a new item with the mouse and of the resize handles. No React, tested.
import { constrainDrag, type Rect, stepRadius } from "@/lib/image-document/geometry";
import type { ImageItem, ItemKind, ItemStyle, Point } from "@/lib/image-document/schema";

export interface Stamp {
	src: string;
	width: number;
	height: number;
}

/** A new item at the press point, before any drag. */
export function startItem(
	kind: ItemKind,
	at: Point,
	style: ItemStyle,
	id: string,
	stamp: Stamp | null,
): ImageItem {
	const count =
		kind === "magnifier"
			? 4
			: kind === "arrow" || kind === "balloon"
				? 3
				: kind === "freehand" || kind === "highlighter"
					? 1
					: 2;
	return {
		id,
		kind,
		points: Array.from({ length: count }, () => ({ ...at })),
		text: "",
		src: kind === "stamp" ? (stamp?.src ?? "") : "",
		style,
	};
}

/** The item while the mouse is dragged from `start` to `end`. `constrain`: square / 45°. */
export function dragItem(item: ImageItem, start: Point, end: Point, constrain: boolean): ImageItem {
	const to = constrain || item.kind === "magnifier" ? constrainDrag(item.kind, start, end) : end;
	switch (item.kind) {
		case "freehand":
		case "highlighter": {
			const last = item.points.at(-1) ?? start;
			if (Math.hypot(end.x - last.x, end.y - last.y) < 1) return item;
			return { ...item, points: [...item.points, end] };
		}
		case "polygon":
			return { ...item, points: [...item.points.slice(0, -1), end] };
		case "arrow":
			return { ...item, points: [start, to, { x: (start.x + to.x) / 2, y: (start.y + to.y) / 2 }] };
		case "step":
			return {
				...item,
				points: [start, to],
				style: {
					...item.style,
					connector: Math.hypot(to.x - start.x, to.y - start.y) > stepRadius(item.style) * 2,
				},
			};
		case "balloon": {
			const bottom = Math.max(start.y, to.y);
			const left = Math.min(start.x, to.x);
			const width = Math.abs(to.x - start.x);
			const height = Math.abs(to.y - start.y);
			return {
				...item,
				points: [start, to, { x: left + width * 0.25, y: bottom + Math.max(30, height * 0.6) }],
			};
		}
		case "magnifier": {
			// The drag picks the area to zoom; the lens shows it twice as large, beside it.
			const side = Math.max(Math.abs(to.x - start.x), Math.abs(to.y - start.y)) * 2;
			const right = Math.max(start.x, to.x);
			const top = Math.min(start.y, to.y);
			return {
				...item,
				points: [
					{ x: right + 20, y: top - side / 4 },
					{ x: right + 20 + side, y: top - side / 4 + side },
					start,
					to,
				],
			};
		}
		default:
			return { ...item, points: [start, to, ...item.points.slice(2)] };
	}
}

const DEFAULT_BOX: Partial<Record<ItemKind, [number, number]>> = {
	text: [240, 0],
	textbox: [220, 70],
	balloon: [220, 80],
};

/**
 * The item at mouse-up. A click without a drag gives text boxes, balloons, steps and stamps their
 * default size; any other kind that is still too small to see is dropped (null).
 */
export function finishItem(
	item: ImageItem,
	start: Point,
	moved: boolean,
	stamp: Stamp | null,
): ImageItem | null {
	if (item.kind === "step")
		return moved ? item : { ...item, style: { ...item.style, connector: false } };
	if (item.kind === "stamp" && !moved && stamp) {
		return { ...item, points: [start, { x: start.x + stamp.width, y: start.y + stamp.height }] };
	}
	const box = DEFAULT_BOX[item.kind];
	if (box && !moved) {
		const [width, minHeight] = box;
		const height = Math.max(minHeight, item.style.fontSize * 1.6);
		const corner = { x: start.x + width, y: start.y + height };
		return dragItem(item, start, corner, false);
	}
	if (item.kind === "polygon") return item;
	return moved ? item : null;
}

export const HANDLES = ["nw", "n", "ne", "e", "se", "s", "sw", "w"] as const;
export type Handle = (typeof HANDLES)[number];

export function handlePosition(rect: Rect, handle: Handle): Point {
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

/** `rect` with the edges a handle owns moved to `to`. May come out flipped (negative size). */
export function resizeRect(rect: Rect, handle: Handle, to: Point): Rect {
	let left = rect.x;
	let top = rect.y;
	let right = rect.x + rect.width;
	let bottom = rect.y + rect.height;
	if (handle.includes("w")) left = to.x;
	if (handle.includes("e")) right = to.x;
	if (handle.includes("n")) top = to.y;
	if (handle.includes("s")) bottom = to.y;
	return { x: left, y: top, width: right - left, height: bottom - top };
}

/** A crop or cut-out region dragged over an image of `size`, clamped and in whole pixels. */
export function clampRegion(a: Point, b: Point, size: { width: number; height: number }): Rect {
	const clamp = (v: number, max: number) => Math.round(Math.max(0, Math.min(max, v)));
	const x0 = clamp(Math.min(a.x, b.x), size.width);
	const x1 = clamp(Math.max(a.x, b.x), size.width);
	const y0 = clamp(Math.min(a.y, b.y), size.height);
	const y1 = clamp(Math.max(a.y, b.y), size.height);
	return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

/** A polygon is built click by click; the clicks of the closing double-click leave repeated
 *  points at its end, dropped here. */
export function finishPolygon(item: ImageItem): ImageItem | null {
	const points = item.points.filter((p, i) => {
		const previous = item.points[i - 1];
		return !previous || Math.hypot(p.x - previous.x, p.y - previous.y) > 2;
	});
	return points.length >= 2 ? { ...item, points } : null;
}
