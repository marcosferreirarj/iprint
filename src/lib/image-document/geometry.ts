// Pure geometry of the image document: bounds, hit-testing, moves, snapping, step numbers and the
// image operations' effect on item coordinates. No canvas, so all of it is unit-tested.
import type {
	ImageDocument,
	ImageItem,
	ImageOperation,
	ItemKind,
	ItemStyle,
	Point,
} from "./schema";

export interface Rect {
	x: number;
	y: number;
	width: number;
	height: number;
}

export interface Size {
	width: number;
	height: number;
}

export function rectFromPoints(a: Point, b: Point): Rect {
	return {
		x: Math.min(a.x, b.x),
		y: Math.min(a.y, b.y),
		width: Math.abs(b.x - a.x),
		height: Math.abs(b.y - a.y),
	};
}

export function boundsOfPoints(points: readonly Point[]): Rect {
	let minX = Number.POSITIVE_INFINITY;
	let minY = Number.POSITIVE_INFINITY;
	let maxX = Number.NEGATIVE_INFINITY;
	let maxY = Number.NEGATIVE_INFINITY;
	for (const p of points) {
		minX = Math.min(minX, p.x);
		minY = Math.min(minY, p.y);
		maxX = Math.max(maxX, p.x);
		maxY = Math.max(maxY, p.y);
	}
	if (minX > maxX) return { x: 0, y: 0, width: 0, height: 0 };
	return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

const PATH_KINDS: ReadonlySet<ItemKind> = new Set(["polygon", "freehand", "highlighter"]);

/** The points the resize frame (8 handles) acts on; empty for kinds edited by point handles only. */
export function frameIndices(item: ImageItem): number[] {
	if (item.kind === "arrow" || item.kind === "step") return [];
	if (PATH_KINDS.has(item.kind)) return item.points.map((_, i) => i);
	return [0, 1];
}

/** Points dragged one by one: arrow ends (and its control when curved), a step's connector
 *  target, a balloon's tail, a magnifier's source corners. */
export function pointHandleIndices(item: ImageItem): number[] {
	switch (item.kind) {
		case "arrow":
			return item.style.curved ? [0, 1, 2] : [0, 1];
		case "step":
			return item.style.connector ? [1] : [];
		case "balloon":
			return [2];
		case "magnifier":
			return [2, 3];
		default:
			return [];
	}
}

export function stepRadius(style: ItemStyle): number {
	return Math.max(8, style.fontSize * 0.75);
}

/** The points that shape the item as drawn (an unused control or target is ignored). */
function shapePoints(item: ImageItem): Point[] {
	if (item.kind === "arrow") return item.style.curved ? item.points : item.points.slice(0, 2);
	if (item.kind === "step") return item.style.connector ? item.points : item.points.slice(0, 1);
	return item.points;
}

export function itemBounds(item: ImageItem): Rect {
	const box = boundsOfPoints(shapePoints(item));
	let pad = 0;
	if (item.kind === "step") pad = stepRadius(item.style);
	else if (item.kind === "arrow" || PATH_KINDS.has(item.kind)) pad = item.style.thickness / 2;
	return {
		x: box.x - pad,
		y: box.y - pad,
		width: box.width + pad * 2,
		height: box.height + pad * 2,
	};
}

/** The frame the 8 resize handles sit on, in item coordinates. */
export function frameRect(item: ImageItem): Rect {
	return boundsOfPoints(frameIndices(item).map((i) => item.points[i]));
}

export function distanceToSegment(p: Point, a: Point, b: Point): number {
	const dx = b.x - a.x;
	const dy = b.y - a.y;
	const lengthSq = dx * dx + dy * dy;
	const t =
		lengthSq === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lengthSq));
	return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** A quadratic curve as a polyline, for hit-testing and bounds. */
export function quadraticPoints(from: Point, control: Point, to: Point, segments = 24): Point[] {
	const out: Point[] = [];
	for (let i = 0; i <= segments; i++) {
		const t = i / segments;
		const u = 1 - t;
		out.push({
			x: u * u * from.x + 2 * u * t * control.x + t * t * to.x,
			y: u * u * from.y + 2 * u * t * control.y + t * t * to.y,
		});
	}
	return out;
}

function distanceToPolyline(p: Point, points: readonly Point[]): number {
	if (points.length === 1) return Math.hypot(p.x - points[0].x, p.y - points[0].y);
	let best = Number.POSITIVE_INFINITY;
	for (let i = 1; i < points.length; i++) {
		best = Math.min(best, distanceToSegment(p, points[i - 1], points[i]));
	}
	return best;
}

function insideRect(p: Point, r: Rect, pad = 0): boolean {
	return (
		p.x >= r.x - pad &&
		p.x <= r.x + r.width + pad &&
		p.y >= r.y - pad &&
		p.y <= r.y + r.height + pad
	);
}

function insidePolygon(p: Point, points: readonly Point[]): boolean {
	let inside = false;
	for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
		const a = points[i];
		const b = points[j];
		if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) {
			inside = !inside;
		}
	}
	return inside;
}

function insideEllipse(p: Point, r: Rect, pad: number): boolean {
	const rx = r.width / 2 + pad;
	const ry = r.height / 2 + pad;
	if (rx <= 0 || ry <= 0) return false;
	const nx = (p.x - (r.x + r.width / 2)) / rx;
	const ny = (p.y - (r.y + r.height / 2)) / ry;
	return nx * nx + ny * ny <= 1;
}

export function hitItem(item: ImageItem, p: Point, tolerance: number): boolean {
	const reach = item.style.thickness / 2 + tolerance;
	switch (item.kind) {
		case "arrow": {
			const [from, to, control] = item.points;
			const line = item.style.curved ? quadraticPoints(from, control, to) : [from, to];
			return distanceToPolyline(p, line) <= reach;
		}
		case "freehand":
		case "highlighter":
			return distanceToPolyline(p, item.points) <= reach;
		case "polygon":
			return (
				insidePolygon(p, item.points) ||
				distanceToPolyline(p, [...item.points, item.points[0]]) <= reach
			);
		case "ellipse":
			return insideEllipse(p, rectFromPoints(item.points[0], item.points[1]), tolerance);
		case "step": {
			const [centre, target] = item.points;
			if (Math.hypot(p.x - centre.x, p.y - centre.y) <= stepRadius(item.style) + tolerance) {
				return true;
			}
			return item.style.connector && distanceToSegment(p, centre, target) <= reach;
		}
		case "magnifier":
			return (
				insideEllipse(p, rectFromPoints(item.points[0], item.points[1]), tolerance) ||
				insideRect(p, rectFromPoints(item.points[2], item.points[3]), tolerance)
			);
		case "balloon":
			return (
				insideRect(p, rectFromPoints(item.points[0], item.points[1]), tolerance) ||
				Math.hypot(p.x - item.points[2].x, p.y - item.points[2].y) <= tolerance * 2
			);
		default:
			return insideRect(p, rectFromPoints(item.points[0], item.points[1]), tolerance);
	}
}

/** The topmost item under `p` (items draw in order, so the last one wins), or null. */
export function hitTest(items: readonly ImageItem[], p: Point, tolerance = 4): ImageItem | null {
	for (let i = items.length - 1; i >= 0; i--) {
		if (hitItem(items[i], p, tolerance)) return items[i];
	}
	return null;
}

export function translateItem(item: ImageItem, dx: number, dy: number): ImageItem {
	return { ...item, points: item.points.map((p) => ({ x: p.x + dx, y: p.y + dy })) };
}

/** Maps the frame points from their current frame onto `to` (resize by handle). */
export function resizeFrame(item: ImageItem, to: Rect): ImageItem {
	const from = frameRect(item);
	const indices = new Set(frameIndices(item));
	const sx = from.width === 0 ? 1 : to.width / from.width;
	const sy = from.height === 0 ? 1 : to.height / from.height;
	return {
		...item,
		points: item.points.map((p, i) =>
			indices.has(i) ? { x: to.x + (p.x - from.x) * sx, y: to.y + (p.y - from.y) * sy } : p,
		),
	};
}

/** Copies of the items with `ids`, given fresh ids and moved by `offset`, in document order. */
export function duplicateItems(
	items: readonly ImageItem[],
	ids: ReadonlySet<string>,
	offset: Point,
	newId: () => string,
): ImageItem[] {
	return items
		.filter((item) => ids.has(item.id))
		.map((item) => ({ ...translateItem(item, offset.x, offset.y), id: newId() }));
}

/** Step numbers follow the steps' order in the document, so deleting or reordering a step
 *  renumbers the others with no stored counter to fall out of date. */
export function stepNumbers(items: readonly ImageItem[]): Map<string, number> {
	const numbers = new Map<string, number>();
	for (const item of items) {
		if (item.kind === "step") numbers.set(item.id, numbers.size + 1);
	}
	return numbers;
}

/**
 * The end of a drag with the constraint key held: a square for box kinds, a 45° multiple for
 * arrows. Other kinds are returned unchanged.
 */
export function constrainDrag(kind: ItemKind, start: Point, end: Point): Point {
	const dx = end.x - start.x;
	const dy = end.y - start.y;
	if (kind === "arrow" || kind === "step") {
		const length = Math.hypot(dx, dy);
		const angle = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
		return { x: start.x + Math.cos(angle) * length, y: start.y + Math.sin(angle) * length };
	}
	if (PATH_KINDS.has(kind)) return end;
	const side = Math.max(Math.abs(dx), Math.abs(dy));
	return { x: start.x + Math.sign(dx || 1) * side, y: start.y + Math.sign(dy || 1) * side };
}

export interface SnapResult {
	dx: number;
	dy: number;
	/** Guide lines to show, in document coordinates. */
	guides: { x: number[]; y: number[] };
}

/**
 * Magnetic alignment of a moving box: the move `(dx, dy)` is adjusted so the box's left, centre or
 * right (top, middle or bottom) lands on the closest such line of a target, when one is within
 * `threshold`. Each axis snaps on its own.
 */
export function snapMove(
	moving: Rect,
	dx: number,
	dy: number,
	targets: readonly Rect[],
	threshold: number,
): SnapResult {
	const axis = (start: number, size: number, delta: number, lines: number[]) => {
		let best: { offset: number; line: number } | null = null;
		for (const edge of [start, start + size / 2, start + size]) {
			for (const line of lines) {
				const offset = line - (edge + delta);
				if (Math.abs(offset) <= threshold && (!best || Math.abs(offset) < Math.abs(best.offset))) {
					best = { offset, line };
				}
			}
		}
		return best;
	};
	const xs = targets.flatMap((t) => [t.x, t.x + t.width / 2, t.x + t.width]);
	const ys = targets.flatMap((t) => [t.y, t.y + t.height / 2, t.y + t.height]);
	const snapX = axis(moving.x, moving.width, dx, xs);
	const snapY = axis(moving.y, moving.height, dy, ys);
	return {
		dx: dx + (snapX?.offset ?? 0),
		dy: dy + (snapY?.offset ?? 0),
		guides: { x: snapX ? [snapX.line] : [], y: snapY ? [snapY.line] : [] },
	};
}

// ---- image operations -------------------------------------------------------------------------

export function operationSize(size: Size, op: ImageOperation): Size {
	switch (op.type) {
		case "crop":
			return { width: Math.round(op.width), height: Math.round(op.height) };
		case "rotate":
			return op.angle === 180 ? size : { width: size.height, height: size.width };
		case "cutout": {
			const removed = Math.max(0, op.to - op.from);
			return op.axis === "rows"
				? { width: size.width, height: Math.max(1, size.height - removed) }
				: { width: Math.max(1, size.width - removed), height: size.height };
		}
		case "resize":
		case "canvas":
			return { width: op.width, height: op.height };
	}
}

/** Where a point of the image before `op` (of `size`) lands after it. */
export function mapPoint(op: ImageOperation, size: Size, p: Point): Point {
	switch (op.type) {
		case "crop":
			return { x: p.x - op.x, y: p.y - op.y };
		case "rotate":
			if (op.angle === 90) return { x: size.height - p.y, y: p.x };
			if (op.angle === 180) return { x: size.width - p.x, y: size.height - p.y };
			return { x: p.y, y: size.width - p.x };
		case "cutout": {
			const removed = op.to - op.from;
			const shift = (v: number) => (v >= op.to ? v - removed : v > op.from ? op.from : v);
			return op.axis === "rows" ? { x: p.x, y: shift(p.y) } : { x: shift(p.x), y: p.y };
		}
		case "resize":
			return { x: (p.x * op.width) / size.width, y: (p.y * op.height) / size.height };
		case "canvas":
			return { x: p.x + op.offsetX, y: p.y + op.offsetY };
	}
}

/** The size of the image the items are drawn on: the original after every operation. */
export function documentSize(document: Pick<ImageDocument, "image" | "operations">): Size {
	return document.operations.reduce<Size>((size, op) => operationSize(size, op), {
		width: document.image.width,
		height: document.image.height,
	});
}

/** Records `op` and moves every item with the pixels under it. */
export function applyOperation(document: ImageDocument, op: ImageOperation): ImageDocument {
	const size = documentSize(document);
	return {
		...document,
		operations: [...document.operations, op],
		items: document.items.map((item) => ({
			...item,
			points: item.points.map((p) => mapPoint(op, size, p)),
		})),
	};
}

/**
 * The canvas grown (or shrunk back) so every stamp fits, filled white: a pasted image sits beside
 * or below the screenshot. Only the `auto` canvas op it added itself, always the last op, is ever
 * redone. `keepFrame`: give up rather than move the origin (mid-drag, it would shift under the
 * pointer).
 */
export function fitCanvas(document: ImageDocument, keepFrame = false): ImageDocument {
	const last = document.operations.at(-1);
	const old = last?.type === "canvas" && last.auto ? last : null;
	const base = old
		? {
				...document,
				operations: document.operations.slice(0, -1),
				items: document.items.map((item) => translateItem(item, -old.offsetX, -old.offsetY)),
			}
		: document;
	const size = documentSize(base);
	let [left, top, right, bottom] = [0, 0, size.width, size.height];
	for (const item of base.items) {
		if (item.kind !== "stamp") continue;
		const box = itemBounds(item);
		left = Math.min(left, Math.floor(box.x));
		top = Math.min(top, Math.floor(box.y));
		right = Math.max(right, Math.ceil(box.x + box.width));
		bottom = Math.max(bottom, Math.ceil(box.y + box.height));
	}
	const width = right - left;
	const height = bottom - top;
	const offsetX = -left;
	const offsetY = -top;
	const same = old
		? old.width === width &&
			old.height === height &&
			old.offsetX === offsetX &&
			old.offsetY === offsetY
		: width === size.width && height === size.height;
	if (same || (keepFrame && (offsetX !== (old?.offsetX ?? 0) || offsetY !== (old?.offsetY ?? 0))))
		return document;
	if (width === size.width && height === size.height) return base;
	return applyOperation(base, {
		type: "canvas",
		width,
		height,
		offsetX,
		offsetY,
		background: "#ffffff",
		auto: true,
	});
}

/** `fitCanvas` for any edit, but only once a paste made the canvas fit its images: a cursor stamp
 *  at the edge of a plain screenshot never grows it. */
export function refitCanvas(document: ImageDocument, keepFrame = false): ImageDocument {
	const last = document.operations.at(-1);
	return last?.type === "canvas" && last.auto ? fitCanvas(document, keepFrame) : document;
}
