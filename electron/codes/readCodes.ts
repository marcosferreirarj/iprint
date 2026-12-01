import { prepareZXingModule, readBarcodes } from "zxing-wasm/reader";
// Inlined into the main bundle: node_modules is not packaged, and by default zxing-wasm would fetch
// the .wasm from a CDN. ~1.3 MB of base64 in dist-electron, loaded once on the first read.
import wasmDataUrl from "zxing-wasm/reader/zxing_reader.wasm?url&inline";
import type { DecodedCode } from "../../src/native/iprint/codes";

let prepared = false;

function ensureModule(): void {
	if (prepared) return;
	const bytes = Buffer.from(wasmDataUrl.slice(wasmDataUrl.indexOf(",") + 1), "base64");
	const wasmBinary = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
	prepareZXingModule({ overrides: { wasmBinary: wasmBinary as ArrayBuffer } });
	prepared = true;
}

/** Decodes every QR / Data Matrix / Aztec / PDF417 / EAN / UPC / Code 128 / 39 in an image file. */
export async function readCodes(image: Uint8Array): Promise<DecodedCode[]> {
	ensureModule();
	const results = await readBarcodes(image, { tryHarder: true, maxNumberOfSymbols: 32 });
	return results
		.filter((r) => r.isValid)
		.map((r) => ({
			format: r.format,
			text: r.text,
			position: {
				topLeft: r.position.topLeft,
				topRight: r.position.topRight,
				bottomRight: r.position.bottomRight,
				bottomLeft: r.position.bottomLeft,
			},
		}));
}

/** Only web links are ever opened from a decoded code; everything else is copy-only. */
export function isOpenableUrl(text: string): boolean {
	try {
		const url = new URL(text.trim());
		return url.protocol === "http:" || url.protocol === "https:";
	} catch {
		return false;
	}
}
