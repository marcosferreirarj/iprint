// How this copy of the app was installed, and therefore whether it can update itself.
//
// Two shipped channels: the NSIS installer on Windows and the .deb on Linux. Everything else
// is a dev build or a packaged build we cannot classify, which can only be pointed at the
// release page.
//
// One definition, so "may we update ourselves?" can never be asked two different ways.

import { readFileSync } from "node:fs";
import path from "node:path";
import { app } from "electron";

/** Where the running binary came from. */
export type InstallChannel =
	/** We own the update: an installer we built and can replace in place. */
	| "nsis"
	| "deb"
	/** Unpacked `npm run dev`, or a build we cannot classify. */
	| "dev"
	| "unknown";

/** The facts the classification needs. Passed in rather than read from globals so the
 *  decision table can be tested on every platform from any platform — CI is Linux-only,
 *  and an unpinned `process.platform` branch is green there and wrong everywhere else. */
export interface InstallProbe {
	platform: NodeJS.Platform;
	isPackaged: boolean;
	/** Contents of `<resourcesPath>/package-type`, or null. electron-builder writes this for
	 *  deb only, and only when a publish config resolves — see `probeInstall`. */
	packageType: string | null;
}

/** Pure decision table. */
export function classifyInstall(probe: InstallProbe): InstallChannel {
	if (!probe.isPackaged) return "dev";
	if (probe.packageType === "deb") return "deb";
	if (probe.platform === "win32") return "nsis";
	// A packaged Linux build with no package-type. Most likely `package-type` went missing (it
	// is only written when a publish config resolves); guessing wrong would hand the wrong
	// payload to the updater.
	return "unknown";
}

/** May this copy download and install a new version over itself? */
export function ownsItsUpdates(channel: InstallChannel): boolean {
	return channel === "nsis" || channel === "deb";
}

/** The single rule every update affordance keys off — Help menu, tray, HUD and the IPC
 *  handler — so it cannot be asked two different ways. An update check is never offered
 *  mid-take. Pure, so it can be pinned in a test. */
export function offersUpdateCheck(state: { readonly recording: boolean }): boolean {
	return !state.recording;
}

/** Memoized: `probeInstall()` touches the filesystem, and the answer cannot change while the
 *  process lives. Lives here rather than in main.ts so the diagnostic handler can ask too. */
let cachedChannel: InstallChannel | null = null;

export function getInstallChannel(): InstallChannel {
	if (cachedChannel === null) cachedChannel = classifyInstall(probeInstall());
	return cachedChannel;
}

export function probeInstall(): InstallProbe {
	return {
		platform: process.platform,
		isPackaged: app.isPackaged,
		packageType: readPackageType(),
	};
}

function readPackageType(): string | null {
	try {
		return readFileSync(path.join(process.resourcesPath, "package-type"), "utf8").trim();
	} catch {
		// Absent on every platform except a deb install. Not an error.
		return null;
	}
}
