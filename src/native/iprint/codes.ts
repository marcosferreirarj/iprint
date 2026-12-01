// QR / barcode reader (Screenpresso §7.8): types and IPC channels shared by main and renderer.

export interface CodePoint {
	x: number;
	y: number;
}

export interface DecodedCode {
	/** zxing format name, e.g. "QRCode", "DataMatrix", "EAN-13". */
	format: string;
	text: string;
	position?: {
		topLeft: CodePoint;
		topRight: CodePoint;
		bottomRight: CodePoint;
		bottomLeft: CodePoint;
	};
}

export const CODES_CHANNELS = {
	readPng: "codes:read-png",
	readFile: "codes:read-file",
	/** The result window asks for the codes of the capture it was opened for. */
	getResult: "codes:get-result",
	openUrl: "codes:open-url",
	copyText: "codes:copy-text",
} as const;

export interface CodesApi {
	readPng(png: Uint8Array): Promise<DecodedCode[]>;
	readFile(path: string): Promise<DecodedCode[]>;
	/** Codes for the result window that calls it (null when it was not opened by a capture). */
	getResult(): Promise<DecodedCode[] | null>;
	/** Opens only http(s) URLs; resolves false for anything else. */
	openUrl(url: string): Promise<boolean>;
	copyText(text: string): Promise<void>;
}

declare module "./api" {
	interface IprintApi {
		codes: CodesApi;
	}
}
