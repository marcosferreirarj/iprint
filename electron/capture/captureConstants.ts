// The capture constants the renderer needs too. Apart from captureSettings.ts, which reads files
// with node:fs and must never reach a renderer bundle.
export const IMAGE_FORMATS = ["png", "jpg", "webp", "bmp", "tiff", "gif"] as const;
export type ImageFormat = (typeof IMAGE_FORMATS)[number];

export const CAPTURE_ACTIONS = [
	"captureRegion",
	"captureFullscreen",
	"capturePreviousRegion",
	"captureScrolling",
	"recordVideo",
	"recordArea",
	"openGallery",
	"openApp",
] as const;
export type CaptureAction = (typeof CAPTURE_ACTIONS)[number];
