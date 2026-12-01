// What happens when the last window closes (plan decision 6.8). The app used to quit; now it
// stays in the tray so captures stay one shortcut away, and quitting is the tray's or the HUD's
// Quit. A CLI run still ends when its work does: it owns its own lifecycle.

export interface AllWindowsClosedFacts {
	/** The process is a CLI run (export, record, mcp...), not the GUI. */
	cli: boolean;
	/** The user's "keep running in the tray when closed" setting. */
	keepInTray: boolean;
	/** A quit is already under way: closing every window is part of it. */
	quitting: boolean;
}

export type AllWindowsClosedAction = "quit" | "stay-in-tray" | "nothing";

export function onAllWindowsClosed(facts: AllWindowsClosedFacts): AllWindowsClosedAction {
	if (facts.cli) return "nothing";
	if (facts.quitting) return "quit";
	return facts.keepInTray ? "stay-in-tray" : "quit";
}
