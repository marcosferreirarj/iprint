import { describe, expect, it } from "vitest";
import { onAllWindowsClosed } from "./trayLifecycle";

describe("onAllWindowsClosed", () => {
	it("stays in the tray when the setting is on", () => {
		expect(onAllWindowsClosed({ cli: false, keepInTray: true, quitting: false })).toBe(
			"stay-in-tray",
		);
	});

	it("quits when the setting is off", () => {
		expect(onAllWindowsClosed({ cli: false, keepInTray: false, quitting: false })).toBe("quit");
	});

	it("lets a quit already under way finish, setting or not", () => {
		expect(onAllWindowsClosed({ cli: false, keepInTray: true, quitting: true })).toBe("quit");
	});

	it("leaves a CLI run alone: it ends when its work does", () => {
		expect(onAllWindowsClosed({ cli: true, keepInTray: true, quitting: false })).toBe("nothing");
	});
});
