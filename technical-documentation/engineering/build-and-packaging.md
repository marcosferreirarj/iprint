# Build and packaging

iprint builds its renderer, Electron main process, preload bridge, native helpers, and installers from the root npm scripts, `vite.config.ts`, `electron-builder.json5`, and the native projects under `electron/native/` and `crates/`. It ships for two platforms: Windows (x64 and arm64, NSIS installer) and Linux (`.deb`). Each platform ships in two editions — the simple one, and the full video editor on top of it — described in [Two editions](#two-editions).

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Starts Vite with the Electron plugin; builds and launches main/preload unless `NO_ELECTRON` is set. A dev checkout always counts as the full edition. |
| `npm run build-vite` | Runs TypeScript checking and Vite only. It produces `dist/` and `dist-electron/` but no installer. |
| `npm run build` | Runs TypeScript checking, Vite, the licence bundle, then unrestricted `electron-builder`. It does not build any native artifact. **On Windows, prefer `build:win`** — see [Stale native artifacts](#stale-native-artifacts). |
| `npm run build:win` | Builds the WGC/cursor helpers, fetches FFmpeg and ONNX Runtime, stages the Visual C++ runtime, builds the D3D11 compositor addon, checks TypeScript, runs Vite, and packages the Windows NSIS target without npm rebuild. |
| `npm run build:win:arm64` | The same for Windows on ARM, into `electron/native/bin/win32-arm64/`. It has to run on an ARM64 host: the FFmpeg and ONNX Runtime fetches provision for the host. |
| `npm run build:linux` | Fetches the FFmpeg SDK, builds the PipeWire helper, fetches ONNX Runtime, builds the wgpu compositor addon, checks TypeScript, runs Vite, then packages the `.deb` without npm rebuild. Its explicit `--linux deb` overrides `linux.target` in `electron-builder.json5`, so a target added to the config alone is never built. The `.deb` it leaves still contains `resources/full/`; `build:deb:full` splits it. |
| `npm run build:deb:full` | `scripts/build-deb-full.mjs`: splits the Linux build into the base `iprint` package and `iprint-editor-completo`. Run after `build:linux` (or any `--linux` build that leaves `linux-unpacked/`). Linux only: it needs `dpkg-deb`. |
| `npm run build:native:win` | Uses CMake/Ninja in an MSVC environment to build the WGC capture and cursor-sampler executables and stage them. `build:native:win:arm64` does the same for ARM64. |
| `npm run build:native:linux` | Builds the PipeWire capture helper and stages the SDK's shared ffmpeg into `helper-ffmpeg/`. |
| `npm run build:native:compositor` | Uses Cargo/MSVC and the pinned shared FFmpeg SDK to build `compositor_view.node` (Windows). `build:native:compositor:linux` builds the wgpu addon and renames its ffmpeg symbols with `patchelf`. |
| `npm run build:whisper-binaries` | Runs the whisper.cpp CMake build and stages the speech-to-text executable plus ggml backend sidecars for the host. Release builds download these from CI instead — see [release and secrets](release-and-secrets.md#which-whisper-helper-a-build-ships). |
| `npm run fetch:ffmpeg` | Downloads and stages the FFmpeg binaries used by native Windows capture/compositing paths. `fetch:ffmpeg:sdk` vendors only the SDK the compositor builds against. |
| `npm run fetch:onnxruntime` | Downloads Microsoft's ONNX Runtime package for the webcam segmentation. On Linux the package is a zip, so `unzip` must be installed. |

`vite.config.ts` uses `vite-plugin-electron` to compile `electron/main.ts` and `electron/preload.ts` into `dist-electron/` while Vite emits the renderer to `dist/`. The main `tsconfig.json` is strict, covers `src` and `electron`, and has `noEmit`; TypeScript is therefore a check while Vite performs emission. `build-vite` is the renderer/Electron-bundle build used when an installer is not needed, whereas `build` continues through electron-builder.

## Two editions

What only the full video editor uses ships under `resources/full/`, laid out like `resources/` itself (`full/electron/native/bin/<tag>/`, `full/mediapipe/`), so a resolver that already walks `<resources>` only needs `<resources>/full` as one more base:

| In `resources/full/` | Why only there |
|---|---|
| `compositor_view.node`, plus on Linux the `osff_*`-renamed `libav*`/`libsw*` copies it links | Renders the full editor's preview and export; the simple editor has no compositor |
| `whisper-stt-server` and its `ggml*`/`whisper`/`parakeet` libraries (and `libgomp.so.1` on Linux) | Transcription and captions |
| `onnxruntime.dll` / `libonnxruntime.so` and `mediapipe/` | Webcam background segmentation, used only by the compositor |
| `manifest.json` | The marker: `{ version, components }`, written by `scripts/before-pack.cjs` into `release/full/manifest.json` and shipped by `extraResources` |

Everything else is the base, in both editions: the capture helpers, the cursor sampler, and the ffmpeg CLI with its shared libraries, which the simple editor and the image encoder need. On Windows `ffmpeg-shared.exe` links the very `av*.dll` set the compositor uses, so those DLLs stay in the base, and the addon finds them through the `PATH` entry `ensureFfmpegSharedDllsOnPath` prepends (see [below](#the-compositor-addon-and-its-ffmpeg-libraries)). The Visual C++ runtime DLLs go to **both** sides (~2 MB), so each loads on its own: ggml imports `vcomp140.dll` from its own folder, and `onnxruntime.dll` resolves the CRT through the base folder on `PATH`.

The split is two `extraResources` filters per platform in `electron-builder.json5`, one for the base and one for `full/`. **They must stay complements of each other**: a file matched by neither is silently left out of both editions, and one matched by both ships twice. `scripts/before-pack.test.mjs` checks it.

The app decides which edition it is by what is on disk, never by who the user is: `electron/edition.ts` treats the full editor as installed when `resources/full/manifest.json` exists **and its `version` equals the app's version**. A dev checkout always counts as full. The version check matters on Linux, where the two packages can drift apart — see [release and secrets](release-and-secrets.md#updates-on-linux).

### Windows: one installer, one checkbox

electron-builder has no optional components, so the NSIS page comes from our own script, `build/installer.nsh`, included through `nsis.include`. It adds one page after the directory page with a **"Full video editor"** checkbox (texts in `en_US`, `pt_BR` and `es_ES`, the `nsis.installerLanguages`):

- The installer always lays down `resources\full`. When the box is unchecked, `customInstall` runs `RMDir /r "$INSTDIR\resources\full"` right after.
- `customInit` sets the box from the existing installation (checked if `resources\full\manifest.json` is there), so a re-run shows the current choice, and a silent install or an auto-update — which skip the page (`${isUpdated}` aborts it) — keeps the previous choice.
- On a first install the box is unchecked: the simple edition is the default.

The download is therefore the same size for both editions; what the choice saves is disk space and memory.

The page lives inside `customPageAfterChangeDir` and uses numeric LCIDs in `LangString` (1033, 1046, 3082) because electron-builder includes the script before MUI2 and the languages are loaded. Everything is wrapped in `!ifndef BUILD_UNINSTALLER`: electron-builder runs `makensis` with warnings as errors, and an unused `Var` or `Function` in the uninstaller build is a warning.

### Linux: two `.deb` packages

apt shows no checkboxes, so the choice is a second package. `scripts/build-deb-full.mjs`:

1. moves `linux-unpacked/resources/full` out of the unpacked app;
2. re-runs electron-builder on what is left with `--prepackaged`, so the base `.deb`, its md5sums, `Installed-Size` and `latest-linux.yml` are electron-builder's own, computed without `full/`. Repacking the `.deb` by hand would leave `latest-linux.yml` with the hash of a package that no longer exists, and the updater would refuse every download;
3. reads `Package`, `Version`, `Architecture` and `Maintainer` from that base `.deb`, and its install root (`/opt/iprint`) from its file list, so the second package can only ever match it;
4. builds `iprint-editor-completo_<version>_<arch>.deb` with `dpkg-deb --build`, installing into `<root>/resources/full`, with `Depends: iprint (= <version>)` — the exact version, because the compositor addon and the app's scene contract change together.

The base package's `depends` already carries every system library the full editor needs (`libgomp1`, `mesa-vulkan-drivers`…), so `iprint-editor-completo` depends on nothing but `iprint`.

## Native artifacts

A usable package depends on generated artifacts that are not committed:

| Artifact | Build/staging path | Toolchain |
|---|---|---|
| Windows WGC capture helper and cursor sampler | `electron/native/bin/win32-<arch>/` from `electron/native/wgc-capture/build/` | Visual Studio C++ Build Tools, Windows SDK, CMake, Ninja |
| Linux PipeWire capture helper | `electron/native/bin/linux-x64/`, with its unrenamed ffmpeg in `helper-ffmpeg/` | Rust, the pinned FFmpeg SDK |
| Whisper STT server and ggml/whisper backend libraries | `electron/native/bin/<platform>-<arch>/` | CMake plus host compiler; Vulkan SDK on Windows/Linux builds, CPU fallback, optional CUDA |
| Native D3D11 compositor addon | `electron/native/bin/win32-<arch>/compositor_view.node` (plus a dev copy under `electron/native/compositor-view/build/`) | Rust MSVC toolchain, Visual Studio/Windows SDK, LLVM/libclang, and the exact pinned shared FFmpeg SDK |
| Native wgpu compositor addon | `electron/native/bin/linux-x64/compositor_view.node`, beside its `osff_*`-renamed ffmpeg copies | Rust, libclang, `patchelf` ≥ 0.18 (`--rename-dynamic-symbols`) |
| FFmpeg runtime files | matching `electron/native/bin/<platform>-<arch>/` directory | Downloaded by `fetch:ffmpeg` / `fetch:ffmpeg:sdk` |
| ONNX Runtime library | matching `electron/native/bin/<platform>-<arch>/` directory | Downloaded by `fetch:onnxruntime` |

`electron/native/bin/`, local native build directories, the compositor build output, models, and caches are gitignored. Rebuilding from a source checkout therefore requires the complete platform toolchain and third-party SDKs; running the generic `npm run build` alone does not manufacture missing native artifacts. Capture helper lookup and output conventions are documented in `electron/native/README.md`.

`scripts/before-pack.cjs`, electron-builder's `beforePack` hook, refuses to package an incomplete payload: it reads `electron/native/bin/<platform>-<arch>/` — the directory `extraResources` ships, split between the base and `full/`, so "present here" means "present in the installed app" — and fails naming each missing file and what breaks without it. It checks one requirement **per library** rather than a count over a combined pattern: several versioned copies of one library (an `avcodec-60`/`61`/`62.dll` left by an earlier fetch) would satisfy a combined count while another was missing entirely.

### The compositor addon and its ffmpeg libraries

On Windows the addon pulls in six ffmpeg libraries at `require()` time — `avcodec`, `avformat`, `avutil`, `swresample`, `swscale` and `avfilter`, the exact set `crates/compositor/build.rs` links. Installed, the addon sits in `resources/full/electron/native/bin/win32-<arch>/` and the DLLs in the base `resources/electron/native/bin/win32-<arch>/`, beside `ffmpeg-shared.exe`. `ensureFfmpegSharedDllsOnPath` (`compositorViewService.ts`) prepends the base directory to `PATH` before the require, and the NSIS installation honours `PATH`.

That mechanism is only safe because NSIS is the one Windows format. **MSIX resolves an addon's dependent DLLs through the package graph and ignores `PATH`**: an upstream Store build once loaded no compositor at all — blank preview, audio still playing — for exactly this reason, and the fix there was to colocate the addon with the DLLs. Should a packaged format other than NSIS ever come back, the addon and the DLLs have to share a directory again.

On Linux the addon links its own `osff_*`-renamed copies of the ffmpeg libraries (so it cannot bind to Chromium's bundled ffmpeg), and those ship with it in `full/`. The PipeWire helper and the ffmpeg CLI use the unrenamed originals in the base `helper-ffmpeg/`.

### Nothing Windows ships may need the Visual C++ Redistributable

`VCRUNTIME140.dll`, `VCRUNTIME140_1.dll` and `MSVCP140.dll` are **not part of Windows**. They come from the Visual C++ Redistributable, which arrives with Visual Studio, with the Rust MSVC toolchain, and with most desktop applications — so every machine that can build this repo already has them in `System32`, and so does almost every machine anyone would test on. A binary that depends on them therefore works locally and in CI while being unloadable on a clean Windows image.

Upstream learned this from a certification machine: `wgc-capture.exe` exited with `0xC0000135` (`STATUS_DLL_NOT_FOUND`) before `main()`, so recording was impossible while the app itself started normally — Electron links the CRT statically, which is why the window opened at all. The import tables of that payload:

| Binary | Needed from the redistributable | Symptom on a clean machine |
|---|---|---|
| `wgc-capture.exe` | `VCRUNTIME140`, `VCRUNTIME140_1`, `MSVCP140` | recording fails instantly with an exit code |
| `cursor-sampler.exe` | `VCRUNTIME140`, `VCRUNTIME140_1`, `MSVCP140` | cursor capture unavailable |
| `compositor_view.node` | `VCRUNTIME140` | `require()` fails — blank preview, audio keeps playing |

The fix for our own binaries is to link the CRT statically, which removes the dependency:

- CMake helpers — `set(CMAKE_MSVC_RUNTIME_LIBRARY "MultiThreaded$<$<CONFIG:Debug>:Debug>")` in `electron/native/wgc-capture/CMakeLists.txt`. These are standalone processes that share no CRT state with anything, so `/MT` costs about 100 KB each and nothing else.
- Rust addon — `-C target-feature=+crt-static` in `crates/.cargo/config.toml`. Safe for the napi cdylib: only opaque `napi_value`s cross the boundary, and Buffers handed to Node carry a finalizer that frees, in the addon, what the addon allocated.

`scripts/before-pack.cjs` reads the import table of every `.exe`/`.dll`/`.node` in every shipped `electron/native/bin/win32-*/` folder and refuses to package a binary that needs a redistributable DLL **the package does not ship**, or one built for another architecture than its folder. The `api-ms-win-crt-*` api-sets are deliberately not flagged: that is the UCRT, which does ship with Windows 10 and later.

Two upstream binaries cannot be rebuilt that way, so their runtime ships beside them: `ggml-base.dll`/`ggml-cpu.dll` are compiled with OpenMP and import **`vcomp140.dll`** (a redistributable member under a name none of `msvcp`/`vcruntime`/`concrt` matches — enumerate the family: `msvcp`, `vcruntime`, `concrt`, `vcomp`, `vcamp`, `mfc`), and `onnxruntime.dll` imports `msvcp140`, `msvcp140_1`, `vcruntime140` and `vcruntime140_1`. `scripts/stage-vcomp-runtime.mjs` (`npm run stage:vcomp`) copies those five DLLs out of the building toolchain's redistributable directory, and both `win.extraResources` filters carry them. Shipping `vcomp140.dll` rather than rebuilding whisper with `-DGGML_OPENMP=OFF` is deliberate: the DLL leaves the computation identical, where dropping OpenMP changes transcription throughput by an amount nobody has measured.

**Local testing cannot confirm this class of fix.** A development machine has the redistributable and always will, so a successful run there proves the build is not broken — it says nothing about the clean-machine behaviour. The import table is the only evidence for that half, which is why the guard reads it rather than running anything.

One exposure remains: `wgc-capture.exe` imports `mf.dll`, `mfplat.dll` and `mfreadwrite.dll`, and **Media Foundation is absent from Windows N editions** unless the user installs the Media Feature Pack. Recording would fail there with the same `0xC0000135`. Untested and unhandled.

### Verifying a Linux package resolves on a clean machine

Upstream 1.9.1 shipped three sonames that nothing declared and nothing bundled: `libgbm.so.1` and `libasound.so.2`, needed by the Electron binary itself, so a clean Ubuntu 22.04 exited `127` before any window appeared; and `libgomp.so.1`, needed by every ELF of the STT stack, so the app started and only transcription died in `ld.so`. All three hid behind desktop metapackages, which pull every one of them, so every machine anyone tested on had them. The `.deb` `depends` list in `electron-builder.json5` is hand-written — it *replaces* electron-builder's default, which is therefore repeated verbatim before our additions — and now declares them.

`scripts/verify-linux-package.sh` installs a built package into a **bare container** of the target distro and runs `ldd` over every ELF that ships, reporting any soname the package neither declares nor bundles. It then starts `iprint`, `whisper-stt-server` (when present) and `openscreen-pipewire-helper`, because reaching `main()` is the part `ldd` cannot show: a binary the loader rejects exits `127` with `error while loading shared libraries`.

```bash
bash scripts/verify-linux-package.sh deb release/<version>/iprint-Linux-<version>.deb
```

The container is the point — the runner has more installed than the machines we ship to. For the same reason the script installs no convenience tooling inside it. CI runs it on the **base** `.deb` only; the full-editor package, which now holds the compositor and the whole STT stack, is not installed in that container.

`libgomp.so.1` is bundled as well as declared: `scripts/build-whisper-stt.sh` copies it beside the STT binaries, which carry `RUNPATH=$ORIGIN:$ORIGIN/bin`. The copying belongs to the build, not to packaging, because provenance makes the copy correct: `build-whisper-stt.yml` pins its Linux leg to `ubuntu-22.04`, the same floor `before-pack.cjs` enforces, so the library comes from the same glibc as the binaries that load it. `scripts/stage-whisper-stt.sh` only asserts it arrived.

**The glibc floor.** The linker binds every symbol to the newest version its build machine offers, so the runner image silently decides the oldest distro a package runs on. `build-linux` is pinned to `ubuntu-22.04` (glibc 2.35, GLIBCXX_3.4.30), and `before-pack.cjs` refuses a payload that needs anything newer. A developer on a current distro would then be unable to package at all, so `OPENSCREEN_SYMBOL_FLOOR=host` swaps the pinned ceiling for what this machine's own `libc.so.6` and `libstdc++.so.6` define:

```bash
OPENSCREEN_SYMBOL_FLOOR=host npm run build:linux
```

It relaxes the ceiling rather than removing the guard, prints the ceiling it substituted with a warning not to publish the result, rejects any value other than `host`, and is **refused outright when `CI` is set**. `scripts/before-pack.test.mjs` covers both refusals.

**One dependency class stays invisible to all of this**: `xdg-desktop-portal`. All Linux capture goes through it — X11 included — but a portal is a D-Bus service, so it appears in no `DT_NEEDED` entry. It is declared in `depends`; the ScreenCast implementation comes from a desktop-specific backend (`-gnome`, `-kde`, `-wlr`, `-gtk`) that no `depends` list can choose, so `portal.rs::portal_unavailable` names those backends in the error the user sees.

### Testing without the build machine's advantages

Every failure above shares one shape: **the machines we test on have more installed than the machines we ship to.** Three layers address it, in order of preference:

1. **Remove the dependency at the source.** A statically linked CRT cannot be missing; a runner pinned to the oldest supported distro cannot bind symbols the user does not have.
2. **Prove it automatically.** Static analysis for known absences (`before-pack.cjs` reads PE import tables and ELF symbol-version needs), and a real load in a bare container on Linux (`verify-linux-package.sh`).
3. **A pristine machine before a release.** Keep a Windows VM whose whole value is what is *not* installed in it: snapshot it the moment Windows finishes installing, restore it after every test, and never install Visual Studio, the Rust toolchain or anything carrying a redistributable. Install the NSIS `.exe` there, with the full editor checked, then record something and open the editor: if recording starts and the preview renders, the missing-runtime class is clear. Expect the compositor to report a software backend — a VM has no real GPU — and enable the hypervisor's 3D acceleration so the preview renders at all.

### Stale native artifacts

**On Windows, always package with `npm run build:win`, not `npm run build`.**

`compositor_view.node` is gitignored, so it is whatever your last local Rust build produced. `npm run build` never invokes `build:native:compositor`; only `build:win` (and `build:linux`, for its addon) do. Two ways this bites:

- You edit `crates/compositor/`, then package with `npm run build`. The installer gets the addon from before your edit.
- You create a worktree. Git does not copy gitignored files, so the worktree has no addon until one is built or copied in — usually an old one from the main checkout.

A stale addon **fails silently rather than erroring**. Scene fields are `#[serde(default)]` on the Rust side, so an addon that predates a contract change ignores the unknown key, takes the default, and falls back to older behaviour. Nothing appears in any log, and the symptom ("the feature does nothing") is indistinguishable from a TypeScript bug.

`scripts/before-pack.cjs` fails the build when the shipped (arch-tagged) addon is older than `crates/compositor/src/`, `crates/compositor-view-napi/src/`, or either `Cargo.toml`. The fix it prints is `npm run build:native:compositor` (Windows) or `npm run build:native:compositor:linux`.

The check compares modification times, so `git checkout` (which restamps source files) can occasionally flag an addon that is genuinely fine. That trade is deliberate — a false alarm costs one rebuild, whereas a missed stale addon ships a broken installer. Run `node scripts/before-pack.cjs` on its own to see the verdict without packaging.

Diagnosing a suspected stale addon: serde embeds its field-name literals in the compiled binary, so `grep -c <newCamelCaseField> compositor_view.node` returning 0 means the binary predates that contract.

## ASAR layout and packaging optimization

### Node modules excluded from ASAR

All renderer application code and Electron main/preload entry points are pre-bundled by Vite into `dist/` and `dist-electron/`. The bundled main process relies solely on Node built-ins and `electron`. As a result, `node_modules/**` is excluded from `files`, eliminating ~238 MB of redundant dependencies from `app.asar`. A dependency that needs a binary file at runtime has to get it into the bundle: `zxing-wasm`'s `.wasm` is inlined as base64 into the main bundle (`electron/codes/readCodes.ts`), because by default the library would fetch it from a CDN.

### Asset deduplication and extraResources

Assets requiring direct filesystem access are distributed via `extraResources` rather than bundled inside `app.asar`:

- Dynamic scene assets (`wallpapers/`, `cursors/`) resolve via `ASSET_BASE_DIR` (`process.resourcesPath`) in the renderer and `sceneAssetBaseDirs()` in the main process.
- The segmentation model (`public/mediapipe/`) goes to `resources/full/mediapipe/`: the main process resolves it with `original-fs`, which cannot see inside `app.asar`.

These directories are excluded from `files` (`!dist/wallpapers/**`, `!dist/cursors/**`, `!dist/mediapipe/**`), avoiding ~17 MB of duplicate files inside the ASAR archive. `THIRD-PARTY-NOTICES.md`, the generated `THIRD-PARTY-LICENSES.txt` (`npm run licenses:generate`, which every `build*` script runs first) and `LICENSE` ship in `resources/` too; `before-pack.cjs` refuses to package without the generated licence file.

### Native addons ship outside ASAR

Native `.node` addons cannot be loaded from an ASAR archive. The compositor addon and the ONNX Runtime library travel through `extraResources` under `full/electron/native/bin/<platform>-<arch>/`, never through `files`, so `asarUnpack: ["**/*.node"]` is unnecessary.

### Windows FFmpeg runtime binaries

On Windows, `scripts/fetch-ffmpeg.mjs` stages two artifacts: the shared `av*.dll` set required by the D3D11 compositor addon, and `ffmpeg-shared.exe` (~1 MB), which links against those same DLLs.

The base `win.extraResources` filter excludes the standalone static `ffmpeg.exe` (`!win32-*/ffmpeg.exe`, ~109 MB), while retaining `ffmpeg-shared.exe`. That shared executable is what `resolveFfmpeg` (`electron/media/audioPeaks.ts`) returns, and it is spawned at runtime by, among others:

- `electron/media/audioPeaks.ts` (`getAudioPeaks`): waveform peak extraction for timeline audio.
- `electron/stt/extractAudio.ts`: 16 kHz mono WAV extraction for speech-to-text.
- `electron/simple-editor/`: the simple editor's MP4 and GIF export.
- `electron/capture/imageEncode.ts`: saving captures as WebP, BMP, TIFF or GIF, and decoding them back.

`electron/media/audioPeaks.test.ts` validates that the `win.extraResources` filter continues to package `ffmpeg-shared.exe`.

### Locale pruning

Chromium packages ~55 locale `.pak` files. `electronLanguages` restricts the packaged locales to the three the app ships: `en-US`, `es` and `pt-BR`. `scripts/i18n-check.mjs` (`npm run i18n:check`) verifies that `SUPPORTED_LOCALES` in `src/i18n/config.ts` and `electronLanguages` remain synchronized.

### Compression configuration

`electron-builder.json5` declares `compression: "normal"`. For Windows NSIS installers, electron-builder's differential packaging options enforce normal, non-solid compression with a 1 MB dictionary (`dictSize = 1`, `solid = false`), which is what makes the `.blockmap` delta updates work. Setting `"maximum"` has no effect on Windows installers.

## Platform packaging

### Windows

The only Windows target is NSIS, an assisted installer (`oneClick: false`) that lets users change the installation directory, with the multi-language page described in [Two editions](#windows-one-installer-one-checkbox). Artifacts are named `iprint.Setup.<version>-<arch>.exe`. Release CI builds x64 and arm64 natively, each on a runner of its own architecture, and folds both into one `latest.yml` (see [CI workflows](ci-workflows.md#buildyml)).

**The installer is not signed.** No Windows signing is configured anywhere in the repo. Windows runs an unsigned `.exe` after a SmartScreen prompt, and while it is unsigned SmartScreen reputation is per file hash, so every release starts from zero and users meet the interstitial again on each new version. Signing would attach reputation to the publisher identity instead; it is deferred, not rejected.

### Linux

The only Linux target is `.deb`, split into two packages as described in [Two editions](#linux-two-deb-packages). Artifacts are named `iprint-Linux-<version>.deb` (the base, from `linux.artifactName`) and `iprint-editor-completo_<version>_<arch>.deb`. The base package's `depends` list, its glibc floor and the clean-machine check are described [above](#verifying-a-linux-package-resolves-on-a-clean-machine).

## Node and toolchain versions

`package.json#engines` and `.nvmrc` both pin Node.js `22.22.1`. The package manifest pins npm `10.9.4` through both `packageManager` and `engines.npm`. The shared GitHub Actions setup (`.github/actions/setup`) requests the Node 22 release line rather than the exact patch.

Electron is pinned exactly (`41.2.1`) because electron-builder downloads the binaries for one release and reads the version from `package.json`'s `electron` devDependency; TypeScript, Vite and electron-builder carry caret ranges in `package.json`. Native versions are controlled by their platform tools and project files rather than a single repository-wide compiler version.
