import { describe, expect, it } from "vitest";
import {
	classifyInstall,
	type InstallProbe,
	offersUpdateCheck,
	ownsItsUpdates,
} from "./install-channel";

/** A packaged Linux install with no channel markers at all. Every case overrides only the
 *  fields it is about, so a test never accidentally depends on the host it runs on. */
function probe(overrides: Partial<InstallProbe> = {}): InstallProbe {
	return {
		platform: "linux",
		isPackaged: true,
		packageType: null,
		...overrides,
	};
}

describe("classifyInstall", () => {
	it("reports dev for an unpacked build regardless of platform", () => {
		for (const platform of ["win32", "linux"] as const) {
			expect(classifyInstall(probe({ platform, isPackaged: false }))).toBe("dev");
		}
	});

	it("classifies the installers we build and own", () => {
		expect(classifyInstall(probe({ platform: "win32" }))).toBe("nsis");
		expect(classifyInstall(probe({ packageType: "deb" }))).toBe("deb");
	});

	it("returns unknown rather than guessing when a Linux build carries no marker", () => {
		expect(classifyInstall(probe())).toBe("unknown");
		expect(classifyInstall(probe({ packageType: "tar.gz" }))).toBe("unknown");
	});
});

describe("ownsItsUpdates", () => {
	it("allows self-update only for the artifacts we build and can replace", () => {
		expect(ownsItsUpdates("nsis")).toBe(true);
		expect(ownsItsUpdates("deb")).toBe(true);
		expect(ownsItsUpdates("dev")).toBe(false);
		expect(ownsItsUpdates("unknown")).toBe(false);
	});
});

describe("offersUpdateCheck", () => {
	// An update must never interrupt a take. The app and Help menus are built once, so the
	// veto has to live in the rule rather than in one surface's template.
	it("withdraws the check for the length of a recording", () => {
		expect(offersUpdateCheck({ recording: true })).toBe(false);
		expect(offersUpdateCheck({ recording: false })).toBe(true);
	});
});
