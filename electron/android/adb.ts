import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import type { AndroidDevice } from "../../src/native/iprint/android";

const execFileAsync = promisify(execFile);
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** Where adb may live, most specific first: PATH, then the SDK variables, then the SDK default. */
export function adbCandidates(
	env: Record<string, string | undefined>,
	platform: NodeJS.Platform,
	home: string,
): string[] {
	const exe = platform === "win32" ? "adb.exe" : "adb";
	const join = platform === "win32" ? path.win32.join : path.posix.join;
	const delimiter = platform === "win32" ? ";" : ":";
	const pathDirs = (env.PATH ?? env.Path ?? "").split(delimiter).filter(Boolean);
	const sdkRoots = [env.ANDROID_HOME, env.ANDROID_SDK_ROOT].filter((d): d is string => !!d);
	if (platform === "win32" && env.LOCALAPPDATA)
		sdkRoots.push(join(env.LOCALAPPDATA, "Android", "Sdk"));
	if (platform === "linux") sdkRoots.push(join(home, "Android", "Sdk"));
	return [
		...pathDirs.map((dir) => join(dir, exe)),
		...sdkRoots.map((root) => join(root, "platform-tools", exe)),
	];
}

export function findAdb(): string | null {
	return adbCandidates(process.env, process.platform, os.homedir()).find(existsSync) ?? null;
}

/** Parses `adb devices -l`. Skips the header and the "* daemon …" chatter adb prints on start. */
export function parseDevices(output: string): AndroidDevice[] {
	const devices: AndroidDevice[] = [];
	for (const line of output.split(/\r?\n/)) {
		const trimmed = line.trim();
		if (!trimmed || trimmed.startsWith("*") || trimmed.startsWith("List of devices")) continue;
		const [serial, ...rest] = trimmed.split(/\s+/);
		if (rest.length === 0) continue;
		// Linux without udev rules: "no permissions (missing udev rules? …); see [url]"
		const state = rest[0] === "no" && rest[1] === "permissions" ? "no-permissions" : rest[0];
		const props = Object.fromEntries(
			rest
				.filter((t) => /^\w+:/.test(t))
				.map((t) => [t.slice(0, t.indexOf(":")), t.slice(t.indexOf(":") + 1)]),
		);
		devices.push({
			serial,
			state,
			...(props.model ? { model: props.model.replace(/_/g, " ") } : {}),
			...(props.product ? { product: props.product } : {}),
		});
	}
	return devices;
}

export async function listDevices(adb: string): Promise<AndroidDevice[]> {
	const { stdout } = await execFileAsync(adb, ["devices", "-l"], { timeout: 15_000 });
	return parseDevices(stdout);
}

/** A full-resolution PNG of the device screen. `exec-out` keeps stdout binary-safe (no CRLF). */
export async function screencap(adb: string, serial: string): Promise<Buffer> {
	const { stdout } = await execFileAsync(adb, ["-s", serial, "exec-out", "screencap", "-p"], {
		encoding: "buffer",
		maxBuffer: 512 * 1024 * 1024,
		timeout: 30_000,
	});
	if (!stdout.subarray(0, 8).equals(PNG_SIGNATURE)) {
		throw new Error(`adb screencap did not return a PNG: ${stdout.subarray(0, 200).toString()}`);
	}
	return stdout;
}
