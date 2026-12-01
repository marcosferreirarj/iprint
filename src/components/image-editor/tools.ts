// The editor's tools, which style fields each item kind shows, the default style per kind, and
// the per-tool presets (the last style used with each tool, kept in localStorage).
import {
	ArrowUpRight,
	Braces,
	Circle,
	Crop,
	Droplet,
	Grid3x3,
	Highlighter,
	ListOrdered,
	type LucideIcon,
	MessageSquare,
	MousePointer2,
	Pencil,
	Pentagon,
	RectangleHorizontal,
	Scissors,
	Search,
	Square,
	Stamp,
	Type,
} from "lucide-react";
import { type ItemKind, type ItemStyle, parseItemStyle } from "@/lib/image-document/schema";

export type Tool = "select" | "crop" | "cutout" | ItemKind;

export const TOOLS: { tool: Tool; icon: LucideIcon; key?: string }[] = [
	{ tool: "select", icon: MousePointer2, key: "v" },
	{ tool: "crop", icon: Crop, key: "c" },
	{ tool: "cutout", icon: Scissors, key: "x" },
	{ tool: "arrow", icon: ArrowUpRight, key: "a" },
	{ tool: "rectangle", icon: Square, key: "r" },
	{ tool: "ellipse", icon: Circle, key: "e" },
	{ tool: "polygon", icon: Pentagon, key: "g" },
	{ tool: "freehand", icon: Pencil, key: "p" },
	{ tool: "highlighter", icon: Highlighter, key: "h" },
	{ tool: "text", icon: Type, key: "t" },
	{ tool: "textbox", icon: RectangleHorizontal, key: "b" },
	{ tool: "balloon", icon: MessageSquare, key: "l" },
	{ tool: "step", icon: ListOrdered, key: "n" },
	{ tool: "blur", icon: Droplet, key: "u" },
	{ tool: "mosaic", icon: Grid3x3, key: "m" },
	{ tool: "stamp", icon: Stamp, key: "s" },
	{ tool: "magnifier", icon: Search, key: "z" },
	{ tool: "bracket", icon: Braces, key: "k" },
];

export function isItemTool(tool: Tool): tool is ItemKind {
	return tool !== "select" && tool !== "crop" && tool !== "cutout";
}

/** "font" stands for family, size, bold/italic/underline and alignment. */
export type StyleField =
	| "color"
	| "fill"
	| "textColor"
	| "opacity"
	| "thickness"
	| "shadow"
	| "radius"
	| "heads"
	| "curved"
	| "font"
	| "fontSize"
	| "glow"
	| "intensity"
	| "bracket"
	| "connector";

const BOX_TEXT: StyleField[] = [
	"textColor",
	"font",
	"color",
	"fill",
	"thickness",
	"radius",
	"opacity",
	"shadow",
];

export const KIND_FIELDS: Record<ItemKind, StyleField[]> = {
	arrow: ["color", "thickness", "heads", "curved", "opacity", "shadow"],
	rectangle: ["color", "fill", "thickness", "radius", "opacity", "shadow"],
	ellipse: ["color", "fill", "thickness", "opacity", "shadow"],
	polygon: ["color", "fill", "thickness", "opacity", "shadow"],
	freehand: ["color", "thickness", "opacity", "shadow"],
	highlighter: ["color", "thickness", "opacity"],
	text: ["textColor", "font", "glow", "opacity", "shadow"],
	textbox: BOX_TEXT,
	balloon: BOX_TEXT,
	step: ["color", "textColor", "fontSize", "thickness", "connector", "opacity", "shadow"],
	blur: ["intensity"],
	mosaic: ["intensity"],
	stamp: ["opacity", "shadow"],
	magnifier: ["color", "thickness", "shadow"],
	bracket: ["color", "bracket", "thickness", "opacity", "shadow"],
};

const DEFAULT_STYLES: Partial<Record<ItemKind, Partial<ItemStyle>>> = {
	highlighter: { color: "#facc15", thickness: 22, opacity: 0.6, shadow: false },
	text: { textColor: "#ef4444", fontSize: 28, shadow: false },
	textbox: { fill: "#ffffff", textColor: "#111827", thickness: 2, radius: 6, fontSize: 20 },
	balloon: { fill: "#ffffff", textColor: "#111827", thickness: 2, radius: 16, fontSize: 20 },
	step: { textColor: "#ffffff", thickness: 3, fontSize: 24 },
	blur: { intensity: 10 },
	mosaic: { intensity: 12 },
	magnifier: { color: "#ffffff", thickness: 4 },
	bracket: { thickness: 3 },
};

const PRESETS_KEY = "iprint.imageEditor.presets";

type Presets = Partial<Record<ItemKind, unknown>>;

function readPresets(storage: Storage): Presets {
	try {
		const parsed: unknown = JSON.parse(storage.getItem(PRESETS_KEY) ?? "{}");
		return parsed && typeof parsed === "object" ? (parsed as Presets) : {};
	} catch {
		return {};
	}
}

/** The style a new item of `kind` starts with: the last one used, else the kind's default. */
export function presetStyle(kind: ItemKind, storage: Storage = localStorage): ItemStyle {
	const stored = readPresets(storage)[kind];
	return parseItemStyle({
		...DEFAULT_STYLES[kind],
		...(stored && typeof stored === "object" ? stored : {}),
	});
}

export function savePreset(kind: ItemKind, style: ItemStyle, storage: Storage = localStorage) {
	try {
		storage.setItem(PRESETS_KEY, JSON.stringify({ ...readPresets(storage), [kind]: style }));
	} catch {
		// Storage full or unavailable: presets are a convenience, never an error.
	}
}
