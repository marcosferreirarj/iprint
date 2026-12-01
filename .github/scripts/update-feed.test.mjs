import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, describe as suite } from "vitest";
import { describe, merge } from "./update-feed.mjs";

suite("update-feed", () => {
	it("describes an installer the way electron-updater checks it", () => {
		const dir = mkdtempSync(join(tmpdir(), "update-feed-"));
		try {
			const file = join(dir, "iprint.Setup.1.0.0-x64.exe");
			writeFileSync(file, "installer");
			expect(describe(file, "1.0.0")).toEqual({
				version: "1.0.0",
				url: "iprint.Setup.1.0.0-x64.exe",
				// sha512("installer"), base64 — the encoding electron-updater compares against.
				sha512:
					"t3/i2G+8W9EW1qBz60R+dqdK3T+g0LgB+XU1ljJBvjzc4dvK7WA7ePAg0IRbLUv8iSzrKn0cjx2Yq8SBLvWvIQ==",
				size: 9,
			});
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	});

	it("lists every arch in one feed, the first as the legacy path", () => {
		const x64 = { version: "1.0.0", url: "a-x64.exe", sha512: "x+/=", size: 1 };
		const arm64 = { version: "1.0.0", url: "a-arm64.exe", sha512: "y", size: 2 };
		const feed = merge([x64, arm64], "2026-01-01T00:00:00.000Z");
		// The workflow greps these exact lines to count entries.
		expect(feed.match(/^ {2}- url: /gm)).toHaveLength(2);
		expect(feed).toBe(
			[
				"version: 1.0.0",
				"files:",
				"  - url: a-x64.exe",
				"    sha512: x+/=",
				"    size: 1",
				"  - url: a-arm64.exe",
				"    sha512: y",
				"    size: 2",
				"path: a-x64.exe",
				"sha512: x+/=",
				"releaseDate: '2026-01-01T00:00:00.000Z'",
				"",
			].join("\n"),
		);
	});

	it("refuses installers of different versions", () => {
		const a = { version: "1.0.0", url: "a", sha512: "s", size: 1 };
		expect(() => merge([a, { ...a, version: "1.0.1" }])).toThrow(/1\.0\.1/);
	});
});
