import { describe, expect, it, vi } from "vitest";
import { offersEditableCursor } from "./editableCursorAvailability";

const answer = (available: boolean, success = true) => vi.fn(async () => ({ success, available }));

describe("offersEditableCursor", () => {
	// Windows has no browser fallback, so there is nothing to probe.
	it("offers it on Windows without asking a helper", async () => {
		expect(await offersEditableCursor("win32", {})).toBe(true);
		expect(await offersEditableCursor("win32", undefined)).toBe(true);
	});

	it("offers it on Linux only when the native helper answers yes", async () => {
		expect(
			await offersEditableCursor("linux", { isNativeLinuxCaptureAvailable: answer(true) }),
		).toBe(true);
	});

	// Without the helper the browser records, and it always draws the system cursor into the
	// video: switching to the editable cursor restores nothing, so it is not offered.
	it("hides it when the helper is missing, or its answer is no", async () => {
		expect(
			await offersEditableCursor("linux", { isNativeLinuxCaptureAvailable: answer(true, false) }),
		).toBe(false);
	});

	it("hides it when the probe itself fails", async () => {
		const failing = vi.fn(async () => {
			throw new Error("ipc down");
		});
		expect(await offersEditableCursor("linux", { isNativeLinuxCaptureAvailable: failing })).toBe(
			false,
		);
	});

	it("asks the probe only on Linux", async () => {
		const linux = answer(false);
		const api = { isNativeLinuxCaptureAvailable: linux };
		expect(await offersEditableCursor("win32", api)).toBe(true);
		expect(await offersEditableCursor("linux", api)).toBe(false);
		expect(linux).toHaveBeenCalledTimes(1);
	});

	// A build with no preload (the browser shim) has no probe: the platform decides.
	it("falls back to the platform when there is no probe to ask", async () => {
		expect(await offersEditableCursor("linux", undefined)).toBe(true);
		expect(await offersEditableCursor("linux", {})).toBe(true);
		expect(await offersEditableCursor("freebsd", {})).toBe(false);
	});
});
