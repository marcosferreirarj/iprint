import { useCallback, useMemo, useRef, useState } from "react";
import { refitCanvas } from "@/lib/image-document/geometry";
import {
	commitFrom,
	createHistory,
	type History,
	push,
	redo,
	replacePresent,
	undo,
} from "@/lib/image-document/history";
import type { ImageDocument } from "@/lib/image-document/schema";

/** Changes with the same key less than this apart are one undo step (a slider being dragged,
 *  a word being typed). */
const COALESCE_MS = 800;

export function useEditorHistory() {
	const [history, setHistory] = useState<History<ImageDocument> | null>(null);
	const last = useRef<{ key: string; at: number } | null>(null);

	const reset = useCallback((document: ImageDocument) => {
		last.current = null;
		setHistory(createHistory(document));
	}, []);

	const apply = useCallback(
		(update: (document: ImageDocument) => ImageDocument, coalesceKey?: string) => {
			const now = Date.now();
			const coalesce =
				coalesceKey !== undefined &&
				last.current?.key === coalesceKey &&
				now - last.current.at < COALESCE_MS;
			last.current = coalesceKey === undefined ? null : { key: coalesceKey, at: now };
			setHistory(
				(h) => h && (coalesce ? replacePresent(h, update(h.present)) : push(h, update(h.present))),
			);
		},
		[],
	);

	return useMemo(
		() => ({
			history,
			reset,
			apply,
			// A dragged pasted image takes the canvas with it (see `fitCanvas`).
			preview: (document: ImageDocument) =>
				setHistory((h) => h && replacePresent(h, refitCanvas(document, true))),
			commit: (before: ImageDocument) => {
				last.current = null;
				setHistory((h) => h && commitFrom(replacePresent(h, refitCanvas(h.present)), before));
			},
			undo: () => setHistory((h) => h && undo(h)),
			redo: () => setHistory((h) => h && redo(h)),
		}),
		[history, reset, apply],
	);
}
