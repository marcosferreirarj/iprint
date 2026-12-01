import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RecordingsDirManager } from "./recordingsDirManager";
import type { RecordingsLocationStore } from "./recordingsLocationStore";

/** The private store, reached into to make a write fail or a recording start mid-await. */
const storeOf = (manager: RecordingsDirManager) =>
	(manager as unknown as { store: RecordingsLocationStore }).store;

describe("RecordingsDirManager", () => {
	let userDataDir: string;

	beforeEach(async () => {
		userDataDir = await mkdtemp(path.join(tmpdir(), "openscreen-recordings-dir-manager-"));
	});

	afterEach(async () => {
		await rm(userDataDir, { recursive: true, force: true });
	});

	it("starts at the default dir when nothing was persisted before", () => {
		const manager = new RecordingsDirManager(userDataDir, () => false);
		expect(manager.dir).toBe(manager.defaultDir);
		expect(manager.getInfo()).toEqual({ path: manager.defaultDir, isDefault: true });
	});

	it("switches to a custom dir and reports it as non-default", async () => {
		const manager = new RecordingsDirManager(userDataDir, () => false);
		const customDir = path.join(userDataDir, "custom-recordings");

		const resolved = await manager.setDir(customDir);

		expect(resolved).toBe(customDir);
		expect(manager.dir).toBe(customDir);
		expect(manager.getInfo()).toEqual({ path: customDir, isDefault: false });
	});

	it("resets to the default dir when passed null", async () => {
		const manager = new RecordingsDirManager(userDataDir, () => false);
		await manager.setDir(path.join(userDataDir, "custom-recordings"));

		const resolved = await manager.setDir(null);

		expect(resolved).toBe(manager.defaultDir);
		expect(manager.getInfo().isDefault).toBe(true);
	});

	it("refuses to switch while a recording is in progress", async () => {
		const manager = new RecordingsDirManager(userDataDir, () => true);
		const before = manager.dir;

		await expect(manager.setDir(path.join(userDataDir, "custom-recordings"))).rejects.toThrow(
			/recording is in progress/i,
		);
		expect(manager.dir).toBe(before);
	});

	it("persists the choice so a fresh manager picks it up", async () => {
		const customDir = path.join(userDataDir, "custom-recordings");
		const manager = new RecordingsDirManager(userDataDir, () => false);
		await manager.setDir(customDir);

		const reloaded = new RecordingsDirManager(userDataDir, () => false);
		expect(reloaded.dir).toBe(customDir);
	});

	// The core ordering fix: if persistence fails, the in-memory directory must
	// stay on the old (already-saved) value rather than silently running on an
	// unsaved one until restart.
	it("does not update the live dir when persistence fails", async () => {
		const manager = new RecordingsDirManager(userDataDir, () => false);
		const originalDir = manager.dir;

		const store = storeOf(manager);
		vi.spyOn(store, "setCustomDir").mockRejectedValueOnce(new Error("disk full"));

		await expect(manager.setDir(path.join(userDataDir, "custom-recordings"))).rejects.toThrow(
			"disk full",
		);
		expect(manager.dir).toBe(originalDir);
	});

	// A recording that starts mid-switch (after the initial guard, during the
	// mkdir/persist awaits) must not leave the manager pointed at a directory
	// that was never actually committed — memory and disk must both roll back.
	it("rolls back memory and disk if a recording starts during the persist await", async () => {
		let recording = false;
		const manager = new RecordingsDirManager(userDataDir, () => recording);
		const originalDir = manager.dir;

		const store = storeOf(manager);
		const realSetCustomDir = store.setCustomDir.bind(store);
		vi.spyOn(store, "setCustomDir").mockImplementation(async (...args: unknown[]) => {
			recording = true;
			return realSetCustomDir(...(args as [string | null]));
		});

		await expect(manager.setDir(path.join(userDataDir, "custom-recordings"))).rejects.toThrow(
			/recording is in progress/i,
		);
		expect(manager.dir).toBe(originalDir);
		expect(store.getCustomDir()).toBeNull();
	});

	describe("followWorkspace", () => {
		it("sends takes to the workspace while no custom folder is set", () => {
			const manager = new RecordingsDirManager(userDataDir, () => false);
			const workspace = path.join(userDataDir, "Pictures", "iprint");

			expect(manager.followWorkspace(workspace)).toBe(workspace);
			expect(manager.dir).toBe(workspace);
			expect(manager.getInfo()).toEqual({ path: workspace, isDefault: true });
		});

		it("leaves a custom folder in charge, and resetting it returns to the workspace", async () => {
			const manager = new RecordingsDirManager(userDataDir, () => false);
			const workspace = path.join(userDataDir, "workspace");
			const customDir = path.join(userDataDir, "custom-recordings");
			await manager.setDir(customDir);

			expect(manager.followWorkspace(workspace)).toBe(customDir);
			expect(await manager.setDir(null)).toBe(workspace);
		});

		it("keeps the running take's folder and applies the workspace on the next call", () => {
			let recording = false;
			const manager = new RecordingsDirManager(userDataDir, () => recording);
			const first = path.join(userDataDir, "first");
			const second = path.join(userDataDir, "second");
			manager.followWorkspace(first);

			recording = true;
			expect(manager.followWorkspace(second)).toBe(first);
			recording = false;
			expect(manager.followWorkspace(second)).toBe(second);
		});
	});

	it("serializes overlapping calls instead of interleaving their writes", async () => {
		const manager = new RecordingsDirManager(userDataDir, () => false);
		const dirA = path.join(userDataDir, "dir-a");
		const dirB = path.join(userDataDir, "dir-b");

		const [resultA, resultB] = await Promise.all([manager.setDir(dirA), manager.setDir(dirB)]);

		// Whichever wins the race, the manager must land on exactly one of them —
		// not a half-applied mix of both calls' state.
		expect([dirA, dirB]).toContain(resultA);
		expect(resultB).toBe(dirB);
		expect(manager.dir).toBe(dirB);
	});
});
