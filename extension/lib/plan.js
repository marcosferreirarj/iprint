// Pure helpers of the full-page capture: no chrome.* or DOM here, so vitest can run them.

/** Chrome's canvas limit is ~16384 px a side (and ~268 M px in area); stay under both. */
export const MAX_CANVAS_SIDE = 16384;
export const MAX_CANVAS_AREA = 268_435_456;

/**
 * Scroll positions (CSS px) that cover the page one viewport at a time. The last one is clamped
 * so it never scrolls past the end; it then overlaps the one before it.
 */
export function planScrollPositions(pageHeight, viewportHeight) {
	if (viewportHeight <= 0) return [0];
	const last = Math.max(0, pageHeight - viewportHeight);
	const positions = [];
	for (let y = 0; y < last; y += viewportHeight) positions.push(y);
	positions.push(last);
	return positions;
}

/**
 * Where each captured frame goes in the output image(s), in device px.
 * frames: [{ scrollY (CSS px, as the page actually reported it), height (bitmap px) }]
 * Each output row comes from exactly one frame — the latest that covers it — and the result is
 * split into several images when it exceeds the canvas limit.
 * Returns [{ height, draws: [{ frame, sy, sh, dy }] }].
 */
export function layoutTiles(frames, { pageHeight, scale, width }) {
	const tops = frames.map((f) => Math.round(f.scrollY * scale));
	const lastIndex = frames.length - 1;
	const total = Math.min(
		Math.round(pageHeight * scale),
		tops[lastIndex] + frames[lastIndex].height,
	);
	const maxHeight = Math.min(MAX_CANVAS_SIDE, Math.floor(MAX_CANVAS_AREA / Math.max(1, width)));

	const ranges = frames.map((frame, i) => ({
		frame: i,
		start: tops[i],
		end: Math.min(i < lastIndex ? tops[i + 1] : total, tops[i] + frame.height, total),
	}));

	const images = [];
	for (let top = 0; top < total; top += maxHeight) {
		const bottom = Math.min(top + maxHeight, total);
		const draws = [];
		for (const r of ranges) {
			const start = Math.max(r.start, top);
			const end = Math.min(r.end, bottom);
			if (end > start)
				draws.push({ frame: r.frame, sy: start - r.start, sh: end - start, dy: start - top });
		}
		images.push({ height: bottom - top, draws });
	}
	return images;
}

const pad = (n) => String(n).padStart(2, "0");

/**
 * Download path under Downloads/iprint/: iprint_page_<host>_<timestamp>[_<part>].png.
 * kind is "page" (full page) or "visible".
 */
export function captureFileName(kind, host, date, part = 0, parts = 1) {
	const safeHost = (host || "local").replace(/[^a-z0-9.-]/gi, "_");
	const stamp =
		`${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}_` +
		`${pad(date.getHours())}-${pad(date.getMinutes())}-${pad(date.getSeconds())}`;
	const suffix = parts > 1 ? `_${part + 1}of${parts}` : "";
	return `iprint/iprint_${kind}_${safeHost}_${stamp}${suffix}.png`;
}
