// Pure geometry of the capture core: matching desktopCapturer sources to displays, DIP <-> pixel
// rects, the "all displays" layout and the floating button's edge snap. No Electron import, so
// every rule here is unit-tested.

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

export interface DisplayLike {
	id: number;
	bounds: Rect;
	scaleFactor: number;
}

/** Physical pixel size of a display. */
export function displayPixelSize(display: DisplayLike): Size {
	return {
		width: Math.round(display.bounds.width * display.scaleFactor),
		height: Math.round(display.bounds.height * display.scaleFactor),
	};
}

/** The thumbnail size that gives every display its full resolution in one getSources call. */
export function thumbnailSizeFor(displays: DisplayLike[]): Size {
	let width = 1;
	let height = 1;
	for (const display of displays) {
		const size = displayPixelSize(display);
		width = Math.max(width, size.width);
		height = Math.max(height, size.height);
	}
	return { width, height };
}

/** Each display's source: by `display_id`, else the source at the same position (Linux often
 *  leaves `display_id` empty). Displays without a source are left out. */
export function matchSourcesToDisplays<S extends { display_id: string }, D extends DisplayLike>(
	sources: S[],
	displays: D[],
): Array<{ display: D; source: S }> {
	const byId = displays.map((d) => sources.find((s) => s.display_id === String(d.id)));
	return displays.flatMap((display, index) => {
		const byOrder = sources[index];
		const source = byId[index] ?? (byOrder && !byId.includes(byOrder) ? byOrder : undefined);
		return source ? [{ display, source }] : [];
	});
}

/** Intersection of a rect with a bounding box, or null when they do not overlap. */
export function clampRect(rect: Rect, bounds: Rect): Rect | null {
	const x = Math.max(rect.x, bounds.x);
	const y = Math.max(rect.y, bounds.y);
	const right = Math.min(rect.x + rect.width, bounds.x + bounds.width);
	const bottom = Math.min(rect.y + rect.height, bounds.y + bounds.height);
	if (right <= x || bottom <= y) return null;
	return { x, y, width: right - x, height: bottom - y };
}

/** A display-relative DIP rect as whole pixels of that display's frame, clamped to the frame. */
export function dipRectToPixels(rect: Rect, scaleFactor: number, frame: Size): Rect | null {
	const x = Math.round(rect.x * scaleFactor);
	const y = Math.round(rect.y * scaleFactor);
	const right = Math.round((rect.x + rect.width) * scaleFactor);
	const bottom = Math.round((rect.y + rect.height) * scaleFactor);
	return clampRect({ x, y, width: right - x, height: bottom - y }, { x: 0, y: 0, ...frame });
}

/** A physical-pixel rect as DIPs, with one scale factor (X11 has a single global scale). */
export function pixelRectToDip(rect: Rect, scaleFactor: number): Rect {
	return {
		x: rect.x / scaleFactor,
		y: rect.y / scaleFactor,
		width: rect.width / scaleFactor,
		height: rect.height / scaleFactor,
	};
}

/** Where each display's frame goes in the "all displays" image. Everything is drawn at the
 *  largest scale factor, so a mixed-DPI desktop keeps its arrangement and nobody is shrunk. */
export function allDisplaysLayout(displays: DisplayLike[]): {
	size: Size;
	placements: Array<{ id: number; rect: Rect }>;
} {
	if (displays.length === 0) return { size: { width: 0, height: 0 }, placements: [] };
	const scale = Math.max(...displays.map((d) => d.scaleFactor));
	const minX = Math.min(...displays.map((d) => d.bounds.x));
	const minY = Math.min(...displays.map((d) => d.bounds.y));
	const maxX = Math.max(...displays.map((d) => d.bounds.x + d.bounds.width));
	const maxY = Math.max(...displays.map((d) => d.bounds.y + d.bounds.height));
	return {
		size: { width: Math.round((maxX - minX) * scale), height: Math.round((maxY - minY) * scale) },
		placements: displays.map((d) => ({
			id: d.id,
			rect: {
				x: Math.round((d.bounds.x - minX) * scale),
				y: Math.round((d.bounds.y - minY) * scale),
				width: Math.round(d.bounds.width * scale),
				height: Math.round(d.bounds.height * scale),
			},
		})),
	};
}

/** Fits `size` inside `max` keeping its aspect; never enlarges. */
export function fitInside(size: Size, max: Size): Size {
	const scale = Math.min(1, max.width / size.width, max.height / size.height);
	return {
		width: Math.max(1, Math.round(size.width * scale)),
		height: Math.max(1, Math.round(size.height * scale)),
	};
}

/** Moves a window's top-left so it stays inside the work area, and glues it to an edge when it
 *  ended within `threshold` of it. */
export function snapToEdge(
	position: { x: number; y: number },
	size: Size,
	workArea: Rect,
	threshold = 24,
): { x: number; y: number } {
	const maxX = workArea.x + workArea.width - size.width;
	const maxY = workArea.y + workArea.height - size.height;
	let x = Math.min(Math.max(position.x, workArea.x), maxX);
	let y = Math.min(Math.max(position.y, workArea.y), maxY);
	if (x - workArea.x <= threshold) x = workArea.x;
	else if (maxX - x <= threshold) x = maxX;
	if (y - workArea.y <= threshold) y = workArea.y;
	else if (maxY - y <= threshold) y = maxY;
	return { x: Math.round(x), y: Math.round(y) };
}
