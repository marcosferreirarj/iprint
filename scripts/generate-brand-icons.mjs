// Generates every app icon from the "iP Lente" symbol (palette Ciano Elétrico):
//   public/iprint-symbol.svg      favicon and in-app logo (block, corner 14/64)
//   public/iprint-tray.png        tray icon (simplified glyph, it is shown at 16–24 px)
//   icons/icons/win/icon.ico      Windows: square block, corner 6/64, 16–256 px
//   icons/icons/png/NxN.png       Linux: round disc, 16–1024 px
// Below 32 px the simplified glyph is used: thicker strokes and no hexagonal pupil, which
// turns into noise at that size.
//
// Rasterizes with Playwright. Without its bundled browser installed, pick an installed one:
//   PW_CHANNEL=msedge node scripts/generate-brand-icons.mjs
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const INK = "#0B1120";
const CYAN = "#22D3EE";
const LIGHT = "#F1F5F9";

const FULL_GLYPH = `<circle cx="16" cy="17" r="4.5" fill="${CYAN}"/>
<rect x="12" y="26" width="8" height="26" rx="2" fill="${CYAN}"/>
<rect x="25" y="12" width="8" height="40" rx="2" fill="${CYAN}"/>
<circle cx="39" cy="26" r="10.5" fill="none" stroke="${CYAN}" stroke-width="7"/>
<polygon points="43,26 41,29.46 37,29.46 35,26 37,22.54 41,22.54" fill="${LIGHT}"/>`;

const SIMPLE_GLYPH = `<circle cx="16" cy="16" r="5.5" fill="${CYAN}"/>
<rect x="11" y="25" width="10" height="28" rx="1.5" fill="${CYAN}"/>
<rect x="25" y="11" width="10" height="42" rx="1.5" fill="${CYAN}"/>
<circle cx="40" cy="25.5" r="10" fill="none" stroke="${CYAN}" stroke-width="9"/>`;

const svg = (body) =>
	`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">\n${body}\n</svg>\n`;
const block = (radius, glyph) =>
	svg(`<rect width="64" height="64" rx="${radius}" fill="${INK}"/>\n${glyph}`);
const disc = (glyph) =>
	svg(
		`<circle cx="32" cy="32" r="30" fill="${INK}"/>\n<g transform="translate(32 32) scale(0.78) translate(-32.25 -32)">\n${glyph}\n</g>`,
	);
const glyphFor = (size) => (size < 32 ? SIMPLE_GLYPH : FULL_GLYPH);

/** An .ico whose entries are PNGs, which every Windows since Vista reads. */
export function packIco(images) {
	const header = Buffer.alloc(6 + 16 * images.length);
	header.writeUInt16LE(1, 2);
	header.writeUInt16LE(images.length, 4);
	let offset = header.length;
	images.forEach(({ size, png }, i) => {
		const entry = 6 + 16 * i;
		header.writeUInt8(size >= 256 ? 0 : size, entry);
		header.writeUInt8(size >= 256 ? 0 : size, entry + 1);
		header.writeUInt16LE(1, entry + 4);
		header.writeUInt16LE(32, entry + 6);
		header.writeUInt32LE(png.length, entry + 8);
		header.writeUInt32LE(offset, entry + 12);
		offset += png.length;
	});
	return Buffer.concat([header, ...images.map((image) => image.png)]);
}

async function main() {
	const browser = await chromium.launch({ channel: process.env.PW_CHANNEL });
	const page = await browser.newPage();
	const render = async (source, size) => {
		await page.setViewportSize({ width: size, height: size });
		await page.setContent(
			`<body style="margin:0;background:transparent">${source.replace("<svg ", `<svg width="${size}" height="${size}" style="display:block" `)}</body>`,
		);
		return page.screenshot({ omitBackground: true, type: "png" });
	};
	const out = (...parts) => path.join(ROOT, ...parts);

	await writeFile(out("public", "iprint-symbol.svg"), block(14, FULL_GLYPH));
	await writeFile(out("public", "iprint-tray.png"), await render(block(12, SIMPLE_GLYPH), 64));

	const linuxDir = out("icons", "icons", "png");
	await mkdir(linuxDir, { recursive: true });
	for (const size of [16, 24, 32, 48, 64, 128, 256, 512, 1024]) {
		await writeFile(
			path.join(linuxDir, `${size}x${size}.png`),
			await render(disc(glyphFor(size)), size),
		);
	}

	const ico = [];
	for (const size of [16, 24, 32, 48, 64, 128, 256]) {
		ico.push({ size, png: await render(block(6, glyphFor(size)), size) });
	}
	await mkdir(out("icons", "icons", "win"), { recursive: true });
	await writeFile(out("icons", "icons", "win", "icon.ico"), packIco(ico));

	await browser.close();
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
	await main();
}
