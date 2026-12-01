#!/usr/bin/env node
// Builds electron-updater's latest.yml from installers built on different runners.
//
// Each Windows arch builds natively on its own runner, and electron-builder writes a
// latest.yml per job listing only that job's installer. Both would land on the same release
// path, so the second upload would serve one arch the other's build. Instead each job
// `describe`s its installer into a JSON sidecar, and publish-release `merge`s the sidecars into
// ONE feed listing every installer; electron-updater picks the entry whose name carries its
// process.arch. The first sidecar also becomes the legacy top-level `path:`.
//
//   node .github/scripts/update-feed.mjs describe <installer> <version> <out.json>
//   node .github/scripts/update-feed.mjs merge <a.json> <b.json> ... <out.yml>

import { createHash } from "node:crypto";
import { readFileSync, statSync, writeFileSync } from "node:fs";
import { basename } from "node:path";
import { fileURLToPath } from "node:url";

export function describe(file, version) {
	const sha512 = createHash("sha512").update(readFileSync(file)).digest("base64");
	return { version, url: basename(file), sha512, size: statSync(file).size };
}

export function merge(infos, releaseDate = new Date().toISOString()) {
	if (infos.length === 0) throw new Error("merge: no installers to list");
	const [first] = infos;
	const stray = infos.find((info) => info.version !== first.version);
	if (stray) throw new Error(`merge: ${stray.url} is ${stray.version}, not ${first.version}`);
	const files = infos.flatMap((info) => [
		`  - url: ${info.url}`,
		`    sha512: ${info.sha512}`,
		`    size: ${info.size}`,
	]);
	return [
		`version: ${first.version}`,
		"files:",
		...files,
		`path: ${first.url}`,
		`sha512: ${first.sha512}`,
		`releaseDate: '${releaseDate}'`,
		"",
	].join("\n");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	const [command, ...args] = process.argv.slice(2);
	if (command === "describe" && args.length === 3) {
		const [file, version, out] = args;
		writeFileSync(out, `${JSON.stringify(describe(file, version), null, 2)}\n`);
	} else if (command === "merge" && args.length >= 2) {
		const out = args.pop();
		writeFileSync(out, merge(args.map((path) => JSON.parse(readFileSync(path, "utf8")))));
	} else {
		console.error("usage: update-feed.mjs describe <installer> <version> <out.json>");
		console.error("       update-feed.mjs merge <info.json>... <out.yml>");
		process.exit(2);
	}
}
