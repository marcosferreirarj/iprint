# Release and secrets

iprint's release machinery is one workflow, `.github/workflows/build.yml`, run by hand. It needs no secret beyond the automatic `GITHUB_TOKEN`. This page is the operational reference for cutting a release and for what the shipped builds update from. How the jobs are put together is in [CI workflows](ci-workflows.md#buildyml); what the packages contain is in [build and packaging](build-and-packaging.md).

## Release flow

A release is two steps: a commit that sets the version, then a manual run of `build.yml` with that version as its tag.

### 1. Set the version in a commit

Change the version in `package.json` **and** `package-lock.json` together:

```bash
npm version 2.5.0 --no-git-tag-version   # writes both files, creates no tag
git commit -am "chore(release): bump to 2.5.0"
git push
```

Never edit `package.json` alone: a release commit that bumps only `package.json` ships a lockfile whose root version disagrees with the package it locks, and `npm ci` does not reject that (the root `version` is not a dependency, so the sync check ignores it).

A pre-release uses a SemVer suffix: `2.5.0-rc.1`, `-beta.N` or `-alpha.N`.

### 2. Run `build.yml` with `release_tag`

Run **Build Electron App** from the Actions tab, or:

```bash
gh workflow run build.yml --ref <branch> -f release_tag=v2.5.0
```

- `--ref` is the branch holding the version commit. The build checks out that ref, so it must be the one with the bump.
- `release_tag` empty: the run builds the Windows x64/arm64 installers and both `.deb` packages as 30-day artifacts and publishes nothing. Use it to test a build.
- `release_tag` set: `publish-release` also runs. It **fails unless `package.json`'s version equals the tag without its `v`** — which is why the version is set in a commit first — then creates the GitHub release (and with it the tag, at the commit that was built), or re-uploads the assets with `--clobber` when the release already exists. A suffixed tag becomes a pre-release, not marked latest; a stable tag is marked latest.

Before publishing a stable version, run the [manual end-to-end checklist](../testing/manual-e2e-checklist.md) on the artifacts of a run with an empty `release_tag`, or on a pre-release. Nothing in `build.yml` enforces that; the gate is the operator. It is not a human-only gate: the checks need real OS mouse and keyboard events, which an agent with the computer-use MCP supplies. Mechanics: [AGENTS.md](../../AGENTS.md#desktop-e2e-testing-with-computer-use).

Do not re-run a published release to fix it: the re-run re-uploads every asset with `--clobber` over the tested ones, so the release no longer holds what was tested, and any machine that already downloaded the old one has a different build under the same version. Ship a new version instead.

### Which whisper helper a build ships

`build.yml` does not compile `whisper-stt-server`: `scripts/stage-whisper-stt.sh` downloads it from a run of `build-whisper-stt.yml` **in this repository** (`GITHUB_REPOSITORY`). It takes the most recent successful run built from the **same helper sources** as the commit being packaged — the `electron/native/whisper-stt` tree, `scripts/build-whisper-stt.sh` and the workflow, compared by git object id — not simply the latest artifact of any branch. No such run fails the build, and the error prints the command that makes one:

```bash
gh workflow run build-whisper-stt.yml --ref <branch or tag>
```

So `build-whisper-stt.yml` must have run before the first release build, and again after any helper change — it does so by itself on a push that touches those files. Its artifacts are kept 90 days; past that, re-run it. The Windows arm64 installer ships the `win32-x64` helper, which runs under emulation: no workflow builds an arm64 one yet.

## Updates

### The update feed

`publish` in `electron-builder.json5` is the `github` provider for `marcosferreirarj/iprint`, the same repository `publish-release` writes to. That embeds `app-update.yml` in every package, and electron-updater reads `latest.yml` (Windows, one entry per architecture, merged by `publish-release`) or `latest-linux.yml` (the base `.deb`) from the latest release. The NSIS `.blockmap` lets a Windows update download a delta instead of the full installer.

In-place updates apply to the NSIS and `.deb` installs only (`electron/install-channel.ts`); a dev build never updates. A Windows update runs the installer silently: the "Full video editor" page is skipped, and `build/installer.nsh` keeps whatever the user chose before.

### While the repository is private

The repository is private for now (decision in `docs/screenpresso-parity.md`, section 5.1). Consequences:

- **Automatic updates do not work.** electron-updater's `github` provider reads the releases without a token and gets a 404 from a private repository; embedding a token in the app is not an option. The update check must fail silently, and each new version is installed by hand. It starts working on its own when the repository goes public, with no code change.
- **The installers download only with a GitHub login**, from the run's artifacts or from the release.
- **Actions minutes are metered.** A full build is three heavy Windows/Linux jobs (Rust, ffmpeg, electron-builder), plus `build-whisper-stt.yml` when the helper changes. Windows runners cost more than Linux ones.
- **The `windows-11-arm` runner may not be available.** It was free for public repositories only; on a private one it may require a paid plan. If the arm64 job sits queued, drop `arm64` from the `build-windows` matrix until the repository is public.

### Updates on Linux

electron-updater on Linux knows one package: it downloads the base `iprint` `.deb` from `latest-linux.yml` and installs it with `dpkg -i` (falling back to `apt-get install -f -y`). **It never updates `iprint-editor-completo`.** After an update, `resources/full/manifest.json` still carries the old version, and `electron/edition.ts` treats a `full/` whose manifest version differs from the app's as absent: the app falls back to the simple editor rather than load a compositor addon built against other sources. The user gets the full editor back by installing the matching package:

```bash
sudo apt install ./iprint-editor-completo_<version>_amd64.deb
```

An automatic fix is pending a decision (`docs/screenpresso-parity.md`, section 6).

**Unverified, and likely worse than that:** `iprint-editor-completo` declares `Depends: iprint (= <version>)`. With the old full package installed, `dpkg -i` of a newer base breaks that dependency, and dpkg normally refuses such an install unless told to deconfigure the dependent package. If it does, the in-app update fails outright on every machine that has the full editor, rather than degrading to the simple one. Check it on a real install before relying on the paragraph above.

## Release environment

`publish-release` declares `environment: release`. GitHub creates that environment on the first run, with no protection rules and no secrets. Add a required reviewer there if publication should wait for an approval; nothing else depends on it.

## Credentials

### Automatic `GITHUB_TOKEN`

The only credential any workflow uses. GitHub supplies it per run, with the scopes of each workflow's `permissions` block; it is never created or rotated by hand.

| Workflow | Uses it for |
|---|---|
| `build.yml` | `contents: write`: `stage-whisper-stt.sh` lists runs and downloads artifacts of `build-whisper-stt.yml`; `publish-release` creates the release and the tag and uploads the assets |
| `ci.yml` | The semantic PR-title check |
| `merged-pr-bookkeeping.yml` | `issues: write`: labels, milestones and comments on the issues a merged PR closes |

A release created with `GITHUB_TOKEN` does not start other workflows. Nothing needs it to: there are no downstream distribution workflows. Do not replace the token with a personal access token unless cross-workflow triggering or access to another repository is actually required.

### Secret-handling rules

- Store credentials as repository or environment secrets, never repository variables or committed files.
- Scope tokens to the single repository they need.
- Rotate before expiry and verify the replacement before revoking the previous credential.
- Treat workflow logs and manual shell commands as public: pass values through secret inputs/environment variables and never echo them.
