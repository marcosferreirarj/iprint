import { describe, expect, it, vi } from "vitest";

vi.mock("electron", () => ({ app: {}, screen: {} }));

const { parseHelperWindows, parseStackingIds, parseXwininfoTree } = await import("./windowRects");

describe("parseHelperWindows", () => {
	it("reads the helper's JSON lines, skipping our own windows and junk", () => {
		const output = [
			'{"x":-8,"y":0,"width":800,"height":600,"pid":42,"title":"Editor \\"main\\""}',
			'{"x":0,"y":0,"width":100,"height":100,"pid":7,"title":"Ours"}',
			'{"x":0,"y":0,"width":0,"height":100,"pid":9,"title":"Empty"}',
			'{"x":1,"y":2,"width":3',
			"warning: something",
		].join("\r\n");
		expect(parseHelperWindows(output, 7)).toEqual([
			{ x: -8, y: 0, width: 800, height: 600, title: 'Editor "main"' },
		]);
	});
});

describe("X11 parsers", () => {
	it("reads _NET_CLIENT_LIST_STACKING", () => {
		expect(
			parseStackingIds(
				"_NET_CLIENT_LIST_STACKING(WINDOW): window id # 0x1E00007, 0x2200003, 0x3a00001\n",
			),
		).toEqual(["0x1e00007", "0x2200003", "0x3a00001"]);
		expect(parseStackingIds("_NET_CLIENT_LIST_STACKING:  not found.\n")).toEqual([]);
	});

	// Captured from `xwininfo -root -tree` under Cinnamon (Muffin reparents clients into frames).
	const tree = `
xwininfo: Window id: 0x1e3 (the root window) (has no name)

  Root window id: 0x1e3 (the root window) (has no name)
  Parent window id: 0x0 (none)
     3 children:
     0x4400017 (has no name): ()  1282x744+319+150  +319+150
        1 child:
        0x3a00001 "Mozilla Firefox": ("Navigator" "firefox")  1280x705+1+38  +320+188
     0x4400020 (has no name): ()  640x480+-10+-5  +-10+-5
        1 child:
        0x2200003 "Terminal": ("gnome-terminal-server" "Gnome-terminal")  640x450+0+30  +-10+25
           1 child:
           0x2200004 (has no name): ()  10x10+0+0  +-10+25
     0x1e00007 "Desktop": ("nemo-desktop" "Nemo-desktop")  1920x1080+0+0  +0+0
`;

	it("gives every window its frame's absolute rect and the client's title", () => {
		const windows = parseXwininfoTree(tree);
		expect(windows.get("0x3a00001")).toEqual({
			x: 319,
			y: 150,
			width: 1282,
			height: 744,
			title: "Mozilla Firefox",
		});
		expect(windows.get("0x2200003")).toEqual({
			x: -10,
			y: -5,
			width: 640,
			height: 480,
			title: "Terminal",
		});
		expect(windows.get("0x2200004")?.title).toBe("Terminal");
		expect(windows.get("0x1e00007")).toEqual({
			x: 0,
			y: 0,
			width: 1920,
			height: 1080,
			title: "Desktop",
		});
	});
});
