import path from "node:path";
import { describe, expect, it } from "vitest";
import { fullEditionDir, isFullEditionInstalled } from "./edition";

const resources = path.join("opt", "iprint", "resources");
const manifest = path.join(resources, "full", "manifest.json");
const reading = (text: string | null) => (file: string) => (file === manifest ? text : null);

describe("isFullEditionInstalled", () => {
	it("is always true in a dev checkout, whatever is on disk", () => {
		expect(
			isFullEditionInstalled({
				isPackaged: false,
				resourcesPath: resources,
				appVersion: "1.0.0",
				readText: () => null,
			}),
		).toBe(true);
	});

	it("is true when the packaged app carries full/manifest.json for its own version", () => {
		expect(
			isFullEditionInstalled({
				isPackaged: true,
				resourcesPath: resources,
				appVersion: "1.2.0",
				readText: reading('{"version":"1.2.0","components":[]}'),
			}),
		).toBe(true);
	});

	it("is false when the installer removed full/ (simple edition)", () => {
		expect(
			isFullEditionInstalled({
				isPackaged: true,
				resourcesPath: resources,
				appVersion: "1.2.0",
				readText: () => null,
			}),
		).toBe(false);
	});

	// Linux: electron-updater updates the base package only; the full one lags behind.
	it("is false when full/ was left by another version", () => {
		expect(
			isFullEditionInstalled({
				isPackaged: true,
				resourcesPath: resources,
				appVersion: "1.3.0",
				readText: reading('{"version":"1.2.0"}'),
			}),
		).toBe(false);
	});

	it("is false when the manifest is not JSON", () => {
		expect(
			isFullEditionInstalled({
				isPackaged: true,
				resourcesPath: resources,
				appVersion: "1.2.0",
				readText: reading("{"),
			}),
		).toBe(false);
	});
});

describe("fullEditionDir", () => {
	it("is resources/full", () => {
		expect(fullEditionDir(resources)).toBe(path.join(resources, "full"));
	});
});
