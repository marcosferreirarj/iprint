import { type PointerEvent as ReactPointerEvent, useEffect, useRef, useState } from "react";
import {
	duplicateItems,
	frameIndices,
	frameRect,
	hitTest,
	itemBounds,
	pointHandleIndices,
	type Rect,
	resizeFrame,
	snapMove,
	translateItem,
} from "@/lib/image-document/geometry";
import type {
	ImageDocument,
	ImageItem,
	ImageOperation,
	ItemStyle,
	Point,
} from "@/lib/image-document/schema";
import {
	clampRegion,
	dragItem,
	finishItem,
	finishPolygon,
	HANDLES,
	type Handle,
	handlePosition,
	resizeRect,
	type Stamp,
	startItem,
} from "./creation";
import { isItemTool, type Tool } from "./tools";
import type { RenderedDocument } from "./useRenderedDocument";

const HANDLE_CURSORS: Record<Handle, string> = {
	nw: "nwse-resize",
	se: "nwse-resize",
	ne: "nesw-resize",
	sw: "nesw-resize",
	n: "ns-resize",
	s: "ns-resize",
	e: "ew-resize",
	w: "ew-resize",
};

type Gesture =
	| { type: "create"; before: ImageDocument; start: Point; item: ImageItem; moved: boolean }
	| { type: "move"; before: ImageDocument; start: Point; ids: Set<string>; original: ImageDocument }
	| { type: "frame"; before: ImageDocument; item: ImageItem; handle: Handle; rect: Rect }
	| { type: "point"; before: ImageDocument; item: ImageItem; index: number }
	| { type: "region"; start: Point };

export interface EditorCanvasProps {
	document: ImageDocument;
	rendered: RenderedDocument;
	zoom: number;
	tool: Tool;
	selection: ReadonlySet<string>;
	toolStyle: ItemStyle;
	stamp: Stamp | null;
	onSelect(ids: Set<string>): void;
	/** Shows a change without an undo step (during a drag). */
	onPreview(document: ImageDocument): void;
	/** Ends a previewed change as one undo step back to `before`. */
	onCommit(before: ImageDocument): void;
	onApplyOperation(op: ImageOperation): void;
	onPickColor(color: string): void;
	onCreated(item: ImageItem): void;
	onEditText(id: string): void;
}

const newId = () => crypto.randomUUID();
const toHex = (v: number) => v.toString(16).padStart(2, "0");
const withItem = (doc: ImageDocument, item: ImageItem): ImageDocument => ({
	...doc,
	items: doc.items.map((i) => (i.id === item.id ? item : i)),
});

export function EditorCanvas(props: EditorCanvasProps) {
	const { document: doc, rendered, zoom, tool, selection } = props;
	const { canvas: output, layout, size } = rendered;
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const wrapperRef = useRef<HTMLDivElement>(null);
	const gesture = useRef<Gesture | null>(null);
	const [guides, setGuides] = useState<{ x: number[]; y: number[] }>({ x: [], y: [] });
	const [region, setRegion] = useState<Rect | null>(null);
	const [polygon, setPolygon] = useState<{ id: string; before: ImageDocument } | null>(null);

	useEffect(() => {
		const canvas = canvasRef.current;
		if (!canvas) return;
		canvas.width = output.width;
		canvas.height = output.height;
		canvas.getContext("2d")?.drawImage(output, 0, 0);
	}, [output]);

	const toDoc = (event: { clientX: number; clientY: number }): Point => {
		const box = wrapperRef.current?.getBoundingClientRect();
		return {
			x: (event.clientX - (box?.left ?? 0)) / zoom - layout.x,
			y: (event.clientY - (box?.top ?? 0)) / zoom - layout.y,
		};
	};

	const endPolygon = (keep: boolean) => {
		if (!polygon) return;
		setPolygon(null);
		const item = doc.items.find((i) => i.id === polygon.id);
		// Drop the point that follows the mouse: only clicked points stay.
		const done = keep && item ? finishPolygon({ ...item, points: item.points.slice(0, -1) }) : null;
		if (!done) {
			props.onPreview(polygon.before);
			return;
		}
		props.onPreview(withItem(doc, done));
		props.onCommit(polygon.before);
		props.onCreated(done);
	};
	const endPolygonRef = useRef(endPolygon);
	endPolygonRef.current = endPolygon;

	useEffect(() => {
		if (!polygon) return;
		const onKey = (event: KeyboardEvent) => {
			if (event.key === "Enter" || event.key === "Escape") {
				event.stopPropagation();
				endPolygonRef.current(event.key === "Enter");
			}
		};
		window.addEventListener("keydown", onKey, true);
		return () => window.removeEventListener("keydown", onKey, true);
	}, [polygon]);

	// Switching tools finishes a polygon in progress.
	// biome-ignore lint/correctness/useExhaustiveDependencies: runs on tool change only
	useEffect(() => () => endPolygonRef.current(true), [tool]);

	const pickColor = (p: Point) => {
		const ctx = output.getContext("2d");
		const x = Math.floor(p.x + layout.x);
		const y = Math.floor(p.y + layout.y);
		if (!ctx || x < 0 || y < 0 || x >= output.width || y >= output.height) return;
		const [r, g, b] = ctx.getImageData(x, y, 1, 1).data;
		props.onPickColor(`#${toHex(r)}${toHex(g)}${toHex(b)}`);
	};

	const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
		if (event.button !== 0) return;
		const p = toDoc(event);
		if (event.altKey) {
			pickColor(p);
			return;
		}
		event.currentTarget.setPointerCapture(event.pointerId);
		if (tool === "crop" || tool === "cutout") {
			gesture.current = { type: "region", start: p };
			setRegion({ x: p.x, y: p.y, width: 0, height: 0 });
			return;
		}
		if (tool === "polygon") {
			const item = polygon && doc.items.find((i) => i.id === polygon.id);
			if (item) {
				props.onPreview(withItem(doc, { ...item, points: [...item.points.slice(0, -1), p, p] }));
			} else {
				const created = startItem("polygon", p, props.toolStyle, newId(), null);
				setPolygon({ id: created.id, before: doc });
				props.onPreview({ ...doc, items: [...doc.items, created] });
			}
			return;
		}
		if (isItemTool(tool)) {
			if (tool === "stamp" && !props.stamp) return;
			const item = startItem(tool, p, props.toolStyle, newId(), props.stamp);
			gesture.current = { type: "create", before: doc, start: p, item, moved: false };
			props.onPreview({ ...doc, items: [...doc.items, item] });
			return;
		}
		const hit = hitTest(doc.items, p, 4 / zoom);
		if (!hit) {
			props.onSelect(new Set());
			return;
		}
		if (event.shiftKey) {
			const next = new Set(selection);
			if (next.has(hit.id)) next.delete(hit.id);
			else next.add(hit.id);
			props.onSelect(next);
			return;
		}
		let ids = selection.has(hit.id) ? new Set(selection) : new Set([hit.id]);
		let original = doc;
		if (event.ctrlKey) {
			// Ctrl+drag moves a copy and leaves the original in place.
			const copies = duplicateItems(doc.items, ids, { x: 0, y: 0 }, newId);
			original = { ...doc, items: [...doc.items, ...copies] };
			ids = new Set(copies.map((c) => c.id));
			props.onPreview(original);
		}
		props.onSelect(ids);
		gesture.current = { type: "move", before: doc, start: p, ids, original };
	};

	const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
		const g = gesture.current;
		const p = toDoc(event);
		if (!g) {
			const item = polygon && doc.items.find((i) => i.id === polygon.id);
			if (item) props.onPreview(withItem(doc, dragItem(item, p, p, false)));
			return;
		}
		switch (g.type) {
			case "create": {
				g.moved ||= Math.hypot(p.x - g.start.x, p.y - g.start.y) > 3 / zoom;
				g.item = dragItem(g.item, g.start, p, event.shiftKey || event.ctrlKey);
				props.onPreview({ ...g.before, items: [...g.before.items, g.item] });
				break;
			}
			case "move": {
				const moving = g.original.items.filter((i) => g.ids.has(i.id));
				const others = g.original.items.filter((i) => !g.ids.has(i.id)).map(itemBounds);
				const bounds = moving.map(itemBounds).reduce(union);
				const snap = snapMove(
					bounds,
					p.x - g.start.x,
					p.y - g.start.y,
					[...others, { x: 0, y: 0, ...size }],
					6 / zoom,
				);
				setGuides(snap.guides);
				props.onPreview({
					...g.original,
					items: g.original.items.map((i) =>
						g.ids.has(i.id) ? translateItem(i, snap.dx, snap.dy) : i,
					),
				});
				break;
			}
			case "frame":
				props.onPreview(withItem(g.before, resizeFrame(g.item, resizeRect(g.rect, g.handle, p))));
				break;
			case "point":
				props.onPreview(
					withItem(g.before, {
						...g.item,
						points: g.item.points.map((q, i) => (i === g.index ? p : q)),
					}),
				);
				break;
			case "region":
				setRegion(clampRegion(g.start, p, size));
				break;
		}
	};

	const onPointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
		const g = gesture.current;
		gesture.current = null;
		if (!g) return;
		if (g.type === "region") {
			setRegion(null);
			const r = clampRegion(g.start, toDoc(event), size);
			if (r.width < 2 || r.height < 2) return;
			if (tool === "crop") props.onApplyOperation({ type: "crop", ...r });
			else if (r.width >= r.height) {
				props.onApplyOperation({ type: "cutout", axis: "rows", from: r.y, to: r.y + r.height });
			} else {
				props.onApplyOperation({ type: "cutout", axis: "columns", from: r.x, to: r.x + r.width });
			}
			return;
		}
		if (g.type === "create") {
			const done = finishItem(g.item, g.start, g.moved, props.stamp);
			if (!done) {
				props.onPreview(g.before);
				return;
			}
			props.onPreview({ ...g.before, items: [...g.before.items, done] });
			props.onCommit(g.before);
			props.onCreated(done);
			return;
		}
		setGuides({ x: [], y: [] });
		props.onCommit(g.before);
	};

	const onDoubleClick = (event: React.MouseEvent) => {
		if (polygon) {
			endPolygon(true);
			return;
		}
		if (tool !== "select") return;
		const hit = hitTest(doc.items, toDoc(event), 4 / zoom);
		if (hit && (hit.kind === "text" || hit.kind === "textbox" || hit.kind === "balloon")) {
			props.onEditText(hit.id);
		}
	};

	const startHandle = (event: ReactPointerEvent, next: Gesture) => {
		event.stopPropagation();
		wrapperRef.current?.setPointerCapture(event.pointerId);
		gesture.current = next;
	};

	const selected = doc.items.filter((i) => selection.has(i.id));
	const single = selected.length === 1 ? selected[0] : null;
	const unit = 1 / zoom;
	const width = output.width * zoom;
	const height = output.height * zoom;

	return (
		<div
			ref={wrapperRef}
			className="relative m-auto shrink-0 select-none"
			style={{ width, height, cursor: tool === "select" ? "default" : "crosshair" }}
			onPointerDown={onPointerDown}
			onPointerMove={onPointerMove}
			onPointerUp={onPointerUp}
			onPointerCancel={onPointerUp}
			onDoubleClick={onDoubleClick}
		>
			<canvas
				ref={canvasRef}
				className="block"
				style={{ width, height, imageRendering: zoom >= 2 ? "pixelated" : "auto" }}
			/>
			<svg
				className="pointer-events-none absolute inset-0"
				width={width}
				height={height}
				viewBox={`0 0 ${output.width} ${output.height}`}
				role="presentation"
			>
				<g transform={`translate(${layout.x} ${layout.y})`}>
					{selected.map((item) => {
						const b = itemBounds(item);
						return (
							<rect
								key={item.id}
								x={b.x}
								y={b.y}
								width={b.width}
								height={b.height}
								fill="none"
								stroke="var(--brand)"
								strokeWidth={unit}
								strokeDasharray={`${4 * unit} ${3 * unit}`}
							/>
						);
					})}
					{single &&
						frameIndices(single).length > 0 &&
						HANDLES.map((handle) => {
							const rect = frameRect(single);
							const at = handlePosition(rect, handle);
							return (
								<rect
									key={handle}
									x={at.x - 4 * unit}
									y={at.y - 4 * unit}
									width={8 * unit}
									height={8 * unit}
									fill="#fff"
									stroke="var(--brand)"
									strokeWidth={unit}
									style={{ pointerEvents: "all", cursor: HANDLE_CURSORS[handle] }}
									onPointerDown={(event) =>
										startHandle(event, {
											type: "frame",
											before: doc,
											item: single,
											handle,
											rect,
										})
									}
								/>
							);
						})}
					{single &&
						pointHandleIndices(single).map((index) => (
							<circle
								key={index}
								cx={single.points[index].x}
								cy={single.points[index].y}
								r={5 * unit}
								fill="var(--brand)"
								stroke="#fff"
								strokeWidth={unit}
								style={{ pointerEvents: "all", cursor: "move" }}
								onPointerDown={(event) =>
									startHandle(event, { type: "point", before: doc, item: single, index })
								}
							/>
						))}
					{guides.x.map((x) => (
						<line
							key={`x${x}`}
							x1={x}
							x2={x}
							y1={-layout.y}
							y2={output.height}
							stroke="#ec4899"
							strokeWidth={unit}
						/>
					))}
					{guides.y.map((y) => (
						<line
							key={`y${y}`}
							y1={y}
							y2={y}
							x1={-layout.x}
							x2={output.width}
							stroke="#ec4899"
							strokeWidth={unit}
						/>
					))}
					{region && <RegionPreview region={region} tool={tool} size={size} unit={unit} />}
				</g>
			</svg>
		</div>
	);
}

function union(a: Rect, b: Rect): Rect {
	const x = Math.min(a.x, b.x);
	const y = Math.min(a.y, b.y);
	return {
		x,
		y,
		width: Math.max(a.x + a.width, b.x + b.width) - x,
		height: Math.max(a.y + a.height, b.y + b.height) - y,
	};
}

/** A crop shows its rectangle; a cut-out shows the whole band that will be removed. */
function RegionPreview({
	region,
	tool,
	size,
	unit,
}: {
	region: Rect;
	tool: Tool;
	size: { width: number; height: number };
	unit: number;
}) {
	const band =
		tool === "crop"
			? region
			: region.width >= region.height
				? { x: 0, y: region.y, width: size.width, height: region.height }
				: { x: region.x, y: 0, width: region.width, height: size.height };
	return (
		<rect
			{...band}
			fill={tool === "crop" ? "rgba(34,211,238,0.12)" : "rgba(239,68,68,0.3)"}
			stroke={tool === "crop" ? "var(--brand)" : "#ef4444"}
			strokeWidth={unit}
			strokeDasharray={`${5 * unit} ${3 * unit}`}
		/>
	);
}
