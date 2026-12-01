// Pure pixel operations on 4-bytes-per-pixel bitmaps in the order Electron's
// `nativeImage.toBitmap()` gives (BGRA on Windows and Linux) and `createFromBitmap` takes back.
// Only the border colour cares about the channel order; everything else just moves bytes.

export interface Bitmap {
	width: number;
	height: number;
	data: Uint8Array;
}

export function createBitmap(width: number, height: number): Bitmap {
	return { width, height, data: new Uint8Array(width * height * 4) };
}

/** Copies `src` onto `dst` at (x, y), clipped to `dst`. */
export function blit(dst: Bitmap, src: Bitmap, x: number, y: number): void {
	const left = Math.max(0, x);
	const right = Math.min(dst.width, x + src.width);
	if (right <= left) return;
	for (let row = Math.max(0, y); row < Math.min(dst.height, y + src.height); row++) {
		const from = ((row - y) * src.width + (left - x)) * 4;
		dst.data.set(src.data.subarray(from, from + (right - left) * 4), (row * dst.width + left) * 4);
	}
}

/** Draws `src` over `dst` at (x, y), clipped. `src` is premultiplied, which is how Skia keeps a
 *  decoded PNG: out = src + dst * (1 - srcAlpha). */
export function blendOver(dst: Bitmap, src: Bitmap, x: number, y: number): void {
	for (let sy = 0; sy < src.height; sy++) {
		const dy = y + sy;
		if (dy < 0 || dy >= dst.height) continue;
		for (let sx = 0; sx < src.width; sx++) {
			const dx = x + sx;
			if (dx < 0 || dx >= dst.width) continue;
			const s = (sy * src.width + sx) * 4;
			const d = (dy * dst.width + dx) * 4;
			const inverse = 1 - src.data[s + 3] / 255;
			for (let c = 0; c < 4; c++) {
				dst.data[d + c] = Math.min(255, Math.round(src.data[s + c] + dst.data[d + c] * inverse));
			}
		}
	}
}

export function cropBitmap(
	src: Bitmap,
	rect: { x: number; y: number; width: number; height: number },
) {
	const out = createBitmap(rect.width, rect.height);
	blit(out, src, -rect.x, -rect.y);
	return out;
}

/** "#rrggbb" as the four bytes of one BGRA pixel; black when unreadable. */
export function hexToBgra(hex: string): [number, number, number, number] {
	const match = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
	const value = match ? Number.parseInt(match[1], 16) : 0;
	return [value & 0xff, (value >> 8) & 0xff, (value >> 16) & 0xff, 255];
}

/** The image framed by a solid border `width` pixels thick. */
export function addBorder(src: Bitmap, width: number, color: string): Bitmap {
	const out = createBitmap(src.width + width * 2, src.height + width * 2);
	const pixel = hexToBgra(color);
	for (let i = 0; i < out.data.length; i += 4) out.data.set(pixel, i);
	blit(out, src, width, width);
	return out;
}

/** Whether two frames show different content. A few pixels may change on their own (a blinking
 *  caret, a clock), so up to `tolerance` of the pixels may differ before it counts. */
export function bitmapsDiffer(a: Bitmap, b: Bitmap, tolerance = 0.001): boolean {
	if (a.width !== b.width || a.height !== b.height) return true;
	const allowed = Math.floor(a.width * a.height * tolerance);
	let differing = 0;
	for (let i = 0; i < a.data.length; i += 4) {
		if (
			Math.abs(a.data[i] - b.data[i]) > 16 ||
			Math.abs(a.data[i + 1] - b.data[i + 1]) > 16 ||
			Math.abs(a.data[i + 2] - b.data[i + 2]) > 16
		) {
			differing++;
			if (differing > allowed) return true;
		}
	}
	return false;
}
