import { ImageOff, Play } from "lucide-react";
import {
	type DragEvent,
	type MouseEvent,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { cn } from "@/lib/utils";
import type { GalleryEntry } from "@/native/iprint/gallery";
import { galleryApi } from "./galleryApi";
import { formatBytes, gridWindow } from "./galleryView";

const TILE = { width: 168, height: 164, gap: 12 };
const PADDING = 12;

/** Thumbnails made this session, so scrolling back never asks the main process again. */
const madeThumbnails = new Map<string, string>();
const tileKey = (entry: GalleryEntry) => `${entry.path}|${entry.mtimeMs}`;

interface TileHandlers {
	onTileClick(path: string, event: MouseEvent): void;
	onTileOpen(path: string): void;
	onTileContextMenu(path: string, event: MouseEvent): void;
	onTileDragStart(path: string, event: DragEvent): void;
}

interface ThumbnailGridProps extends TileHandlers {
	entries: readonly GalleryEntry[];
	selected: ReadonlySet<string>;
}

/** Virtualized: only the rows in view (plus a margin) exist in the DOM, so a folder of
 *  thousands of captures scrolls as fast as one of ten. */
export function ThumbnailGrid({ entries, selected, ...handlers }: ThumbnailGridProps) {
	const ref = useRef<HTMLDivElement>(null);
	const [viewport, setViewport] = useState({ width: 0, height: 0, scrollTop: 0 });

	useLayoutEffect(() => {
		const el = ref.current;
		if (!el) return;
		const measure = () =>
			setViewport({
				width: el.clientWidth - 2 * PADDING,
				height: el.clientHeight,
				scrollTop: el.scrollTop,
			});
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(el);
		return () => observer.disconnect();
	}, []);

	const grid = gridWindow(viewport, entries.length, TILE);
	return (
		<div
			ref={ref}
			className="min-h-0 flex-1 overflow-y-auto"
			style={{ padding: PADDING }}
			onScroll={(e) => {
				const scrollTop = e.currentTarget.scrollTop;
				setViewport((v) => ({ ...v, scrollTop }));
			}}
		>
			<div className="relative" style={{ height: grid.totalHeight }}>
				{entries.slice(grid.start, grid.end).map((entry, i) => {
					const index = grid.start + i;
					return (
						<Tile
							key={tileKey(entry)}
							entry={entry}
							selected={selected.has(entry.path)}
							top={Math.floor(index / grid.columns) * grid.rowHeight}
							left={(index % grid.columns) * (TILE.width + TILE.gap)}
							{...handlers}
						/>
					);
				})}
			</div>
		</div>
	);
}

interface TileProps extends TileHandlers {
	entry: GalleryEntry;
	selected: boolean;
	top: number;
	left: number;
}

function Tile({ entry, selected, top, left, ...handlers }: TileProps) {
	const [thumb, setThumb] = useState(
		() => entry.thumbnailUrl ?? madeThumbnails.get(tileKey(entry)) ?? null,
	);
	const [failed, setFailed] = useState(false);

	useEffect(() => {
		if (thumb) return;
		let live = true;
		void galleryApi()
			.thumbnail(entry.path)
			.then((made) => {
				if (made) madeThumbnails.set(tileKey(entry), made.url);
				if (!live) return;
				if (made) setThumb(made.url);
				else setFailed(true);
			});
		return () => {
			live = false;
		};
	}, [entry, thumb]);

	return (
		<button
			type="button"
			draggable
			aria-pressed={selected}
			title={entry.name}
			className={cn(
				"absolute flex flex-col overflow-hidden rounded-[10px] border p-1.5 text-left transition-colors",
				selected
					? "border-[var(--accent)] bg-[var(--accent-soft)]"
					: "border-transparent hover:bg-[var(--surface-2)]",
			)}
			style={{ top, left, width: TILE.width, height: TILE.height }}
			onClick={(e) => handlers.onTileClick(entry.path, e)}
			onDoubleClick={() => handlers.onTileOpen(entry.path)}
			onContextMenu={(e) => handlers.onTileContextMenu(entry.path, e)}
			onDragStart={(e) => handlers.onTileDragStart(entry.path, e)}
		>
			<div className="relative grid h-[118px] w-full place-items-center overflow-hidden rounded-md bg-[var(--surface)]">
				{thumb ? (
					<img
						src={thumb}
						alt=""
						draggable={false}
						loading="lazy"
						className="max-h-full max-w-full object-contain"
					/>
				) : failed ? (
					<ImageOff className="h-6 w-6 text-[var(--muted)]" />
				) : null}
				{entry.kind === "video" ? (
					<span className="absolute bottom-1 left-1 grid h-5 w-5 place-items-center rounded-full bg-black/70 text-white">
						<Play className="h-3 w-3 fill-current" />
					</span>
				) : null}
			</div>
			<span className="mt-1 w-full truncate text-xs text-[var(--fg)]">{entry.name}</span>
			<span className="w-full truncate text-[11px] text-[var(--muted)]">
				{entry.width && entry.height ? `${entry.width}×${entry.height} · ` : ""}
				{formatBytes(entry.size)}
			</span>
		</button>
	);
}
