# GitHub Actions workflows

The repository has five workflow files under `.github/workflows/`: application CI, the release build, the native STT binaries, a diagnostic bundle, and issue bookkeeping. This reference describes their triggers, dependencies, and artifact flow. How a release is cut, and the credentials involved, is in [release and secrets](release-and-secrets.md).

## Workflow dependency graph

```mermaid
flowchart TD
    subgraph T1["Tier 1 — application and docs CI"]
        CI["ci.yml<br/>push and PR to configured branches"] --> Lint[lint]
        CI --> Type[app and test typechecks]
        CI --> Test[Vitest unit tests]
        CI --> TechnicalDocs[technical documentation check]
        CI --> Native["Rust compositor checks<br/>Windows, Linux"]
        CI --> BuildSmoke[Vite build]
        CI --> Semantic[semantic PR title]
    end

    subgraph T2["Tier 2 — native and release builds"]
        Whisper["build-whisper-stt.yml<br/>helper source changes or dispatch"] --> WhisperArtifacts["Windows x64 and Linux x64 STT archives"]
        WhisperArtifacts -->|stage-whisper-stt.sh| ReleaseBuild
        ReleaseBuild["build.yml<br/>manual dispatch only"] --> Win["Windows NSIS x64 and arm64"]
        ReleaseBuild --> Linux["iprint .deb and iprint-editor-completo .deb"]
        Win --> Publish["GitHub release<br/>only when release_tag is set"]
        Linux --> Publish
    end

    subgraph T3["Tier 3 — automation and diagnostics"]
        Bookkeeping[merged-pr-bookkeeping.yml]
        Diagnostic[diagnostic-artifact.yml] --> DiagWin[Windows diagnostic ZIP]
    end
```

## Workflow inventory

| Tier | Workflow | Trigger |
|---|---|---|
| 1 | `ci.yml` | Push and pull request to `main`, `feat/ai-edition`, `release/**` or `integration/**` |
| 2 | `build.yml` | Manual dispatch only |
| 2 | `build-whisper-stt.yml` | Push to any branch touching the STT helper sources; manual dispatch |
| 3 | `merged-pr-bookkeeping.yml` | Closed pull request, conditional on merge to `main` |
| 3 | `diagnostic-artifact.yml` | Push or PR to `main` or `release/**`; manual dispatch |

The branch filters of `ci.yml` and `diagnostic-artifact.yml` come from upstream. A push to any other branch (a `fork/*` working branch, for example) runs neither; a pull request into `main` does.

## Tier 1: application and documentation CI

[`ci.yml`](../../.github/workflows/ci.yml) runs the following independent jobs. Only `semantic-pr` is restricted to pull requests.

| Job | Runner | Command or purpose |
|---|---|---|
| `lint` | Ubuntu | `npm run lint` |
| `typecheck` | Ubuntu | `npx tsc --noEmit` |
| `typecheck-tests` | Ubuntu | `npx tsc -p tsconfig.test.json --noEmit` |
| `docs` | Ubuntu | `npm run docs:check` for `technical-documentation/` (Node only, no `npm ci`) |
| `test` | Ubuntu | `npm run test` (Vitest unit tests; no browser-mode step) |
| `build` | Ubuntu | `npx vite build`; this is not electron-builder packaging |
| `rust-windows-compositor-check` | `windows-latest` | Vendors the pinned ffmpeg, then `cargo check -p openscreen-compositor -p compositor-view-napi --all-targets` |
| `rust-linux-compositor-check` | `ubuntu-latest` | Installs libclang and Mesa's lavapipe, vendors the ffmpeg SDK and ONNX Runtime, runs `cargo test -p openscreen-compositor --lib --tests` with `OPENSCREEN_REQUIRE_CPU_BACKEND=1`, then `cargo build -p compositor-view-napi --release` |
| `semantic-pr` | Ubuntu | Validates Conventional Commit-style PR titles |

The Vitest job is Linux-only, so platform-conditional TypeScript tests must still pin `process.platform`. The Windows compositor job checks compilation rather than running its tests; it exists because the D3D11 engine is otherwise compiled only by `build.yml`, which runs on dispatch alone. The Linux job runs the tests for real: lavapipe gives the runner a software Vulkan ICD, so the CPU backend is exercised rather than skipped. None of these jobs replaces the [manual desktop pass](../testing/manual-e2e-checklist.md) for real recording, capture, OS permissions or physical devices, and none of them packages an installer.

Jobs that need the root dependencies use `.github/actions/setup`, which requests Node 22 and runs `npm ci`; callers perform checkout themselves.

## Tier 2: native and release builds

### `build.yml`

Manual dispatch only (`workflow_dispatch`), with one optional input, `release_tag`. Empty, the run only produces artifacts; set (`v2.5.0`, or a pre-release such as `v2.5.0-rc.1`), it also publishes a GitHub release. The concurrency group is keyed by ref and tag and does not cancel a run in progress.

- `build-windows` is an `x64`/`arm64` matrix, each **native** on a runner of its own arch (`windows-latest`, `windows-11-arm`) — every fetch and the compositor build key off the host, and a step asserts `process.arch` matches before building. It stages the whisper binaries (`win32-x64` for both arches: there is no arm64 helper yet, and Windows on ARM runs the x64 one under emulation), runs `npm run build:win` or `npm run build:win:arm64` with `--publish never`, describes its installer in a JSON sidecar (`update-info-win-<arch>.json`), asserts the `.blockmap` exists, and uploads `iprint-windows-x64` or `iprint-windows-arm64` for 30 days.
- `build-linux` runs on `ubuntu-22.04`, pinned because the build image sets the glibc floor (see [build and packaging](build-and-packaging.md#verifying-a-linux-package-resolves-on-a-clean-machine)). It installs `patchelf` 0.18.0 from its release (22.04's apt copy lacks `--rename-dynamic-symbols`), stages the whisper binaries, runs `npm run build:linux`, then `node scripts/build-deb-full.mjs` to split off `iprint-editor-completo`. It asserts both `.deb` files exist, runs `verify-linux-package.sh` on the base `.deb` in a bare container, and uploads `iprint-linux` (both `.deb` files and `latest-linux.yml`) for 30 days.
- `publish-release` runs only when `release_tag` is set, after both build jobs, in the `release` environment. It validates the tag format, **fails unless `package.json`'s version equals the tag without its `v`**, folds the two Windows sidecars into one `latest.yml` (electron-builder writes one per job, and the second would overwrite the first), and creates or updates the release with `GITHUB_TOKEN`. A tag with an `-rc|-beta|-alpha.N` suffix becomes a pre-release with notes from `git log` since the previous RC or stable tag; a stable tag gets GitHub's generated notes and is marked latest. On a new release, `gh release create --target $GITHUB_SHA` creates the tag; on an existing one, assets are re-uploaded with `--clobber`.

Upload steps use `if-no-files-found: error`, but that evaluates the **union** of the globs, so a dead pattern among live ones never fails. That is why each job asserts its essential files (installer, blockmap, both `.deb` files, the update feeds) in a step of its own.

The STT model downloads to user data at runtime and is not a release-build asset; see [transcription and captions](../architecture/transcription-and-captions.md).

### `build-whisper-stt.yml`

Builds `whisper-stt-server` and its ggml backend sidecars for Linux x64 (`ubuntu-22.04`, pinned for the glibc floor) and Windows x64 (`windows-latest`), both with Vulkan and a CPU fallback. It runs on a push to **any branch** that touches `scripts/build-whisper-stt.sh`, `electron/native/whisper-stt/**` or the workflow itself (branches only: listing `branches` keeps tag pushes out), and on dispatch. It uploads `whisper-stt-linux-x64` and `whisper-stt-win32-x64` archives, kept 90 days.

`build.yml` does not compile the helper: `scripts/stage-whisper-stt.sh` downloads it from a run of this workflow **in the same repository** built from the same helper sources as the commit being packaged. No such run fails the build, with the command that makes one. So it has to have run before the first build, and again after any helper change. Details in [release and secrets](release-and-secrets.md#which-whisper-helper-a-build-ships).

## Tier 3: automation and diagnostics

- `merged-pr-bookkeeping.yml` runs when a pull request merged into `main` closes. It finds the issues the PR closes, labels them `status: fixed in main` and `status: pending release`, assigns the PR's milestone or the rolling `Next Release` (creating it if needed), closes them, and adds an idempotent marker comment. It touches only this repository's issues.
- `diagnostic-artifact.yml` builds the WGC helper (`npm run build:native:win`), bundles it with `scripts/diagnostic-tool/`, smoke-tests the bundle, and uploads `openscreen-diagnostic-windows-x64` for 14 days.

## Artifact flow

Release platform artifacts have 30-day Actions retention. With `release_tag` set, `publish-release` copies both Windows installers with their blockmaps, the merged `latest.yml`, both `.deb` packages and `latest-linux.yml` into the GitHub release; without it, the artifacts are the only output. Whisper archives stay Actions-only for 90 days and flow into `build.yml` through `stage-whisper-stt.sh`. Diagnostic artifacts stay Actions-only for 14 days.
