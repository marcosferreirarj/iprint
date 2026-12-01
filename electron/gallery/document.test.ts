import { describe, expect, it } from "vitest";
import { buildDocumentHtml, gifConcatList, gifFfmpegArgs, pdfMargins } from "./document";

const images = [
	{ src: "data:image/png;base64,AAA", caption: "a.png" },
	{ src: "file:///C:/x/b%20c.jpg", caption: "<b> & c.jpg" },
];

describe("buildDocumentHtml", () => {
	it("embeds every image with its caption, escaped", () => {
		const html = buildDocumentHtml(images, {
			title: "Bug <42>",
			layout: "flow",
			pageSize: "A4",
			marginMm: 10,
		});
		expect(html.startsWith("<!DOCTYPE html>")).toBe(true);
		expect(html).toContain('src="data:image/png;base64,AAA"');
		expect(html).toContain("&lt;b&gt; &amp; c.jpg");
		expect(html).toContain("<h1>Bug &lt;42&gt;</h1>");
		expect(html).toContain("@page { size: A4; margin: 10mm; }");
		expect(html).not.toContain("break-before: page");
		expect(html.match(/<figure>/g)).toHaveLength(2);
	});

	it("puts one image per page and leaves out an empty title", () => {
		const html = buildDocumentHtml(images, {
			title: "  ",
			layout: "page",
			pageSize: "Letter",
			marginMm: 0,
		});
		expect(html).toContain("figure + figure { break-before: page; }");
		expect(html).toContain("size: Letter");
		expect(html).not.toContain("<h1>");
	});
});

describe("pdfMargins", () => {
	it("converts millimetres to inches", () => {
		expect(pdfMargins(25.4)).toEqual({
			marginType: "custom",
			top: 1,
			bottom: 1,
			left: 1,
			right: 1,
		});
	});
});

describe("GIF", () => {
	it("lists each frame with its duration and repeats the last", () => {
		expect(gifConcatList(["C:\\a\\f1.png", "/t/it's.png"], 1500)).toBe(
			"file 'C:/a/f1.png'\nduration 1.500\nfile '/t/it'\\''s.png'\nduration 1.500\nfile '/t/it'\\''s.png'\n",
		);
	});

	it("builds a looping GIF with its own palette, output last", () => {
		const args = gifFfmpegArgs("list.txt", "out.gif", 640, 480);
		expect(args.slice(args.indexOf("-f"), args.indexOf("-f") + 2)).toEqual(["-f", "concat"]);
		expect(args.slice(args.indexOf("-i"), args.indexOf("-i") + 2)).toEqual(["-i", "list.txt"]);
		const filter = args[args.indexOf("-filter_complex") + 1];
		expect(filter).toContain("scale=640:480");
		expect(filter).toContain("palettegen");
		expect(filter).toContain("paletteuse");
		expect(args.at(-1)).toBe("out.gif");
		expect(args.slice(args.indexOf("-loop"), args.indexOf("-loop") + 2)).toEqual(["-loop", "0"]);
	});
});
