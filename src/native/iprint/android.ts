// Android capture via adb (Screenpresso §9): types and IPC channels shared by main and renderer.

/** `device` is ready; `unauthorized` waits for the USB debugging prompt on the phone. */
export type AndroidDeviceState = "device" | "unauthorized" | "offline" | "no-permissions" | string;

export interface AndroidDevice {
	serial: string;
	state: AndroidDeviceState;
	model?: string;
	product?: string;
}

export interface AndroidDeviceList {
	/** False when no adb executable was found; `devices` is then empty. */
	adbFound: boolean;
	devices: AndroidDevice[];
}

export interface AndroidCaptureResult {
	/** Where the post-capture pipeline saved it. */
	path: string;
	png: Uint8Array;
}

export const PLATFORM_TOOLS_URL = "https://developer.android.com/tools/releases/platform-tools";

export const ANDROID_CHANNELS = {
	listDevices: "android:list-devices",
	capture: "android:capture",
	openPlatformToolsPage: "android:open-platform-tools-page",
} as const;

export interface AndroidApi {
	listDevices(): Promise<AndroidDeviceList>;
	capture(serial: string): Promise<AndroidCaptureResult>;
	openPlatformToolsPage(): Promise<void>;
}

declare module "./api" {
	interface IprintApi {
		android: AndroidApi;
	}
}
