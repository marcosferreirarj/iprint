import { describe, expect, it } from "vitest";
import { adbCandidates, parseDevices } from "./adb";

describe("parseDevices", () => {
	it("reads ready, unauthorized, offline and no-permissions devices", () => {
		const output = [
			"* daemon not running; starting now at tcp:5037",
			"* daemon started successfully",
			"List of devices attached",
			"emulator-5554          device product:sdk_gphone64_x86_64 model:sdk_gphone64_x86_64 device:emu64xa transport_id:1",
			"R58M123ABC             unauthorized usb:1-1 transport_id:2",
			"0123456789ABCDEF       offline transport_id:3",
			"9A8B7C6D               no permissions (missing udev rules? user is in the plugdev group); see [http://developer.android.com/tools/device.html] usb:1-2 transport_id:4",
			"",
		].join("\r\n");
		expect(parseDevices(output)).toEqual([
			{
				serial: "emulator-5554",
				state: "device",
				model: "sdk gphone64 x86 64",
				product: "sdk_gphone64_x86_64",
			},
			{ serial: "R58M123ABC", state: "unauthorized" },
			{ serial: "0123456789ABCDEF", state: "offline" },
			{ serial: "9A8B7C6D", state: "no-permissions" },
		]);
	});

	it("returns nothing when no device is attached", () => {
		expect(parseDevices("List of devices attached\n\n")).toEqual([]);
	});
});

describe("adbCandidates", () => {
	it("searches PATH, the SDK variables and %LOCALAPPDATA% on Windows", () => {
		expect(
			adbCandidates(
				{
					Path: "C:\\tools;C:\\bin",
					ANDROID_HOME: "D:\\sdk",
					LOCALAPPDATA: "C:\\Users\\u\\AppData\\Local",
				},
				"win32",
				"C:\\Users\\u",
			),
		).toEqual([
			"C:\\tools\\adb.exe",
			"C:\\bin\\adb.exe",
			"D:\\sdk\\platform-tools\\adb.exe",
			"C:\\Users\\u\\AppData\\Local\\Android\\Sdk\\platform-tools\\adb.exe",
		]);
	});

	it("searches PATH, ANDROID_SDK_ROOT and ~/Android/Sdk on Linux", () => {
		expect(
			adbCandidates({ PATH: "/usr/bin", ANDROID_SDK_ROOT: "/opt/sdk" }, "linux", "/home/u"),
		).toEqual([
			"/usr/bin/adb",
			"/opt/sdk/platform-tools/adb",
			"/home/u/Android/Sdk/platform-tools/adb",
		]);
	});
});
