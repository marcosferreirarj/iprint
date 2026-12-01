import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { GalleryEntry } from "@/native/iprint/gallery";
import { clickSelection, gridWindow, visibleEntries } from "./galleryView";

const entry = (name: string, mtimeMs: number, size: number): GalleryEntry => ({
	path: `/w/${name}`,
	name,
	kind: "image",
	mtimeMs,
	size,
	thumbnailUrl: null,
	fileUrl: `file:///w/${name}`,
});

const entries = [
	entry("Login bug 2.png", 3, 10),
	entry("login bug 10.png", 1, 30),
	entry("report.jpg", 2, 20),
];

describe("visibleEntries", () => {
	it("filters by every typed word, ignoring case", () => {
		expect(visibleEntries(entries, "LOGIN 10", "name").map((e) => e.name)).toEqual([
			"login bug 10.png",
		]);
	});

	it("sorts newest first, by natural name, or largest first", () => {
		expect(visibleEntries(entries, "", "date").map((e) => e.mtimeMs)).toEqual([3, 2, 1]);
		expect(visibleEntries(entries, "", "name").map((e) => e.name)).toEqual([
			"Login bug 2.png",
			"login bug 10.png",
			"report.jpg",
		]);
		expect(visibleEntries(entries, "", "size").map((e) => e.size)).toEqual([30, 20, 10]);
	});
});

describe("clickSelection", () => {
	const ordered = ["a", "b", "c", "d", "e"];
	const none = { selected: new Set<string>(), anchor: null };

	it("selects one on a plain click", () => {
		const s = clickSelection({ selected: new Set(["a", "b"]), anchor: "a" }, ordered, "c", {
			ctrl: false,
			shift: false,
		});
		expect([...s.selected]).toEqual(["c"]);
		expect(s.anchor).toBe("c");
	});

	it("toggles with Ctrl", () => {
		const one = clickSelection(none, ordered, "b", { ctrl: true, shift: false });
		const two = clickSelection(one, ordered, "d", { ctrl: true, shift: false });
		const back = clickSelection(two, ordered, "b", { ctrl: true, shift: false });
		expect([...two.selected].sort()).toEqual(["b", "d"]);
		expect([...back.selected]).toEqual(["d"]);
	});

	it("selects a range with Shift, either direction, keeping the anchor", () => {
		const start = clickSelection(none, ordered, "d", { ctrl: false, shift: false });
		const range = clickSelection(start, ordered, "b", { ctrl: false, shift: true });
		expect([...range.selected].sort()).toEqual(["b", "c", "d"]);
		const shrink = clickSelection(range, ordered, "e", { ctrl: false, shift: true });
		expect([...shrink.selected].sort()).toEqual(["d", "e"]);
	});

	it("adds a range to the selection with Ctrl+Shift", () => {
		const s = clickSelection({ selected: new Set(["a"]), anchor: "c" }, ordered, "d", {
			ctrl: true,
			shift: true,
		});
		expect([...s.selected].sort()).toEqual(["a", "c", "d"]);
	});
});

describe("gridWindow", () => {
	const tile = { width: 100, height: 120, gap: 10 };

	it("renders only the visible rows plus overscan", () => {
		const w = gridWindow({ width: 450, height: 260, scrollTop: 1300 }, 10_000, tile, 1);
		expect(w.columns).toBe(4);
		expect(w.rowHeight).toBe(130);
		expect(w.totalHeight).toBe(2500 * 130);
		// Rows 10 and 11 are visible; the window reaches one row past each side.
		expect(w.start).toBe(9 * 4);
		expect(w.end).toBe(14 * 4);
	});

	it("always covers the viewport and stays in bounds (randomized)", () => {
		fc.assert(
			fc.property(
				fc.integer({ min: 0, max: 5000 }),
				fc.integer({ min: 1, max: 3000 }),
				fc.integer({ min: 1, max: 2000 }),
				fc.integer({ min: 0, max: 1_000_000 }),
				(count, width, height, scroll) => {
					const w = gridWindow({ width, height, scrollTop: scroll }, count, tile);
					expect(w.start).toBeGreaterThanOrEqual(0);
					expect(w.end).toBeLessThanOrEqual(count);
					expect(w.start).toBeLessThanOrEqual(w.end);
					const scrollTop = Math.min(scroll, Math.max(0, w.totalHeight - height));
					const again = gridWindow({ width, height, scrollTop }, count, tile);
					const firstVisible = Math.floor(scrollTop / w.rowHeight) * w.columns;
					const lastVisible = Math.min(
						count,
						Math.ceil((scrollTop + height) / w.rowHeight) * w.columns,
					);
					if (count > 0 && firstVisible < count) {
						expect(again.start).toBeLessThanOrEqual(firstVisible);
						expect(again.end).toBeGreaterThanOrEqual(lastVisible);
					}
				},
			),
		);
	});
});
