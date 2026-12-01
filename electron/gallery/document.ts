// The document generator (plan 7.8): selected captures as an HTML page, the same page printed to
// PDF by Chromium, or an animated GIF through ffmpeg. Everything here is pure; ops.ts does the IO.

export const PAGE_SIZES_MM = {
	A4: { width: 210, height: 297 },
	Letter: { width: 215.9, height: 279.4 },
} as const;

export interface DocumentImage {
	/** data: or file: URL. */
	src: string;
	caption: string;
}

export interface HtmlDocumentOptions {
	title: string;
	layout: "page" | "flow";
	pageSize: keyof typeof PAGE_SIZES_MM;
	marginMm: number;
}

export function escapeHtml(text: string): string {
	return text
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#39;");
}

/** One self-contained page. The @page rule makes the browser's own print match the PDF. */
export function buildDocumentHtml(images: DocumentImage[], options: HtmlDocumentOptions): string {
	const page = PAGE_SIZES_MM[options.pageSize];
	const margin = Math.max(0, options.marginMm);
	// Leaves room for the caption (and, on the first page, the title) so an image never spills.
	const imageMaxHeight = Math.max(20, page.height - 2 * margin - 25);
	const title = options.title.trim();
	const figures = images
		.map(
			(image) =>
				`<figure><img src="${escapeHtml(image.src)}" alt="${escapeHtml(image.caption)}"><figcaption>${escapeHtml(image.caption)}</figcaption></figure>`,
		)
		.join("\n");
	return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<title>${escapeHtml(title || "iprint")}</title>
<style>
@page { size: ${options.pageSize}; margin: ${margin}mm; }
body { font-family: system-ui, sans-serif; color: #111; margin: 0; }
@media screen { body { max-width: ${page.width - 2 * margin}mm; margin: 24px auto; padding: 0 16px; } }
h1 { font-size: 18pt; margin: 0 0 6mm; }
figure { margin: 0 0 8mm; text-align: center; break-inside: avoid; }
img { max-width: 100%; max-height: ${imageMaxHeight}mm; object-fit: contain; }
figcaption { font-size: 9pt; color: #555; margin-top: 2mm; }
${options.layout === "page" ? "figure + figure { break-before: page; }" : ""}
</style>
</head>
<body>
${title ? `<h1>${escapeHtml(title)}</h1>\n` : ""}${figures}
</body>
</html>
`;
}

/** printToPDF's custom margins are in inches. */
export function pdfMargins(marginMm: number) {
	const inches = Math.max(0, marginMm) / 25.4;
	return {
		marginType: "custom" as const,
		top: inches,
		bottom: inches,
		left: inches,
		right: inches,
	};
}

/** ffmpeg concat-demuxer list: each frame with its duration. The last frame is listed twice,
 *  the documented way to make the demuxer honour its duration. */
export function gifConcatList(frames: readonly string[], frameMs: number): string {
	const quote = (file: string) => `'${file.replace(/\\/g, "/").replace(/'/g, "'\\''")}'`;
	const seconds = (Math.max(20, frameMs) / 1000).toFixed(3);
	const lines = frames.flatMap((f) => [`file ${quote(f)}`, `duration ${seconds}`]);
	if (frames.length > 0) lines.push(`file ${quote(frames[frames.length - 1])}`);
	return `${lines.join("\n")}\n`;
}

/** Every frame letterboxed onto one canvas, with a palette built from all of them. */
export function gifFfmpegArgs(listFile: string, output: string, width: number, height: number) {
	const fit = `scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:color=white`;
	return [
		"-hide_banner",
		"-loglevel",
		"error",
		"-y",
		"-f",
		"concat",
		"-safe",
		"0",
		"-i",
		listFile,
		"-filter_complex",
		`[0:v]${fit},split[a][b];[a]palettegen[p];[b][p]paletteuse`,
		"-fps_mode",
		"vfr",
		"-loop",
		"0",
		output,
	];
}
