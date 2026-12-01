// Bounded undo/redo over immutable snapshots. A drag previews through `replacePresent` and lands
// as one step with `commitFrom(before)`, so a stroke of 200 mouse moves undoes in one Ctrl+Z.

export interface History<T> {
	past: T[];
	present: T;
	future: T[];
}

export const HISTORY_LIMIT = 100;

export function createHistory<T>(present: T): History<T> {
	return { past: [], present, future: [] };
}

export function push<T>(history: History<T>, next: T, limit = HISTORY_LIMIT): History<T> {
	if (next === history.present) return history;
	return { past: [...history.past, history.present].slice(-limit), present: next, future: [] };
}

export function replacePresent<T>(history: History<T>, present: T): History<T> {
	return { ...history, present };
}

/** Ends a previewed change: one undo step back to `before`, or nothing when nothing changed. */
export function commitFrom<T>(history: History<T>, before: T, limit = HISTORY_LIMIT): History<T> {
	if (history.present === before) return history;
	return { past: [...history.past, before].slice(-limit), present: history.present, future: [] };
}

export function undo<T>(history: History<T>): History<T> {
	const previous = history.past.at(-1);
	if (previous === undefined) return history;
	return {
		past: history.past.slice(0, -1),
		present: previous,
		future: [history.present, ...history.future],
	};
}

export function redo<T>(history: History<T>): History<T> {
	const [next, ...rest] = history.future;
	if (next === undefined) return history;
	return { past: [...history.past, history.present], present: next, future: rest };
}
