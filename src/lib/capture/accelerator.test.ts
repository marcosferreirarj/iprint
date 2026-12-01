import { describe, expect, it } from "vitest";
import { acceleratorFromEvent, duplicateShortcuts, type KeyPress } from "./accelerator";

const press = (key: string, code: string, mods: Partial<KeyPress> = {}): KeyPress => ({
	key,
	code,
	ctrlKey: false,
	altKey: false,
	shiftKey: false,
	metaKey: false,
	...mods,
});

describe("acceleratorFromEvent", () => {
	it("builds Electron accelerators", () => {
		expect(acceleratorFromEvent(press("F10", "F10", { ctrlKey: true }))).toBe("Control+F10");
		expect(acceleratorFromEvent(press("!", "Digit1", { ctrlKey: true, shiftKey: true }))).toBe(
			"Control+Shift+1",
		);
		expect(acceleratorFromEvent(press("s", "KeyS", { altKey: true }))).toBe("Alt+S");
		expect(acceleratorFromEvent(press("ArrowUp", "ArrowUp", { metaKey: true }))).toBe("Super+Up");
	});

	it("allows bare function keys and Print Screen only", () => {
		expect(acceleratorFromEvent(press("F9", "F9"))).toBe("F9");
		expect(acceleratorFromEvent(press("PrintScreen", "PrintScreen"))).toBe("PrintScreen");
		expect(acceleratorFromEvent(press("a", "KeyA"))).toBeNull();
	});

	it("waits while only modifiers are down", () => {
		expect(acceleratorFromEvent(press("Control", "ControlLeft", { ctrlKey: true }))).toBeNull();
	});
});

describe("duplicateShortcuts", () => {
	it("flags actions sharing keys, ignoring empty ones and CommandOrControl spelling", () => {
		expect(
			duplicateShortcuts({ a: "Control+F10", b: "CommandOrControl+F10", c: "", d: "", e: "F9" }),
		).toEqual(new Set(["a", "b"]));
	});
});
