// Freezing the screens: one desktopCapturer call returns every display at full resolution (the
// thumbnail IS the capture when its size is the display's, plan 7.1), plus helpers that crop it,
// draw the cursor on it and lay several displays side by side.
import path from "node:path";
import { type Display, desktopCapturer, type NativeImage, nativeImage, screen } from "electron";
import { type Bitmap, blendOver, blit, createBitmap } from "./bitmap";
import {
	allDisplaysLayout,
	dipRectToPixels,
	displayPixelSize,
	matchSourcesToDisplays,
	type Rect,
	thumbnailSizeFor,
} from "./geometry";

export interface GrabbedDisplay {
	display: Display;
	/** Physical pixels, without the cursor. */
	image: NativeImage;
}

export interface Grab {
	displays: GrabbedDisplay[];
	/** Where the cursor was when the screens were frozen, screen DIPs. */
	cursor: { x: number; y: number };
}

// getSources can hang forever where the GL stack is unavailable (see handlers.ts); a capture
// that never ends is worse than one that says it failed.
const GRAB_TIMEOUT_MS = 10_000;

/** Freezes the given displays (all by default). */
export async function grabDisplays(onlyIds?: number[]): Promise<Grab> {
	const cursor = screen.getCursorScreenPoint();
	const all = screen.getAllDisplays();
	const wanted = onlyIds ? all.filter((d) => onlyIds.includes(d.id)) : all;
	let timer: NodeJS.Timeout | undefined;
	const sources = await Promise.race([
		desktopCapturer.getSources({ types: ["screen"], thumbnailSize: thumbnailSizeFor(wanted) }),
		new Promise<never>((_, reject) => {
			timer = setTimeout(() => reject(new Error("Screen capture timed out")), GRAB_TIMEOUT_MS);
		}),
	]).finally(() => clearTimeout(timer));
	const displays = matchSourcesToDisplays(sources, all)
		.filter(({ display }) => wanted.includes(display))
		.map(({ display, source }) => {
			const expected = displayPixelSize(display);
			const size = source.thumbnail.getSize();
			// One thumbnail size serves every display, so a smaller one comes back scaled to it.
			const image =
				size.width === expected.width && size.height === expected.height
					? source.thumbnail
					: source.thumbnail.resize({ ...expected, quality: "best" });
			return { display, image };
		});
	if (displays.length === 0) throw new Error("No screen could be captured");
	return { displays, cursor };
}

export function toBitmap(image: NativeImage): Bitmap {
	const { width, height } = image.getSize();
	return { width, height, data: image.toBitmap() };
}

export function fromBitmap(bitmap: Bitmap): NativeImage {
	const buffer = Buffer.from(bitmap.data.buffer, bitmap.data.byteOffset, bitmap.data.byteLength);
	return nativeImage.createFromBitmap(buffer, { width: bitmap.width, height: bitmap.height });
}

// The built-in arrow and its hotspot (DEFAULT_CURSOR_SPRITES.arrow in src/lib/cursor/cursorThemes).
const ARROW = { file: path.join("cursors", "default", "arrow.png"), hotX: 0.1205, hotY: 0.0881 };
const CURSOR_HEIGHT_DIP = 24;

function cursorImage(scaleFactor: number): NativeImage | null {
	const image = nativeImage.createFromPath(path.join(process.env.VITE_PUBLIC ?? "", ARROW.file));
	if (image.isEmpty()) return null;
	return image.resize({ height: Math.round(CURSOR_HEIGHT_DIP * scaleFactor), quality: "best" });
}

/** The display's frame with the cursor drawn where it was at grab time. */
export function withCursor(grabbed: GrabbedDisplay, cursor: { x: number; y: number }) {
	const { bounds, scaleFactor } = grabbed.display;
	const inside =
		cursor.x >= bounds.x &&
		cursor.y >= bounds.y &&
		cursor.x < bounds.x + bounds.width &&
		cursor.y < bounds.y + bounds.height;
	const arrow = inside ? cursorImage(scaleFactor) : null;
	if (!arrow) return grabbed.image;
	const frame = toBitmap(grabbed.image);
	const sprite = toBitmap(arrow);
	blendOver(
		frame,
		sprite,
		Math.round((cursor.x - bounds.x) * scaleFactor - ARROW.hotX * sprite.width),
		Math.round((cursor.y - bounds.y) * scaleFactor - ARROW.hotY * sprite.height),
	);
	return fromBitmap(frame);
}

/** A display-relative DIP rect cut out of a grab; null when the display is gone or the rect
 *  misses it. */
export function cropGrab(
	grab: Grab,
	displayId: number,
	rect: Rect,
	includeCursor: boolean,
): NativeImage | null {
	const grabbed = grab.displays.find((g) => g.display.id === displayId);
	if (!grabbed) return null;
	const image = includeCursor ? withCursor(grabbed, grab.cursor) : grabbed.image;
	const pixels = dipRectToPixels(rect, grabbed.display.scaleFactor, image.getSize());
	return pixels ? image.crop(pixels) : null;
}

/** Every grabbed display in one image, arranged as on the desktop. */
export function composeAllDisplays(grab: Grab, includeCursor: boolean): NativeImage {
	const layout = allDisplaysLayout(grab.displays.map((g) => g.display));
	const canvas = createBitmap(layout.size.width, layout.size.height);
	for (const placement of layout.placements) {
		const grabbed = grab.displays.find((g) => g.display.id === placement.id);
		if (!grabbed) continue;
		let image = includeCursor ? withCursor(grabbed, grab.cursor) : grabbed.image;
		const size = image.getSize();
		if (size.width !== placement.rect.width || size.height !== placement.rect.height) {
			image = image.resize({
				width: placement.rect.width,
				height: placement.rect.height,
				quality: "best",
			});
		}
		blit(canvas, toBitmap(image), placement.rect.x, placement.rect.y);
	}
	return fromBitmap(canvas);
}
