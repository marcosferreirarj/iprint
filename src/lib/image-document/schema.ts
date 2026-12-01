// The editable image document (the `.presso` of Screenpresso, plan 7.5): the original image,
// the image-level operations applied to it, the vector items drawn on top and the frame effects.
// Saved as JSON in `Originals/<name>.iprint.json` beside the flattened image. Pure: imported by
// the main process (load/save validation) and the renderer alike.
import { z } from "zod";

export const IMAGE_DOCUMENT_VERSION = 1;

export const ITEM_KINDS = [
	"arrow",
	"rectangle",
	"ellipse",
	"polygon",
	"freehand",
	"highlighter",
	"text",
	"textbox",
	"balloon",
	"step",
	"blur",
	"mosaic",
	"stamp",
	"magnifier",
	"bracket",
] as const;
export type ItemKind = (typeof ITEM_KINDS)[number];

export const ARROW_HEADS = ["none", "triangle", "open", "circle"] as const;
export type ArrowHead = (typeof ARROW_HEADS)[number];

/**
 * What each kind's `points` mean. Rect-like kinds store two opposite corners in drag order, never
 * normalized, so a rotation or a flip needs no per-kind code:
 * - arrow: [from, to, control] (control used only when `style.curved`)
 * - rectangle, ellipse, text, textbox, blur, mosaic, stamp, bracket: [corner, opposite corner]
 * - balloon: [corner, opposite corner, tail tip]
 * - step: [centre, connector target] (target used only when `style.connector`)
 * - magnifier: [lens corner, lens opposite corner, source corner, source opposite corner]
 * - polygon, freehand, highlighter: the path
 */
export const MIN_POINTS: Record<ItemKind, number> = {
	arrow: 3,
	rectangle: 2,
	ellipse: 2,
	polygon: 2,
	freehand: 1,
	highlighter: 1,
	text: 2,
	textbox: 2,
	balloon: 3,
	step: 2,
	blur: 2,
	mosaic: 2,
	stamp: 2,
	magnifier: 4,
	bracket: 2,
};

// zod 4 numbers already refuse NaN and Infinity.
const pointSchema = z.object({ x: z.number(), y: z.number() });
export type Point = z.infer<typeof pointSchema>;

const color = (fallback: string) => z.string().max(64).catch(fallback).default(fallback);
const bool = (fallback: boolean) => z.boolean().catch(fallback).default(fallback);
const num = (fallback: number, min: number, max: number) =>
	z.number().min(min).max(max).catch(fallback).default(fallback);

/** One style shape for every kind: each kind reads the fields it needs (see `KIND_FIELDS` in the
 *  editor), so presets, copy/paste and the properties panel need no per-kind code. Every field
 *  falls back on its own, so one bad value never costs the item. */
export const itemStyleSchema = z.object({
	color: color("#ef4444"),
	fill: color("transparent"),
	textColor: color("#ffffff"),
	opacity: num(1, 0, 1),
	thickness: num(4, 0, 200),
	shadow: bool(true),
	radius: num(0, 0, 1000),
	headStart: z.enum(ARROW_HEADS).catch("none").default("none"),
	headEnd: z.enum(ARROW_HEADS).catch("triangle").default("triangle"),
	curved: bool(false),
	fontFamily: z.string().max(128).catch("Inter").default("Inter"),
	fontSize: num(24, 4, 1000),
	bold: bool(false),
	italic: bool(false),
	underline: bool(false),
	align: z.enum(["left", "center", "right"]).catch("left").default("left"),
	glow: bool(false),
	/** Blur radius, or mosaic block size, in image pixels. */
	intensity: num(10, 1, 200),
	bracket: z.enum(["square", "curly"]).catch("curly").default("curly"),
	connector: bool(false),
});
export type ItemStyle = z.infer<typeof itemStyleSchema>;

const itemSchema = z
	.object({
		id: z.string().min(1).max(128),
		kind: z.enum(ITEM_KINDS),
		points: z.array(pointSchema).max(100_000),
		text: z.string().max(100_000).catch("").default(""),
		/** Stamp image, as a data URL, so the document never depends on files outside it. */
		src: z.string().catch("").default(""),
		style: itemStyleSchema.catch(() => itemStyleSchema.parse({})).prefault({}),
	})
	.refine((item) => item.points.length >= MIN_POINTS[item.kind]);
export type ImageItem = z.infer<typeof itemSchema>;

const positive = z.number().int().positive().max(50_000);

export const operationSchema = z.discriminatedUnion("type", [
	z.object({
		type: z.literal("crop"),
		x: z.number(),
		y: z.number(),
		width: z.number().positive(),
		height: z.number().positive(),
	}),
	z.object({
		type: z.literal("rotate"),
		angle: z.union([z.literal(90), z.literal(180), z.literal(270)]),
	}),
	/** Removes rows (a horizontal band) or columns (a vertical band) `[from, to)` and joins the rest. */
	z.object({
		type: z.literal("cutout"),
		axis: z.enum(["rows", "columns"]),
		from: z.number().int().min(0),
		to: z.number().int().min(0),
	}),
	z.object({ type: z.literal("resize"), width: positive, height: positive }),
	/** New canvas size; the previous image lands at (offsetX, offsetY), the rest is `background`. */
	z.object({
		type: z.literal("canvas"),
		width: positive,
		height: positive,
		offsetX: z.number().int(),
		offsetY: z.number().int(),
		background: z.string().max(64),
		/** Added by `fitCanvas` to make room for pasted images: refitted, never kept stale. */
		auto: z.boolean().optional(),
	}),
]);
export type ImageOperation = z.infer<typeof operationSchema>;

const effectsSchema = z.object({
	border: z
		.object({ enabled: bool(false), width: num(4, 1, 200), color: color("#000000") })
		.catch({ enabled: false, width: 4, color: "#000000" })
		.prefault({}),
	roundedCorners: z
		.object({ enabled: bool(false), radius: num(16, 1, 2000) })
		.catch({ enabled: false, radius: 16 })
		.prefault({}),
	tornEdge: z
		.object({
			enabled: bool(false),
			size: num(10, 2, 200),
			top: bool(false),
			right: bool(false),
			bottom: bool(true),
			left: bool(false),
		})
		.catch({ enabled: false, size: 10, top: false, right: false, bottom: true, left: false })
		.prefault({}),
	reflection: z
		.object({ enabled: bool(false), size: num(0.3, 0.05, 1), opacity: num(0.35, 0, 1) })
		.catch({ enabled: false, size: 0.3, opacity: 0.35 })
		.prefault({}),
	shadow: z
		.object({
			enabled: bool(false),
			blur: num(16, 0, 200),
			offsetX: num(6, -200, 200),
			offsetY: num(6, -200, 200),
			color: color("rgba(0,0,0,0.5)"),
		})
		.catch({ enabled: false, blur: 16, offsetX: 6, offsetY: 6, color: "rgba(0,0,0,0.5)" })
		.prefault({}),
	grayscale: bool(false),
});
export type ImageEffects = z.infer<typeof effectsSchema>;

const imageSchema = z.object({
	/** PNG bytes, base64 (no `data:` prefix). */
	data: z.string().min(1),
	width: positive,
	height: positive,
});
export type DocumentImage = z.infer<typeof imageSchema>;

export interface ImageDocument {
	version: typeof IMAGE_DOCUMENT_VERSION;
	image: DocumentImage;
	operations: ImageOperation[];
	items: ImageItem[];
	effects: ImageEffects;
}

/** Drops the entries that do not parse instead of failing the whole list: an item kind added by
 *  a newer build, or one broken item, never costs the user every other item. */
function lenient<T extends z.ZodType>(schema: T) {
	return z
		.array(z.unknown())
		.catch([])
		.default([])
		.transform((entries) =>
			entries.flatMap((entry) => {
				const parsed = schema.safeParse(entry);
				return parsed.success ? [parsed.data as z.output<T>] : [];
			}),
		);
}

const documentSchema = z.object({
	version: z.literal(IMAGE_DOCUMENT_VERSION),
	image: imageSchema,
	operations: lenient(operationSchema),
	items: lenient(itemSchema),
	effects: effectsSchema.catch(() => effectsSchema.parse({})).prefault({}),
});

/**
 * A stored document, read back, or null when it cannot be used: not JSON, no image, or written by
 * a newer version (never guessed at, so a downgrade cannot silently lose what it does not know).
 * A document without a version predates versioning and is read as version 1.
 */
export function parseImageDocument(raw: unknown): ImageDocument | null {
	let value = raw;
	if (typeof value === "string") {
		try {
			value = JSON.parse(value);
		} catch {
			return null;
		}
	}
	if (!value || typeof value !== "object") return null;
	const record = value as Record<string, unknown>;
	const upgraded = record.version === undefined ? { ...record, version: 1 } : record;
	const parsed = documentSchema.safeParse(upgraded);
	return parsed.success ? (parsed.data as ImageDocument) : null;
}

export function createImageDocument(image: DocumentImage): ImageDocument {
	const document = parseImageDocument({ version: IMAGE_DOCUMENT_VERSION, image });
	if (!document) throw new Error("Invalid image for a new document");
	return document;
}

export function defaultEffects(): ImageEffects {
	return effectsSchema.parse({});
}

export function parseItemStyle(raw: unknown): ItemStyle {
	const parsed = itemStyleSchema.safeParse(raw && typeof raw === "object" ? raw : {});
	return parsed.success ? parsed.data : itemStyleSchema.parse({});
}

export function parseItems(raw: unknown): ImageItem[] {
	return lenient(itemSchema).parse(raw);
}
