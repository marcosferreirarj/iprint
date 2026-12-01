// The decisions of the scrolling capture (plan 7.4), free of Electron: when the manual mode keeps
// a frame, when the automatic mode has reached the end, and how frames become one image. The
// session (scrollSession.ts) feeds them real grabs and real wheel events.
import { type Bitmap, bitmapsDiffer, cropBitmap } from "./bitmap";

export const AUTO_SCROLL_MAX_FRAMES = 40;
export const AUTO_SCROLL_SETTLE_MS = 400;

// A wheel notch moves most pages by about 100 DIPs (three lines; browsers use 100 px).
const DIP_PER_NOTCH = 100;

/** Notches per automatic step: about half the region, so consecutive frames overlap. */
export function notchesFor(regionHeightDip: number): number {
	return Math.max(1, Math.floor(regionHeightDip / 2 / DIP_PER_NOTCH));
}

/** Manual mode polls the region. A poll becomes a frame once the content has settled (same as
 *  the poll before, so the user stopped scrolling) and differs from the last frame kept. */
export function shouldKeepFrame(
	kept: Bitmap | undefined,
	previousPoll: Bitmap | undefined,
	current: Bitmap,
): boolean {
	if (!kept) return true;
	return !!previousPoll && !bitmapsDiffer(previousPoll, current) && bitmapsDiffer(kept, current);
}

export interface AutoScrollSteps {
	grab(): Promise<Bitmap>;
	scroll(): Promise<void>;
	wait(ms: number): Promise<void>;
	isCancelled?(): boolean;
	onFrame?(count: number): void;
	maxFrames?: number;
	settleMs?: number;
}

/** Scroll, wait, grab, until a scroll changes nothing (the end) or `maxFrames`. */
export async function autoScrollFrames(steps: AutoScrollSteps, first?: Bitmap): Promise<Bitmap[]> {
	const max = steps.maxFrames ?? AUTO_SCROLL_MAX_FRAMES;
	const frames = [first ?? (await steps.grab())];
	steps.onFrame?.(frames.length);
	while (frames.length < max && !steps.isCancelled?.()) {
		await steps.scroll();
		await steps.wait(steps.settleMs ?? AUTO_SCROLL_SETTLE_MS);
		const next = await steps.grab();
		if (!bitmapsDiffer(frames[frames.length - 1], next)) break;
		frames.push(next);
		steps.onFrame?.(frames.length);
	}
	return frames;
}

/** Each frame minus the rows it shares with the one above it, then everything stacked.
 *  `findOverlap(top, bottom)` is the number of rows at the top of `bottom` that repeat the end
 *  of `top`; `stack` puts images one under the other. */
export function stitchScrollFrames(
	frames: Bitmap[],
	findOverlap: (top: Bitmap, bottom: Bitmap) => number,
	stack: (images: Bitmap[]) => Bitmap,
): Bitmap {
	const pieces = frames.map((frame, i) => {
		if (i === 0) return frame;
		const overlap = Math.min(frame.height, Math.max(0, findOverlap(frames[i - 1], frame)));
		return cropBitmap(frame, {
			x: 0,
			y: overlap,
			width: frame.width,
			height: frame.height - overlap,
		});
	});
	return stack(pieces.filter((piece) => piece.height > 0));
}
