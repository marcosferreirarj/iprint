// Turning a key press into an Electron accelerator for the shortcut editor, and spotting two
// actions bound to the same keys.

export interface KeyPress {
	key: string;
	code: string;
	ctrlKey: boolean;
	altKey: boolean;
	shiftKey: boolean;
	metaKey: boolean;
}

const NAMED_KEYS: Record<string, string> = {
	" ": "Space",
	ArrowUp: "Up",
	ArrowDown: "Down",
	ArrowLeft: "Left",
	ArrowRight: "Right",
	Enter: "Enter",
	Tab: "Tab",
	Backspace: "Backspace",
	Delete: "Delete",
	Insert: "Insert",
	Home: "Home",
	End: "End",
	PageUp: "PageUp",
	PageDown: "PageDown",
	PrintScreen: "PrintScreen",
};

/** The accelerator for a key press, or null while only modifiers are down or when the key alone
 *  would steal ordinary typing (a global shortcut needs a modifier unless it is F1-F24 or
 *  Print Screen). */
export function acceleratorFromEvent(e: KeyPress): string | null {
	let key: string | undefined;
	if (/^F([1-9]|1\d|2[0-4])$/.test(e.key)) key = e.key;
	// By position, so Shift+1 is "Shift+1" and not "!".
	else if (/^Key[A-Z]$/.test(e.code)) key = e.code.slice(3);
	else if (/^Digit\d$/.test(e.code)) key = e.code.slice(5);
	else if (e.key === "+") key = "Plus";
	else key = NAMED_KEYS[e.key] ?? (e.key.length === 1 ? e.key.toUpperCase() : undefined);
	if (!key) return null;
	const modifiers = [
		e.ctrlKey && "Control",
		e.altKey && "Alt",
		e.shiftKey && "Shift",
		e.metaKey && "Super",
	].filter((m): m is string => Boolean(m));
	if (modifiers.length === 0 && !/^F\d+$/.test(key) && key !== "PrintScreen") return null;
	return [...modifiers, key].join("+");
}

/** Actions whose shortcut is also used by another action. */
export function duplicateShortcuts(shortcuts: Record<string, string>): Set<string> {
	const byAccelerator = new Map<string, string[]>();
	for (const [action, accelerator] of Object.entries(shortcuts)) {
		if (!accelerator) continue;
		const normalized = accelerator.toLowerCase().replace("commandorcontrol", "control");
		byAccelerator.set(normalized, [...(byAccelerator.get(normalized) ?? []), action]);
	}
	return new Set([...byAccelerator.values()].filter((a) => a.length > 1).flat());
}
