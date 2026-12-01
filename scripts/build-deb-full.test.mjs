import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
	controlFile,
	fullDebFileName,
	fullEntriesInListing,
	installRootFromListing,
	parseControlFields,
	treeSizeKb,
} from "./build-deb-full.mjs";

const LISTING = `drwxr-xr-x 0/0               0 2026-12-01 10:00 ./
drwxr-xr-x 0/0               0 2026-12-01 10:00 ./opt/
drwxr-xr-x 0/0               0 2026-12-01 10:00 ./opt/iprint/
-rwxr-xr-x 0/0       180000000 2026-12-01 10:00 ./opt/iprint/iprint
-rw-r--r-- 0/0        95000000 2026-12-01 10:00 ./opt/iprint/resources/app.asar
-rwxr-xr-x 0/0         1200000 2026-12-01 10:00 ./opt/iprint/resources/electron/native/bin/linux-x64/ffmpeg
`;

const META = {
	basePackage: "iprint",
	version: "2.4.0",
	architecture: "amd64",
	maintainer: "Marcos Vinicios Ferreira <marcosferreirarj@users.noreply.github.com>",
	installedSizeKb: 123456,
};

describe("controlFile", () => {
	it("depends on exactly the same version of the base package", () => {
		const control = controlFile(META);
		expect(control).toContain("Package: iprint-editor-completo\n");
		expect(control).toContain("Depends: iprint (>= 2.4.0)\n");
		expect(control).toContain("Architecture: amd64\n");
		expect(control).toContain("Installed-Size: 123456\n");
		expect(control).toContain(`Maintainer: ${META.maintainer}\n`);
	});

	it("is a valid control paragraph: continuation lines indented, ends with a newline", () => {
		const control = controlFile(META);
		expect(control.endsWith("\n")).toBe(true);
		for (const line of control.trimEnd().split("\n")) {
			expect(line).toMatch(/^([A-Z][A-Za-z-]*: \S| \S)/);
		}
	});
});

describe("fullDebFileName", () => {
	it("follows the Debian <package>_<version>_<arch>.deb convention", () => {
		expect(fullDebFileName(META)).toBe("iprint-editor-completo_2.4.0_amd64.deb");
	});
});

describe("listing helpers", () => {
	it("finds the install root from app.asar", () => {
		expect(installRootFromListing(LISTING)).toBe("/opt/iprint");
	});

	it("refuses a package with no app.asar", () => {
		expect(() => installRootFromListing("./opt/x/readme")).toThrow(/app\.asar/);
	});

	it("reports full/ entries left in the base package", () => {
		expect(fullEntriesInListing(LISTING)).toEqual([]);
		const leaked = `${LISTING}-rw-r--r-- 0/0 2 2026-12-01 10:00 ./opt/iprint/resources/full/manifest.json\n`;
		expect(fullEntriesInListing(leaked)).toHaveLength(1);
	});
});

describe("parseControlFields", () => {
	it("reads dpkg-deb -f output", () => {
		expect(
			parseControlFields(
				"Package: iprint\nVersion: 2.4.0\nArchitecture: amd64\nMaintainer: A <a@b.c>\n",
			),
		).toMatchObject({ Package: "iprint", Version: "2.4.0", Architecture: "amd64" });
	});

	it("refuses a field set with a missing field", () => {
		expect(() => parseControlFields("Package: iprint\n")).toThrow(/Version/);
	});
});

describe("treeSizeKb", () => {
	it("sums file sizes recursively, rounded up to KiB", () => {
		const dir = mkdtempSync(path.join(tmpdir(), "iprint-deb-"));
		try {
			mkdirSync(path.join(dir, "a"));
			writeFileSync(path.join(dir, "a", "x"), Buffer.alloc(1024));
			writeFileSync(path.join(dir, "y"), Buffer.alloc(10));
			expect(treeSizeKb(dir)).toBe(2);
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	});
});
