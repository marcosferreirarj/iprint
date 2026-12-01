// OPENSCREEN_SYMBOL_FLOOR=host relaxes the one guard that keeps a Linux package
// startable on the distros the README claims. That is the right trade for a developer
// building for their own machine and a shipping bug anywhere else, so the two refusals
// that keep it local — an unknown value, and CI — are tested rather than trusted.
//
// Neither needs a payload to scan: resolveSymbolCeiling() decides from the environment
// alone, which is why it is the seam this file pokes at. The comparison it feeds is
// exercised for real by every `npm run build:linux`.
//
// The mode is read once at module load, so each case re-requires before-pack.cjs with a
// different environment instead of mutating state on an already-loaded copy.

import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const BEFORE_PACK = path.join(path.dirname(fileURLToPath(import.meta.url)), "before-pack.cjs");

/**
 * Run `body` against a fresh copy of before-pack.cjs loaded under `env`.
 *
 * The environment has to stay set for the call and not just the require: the mode is
 * captured at module load, but the CI check reads process.env when it runs, and a
 * helper that restored before handing back made that refusal look absent.
 */
function withEnv(env, body) {
	const saved = new Map(Object.keys(env).map((key) => [key, process.env[key]]));
	for (const [key, value] of Object.entries(env)) {
		if (value === undefined) delete process.env[key];
		else process.env[key] = value;
	}
	try {
		delete require.cache[require.resolve(BEFORE_PACK)];
		return body(require(BEFORE_PACK).__testing);
	} finally {
		for (const [key, value] of saved) {
			if (value === undefined) delete process.env[key];
			else process.env[key] = value;
		}
	}
}

describe("symbol-version ceiling", () => {
	it("uses the pinned floor when OPENSCREEN_SYMBOL_FLOOR is unset", () => {
		withEnv({ OPENSCREEN_SYMBOL_FLOOR: undefined, CI: undefined }, (t) => {
			const { ceiling, pinned } = t.resolveSymbolCeiling();

			expect(pinned).toBe(true);
			expect(ceiling).toBe(t.MAX_SYMBOL_VERSION);
		});
	});

	it("refuses an unknown value rather than guessing enforce or waive", () => {
		withEnv({ OPENSCREEN_SYMBOL_FLOOR: "yes-please", CI: undefined }, (t) => {
			expect(() => t.resolveSymbolCeiling()).toThrow(/not a value this guard knows/);
		});
	});

	it("refuses host mode under CI, so it cannot reach a published artifact", () => {
		withEnv({ OPENSCREEN_SYMBOL_FLOOR: "host", CI: "true" }, (t) => {
			expect(() => t.resolveSymbolCeiling()).toThrow(/refused under CI/);
		});
	});

	// Reads this machine's own libc/libstdc++, so it asserts shape rather than values:
	// every prefix the pinned floor names came back, and each one is a version this run
	// actually parsed out of an ELF.
	//
	// Deliberately NOT asserted: that the host ceiling is at least the pinned one. Host
	// mode substitutes, it does not raise — on a distro OLDER than the floor the ceiling
	// legitimately comes back lower, which makes the check stricter rather than weaker.
	// Requiring otherwise would fail this test on a correct machine.
	it.runIf(process.platform === "linux")("takes the ceiling from this machine in host mode", () => {
		withEnv({ OPENSCREEN_SYMBOL_FLOOR: "host", CI: undefined }, (t) => {
			const { ceiling, pinned } = t.resolveSymbolCeiling();

			expect(pinned).toBe(false);
			expect(ceiling).not.toBe(t.MAX_SYMBOL_VERSION);
			expect(Object.keys(ceiling).sort()).toEqual(Object.keys(t.MAX_SYMBOL_VERSION).sort());
			for (const [prefix, version] of Object.entries(ceiling)) {
				expect(version, `${prefix} came back as ${JSON.stringify(version)}`).toMatch(
					/^\d+(\.\d+)*$/,
				);
			}
		});
	});
});

// Payload fixtures: real files in a temp directory, since the guards read the disk.

import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";

function withPayload(files, body) {
	const dir = mkdtempSync(path.join(tmpdir(), "openscreen-payload-"));
	try {
		for (const [name, bytes] of Object.entries(files)) {
			writeFileSync(path.join(dir, name), bytes);
		}
		return body(dir);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

const testing = () => require(BEFORE_PACK).__testing;

// #616: packages shipped the libav shared objects but no ffmpeg CLI, so
// transcription over MCP and the CLI failed for want of ffmpeg.
describe("LINUX_REQUIRED", () => {
	it("refuses a payload that has everything except the ffmpeg binary", () => {
		const { LINUX_REQUIRED, checkNativePayload } = testing();
		const everything = [
			"libonnxruntime.so",
			"compositor_view.node",
			"openscreen-pipewire-helper",
			"whisper-stt-server",
			"libggml-base.so",
			...["avcodec", "avformat", "avutil", "swresample", "swscale", "avfilter"].map(
				(lib, i) => `lib${lib}.so.${62 - i}`,
			),
		];
		const check = (dir) =>
			checkNativePayload({
				dir,
				required: LINUX_REQUIRED,
				osLabel: "Linux",
				bundleNoun: "the package",
				emptyDirFix: "unused",
			});
		const payload = (names) => Object.fromEntries(names.map((n) => [n, Buffer.from("x")]));
		withPayload(payload(everything), (dir) => {
			expect(() => check(dir)).toThrow(/ffmpeg CLI/);
		});
		withPayload(payload([...everything, "ffmpeg"]), (dir) => {
			expect(() => check(dir)).not.toThrow();
		});
	});
});

// The Windows counterpart. A synthetic PE32+ carrying only what importedDlls() reads: the
// COFF machine, one section, and an import directory naming `imports`. The tests run on
// the Linux CI, where no real Windows binary exists to point the guard at.
const MACHINE = { x64: 0x8664, arm64: 0xaa64 };

function pe(machine, imports) {
	const pe = 0x40;
	const opt = pe + 24;
	const dirs = opt + 112;
	const sectionTable = dirs + 16 * 8;
	const raw = 0x200;
	const va = 0x1000;
	const descriptors = (imports.length + 1) * 20;
	const names = imports.map((name) => Buffer.from(`${name}\0`, "latin1"));
	const b = Buffer.alloc(raw + descriptors + names.reduce((n, name) => n + name.length, 0));
	b.writeUInt16LE(0x5a4d, 0); // "MZ"
	b.writeUInt32LE(pe, 0x3c);
	b.writeUInt32LE(0x00004550, pe); // "PE\0\0"
	b.writeUInt16LE(machine, pe + 4);
	b.writeUInt16LE(1, pe + 6); // NumberOfSections
	b.writeUInt16LE(sectionTable - opt, pe + 20); // SizeOfOptionalHeader
	b.writeUInt16LE(0x20b, opt); // PE32+
	b.writeUInt32LE(16, dirs - 4); // NumberOfRvaAndSizes
	b.writeUInt32LE(va, dirs + 8); // import directory RVA
	b.writeUInt32LE(va, sectionTable + 12); // VirtualAddress
	b.writeUInt32LE(b.length - raw, sectionTable + 16); // VirtualSize
	b.writeUInt32LE(raw, sectionTable + 20); // PointerToRawData
	let at = raw + descriptors;
	names.forEach((name, i) => {
		b.writeUInt32LE(va + (at - raw), raw + i * 20 + 12); // IMAGE_IMPORT_DESCRIPTOR.Name
		name.copy(b, at);
		at += name.length;
	});
	return b;
}

/** A bin/ directory holding one `win32-<arch>` folder per key, the way electron-builder sees it. */
function withWinBin(dirs, body) {
	const bin = mkdtempSync(path.join(tmpdir(), "openscreen-winbin-"));
	try {
		for (const [tag, files] of Object.entries(dirs)) {
			mkdirSync(path.join(bin, tag));
			for (const [name, bytes] of Object.entries(files)) {
				writeFileSync(path.join(bin, tag, name), bytes);
			}
		}
		return body(bin);
	} finally {
		rmSync(bin, { recursive: true, force: true });
	}
}

describe("checkWinShippedRedist", () => {
	// The arm64 installer as CI builds it: the native payload, plus the x64 whisper
	// helper that runs under emulation until a native one is staged. `win32-*/*` ships
	// both directories.
	const arm64Native = {
		"onnxruntime.dll": pe(MACHINE.arm64, ["MSVCP140.dll", "KERNEL32.dll"]),
		"msvcp140.dll": pe(MACHINE.arm64, ["KERNEL32.dll"]),
	};
	const x64Fallback = {
		"whisper-stt-server.exe": pe(MACHINE.x64, ["ggml-base.dll", "KERNEL32.dll"]),
		"ggml-base.dll": pe(MACHINE.x64, ["VCOMP140.DLL", "KERNEL32.dll"]),
	};

	it("refuses the arm64 package when its x64 fallback has no x64 OpenMP runtime", () => {
		withWinBin({ "win32-arm64": arm64Native, "win32-x64": x64Fallback }, (bin) => {
			expect(() => testing().checkWinShippedRedist(bin)).toThrow(
				/win32-x64[\s\S]*ggml-base\.dll imports VCOMP140\.DLL/,
			);
		});
	});

	it("passes once the x64 runtime sits beside the x64 libraries", () => {
		const x64 = { ...x64Fallback, "vcomp140.dll": pe(MACHINE.x64, ["KERNEL32.dll"]) };
		withWinBin({ "win32-arm64": arm64Native, "win32-x64": x64 }, (bin) => {
			expect(() => testing().checkWinShippedRedist(bin)).not.toThrow();
		});
	});

	// The name check alone is satisfied by the wrong file: an ARM64 vcomp140.dll in
	// win32-x64 is exactly the copy the x64 loader cannot use.
	it("refuses a runtime DLL built for the other architecture", () => {
		const x64 = { ...x64Fallback, "vcomp140.dll": pe(MACHINE.arm64, ["KERNEL32.dll"]) };
		withWinBin({ "win32-arm64": arm64Native, "win32-x64": x64 }, (bin) => {
			expect(() => testing().checkWinShippedRedist(bin)).toThrow(
				/vcomp140\.dll in win32-x64 is built for arm64/,
			);
		});
	});

	// The arm64 Redist folder's vcruntime140_1.dll really does carry an x64 header (it is
	// the ARM64EC build for emulated code). Nothing ARM64 imports it, so it must not fail
	// the package — measured on the 1.13.0 arm64 installer, where it sits unused.
	it("ignores a runtime DLL of another machine that nothing in the directory imports", () => {
		const arm64 = { ...arm64Native, "vcruntime140_1.dll": pe(MACHINE.x64, ["KERNEL32.dll"]) };
		withWinBin({ "win32-arm64": arm64 }, (bin) => {
			expect(() => testing().checkWinShippedRedist(bin)).not.toThrow();
		});
	});

	// Not only the runtime: an x64 compositor addon in win32-arm64 has the right name and
	// clean imports, and an ARM64 process still cannot load it.
	it("refuses any native binary built for the other architecture", () => {
		const arm64 = {
			...arm64Native,
			"compositor_view.node": pe(MACHINE.x64, ["KERNEL32.dll"]),
		};
		withWinBin({ "win32-arm64": arm64 }, (bin) => {
			expect(() => testing().checkWinShippedRedist(bin)).toThrow(
				/compositor_view\.node in win32-arm64 is built for x64/,
			);
		});
	});
});

// Two editions (docs/screenpresso-parity.md, section 3). electron-builder.json5 ships
// electron/native/bin/<tag>/ through two filters, the base and resources/full/. A file that
// matches neither is silently dropped from every installer, and one that matches the wrong
// side ships the full editor in the simple edition (or leaves it broken in the full one);
// nothing at pack time can see either, so the split is pinned here. Matching mirrors
// app-builder-lib's FileMatcher: minimatch with `dot`, kept unless a `!` pattern matches.
import JSON5 from "json5";
import { minimatch } from "minimatch";

const BUILDER = JSON5.parse(
	readFileSync(path.join(path.dirname(BEFORE_PACK), "..", "electron-builder.json5"), "utf8"),
);

function shipped(filter, file) {
	const match = (pattern) => minimatch(file, pattern, { dot: true });
	const negated = filter.filter((p) => p.startsWith("!")).map((p) => p.slice(1));
	return filter.filter((p) => !p.startsWith("!")).some(match) && !negated.some(match);
}

function sideOf(platform, file) {
	const [base, full] = BUILDER[platform].extraResources;
	expect(base.to).toBe("electron/native/bin");
	expect(full.to).toBe("full/electron/native/bin");
	const inBase = shipped(base.filter, file);
	const inFull = shipped(full.filter, file);
	return inBase && inFull ? "both" : inBase ? "base" : inFull ? "full" : "dropped";
}

describe("edition split in electron-builder.json5", () => {
	it("splits the Windows payload: compositor, STT and ONNX to full/, capture and ffmpeg to the base", () => {
		const expected = {
			"compositor_view.node": "full",
			"onnxruntime.dll": "full",
			"whisper-stt-server.exe": "full",
			"ggml-base.dll": "full",
			"ggml-cpu.dll": "full",
			"whisper.dll": "full",
			"parakeet.dll": "full",
			"wgc-capture.exe": "base",
			"cursor-sampler.exe": "base",
			"ffmpeg-shared.exe": "base",
			"avcodec-62.dll": "base",
			"avfilter-11.dll": "base",
			"swscale-9.dll": "base",
			"vcomp140.dll": "both",
			"msvcp140.dll": "both",
			"vcruntime140_1.dll": "both",
			"ffmpeg.exe": "dropped",
		};
		for (const [name, side] of Object.entries(expected)) {
			expect([name, sideOf("win", `win32-x64/${name}`)]).toEqual([name, side]);
		}
	});

	it("splits the Linux payload, keeping the helper's own ffmpeg in the base", () => {
		const expected = {
			"compositor_view.node": "full",
			"libavcodec.so.62": "full",
			"libswscale.so.9": "full",
			"libonnxruntime.so": "full",
			"whisper-stt-server": "full",
			"libggml-base.so.0": "full",
			"libwhisper.so.1": "full",
			"libparakeet.so": "full",
			"libgomp.so.1": "full",
			"openscreen-pipewire-helper": "base",
			ffmpeg: "base",
			"helper-ffmpeg/libavcodec.so.62": "base",
			"helper-ffmpeg/libswscale.so.9": "base",
		};
		for (const [name, side] of Object.entries(expected)) {
			expect([name, sideOf("linux", `linux-x64/${name}`)]).toEqual([name, side]);
		}
	});

	it("ships the segmentation model and the manifest under full/", () => {
		const to = Object.fromEntries(BUILDER.extraResources.map((r) => [r.from, r.to]));
		expect(to["public/mediapipe"]).toBe("full/mediapipe");
		expect(to["release/full/manifest.json"]).toBe("full/manifest.json");
	});
});

describe("fullEditionManifest", () => {
	it("records the version and what the full editor adds", () => {
		expect(JSON.parse(testing().fullEditionManifest("2.4.0"))).toEqual({
			version: "2.4.0",
			components: ["compositor", "transcription", "webcam-segmentation"],
		});
	});
});
