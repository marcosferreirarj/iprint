// Canvas 2D renderer of an image document. The editor's view and the flattened export both come
// from `renderDocument`, so what is saved is what was on screen. Drawing ideas (arrow heads,
// CJK-aware wrapping, sampled blur/mosaic) follow src/lib/exporter/annotationRenderer.ts.
import { applyMosaicToImageData } from "@/lib/blurEffects";
import {
	documentSize,
	operationSize,
	type Rect,
	rectFromPoints,
	type Size,
	stepNumbers,
	stepRadius,
} from "./geometry";
import type {
	ArrowHead,
	ImageDocument,
	ImageEffects,
	ImageItem,
	ImageOperation,
	ItemStyle,
	Point,
} from "./schema";

export type CanvasFactory = (width: number, height: number) => HTMLCanvasElement;

export const createCanvas: CanvasFactory = (width, height) => {
	const canvas = document.createElement("canvas");
	canvas.width = Math.max(1, Math.round(width));
	canvas.height = Math.max(1, Math.round(height));
	return canvas;
};

function context(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
	const ctx = canvas.getContext("2d");
	if (!ctx) throw new Error("Canvas 2D is unavailable");
	return ctx;
}

// ---- base image + operations ------------------------------------------------------------------

function applyOperationToCanvas(
	source: HTMLCanvasElement,
	op: ImageOperation,
	factory: CanvasFactory,
): HTMLCanvasElement {
	const size = { width: source.width, height: source.height };
	const next = operationSize(size, op);
	const out = factory(next.width, next.height);
	const ctx = context(out);
	switch (op.type) {
		case "crop":
			ctx.drawImage(source, -op.x, -op.y);
			break;
		case "rotate":
			ctx.translate(out.width / 2, out.height / 2);
			ctx.rotate((op.angle * Math.PI) / 180);
			ctx.drawImage(source, -size.width / 2, -size.height / 2);
			break;
		case "cutout": {
			const removed = Math.max(0, op.to - op.from);
			if (op.axis === "rows") {
				ctx.drawImage(source, 0, 0, size.width, op.from, 0, 0, size.width, op.from);
				const rest = size.height - op.to;
				if (rest > 0) {
					ctx.drawImage(source, 0, op.to, size.width, rest, 0, op.to - removed, size.width, rest);
				}
			} else {
				ctx.drawImage(source, 0, 0, op.from, size.height, 0, 0, op.from, size.height);
				const rest = size.width - op.to;
				if (rest > 0) {
					ctx.drawImage(source, op.to, 0, rest, size.height, op.to - removed, 0, rest, size.height);
				}
			}
			break;
		}
		case "resize":
			ctx.imageSmoothingQuality = "high";
			ctx.drawImage(source, 0, 0, next.width, next.height);
			break;
		case "canvas":
			ctx.fillStyle = op.background;
			ctx.fillRect(0, 0, next.width, next.height);
			ctx.drawImage(source, op.offsetX, op.offsetY);
			break;
	}
	return out;
}

/** The original image with every operation applied: what items are drawn on. */
export function renderBase(
	image: CanvasImageSource,
	document: Pick<ImageDocument, "image" | "operations">,
	factory: CanvasFactory = createCanvas,
): HTMLCanvasElement {
	const start = factory(document.image.width, document.image.height);
	context(start).drawImage(image, 0, 0);
	return document.operations.reduce(
		(canvas, op) => applyOperationToCanvas(canvas, op, factory),
		start,
	);
}

// ---- text -------------------------------------------------------------------------------------

// Han/Hiragana/Katakana/Hangul: CJK has no spaces between words, so each character may break.
const CJK_CHAR = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;

function tokenize(line: string): string[] {
	const tokens: string[] = [];
	let buffer = "";
	const flush = () => {
		if (buffer) tokens.push(...buffer.split(/(\s+)/).filter((s) => s.length > 0));
		buffer = "";
	};
	for (const ch of Array.from(line)) {
		if (CJK_CHAR.test(ch)) {
			flush();
			tokens.push(ch);
		} else {
			buffer += ch;
		}
	}
	flush();
	return tokens;
}

/** Splits text into lines no wider than `maxWidth`, breaking at spaces, or anywhere in CJK. */
export function wrapText(text: string, maxWidth: number, measure: (s: string) => number): string[] {
	const lines: string[] = [];
	for (const raw of text.split("\n")) {
		let current = "";
		for (const token of tokenize(raw)) {
			const candidate = current + token;
			if (current && measure(candidate) > maxWidth) {
				lines.push(current.trimEnd());
				current = token.trimStart();
			} else {
				current = candidate;
			}
		}
		lines.push(current);
	}
	return lines;
}

export function fontString(style: ItemStyle, size = style.fontSize): string {
	return `${style.italic ? "italic " : ""}${style.bold ? "bold " : ""}${size}px "${style.fontFamily}", sans-serif`;
}

function drawTextBlock(
	ctx: CanvasRenderingContext2D,
	text: string,
	box: Rect,
	style: ItemStyle,
	padding: number,
	verticalCenter: boolean,
) {
	ctx.font = fontString(style);
	ctx.textBaseline = "top";
	ctx.textAlign = "left";
	const lineHeight = style.fontSize * 1.25;
	const lines = wrapText(
		text,
		Math.max(1, box.width - padding * 2),
		(s) => ctx.measureText(s).width,
	);
	const total = lines.length * lineHeight;
	let y = verticalCenter ? box.y + (box.height - total) / 2 : box.y + padding;
	for (const line of lines) {
		const width = ctx.measureText(line).width;
		const x =
			style.align === "center"
				? box.x + (box.width - width) / 2
				: style.align === "right"
					? box.x + box.width - padding - width
					: box.x + padding;
		if (style.glow) {
			ctx.save();
			ctx.shadowColor = "transparent";
			ctx.strokeStyle = "rgba(255,255,255,0.9)";
			ctx.lineJoin = "round";
			ctx.lineWidth = Math.max(2, style.fontSize * 0.22);
			ctx.strokeText(line, x, y);
			ctx.restore();
		}
		ctx.fillStyle = style.textColor;
		ctx.fillText(line, x, y);
		if (style.underline && line) {
			ctx.fillRect(x, y + style.fontSize * 1.05, width, Math.max(1, style.fontSize / 14));
		}
		y += lineHeight;
	}
}

// ---- shapes -----------------------------------------------------------------------------------

function applyShadow(ctx: CanvasRenderingContext2D, style: ItemStyle) {
	if (!style.shadow) return;
	ctx.shadowColor = "rgba(0,0,0,0.45)";
	ctx.shadowBlur = 4 + style.thickness;
	ctx.shadowOffsetX = 2;
	ctx.shadowOffsetY = 2;
}

const visible = (color: string) => color !== "transparent" && color !== "";

function fillAndStroke(ctx: CanvasRenderingContext2D, style: ItemStyle) {
	if (visible(style.fill)) {
		ctx.fillStyle = style.fill;
		ctx.fill();
		ctx.shadowColor = "transparent";
	}
	if (style.thickness > 0) {
		ctx.strokeStyle = style.color;
		ctx.lineWidth = style.thickness;
		ctx.stroke();
	}
}

function polyline(ctx: CanvasRenderingContext2D, points: readonly Point[]) {
	ctx.beginPath();
	ctx.moveTo(points[0].x, points[0].y);
	for (const p of points.slice(1)) ctx.lineTo(p.x, p.y);
	if (points.length === 1) ctx.lineTo(points[0].x + 0.01, points[0].y);
}

export function arrowHeadLength(thickness: number): number {
	return Math.max(10, thickness * 3.5);
}

function drawHead(
	ctx: CanvasRenderingContext2D,
	head: ArrowHead,
	tip: Point,
	from: Point,
	style: ItemStyle,
) {
	if (head === "none") return;
	const angle = Math.atan2(tip.y - from.y, tip.x - from.x);
	const length = arrowHeadLength(style.thickness);
	const wing = (side: number) => ({
		x: tip.x - length * Math.cos(angle + side * 0.5),
		y: tip.y - length * Math.sin(angle + side * 0.5),
	});
	ctx.beginPath();
	if (head === "circle") {
		ctx.arc(tip.x, tip.y, Math.max(4, style.thickness * 1.5), 0, Math.PI * 2);
		ctx.fill();
		return;
	}
	const left = wing(1);
	const right = wing(-1);
	ctx.moveTo(left.x, left.y);
	ctx.lineTo(tip.x, tip.y);
	ctx.lineTo(right.x, right.y);
	if (head === "triangle") {
		ctx.closePath();
		ctx.fill();
	} else {
		ctx.stroke();
	}
}

/** Pulls a shaft end back under a triangle head, so the round cap never pokes through its tip. */
function shaftEnd(tip: Point, from: Point, head: ArrowHead, thickness: number): Point {
	if (head !== "triangle") return tip;
	const length = Math.hypot(tip.x - from.x, tip.y - from.y);
	if (length === 0) return tip;
	const back = Math.min(length / 2, arrowHeadLength(thickness) * 0.7);
	return {
		x: tip.x - ((tip.x - from.x) / length) * back,
		y: tip.y - ((tip.y - from.y) / length) * back,
	};
}

function drawArrow(ctx: CanvasRenderingContext2D, item: ImageItem) {
	const { style } = item;
	const [from, to, control] = item.points;
	const towardEnd = style.curved ? control : from;
	const towardStart = style.curved ? control : to;
	const start = shaftEnd(from, towardStart, style.headStart, style.thickness);
	const end = shaftEnd(to, towardEnd, style.headEnd, style.thickness);
	ctx.strokeStyle = style.color;
	ctx.fillStyle = style.color;
	ctx.lineWidth = style.thickness;
	ctx.lineCap = "round";
	ctx.lineJoin = "round";
	ctx.beginPath();
	ctx.moveTo(start.x, start.y);
	if (style.curved) ctx.quadraticCurveTo(control.x, control.y, end.x, end.y);
	else ctx.lineTo(end.x, end.y);
	ctx.stroke();
	drawHead(ctx, style.headEnd, to, towardEnd, style);
	drawHead(ctx, style.headStart, from, towardStart, style);
}

/** Where a balloon's tail meets its box: the box edge nearest to the tail tip. */
export function balloonTailBase(box: Rect, tip: Point): { a: Point; b: Point } {
	const cx = box.x + box.width / 2;
	const cy = box.y + box.height / 2;
	const half = Math.max(4, Math.min(box.width, box.height) * 0.12);
	const dx = (tip.x - cx) / Math.max(1, box.width);
	const dy = (tip.y - cy) / Math.max(1, box.height);
	const clampX = (v: number) => Math.max(box.x + half, Math.min(box.x + box.width - half, v));
	const clampY = (v: number) => Math.max(box.y + half, Math.min(box.y + box.height - half, v));
	if (Math.abs(dy) >= Math.abs(dx)) {
		const y = dy > 0 ? box.y + box.height : box.y;
		const x = clampX(cx + (tip.x - cx) * 0.4);
		return { a: { x: x - half, y }, b: { x: x + half, y } };
	}
	const x = dx > 0 ? box.x + box.width : box.x;
	const y = clampY(cy + (tip.y - cy) * 0.4);
	return { a: { x, y: y - half }, b: { x, y: y + half } };
}

function boxPath(ctx: CanvasRenderingContext2D, box: Rect, radius: number) {
	ctx.beginPath();
	ctx.roundRect(
		box.x,
		box.y,
		box.width,
		box.height,
		Math.min(radius, box.width / 2, box.height / 2),
	);
}

function drawBalloon(ctx: CanvasRenderingContext2D, item: ImageItem) {
	const { style } = item;
	const box = rectFromPoints(item.points[0], item.points[1]);
	const tip = item.points[2];
	const { a, b } = balloonTailBase(box, tip);
	const tail = () => {
		ctx.beginPath();
		ctx.moveTo(a.x, a.y);
		ctx.lineTo(tip.x, tip.y);
		ctx.lineTo(b.x, b.y);
		ctx.closePath();
	};
	// Strokes first at twice the width, then the fills cover their inner halves: the outline
	// stays and the seam between box and tail disappears.
	if (style.thickness > 0) {
		ctx.strokeStyle = style.color;
		ctx.lineWidth = style.thickness * 2;
		ctx.lineJoin = "round";
		boxPath(ctx, box, style.radius);
		ctx.stroke();
		tail();
		ctx.stroke();
		ctx.shadowColor = "transparent";
	}
	ctx.fillStyle = visible(style.fill) ? style.fill : "#ffffff";
	boxPath(ctx, box, style.radius);
	ctx.fill();
	tail();
	ctx.fill();
	drawTextBlock(ctx, item.text, box, style, 10 + style.thickness, true);
}

type PathCommand =
	| ["M", number, number]
	| ["L", number, number]
	| ["Q", number, number, number, number];

/**
 * A bracket spanning the longer side of the dragged box. Its ends sit on the side where the drag
 * started and it points toward where the drag ended, so dragging the other way flips it.
 */
export function bracketPath(a: Point, b: Point, shape: "square" | "curly"): PathCommand[] {
	const vertical = Math.abs(b.y - a.y) >= Math.abs(b.x - a.x);
	// u runs along the bracket, v across it; `map` turns (u, v) back into x/y.
	const [u0, u1] = vertical
		? [Math.min(a.y, b.y), Math.max(a.y, b.y)]
		: [Math.min(a.x, b.x), Math.max(a.x, b.x)];
	const [v0, v1] = vertical ? [a.x, b.x] : [a.y, b.y];
	const map = (u: number, v: number): [number, number] => (vertical ? [v, u] : [u, v]);
	if (shape === "square") {
		return [
			["M", ...map(u0, v0)],
			["L", ...map(u0, v1)],
			["L", ...map(u1, v1)],
			["L", ...map(u1, v0)],
		];
	}
	const vm = (v0 + v1) / 2;
	const um = (u0 + u1) / 2;
	const q = Math.min(Math.abs(v1 - v0), (u1 - u0) / 4);
	return [
		["M", ...map(u0, v0)],
		["Q", ...map(u0, vm), ...map(u0 + q, vm)],
		["L", ...map(um - q, vm)],
		["Q", ...map(um, vm), ...map(um, v1)],
		["Q", ...map(um, vm), ...map(um + q, vm)],
		["L", ...map(u1 - q, vm)],
		["Q", ...map(u1, vm), ...map(u1, v0)],
	];
}

function tracePath(ctx: CanvasRenderingContext2D, commands: readonly PathCommand[]) {
	ctx.beginPath();
	for (const command of commands) {
		if (command[0] === "M") ctx.moveTo(command[1], command[2]);
		else if (command[0] === "L") ctx.lineTo(command[1], command[2]);
		else ctx.quadraticCurveTo(command[1], command[2], command[3], command[4]);
	}
}

/** Pixel-aligned intersection of `box` with the canvas, or null when nothing is left. */
function clampToCanvas(box: Rect, canvas: { width: number; height: number }): Rect | null {
	const x = Math.max(0, Math.floor(box.x));
	const y = Math.max(0, Math.floor(box.y));
	const right = Math.min(canvas.width, Math.ceil(box.x + box.width));
	const bottom = Math.min(canvas.height, Math.ceil(box.y + box.height));
	return right > x && bottom > y ? { x, y, width: right - x, height: bottom - y } : null;
}

function drawBlur(ctx: CanvasRenderingContext2D, item: ImageItem, factory: CanvasFactory) {
	const box = clampToCanvas(rectFromPoints(item.points[0], item.points[1]), ctx.canvas);
	if (!box) return;
	const radius = item.style.intensity;
	// Sample beyond the box so its edges blur into real pixels, not into transparency.
	const sample = clampToCanvas(
		{
			x: box.x - radius * 2,
			y: box.y - radius * 2,
			width: box.width + radius * 4,
			height: box.height + radius * 4,
		},
		ctx.canvas,
	);
	if (!sample) return;
	const scratch = factory(sample.width, sample.height);
	const scratchCtx = context(scratch);
	scratchCtx.filter = `blur(${radius}px)`;
	scratchCtx.drawImage(
		ctx.canvas,
		sample.x,
		sample.y,
		sample.width,
		sample.height,
		0,
		0,
		sample.width,
		sample.height,
	);
	ctx.save();
	ctx.beginPath();
	ctx.rect(box.x, box.y, box.width, box.height);
	ctx.clip();
	ctx.drawImage(scratch, sample.x, sample.y);
	ctx.restore();
}

function drawMosaic(ctx: CanvasRenderingContext2D, item: ImageItem) {
	const box = clampToCanvas(rectFromPoints(item.points[0], item.points[1]), ctx.canvas);
	if (!box) return;
	const pixels = ctx.getImageData(box.x, box.y, box.width, box.height);
	ctx.putImageData(applyMosaicToImageData(pixels, item.style.intensity), box.x, box.y);
}

function drawMagnifier(ctx: CanvasRenderingContext2D, item: ImageItem, factory: CanvasFactory) {
	const { style } = item;
	const lens = rectFromPoints(item.points[0], item.points[1]);
	const source = rectFromPoints(item.points[2], item.points[3]);
	if (lens.width < 1 || lens.height < 1 || source.width < 1 || source.height < 1) return;
	const lensPath = () => {
		ctx.beginPath();
		ctx.ellipse(
			lens.x + lens.width / 2,
			lens.y + lens.height / 2,
			lens.width / 2,
			lens.height / 2,
			0,
			0,
			Math.PI * 2,
		);
	};
	// Snapshot the source first: the lens may overlap it.
	const copy = factory(source.width, source.height);
	context(copy).drawImage(ctx.canvas, -source.x, -source.y);
	ctx.save();
	ctx.strokeStyle = style.color;
	ctx.lineWidth = Math.max(1, style.thickness / 2);
	ctx.setLineDash([6, 4]);
	ctx.strokeRect(source.x, source.y, source.width, source.height);
	ctx.restore();
	ctx.save();
	applyShadow(ctx, style);
	lensPath();
	ctx.fillStyle = "#ffffff";
	ctx.fill();
	ctx.restore();
	ctx.save();
	lensPath();
	ctx.clip();
	ctx.imageSmoothingEnabled = false;
	ctx.drawImage(copy, lens.x, lens.y, lens.width, lens.height);
	ctx.restore();
	if (style.thickness > 0) {
		lensPath();
		ctx.strokeStyle = style.color;
		ctx.lineWidth = style.thickness;
		ctx.stroke();
	}
}

function drawStep(ctx: CanvasRenderingContext2D, item: ImageItem, label: string) {
	const { style } = item;
	const [centre, target] = item.points;
	const radius = stepRadius(style);
	if (style.connector) {
		ctx.strokeStyle = style.color;
		ctx.fillStyle = style.color;
		ctx.lineWidth = Math.max(1, style.thickness);
		ctx.beginPath();
		ctx.moveTo(centre.x, centre.y);
		ctx.lineTo(target.x, target.y);
		ctx.stroke();
		ctx.beginPath();
		ctx.arc(target.x, target.y, Math.max(3, style.thickness * 1.2), 0, Math.PI * 2);
		ctx.fill();
	}
	ctx.beginPath();
	ctx.arc(centre.x, centre.y, radius, 0, Math.PI * 2);
	ctx.fillStyle = style.color;
	ctx.fill();
	ctx.shadowColor = "transparent";
	ctx.font = fontString({ ...style, bold: true }, Math.round(radius * 1.1));
	ctx.textAlign = "center";
	ctx.textBaseline = "middle";
	ctx.fillStyle = style.textColor;
	ctx.fillText(label, centre.x, centre.y + radius * 0.05);
}

function drawItem(
	ctx: CanvasRenderingContext2D,
	item: ImageItem,
	images: ReadonlyMap<string, CanvasImageSource>,
	stepLabel: string,
	factory: CanvasFactory,
) {
	const { style } = item;
	ctx.save();
	ctx.globalAlpha = style.opacity;
	ctx.lineCap = "round";
	ctx.lineJoin = "round";
	if (item.kind !== "highlighter" && item.kind !== "blur" && item.kind !== "mosaic") {
		applyShadow(ctx, style);
	}
	const box = rectFromPoints(item.points[0], item.points[1] ?? item.points[0]);
	switch (item.kind) {
		case "arrow":
			drawArrow(ctx, item);
			break;
		case "rectangle":
			boxPath(ctx, box, style.radius);
			fillAndStroke(ctx, style);
			break;
		case "ellipse":
			ctx.beginPath();
			ctx.ellipse(
				box.x + box.width / 2,
				box.y + box.height / 2,
				box.width / 2,
				box.height / 2,
				0,
				0,
				Math.PI * 2,
			);
			fillAndStroke(ctx, style);
			break;
		case "polygon":
			polyline(ctx, item.points);
			ctx.closePath();
			fillAndStroke(ctx, style);
			break;
		case "freehand":
			polyline(ctx, item.points);
			ctx.strokeStyle = style.color;
			ctx.lineWidth = style.thickness;
			ctx.stroke();
			break;
		case "highlighter":
			ctx.globalCompositeOperation = "multiply";
			polyline(ctx, item.points);
			ctx.strokeStyle = style.color;
			ctx.lineWidth = style.thickness;
			ctx.lineCap = "square";
			ctx.stroke();
			break;
		case "text":
			drawTextBlock(ctx, item.text, box, style, 0, false);
			break;
		case "textbox":
			boxPath(ctx, box, style.radius);
			fillAndStroke(ctx, style);
			ctx.shadowColor = "transparent";
			drawTextBlock(ctx, item.text, box, style, 8 + style.thickness / 2, true);
			break;
		case "balloon":
			drawBalloon(ctx, item);
			break;
		case "step":
			drawStep(ctx, item, stepLabel);
			break;
		case "blur":
			drawBlur(ctx, item, factory);
			break;
		case "mosaic":
			drawMosaic(ctx, item);
			break;
		case "stamp": {
			const image = images.get(item.src);
			if (image) ctx.drawImage(image, box.x, box.y, box.width, box.height);
			break;
		}
		case "magnifier":
			drawMagnifier(ctx, item, factory);
			break;
		case "bracket":
			tracePath(ctx, bracketPath(item.points[0], item.points[1], style.bracket));
			ctx.strokeStyle = style.color;
			ctx.lineWidth = style.thickness;
			ctx.stroke();
			break;
	}
	ctx.restore();
}

export function drawItems(
	ctx: CanvasRenderingContext2D,
	items: readonly ImageItem[],
	images: ReadonlyMap<string, CanvasImageSource>,
	factory: CanvasFactory = createCanvas,
) {
	const numbers = stepNumbers(items);
	for (const item of items) {
		drawItem(ctx, item, images, String(numbers.get(item.id) ?? ""), factory);
	}
}

// ---- effects ----------------------------------------------------------------------------------

export interface EffectsLayout {
	width: number;
	height: number;
	/** Where the content's top-left lands in the output. */
	x: number;
	y: number;
}

/** The output size once effects are applied: shadow and reflection need room around the image. */
export function effectsLayout(effects: ImageEffects, size: Size): EffectsLayout {
	const s = effects.shadow;
	const pad = (offset: number) => (s.enabled ? Math.ceil(Math.max(0, s.blur + offset)) : 0);
	const left = pad(-s.offsetX);
	const right = pad(s.offsetX);
	const top = pad(-s.offsetY);
	const bottom = pad(s.offsetY);
	const reflection = effects.reflection.enabled ? reflectionHeight(effects, size) : 0;
	return {
		width: size.width + left + right,
		height: size.height + top + bottom + reflection,
		x: left,
		y: top,
	};
}

function reflectionHeight(effects: ImageEffects, size: Size): number {
	return Math.max(1, Math.round(size.height * effects.reflection.size));
}

/** A deterministic PRNG, so a torn edge looks the same on every render and in the export. */
function mulberry32(seed: number): () => number {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

/** The outline of an image with torn sides, clockwise from the top-left. Teeth go inward only. */
export function tornEdgePoints(size: Size, torn: ImageEffects["tornEdge"], seed = 7): Point[] {
	const random = mulberry32(seed);
	const step = Math.max(2, torn.size);
	const points: Point[] = [];
	const side = (from: Point, to: Point, inward: Point, enabled: boolean) => {
		points.push(from);
		if (!enabled) return;
		const length = Math.hypot(to.x - from.x, to.y - from.y);
		const count = Math.max(1, Math.floor(length / step));
		for (let i = 1; i < count; i++) {
			const t = i / count;
			const depth = random() * torn.size;
			points.push({
				x: from.x + (to.x - from.x) * t + inward.x * depth,
				y: from.y + (to.y - from.y) * t + inward.y * depth,
			});
		}
	};
	const { width: w, height: h } = size;
	side({ x: 0, y: 0 }, { x: w, y: 0 }, { x: 0, y: 1 }, torn.top);
	side({ x: w, y: 0 }, { x: w, y: h }, { x: -1, y: 0 }, torn.right);
	side({ x: w, y: h }, { x: 0, y: h }, { x: 0, y: -1 }, torn.bottom);
	side({ x: 0, y: h }, { x: 0, y: 0 }, { x: 1, y: 0 }, torn.left);
	return points;
}

function outlinePath(ctx: CanvasRenderingContext2D, effects: ImageEffects, size: Size) {
	ctx.beginPath();
	if (effects.tornEdge.enabled) {
		const points = tornEdgePoints(size, effects.tornEdge);
		ctx.moveTo(points[0].x, points[0].y);
		for (const p of points.slice(1)) ctx.lineTo(p.x, p.y);
		ctx.closePath();
	} else if (effects.roundedCorners.enabled) {
		ctx.roundRect(
			0,
			0,
			size.width,
			size.height,
			Math.min(effects.roundedCorners.radius, size.width / 2, size.height / 2),
		);
	} else {
		ctx.rect(0, 0, size.width, size.height);
	}
}

export function applyEffects(
	content: HTMLCanvasElement,
	effects: ImageEffects,
	factory: CanvasFactory = createCanvas,
): HTMLCanvasElement {
	const size = { width: content.width, height: content.height };
	const shaped = factory(size.width, size.height);
	const ctx = context(shaped);
	outlinePath(ctx, effects, size);
	ctx.save();
	ctx.clip();
	if (effects.grayscale) ctx.filter = "grayscale(1)";
	ctx.drawImage(content, 0, 0);
	ctx.filter = "none";
	if (effects.border.enabled) {
		// The clip keeps the inner half of a double-width stroke: a border inside the image.
		ctx.strokeStyle = effects.border.color;
		ctx.lineWidth = effects.border.width * 2;
		ctx.stroke();
	}
	ctx.restore();
	if (!effects.shadow.enabled && !effects.reflection.enabled) return shaped;

	const layout = effectsLayout(effects, size);
	const out = factory(layout.width, layout.height);
	const outCtx = context(out);
	if (effects.reflection.enabled) {
		const height = reflectionHeight(effects, size);
		const reflection = factory(size.width, height);
		const rctx = context(reflection);
		rctx.save();
		rctx.scale(1, -1);
		rctx.drawImage(
			shaped,
			0,
			size.height - height,
			size.width,
			height,
			0,
			-height,
			size.width,
			height,
		);
		rctx.restore();
		rctx.globalCompositeOperation = "destination-in";
		const fade = rctx.createLinearGradient(0, 0, 0, height);
		fade.addColorStop(0, `rgba(0,0,0,${effects.reflection.opacity})`);
		fade.addColorStop(1, "rgba(0,0,0,0)");
		rctx.fillStyle = fade;
		rctx.fillRect(0, 0, size.width, height);
		outCtx.drawImage(reflection, layout.x, layout.y + size.height);
	}
	if (effects.shadow.enabled) {
		outCtx.shadowColor = effects.shadow.color;
		outCtx.shadowBlur = effects.shadow.blur;
		outCtx.shadowOffsetX = effects.shadow.offsetX;
		outCtx.shadowOffsetY = effects.shadow.offsetY;
	}
	outCtx.drawImage(shaped, layout.x, layout.y);
	return out;
}

/**
 * The whole document: `base` (from `renderBase`) with the items drawn on it and the effects
 * applied. `images` maps each stamp's `src` to a loaded image.
 */
export function renderDocument(
	document: ImageDocument,
	base: CanvasImageSource,
	images: ReadonlyMap<string, CanvasImageSource>,
	factory: CanvasFactory = createCanvas,
): HTMLCanvasElement {
	const size = documentSize(document);
	const content = factory(size.width, size.height);
	const ctx = context(content);
	ctx.drawImage(base, 0, 0);
	drawItems(ctx, document.items, images, factory);
	return applyEffects(content, document.effects, factory);
}
