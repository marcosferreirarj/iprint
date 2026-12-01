#!/usr/bin/env node
// Splits the Linux build into two .deb packages (docs/screenpresso-parity.md, section 3.1):
//
//   iprint                   the base: recorder, screenshots, simple editor
//   iprint-editor-completo   only resources/full/ (compositor, transcription, segmentation),
//                            `Depends: iprint (>= <same version>)`
//
// apt has no optional components, so the choice the Windows installer makes with a checkbox is
// made here by installing the second package or not.
//
// Run after `electron-builder --linux` has produced release/<version>/linux-unpacked (the `dir`
// target is enough; a `deb` build leaves it too). Steps:
//   1. move linux-unpacked/resources/full out of the unpacked app;
//   2. re-run electron-builder on what is left (`--prepackaged`), so the base .deb, its
//      md5sums, Installed-Size and latest-linux.yml are electron-builder's own, computed
//      without full/ — repacking the .deb by hand would leave latest-linux.yml with the hash
//      of a package that no longer exists, and the updater would refuse every download;
//   3. read Package, Version, Architecture and Maintainer from that base .deb, and its install
//      root from its file list, so the second package can only ever match it;
//   4. build the second package with `dpkg-deb --build` from a staging tree.
//
// Linux only (dpkg-deb). Extra arguments are passed to electron-builder (`--publish never`).
// Usage: node scripts/build-deb-full.mjs [electron-builder args...]

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
export const FULL_SUFFIX = "-editor-completo";

/** The DEBIAN/control of the full-editor package. `base` holds the base package's fields. */
export function controlFile({ basePackage, version, architecture, maintainer, installedSizeKb }) {
	return [
		`Package: ${basePackage}${FULL_SUFFIX}`,
		`Version: ${version}`,
		`Architecture: ${architecture}`,
		`Maintainer: ${maintainer}`,
		`Installed-Size: ${installedSizeKb}`,
		// `>=`, not `=`: electron-updater installs only the base package with `dpkg -i`, and an exact
		// dependency would make dpkg refuse that update outright. A full/ left by an older version
		// is not loaded instead: the app requires the manifest's version to match its own
		// (electron/edition.ts) and falls back to the simple editor until this package is updated.
		`Depends: ${basePackage} (>= ${version})`,
		"Section: video",
		"Priority: optional",
		`Description: ${basePackage} full video editor`,
		" Adds the full video editor to iprint: effects, layouts, captions,",
		" transcription and AI editing (native compositor, speech-to-text and",
		" webcam segmentation). Without it iprint uses the simple editor.",
		"",
	].join("\n");
}

/** `iprint-editor-completo_2.4.0_amd64.deb`, the Debian file-name convention. */
export function fullDebFileName({ basePackage, version, architecture }) {
	return `${basePackage}${FULL_SUFFIX}_${version}_${architecture}.deb`;
}

/** The base package's install root (`/opt/iprint`) from `dpkg-deb -c` output: the directory
 *  holding `resources/app.asar`. */
export function installRootFromListing(listing) {
	const match = /\s\.(\/\S+)\/resources\/app\.asar\s*$/m.exec(listing);
	if (!match)
		throw new Error("The base .deb has no resources/app.asar: not an electron-builder package");
	return match[1];
}

/** Paths under resources/full/ in a `dpkg-deb -c` listing: must be none in the base package. */
export function fullEntriesInListing(listing) {
	return listing.split("\n").filter((line) => /\/resources\/full\//.test(line));
}

/** Fields of `dpkg-deb -f <deb> Package Version Architecture Maintainer`. */
export function parseControlFields(text) {
	const fields = {};
	for (const line of text.split("\n")) {
		const m = /^([A-Za-z-]+):\s*(.*)$/.exec(line);
		if (m) fields[m[1]] = m[2].trim();
	}
	for (const name of ["Package", "Version", "Architecture", "Maintainer"]) {
		if (!fields[name]) throw new Error(`The base .deb has no ${name} field`);
	}
	return fields;
}

/** Total size of a tree in KiB, rounded up, as Installed-Size wants. */
export function treeSizeKb(dir) {
	let bytes = 0;
	for (const entry of fs.readdirSync(dir, { withFileTypes: true, recursive: true })) {
		if (entry.isFile()) bytes += fs.statSync(path.join(entry.parentPath, entry.name)).size;
	}
	return Math.ceil(bytes / 1024);
}

function run(cmd, args, options = {}) {
	return execFileSync(cmd, args, {
		encoding: "utf8",
		stdio: ["ignore", "pipe", "inherit"],
		...options,
	});
}

function main(passThrough) {
	if (process.platform !== "linux") {
		throw new Error("build-deb-full.mjs builds .deb packages with dpkg-deb: run it on Linux.");
	}
	const version = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8")).version;
	const outDir = path.join(ROOT, "release", version);
	const unpacked = path.join(outDir, "linux-unpacked");
	const full = path.join(unpacked, "resources", "full");
	const staging = path.join(outDir, "editor-completo-staging");
	const parked = path.join(staging, "parked-full");

	// A run that failed after step 1 left full/ parked: put it back rather than lose it.
	if (!fs.existsSync(full) && fs.existsSync(parked)) fs.renameSync(parked, full);
	if (!fs.existsSync(path.join(full, "manifest.json"))) {
		throw new Error(
			`${path.relative(ROOT, full)}/manifest.json is missing: run electron-builder --linux first ` +
				"(scripts/before-pack.cjs writes the manifest, electron-builder.json5 ships it).",
		);
	}
	fs.rmSync(staging, { recursive: true, force: true });
	fs.mkdirSync(staging, { recursive: true });
	fs.renameSync(full, parked);

	// Step 2: the base package, without full/.
	for (const name of fs.readdirSync(outDir)) {
		if (name.endsWith(".deb")) fs.rmSync(path.join(outDir, name));
	}
	run(
		process.execPath,
		[
			path.join(ROOT, "node_modules", "electron-builder", "cli.js"),
			"--linux",
			"deb",
			"--prepackaged",
			unpacked,
			"--config.npmRebuild=false",
			...passThrough,
		],
		{ cwd: ROOT, stdio: "inherit" },
	);
	const debs = fs.readdirSync(outDir).filter((name) => name.endsWith(".deb"));
	if (debs.length !== 1) throw new Error(`Expected one base .deb in ${outDir}, found: ${debs}`);
	const baseDeb = path.join(outDir, debs[0]);

	// Step 3: everything about the second package comes from the first.
	const fields = parseControlFields(
		run("dpkg-deb", ["-f", baseDeb, "Package", "Version", "Architecture", "Maintainer"]),
	);
	const listing = run("dpkg-deb", ["-c", baseDeb]);
	const leaked = fullEntriesInListing(listing);
	if (leaked.length > 0) throw new Error(`The base .deb still contains full/:\n${leaked[0]}`);
	const installRoot = installRootFromListing(listing);

	// Step 4.
	const pkgRoot = path.join(staging, "pkg");
	const target = path.join(pkgRoot, installRoot, "resources", "full");
	fs.mkdirSync(path.dirname(target), { recursive: true });
	fs.renameSync(parked, target);
	fs.mkdirSync(path.join(pkgRoot, "DEBIAN"));
	const meta = {
		basePackage: fields.Package,
		version: fields.Version,
		architecture: fields.Architecture,
		maintainer: fields.Maintainer,
		installedSizeKb: treeSizeKb(target),
	};
	fs.writeFileSync(path.join(pkgRoot, "DEBIAN", "control"), controlFile(meta));
	const fullDeb = path.join(outDir, fullDebFileName(meta));
	run("dpkg-deb", ["--root-owner-group", "-Zxz", "--build", pkgRoot, fullDeb], {
		stdio: "inherit",
	});
	fs.rmSync(staging, { recursive: true, force: true });
	console.log(`Built ${path.relative(ROOT, baseDeb)} and ${path.relative(ROOT, fullDeb)}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
	try {
		main(process.argv.slice(2));
	} catch (error) {
		console.error(error.message);
		process.exit(1);
	}
}
