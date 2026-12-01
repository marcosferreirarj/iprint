import { describe, expect, it, vi } from "vitest";

vi.mock("electron", () => ({ BrowserWindow: class {}, ipcMain: {} }));
vi.mock("../rendererWindow", () => ({ loadRenderer: vi.fn(), rendererWebPreferences: vi.fn() }));

const { parseOverlayResult } = await import("./overlayWindow");

describe("parseOverlayResult", () => {
	it("accepts a well-formed region and colour", () => {
		expect(
			parseOverlayResult({
				kind: "region",
				displayId: 3,
				rect: { x: 1, y: 2, width: 3, height: 4, extra: true },
				includeCursor: true,
			}),
		).toEqual({
			kind: "region",
			displayId: 3,
			rect: { x: 1, y: 2, width: 3, height: 4 },
			includeCursor: true,
		});
		expect(parseOverlayResult({ kind: "color", hex: "#A0b1C2" })).toEqual({
			kind: "color",
			hex: "#A0b1C2",
		});
	});

	it("rejects anything else", () => {
		expect(parseOverlayResult(null)).toBeNull();
		expect(parseOverlayResult({ kind: "color", hex: "red" })).toBeNull();
		expect(
			parseOverlayResult({
				kind: "region",
				displayId: 1,
				rect: { x: 0, y: 0, width: 0, height: 4 },
			}),
		).toBeNull();
		expect(
			parseOverlayResult({
				kind: "region",
				displayId: 1,
				rect: { x: "0", y: 0, width: 1, height: 1 },
			}),
		).toBeNull();
		expect(
			parseOverlayResult({ kind: "region", rect: { x: 0, y: 0, width: 1, height: 1 } }),
		).toBeNull();
	});
});
