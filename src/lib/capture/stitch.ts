// Joining screenshots (plan 7.4): side by side or one under the other, and finding how much two
// consecutive frames of a scrolling capture overlap. Pure, on straight RGBA buffers, so the main
// process (gallery) and the renderer (capture overlay) share it.

export interface RgbaImage {
	width: number;
	height: number;
	/** width * height * 4 bytes, RGBA, row by row. */
	data: Uint8ClampedArray;
}

export interface StitchOptions {
	/** Fills what the smaller images leave uncovered. Default opaque white. */
	background?: [number, number, number, number];
	/** Where a narrower (vertical) or shorter (horizontal) image sits across. Default "start". */
	align?: "start" | "center";
}

export function stitchImages(
	images: readonly RgbaImage[],
	direction: "vertical" | "horizontal",
	options: StitchOptions = {},
): RgbaImage {
	if (images.length === 0) throw new Error("Nothing to stitch");
	const vertical = direction === "vertical";
	const width = vertical
		? Math.max(...images.map((i) => i.width))
		: images.reduce((sum, i) => sum + i.width, 0);
	const height = vertical
		? images.reduce((sum, i) => sum + i.height, 0)
		: Math.max(...images.map((i) => i.height));
	const data = new Uint8ClampedArray(width * height * 4);
	const [r, g, b, a] = options.background ?? [255, 255, 255, 255];
	for (let i = 0; i < data.length; i += 4) {
		data[i] = r;
		data[i + 1] = g;
		data[i + 2] = b;
		data[i + 3] = a;
	}

	let offset = 0;
	for (const image of images) {
		const across = vertical ? width - image.width : height - image.height;
		const shift = options.align === "center" ? Math.floor(across / 2) : 0;
		const x0 = vertical ? shift : offset;
		const y0 = vertical ? offset : shift;
		const rowBytes = image.width * 4;
		for (let y = 0; y < image.height; y++) {
			const from = y * rowBytes;
			data.set(image.data.subarray(from, from + rowBytes), ((y0 + y) * width + x0) * 4);
		}
		offset += vertical ? image.height : image.width;
	}
	return { width, height, data };
}

export interface OverlapOptions {
	/** Largest per-bin difference (0-255, of a row's averaged colour) still counted as equal. */
	tolerance?: number;
	/** Share of rows in the overlap allowed to differ: a blinking caret, an animated spinner. */
	mismatchRatio?: number;
	/** Shorter overlaps are ignored as coincidence. */
	minOverlap?: number;
}

/** Bins a row is averaged into: cheap to compare, and averaging absorbs pixel noise. */
const BINS = 32;

/** One signature per row: the mean R, G and B of each of BINS horizontal bins. */
function rowSignatures(image: RgbaImage): Float32Array {
	const { width, height, data } = image;
	const sigs = new Float32Array(height * BINS * 3);
	const counts = new Uint32Array(BINS);
	for (let x = 0; x < width; x++) counts[Math.floor((x * BINS) / width)]++;
	for (let y = 0; y < height; y++) {
		const base = y * BINS * 3;
		for (let x = 0; x < width; x++) {
			const bin = base + Math.floor((x * BINS) / width) * 3;
			const p = (y * width + x) * 4;
			sigs[bin] += data[p];
			sigs[bin + 1] += data[p + 1];
			sigs[bin + 2] += data[p + 2];
		}
		for (let bin = 0; bin < BINS; bin++) {
			const n = counts[bin] || 1;
			sigs[base + bin * 3] /= n;
			sigs[base + bin * 3 + 1] /= n;
			sigs[base + bin * 3 + 2] /= n;
		}
	}
	return sigs;
}

function rowsEqual(a: Float32Array, rowA: number, b: Float32Array, rowB: number, tol: number) {
	const pa = rowA * BINS * 3;
	const pb = rowB * BINS * 3;
	for (let i = 0; i < BINS * 3; i++) {
		if (Math.abs(a[pa + i] - b[pb + i]) > tol) return false;
	}
	return true;
}

/** A row of one colour (a blank margin) says nothing about where it came from. */
function rowIsFlat(sigs: Float32Array, row: number, tol: number) {
	const p = row * BINS * 3;
	for (let c = 0; c < 3; c++) {
		let min = 255;
		let max = 0;
		for (let bin = 0; bin < BINS; bin++) {
			const v = sigs[p + bin * 3 + c];
			if (v < min) min = v;
			if (v > max) max = v;
		}
		if (max - min > tol) return false;
	}
	return true;
}

/**
 * How many rows at the top of `bottom` are already in `top`, for a scrolling capture where
 * `bottom` was taken after scrolling down: a fixed header both frames share (detected as the
 * leading rows that are equal at the same position) plus the band that repeats the end of `top`.
 * Drop that many rows from `bottom` before appending it. 0 when nothing matches, `bottom.height`
 * when `bottom` brings nothing new. Frames of different widths never match.
 */
export function findVerticalOverlap(
	top: RgbaImage,
	bottom: RgbaImage,
	options: OverlapOptions = {},
): number {
	const tol = options.tolerance ?? 8;
	const mismatchRatio = options.mismatchRatio ?? 0.05;
	const minOverlap = Math.max(1, options.minOverlap ?? 4);
	if (top.width !== bottom.width || top.height === 0 || bottom.height === 0) return 0;

	const a = rowSignatures(top);
	const b = rowSignatures(bottom);
	let header = 0;
	const shorter = Math.min(top.height, bottom.height);
	while (header < shorter && rowsEqual(a, header, b, header, tol)) header++;
	if (header === bottom.height) return bottom.height;

	const flat = new Uint8Array(bottom.height);
	for (let y = 0; y < bottom.height; y++) flat[y] = rowIsFlat(b, y, tol) ? 1 : 0;

	// A blank band that looked like a shared header can hide a real overlap starting at row 0.
	for (const skip of header > 0 ? [header, 0] : [0]) {
		const maxK = Math.min(bottom.height - skip, top.height - skip);
		for (let k = maxK; k >= minOverlap; k--) {
			const allowed = Math.floor(k * mismatchRatio);
			let misses = 0;
			let informative = false;
			let y = 0;
			for (; y < k; y++) {
				if (!rowsEqual(b, skip + y, a, top.height - k + y, tol)) {
					if (++misses > allowed) break;
				} else if (!flat[skip + y]) informative = true;
			}
			if (y === k && informative) return skip + k;
		}
	}
	return 0;
}
