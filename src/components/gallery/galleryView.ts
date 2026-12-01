// Pure logic of the gallery grid: filtering, sorting, Explorer-style selection and the window of
// tiles a virtualized grid renders.
import type { GalleryEntry } from "@/native/iprint/gallery";

export type GallerySort = "date" | "name" | "size";

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

/** Name filter (every typed word must appear, any case), then the sort: newest, A-Z, largest. */
export function visibleEntries(
	entries: readonly GalleryEntry[],
	filter: string,
	sort: GallerySort,
): GalleryEntry[] {
	const words = filter.toLowerCase().split(/\s+/).filter(Boolean);
	const shown = entries.filter((e) => {
		const name = e.name.toLowerCase();
		return words.every((w) => name.includes(w));
	});
	const by: Record<GallerySort, (a: GalleryEntry, b: GalleryEntry) => number> = {
		date: (a, b) => b.mtimeMs - a.mtimeMs,
		name: (a, b) => collator.compare(a.name, b.name),
		size: (a, b) => b.size - a.size,
	};
	return shown.sort((a, b) => by[sort](a, b) || collator.compare(a.name, b.name));
}

export interface Selection {
	selected: ReadonlySet<string>;
	anchor: string | null;
}

/** Click: only this one. Ctrl: toggle. Shift: the range from the anchor (added to the selection
 *  with Ctrl too). */
export function clickSelection(
	current: Selection,
	ordered: readonly string[],
	clicked: string,
	mods: { ctrl: boolean; shift: boolean },
): Selection {
	if (mods.shift && current.anchor !== null) {
		const from = ordered.indexOf(current.anchor);
		const to = ordered.indexOf(clicked);
		if (from >= 0 && to >= 0) {
			const range = ordered.slice(Math.min(from, to), Math.max(from, to) + 1);
			const selected = new Set(mods.ctrl ? current.selected : []);
			for (const p of range) selected.add(p);
			return { selected, anchor: current.anchor };
		}
	}
	if (mods.ctrl) {
		const selected = new Set(current.selected);
		if (selected.has(clicked)) selected.delete(clicked);
		else selected.add(clicked);
		return { selected, anchor: clicked };
	}
	return { selected: new Set([clicked]), anchor: clicked };
}

export interface GridWindow {
	columns: number;
	rowHeight: number;
	totalHeight: number;
	/** Indexes [start, end) of the tiles to render. */
	start: number;
	end: number;
}

/** Which tiles a viewport shows, plus a few rows of margin so scrolling never shows holes. */
export function gridWindow(
	viewport: { width: number; height: number; scrollTop: number },
	count: number,
	tile: { width: number; height: number; gap: number },
	overscanRows = 2,
): GridWindow {
	const columns = Math.max(1, Math.floor((viewport.width + tile.gap) / (tile.width + tile.gap)));
	const rowHeight = tile.height + tile.gap;
	const rows = Math.ceil(count / columns);
	const firstRow = Math.max(0, Math.floor(viewport.scrollTop / rowHeight) - overscanRows);
	const lastRow = Math.min(
		rows - 1,
		Math.ceil((viewport.scrollTop + viewport.height) / rowHeight) + overscanRows,
	);
	return {
		columns,
		rowHeight,
		totalHeight: rows * rowHeight,
		start: Math.min(count, firstRow * columns),
		end: Math.min(count, (lastRow + 1) * columns),
	};
}

export function formatBytes(bytes: number): string {
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
	return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
