# AGENTS.md

iprint is a free, open-source screen recorder, screenshot tool and video editor for **Windows and Linux** (Electron + React + TypeScript, with a native Rust compositor). It is a fork of OpenScreen with macOS removed and Screenpresso-like capture features added (region screenshots, floating capture button, scrolling capture, image editor, gallery, simple video editor). The fork's plan, in Portuguese, is [`docs/screenpresso-parity.md`](docs/screenpresso-parity.md). This file is the canonical guide for any AI coding agent working in this repo.

## Setup commands

- Install deps: `npm install` (Node 22.22.1, npm 10.9.4 — see `package.json#engines`)
- Start dev:    `npm run dev` (Vite dev server; Electron window opens via `vite-plugin-electron`)
- Build:        `npm run build:win` / `npm run build:win:arm64` / `npm run build:linux` (native helpers + compositor + TypeScript check + Vite build + electron-builder). The Linux split into two `.deb` packages is `node scripts/build-deb-full.mjs` afterwards — see [build-and-packaging.md](technical-documentation/engineering/build-and-packaging.md)
- Typecheck:    `npx tsc --noEmit` — app code only. CI also runs `npx tsc -p tsconfig.test.json --noEmit` in a separate job ("Typecheck (tests)"), so **run both**: test files are invisible to the root config, and a type error in a `*.test.ts` fails CI while the root check stays green.
- Test (unit):  `npx vitest --run <path>` while you work, `npm run test` once at the end — see [Testing instructions](#testing-instructions)
- Test (e2e):   `npm run test:e2e` (Playwright)
- Lint:         `npm run lint` (Biome 2.4)
- Format:       `npm run format` (Biome, tabs, double quotes, 100-col)
- i18n check:   `npm run i18n:check` (validates the three locale folders)
- Docs check:   `npm run docs:check` (links and required files under `technical-documentation/`)

**Use npm, not bun/pnpm/yarn/Deno.** Not a style preference. Node native modules are rebuilt against Electron's ABI by electron-builder + `@electron/rebuild`, which resolve the tree through `package-lock.json`. Another package manager writes a different lockfile, so that rebuild breaks. `packageManager` + `engines` in `package.json` pin the versions; CI installs with `npm ci`. Note what this does *not* cover: the standalone C++ (Windows) and Rust (Linux) capture helpers are separate executables, built by `npm run build:native:<platform>` and only *copied* into the package as `extraResources` — `build:win` even passes `--config.npmRebuild=false`.

## Development principles

- Prefer the simplest solution that stays readable — no abstraction for hypothetical needs (YAGNI).
- **No mandated app-stack choice yet.** Contributors pick their own state/data library. Don't impose one across the codebase and don't refactor existing code onto a different one — keep each addition self-contained and consistent within its own module. A single choice may be enforced later.
- Don't optimize for line count. A dense one-liner that hides control flow is worse than the explicit version.
- Match the surrounding code's idiom rather than introducing a new pattern next to it.

## Project layout

- `src/` — React app: HUD, full video editor, timeline, i18n, captioning/cursor/exporter libs
  - `src/components/{capture,gallery,image-editor,simple-editor,codes,android}/` — the capture features' windows
  - `src/lib/capture/` (selection, stitching, accelerators), `src/lib/image-document/` (the image editor's document model)
  - `src/native/iprint/` — the `window.iprintAPI` contract: one file per feature (types + channel names)
- `electron/` — main process, IPC, recording orchestration
  - `electron/captureFeatures.ts` — wires every capture feature in (IPC, tray items, shortcuts, floating button)
  - `electron/{capture,gallery,image-editor,simple-editor,edition,codes,android}/` — the main side of each feature
  - `electron/edition.ts` — which edition is installed; `electron/trayLifecycle.ts` — what closing the last window does
- `electron/native/` — **native** capture helpers: `wgc-capture/` (C++/Win32, Windows) and `pipewire-capture/` (Rust, Linux), plus `whisper-stt/` and `compositor-view/`. Built and shipped with the app, not loaded from npm
- `crates/` — the Rust compositor
- `extension/` — standalone browser extension (full-page capture); no build step, does not talk to the app
- `build/installer.nsh` — the NSIS page that picks the edition on Windows
- `technical-documentation/` — architecture, engineering and testing reference (start at its README)
- `tests/` — Playwright e2e specs + fixtures
- `scripts/` — native build scripts, packaging (`before-pack.cjs`, `build-deb-full.mjs`), diagnostic tools
- `release/`, `dist-electron/` — build artifacts (gitignored)

## Code style

- TypeScript strict mode (`tsconfig.json`). No `any` (Biome `noExplicitAny` is `warn` — don't add new `any`).
- Biome handles lint AND format. Tabs, double quotes, 100-col width, LF line endings. Run `npm run lint:fix` before committing.
- React functional components only. Hooks at top level (Biome `useHookAtTopLevel` is `error`).
- Imports: use the `useImportType` discipline (Biome organizes them).
- Husky + lint-staged runs Biome on staged `*.{ts,tsx,js,jsx,mts,cts,json}`.
- The repo is pre-1.x and not production-grade — rough edges are expected, but new code should be clean.

## Testing instructions

### When to run what

The full unit suite is well over a thousand tests and takes over a minute. Running it after
every edit is the main way an agent turns a 5-minute task into a 30-minute one, so don't:

- **While you work** — run only what you touched: `npx vitest --run src/lib/foo.test.ts`,
  or `npx vitest --run src/lib/capture` for a directory. `npm run test:changed` picks
  the affected files off the working tree, `npx vitest --run --changed main` off the
  branch diff. A single file is 1–10s against ~80s for everything.
- **Typecheck and lint freely** — `npx tsc --noEmit` and `npm run lint` are seconds, not
  minutes. They are the right inner-loop check, not the test suite.
- **Once, at the end** — `npm run test` before you commit or open the PR. One full run per
  task, not per edit. If the change is narrow and CI will run anyway, the targeted run plus
  CI is enough; say so rather than burning the wall-clock twice.
- **Never** `npm run test:watch` — it does not terminate, and it will hang the session.

### Layout and conventions

- Unit tests live next to source as `*.test.ts` / `*.test.tsx` (Vitest). Config is
  `vitest.config.ts`; it covers `src/`, `electron/`, `scripts/`, `.github/` and `extension/`.
- **The default environment is `node`.** A test that needs a DOM opts in with
  `// @vitest-environment jsdom` on line 1 — that is also the fix for `document is not
  defined`. Don't add it to a test that doesn't need it: jsdom setup dominates this
  suite's runtime (see the comment in `vitest.config.ts`).
- Anything platform-conditional (`process.platform`) must pin the platform in the test.
  The Vitest CI job runs only on Linux, so a Linux-only code path left unpinned is green in CI and red on
  every Windows machine — `electron/recording/webm-seek-index.test.ts` is the
  worked example.
- E2E tests are in `tests/e2e/` (Playwright). Some specs are platform-specific (e.g. `windows-native-checklist.spec.ts`).
- **Playwright is not the end of the e2e story.** It drives the app through CDP, which cannot reach real capture, a real webcam, the tray, global shortcuts, the capture overlay or the click-through HUD. Everything those miss is covered by a manual pass driven with computer-use — see [Desktop E2E testing with computer-use](#desktop-e2e-testing-with-computer-use) below, which is required for native changes and before publishing a release.
- Add a test for every new behavior in the same package as the code under test.
- All tests must pass before opening a PR. CI runs `npm run test` on every PR.
- **Which kind of test to write, and where: [`technical-documentation/testing/writing-tests.md`](technical-documentation/testing/writing-tests.md).**

## Capture features

Screenshots, the region overlay, the floating button, scrolling capture, area recording, the image editor, the gallery, the simple editor, the QR/barcode reader, Android capture over `adb` and the browser extension. How they fit together — the `window.iprintAPI` namespaces, `electron/rendererWindow.ts`, the capture settings store, the workspace layout, image encoding, window rects, editions and packaging — is [`technical-documentation/architecture/capture.md`](technical-documentation/architecture/capture.md). Two rules worth knowing before touching them:

- **A new feature adds its own `iprintAPI` namespace** by module augmentation of `IprintApi` in its own `src/native/iprint/<feature>.ts`, plus a `create<Feature>Api` in `electron/<feature>/preloadApi.ts` wired in `electron/preload.ts`. Don't grow a shared list.
- **Anything the renderer sends main is a trust boundary**: validate it there (`parseOverlayResult`, the gallery's `known()` workspace check, the simple editor's per-window recording path).

## Editions

There are two editions, and the difference is what is on disk, never who the user is:

- **Simple** (the default): recorder, screenshots, image editor, gallery, and the **simple editor** (trim, cut, save as MP4 or GIF with ffmpeg) after a recording. The HUD records with the system cursor and hides auto-zoom, because both need the compositor.
- **Full**: everything above plus the full video editor (compositor, transcription, AI, MCP, CLI). Its native payload ships under `resources/full/`.

`electron/edition.ts` decides: the full editor is installed when `resources/full/manifest.json` exists **and its `version` equals the app's version**. A dev build (`!app.isPackaged`) is always full. To tell which edition an installed build is, read that manifest next to the executable (`<install dir>\resources\full\manifest.json` on Windows, `/opt/iprint/resources/full/manifest.json` on Linux) and compare its version with the app's. On Windows the installer's *Full video editor* checkbox (unchecked on a first install) keeps or deletes `full/`; on Linux it is the separate `iprint-editor-completo` package.

## Desktop E2E testing with computer-use

**Computer-use is how the manual end-to-end pass is driven — all of it, not only the native parts.** Real capture is what forces it (native screen recording, a physical webcam, the tray, global shortcuts, the capture overlay: no unit or browser test reaches those), but once the app is up you drive everything the same way — capture, gallery, image editor, simple and full editor, timeline, export, settings, persistence. Screenshot and click/type on the desktop, through the **computer-use** MCP, against the actual Electron app. This is the required "manual smoke test on real Windows/Linux" for native changes, and the only mode in which the checklist below means anything.

This section is the *mechanics*. **What to actually run is [`technical-documentation/testing/manual-e2e-checklist.md`](technical-documentation/testing/manual-e2e-checklist.md)** — the capture-to-export pass, the capture features, both installers, and a results log to append to. Run it before publishing a release and after any change to native capture, the capture features, preview or export. For cursor work specifically, [`native-cursor-diagnostics.md`](technical-documentation/testing/native-cursor-diagnostics.md) gets you sidecars and reports without a full record-edit-export cycle. The checklist links back here for the mechanics below; the pairing only works if you know both halves exist.

**If the computer-use MCP is available to you, this pass is yours to run — offer it, don't hand it back.** "Manual" names the input (real OS mouse and keyboard events), not the operator; an agent holding that mouse satisfies every check in the file. So when the work calls for it — a change to native capture, the capture features, preview or export, or a build waiting on QA before release — say you can run it and run it, instead of closing with "manual e2e pass required" and leaving a maintainer to do what you were already equipped to do. `list_granted_applications` answers whether the MCP is there at all; if it is not, say *that* plainly, because then the checklist genuinely does fall to a human.

**Run whatever slice was asked for.** The whole file is one option, not the only one: a single section, one platform block, or the three checks that cover the change you just made are all legitimate runs. What is not legitimate is silence about the rest. A check you did not run is **skipped with its reason**, never passed, and the run only exists once it is a row in the results log carrying the build, the platform, and what you did not cover.

**A release is the exception.** The checklist asks for the whole file before a release is published: a slice covers a *change*, never a release. Scope one down and the row you write says `Partial`, which is not a green light to run `build.yml` with a `release_tag`.

**Launch the app**

- **A release is tested on its CI-built artifact, not on a dev build.** Getting it, installing it and launching it on each platform: [Running the pass on a CI-built artifact](technical-documentation/testing/manual-e2e-checklist.md#running-the-pass-on-a-ci-built-artifact), in the checklist. The notes below on `electron.exe`, worktrees and stale native binaries are about dev builds.
- Dev build: `npm run dev` — Vite serves the renderer and `vite-plugin-electron` opens the Electron window. Ctrl+Shift+O (the *Open App* shortcut) brings the app's window, HUD or editor, to the front.
- **Set `OPENSCREEN_DISABLE_CONTENT_PROTECTION=1` in the environment you launch from, or the HUD is invisible in every screenshot you take** (Windows 11 22H2 and later). The same goes for the floating capture button, the recording-area frame and the scrolling-capture controls. The HUD's check is a module-scope constant in `electron/windows.ts`, read once as the main process loads, so it cannot be turned on afterwards — you relaunch or you work blind. An installed build only gets it when you start its executable from the shell where it is set: a Start-menu or desktop launch does not pass it on. The main process prints `[content-protection] OFF for the HUD window` when it took effect; if that line is missing, or the HUD is missing from your first screenshot, stop and relaunch rather than hunting a HUD you will never see. What it does and when to unset it: the HUD notes below. (The variables keep their `OPENSCREEN_*` names: the code still reads them that way.)
- The app is single-instance through `app.requestSingleInstanceLock()`, which keys on the `userData` path. If a leftover process still holds it, a new launch quits silently (exit 0, no window) — kill leftover `electron` or `iprint` processes before relaunching, including a copy the installer started for you, and **including one sitting in the tray**: closing the last window no longer quits (see the tray notes below). The lock is held by the OS and dies with the process, so there is nothing to clean up on disk. A dev build and the installed `iprint` resolve different `userData` paths and can run side by side.
- **Dev build from a git worktree** (no `node_modules`/native binaries): junction/symlink `node_modules` from the main checkout (deps are usually identical — check `package-lock.json`), and copy the prebuilt native capture binaries from `electron/native/bin/<platform>/` (gitignored — rebuilding needs the full VS toolchain on Windows). Then `npm run dev` works normally.
- **Those binaries are frozen at whenever someone last built them, and nothing warns you.** They are not rebuilt by `npm run dev` or `npm run build`, so a helper older than the native change you came to test will run happily and silently exercise the old code path — the recording succeeds, and the thing you wanted to see is simply absent. The capture features depend on it too: the window highlight (`--list-windows`) and automatic scrolling (`--scroll`) on Windows are `wgc-capture` subcommands, and a stale helper turns them off without an error. Before trusting any native result, date the binary against the commit and search it for a string the change introduced — from the repo root:

  ```powershell
  # the string the change introduced — absent from a stale helper
  findstr /M /C:"fragmented-mp4" electron\native\bin\win32-x64\wgc-capture.exe
  # the control — present in every helper, stale or not
  findstr /M /C:"encoder-selection" electron\native\bin\win32-x64\wgc-capture.exe
  ```

  Run **both**. Only the second tells "the binary is stale" apart from "my search is broken", and that distinction is not hypothetical: `findstr` handles binaries and ships with Windows, but Git Bash has **no `strings`**, so `strings … | grep` there returns nothing and reads as a confident *absent* for every binary you point it at. A control that does not hit means you learned nothing about the binary. If it is stale, rebuild it with `npm run build:native:win` (or `:linux`) — that is the only thing that compiles a helper. Without the toolchain, test the CI-built artifact instead; a dev build cannot answer the question.
- **And it is the whole directory, not the one binary you came for.** `electron/native/bin/<platform>/` also holds the compositor addon, the cursor sampler, the ffmpeg DLLs it dlopens, and the STT binaries — each frozen independently at whenever someone last ran a build. Refreshing only the helper leaves a mismatched set, and a mismatched set fails like a product bug: an export died on `open_input: -22 (Invalid argument)` from `compositor.exportMulti` purely because the addon was four days older than the av\* DLLs it was built against, while `ffmpeg` on the command line opened the very same file without complaint. If you are borrowing binaries from an installed build, copy the **entire** directory — the base `resources/electron/native/bin/<tag>/` *and* `resources/full/electron/native/bin/<tag>/` — and diff it by hash afterwards.

**Granting access**

- `request_access` resolves names against installed apps. A **dev build runs as `electron.exe`**, *not* the installed `iprint` — grant **`electron.exe`** or the dev window stays masked in screenshots. An installed build, CI artifact included, is the other way round: grant **`iprint`**. Non-allowlisted windows are masked (solid rectangles); the screenshot note lists their process names to add. On Windows they are also **minimized** whenever computer-use brings an app forward, which is why Hide desktop icons needs `wgc-capture.exe` granted mid-take (see that check in the checklist), and why the window you want to capture must be granted too.
- **Start the app before asking for it.** `electron.exe` is not an installed app, so the resolver only finds it once the process exists *and* owns a window; ask any earlier and the call fails with `doesn't match any installed or running application` — and one unresolvable name short-circuits the whole request, including the names that would have resolved. Granting `iprint` instead is not a workaround: it resolves to the installed executable, so the dev window stays masked while the grant reports success.
- **Some windows a pass needs are not iprint's.** The Linux portal's source picker and screenshot dialog are drawn by the desktop's portal. Which process owns each is not recorded yet: grant the one the screenshot note names, and write it into the checklist's grant step for the next run.

**The HUD widget** (recording controller)

- **It is invisible in screenshots by default.** The HUD calls `setContentProtection(true)` so the recording controls never end up baked into a recording — the same `SetWindowDisplayAffinity` that WGC honours also hides it from *your* screenshots. The window is there, and clicks land, but you are aiming blind at a rectangle you cannot see. Set **`OPENSCREEN_DISABLE_CONTENT_PROTECTION=1`** in the app's environment to turn it off for a session; every skipped window logs a warning. Unset it before recording or capturing anything real, or the HUD (and the floating button) end up in the result.
- **On Windows before 11 22H2 (build 22621) the HUD's protection is auto-disabled, so the HUD is screenshottable with no flag, and it appears in recordings.** There Electron makes a protected window `WS_EX_LAYERED` for good, and a click-through window so styled never takes a click again: the HUD painted and dead on every launch (#1105, confirmed on Windows 10 22H2). `applyContentProtection` skips the HUD there and logs a warning. `OPENSCREEN_FORCE_CONTENT_PROTECTION=1` re-enables it.
- The HUD is what opens the editor (clapper icon, tooltip *Open Studio*): the full editor in the full edition, the simple editor in the simple one.
- **The HUD and the editor never share the screen.** Opening the editor closes the HUD. Closing the editor, the last window, leaves the app in the tray (see below); the way back is the tray's *Open*, Ctrl+Shift+O, or, in the full editor, its Record mode (see the flow below).
- Frameless, transparent, always-on-top, `skipTaskbar`. While the floating capture button is on, the bar is **docked under it** (top 8px below the button, centred on it, growing downward when expanded; `dockHudTo` in `electron/windows.ts`), and dragging either one moves the pair; with the button off it is free, born at the **bottom of the primary display** (`createHudOverlayWindow`, 820×560 at construction, then resized to fit its content — measured 904×698 with the bar at the bottom and mostly empty reserve above it). On Windows it is **click-through** (`setIgnoreMouseEvents(ignore)`): moving the real cursor over an interactive control makes that region clickable and shows its tooltip, so `mouse_move` → screenshot → `left_click` works; a blind click on empty HUD area passes through to the desktop.
- **Only a real OS mouse move reaches the HUD on Windows.** While the window is input-transparent Chromium delivers it no pointer events at all, so the main process samples the OS cursor instead: the `hud-overlay-cursor` poll in `electron/windows.ts` reads `screen.getCursorScreenPoint()` while the HUD is click-through and pushes the window-relative point to the renderer, which hit-tests it with `elementFromPoint(…).closest("[data-hud-interactive='true']")`. **Linux is the exception** (`!enabled && !isLinuxHud` in `LaunchWindow.tsx`, where the call is a no-op), so it is the platform where a blind click on the HUD simply lands. What the poll keys off is the OS cursor's position *relative to the window*, so a resize or re-anchor that slides the bar under a motionless pointer produces a fresh sample too. What it can never key off is synthesised input: Playwright's `.click()`, `javascript_tool`-dispatched pointer events and everything like them move no pointer at all, so they never put one on a control. They arrive *below* the OS hit-test, fire the DOM handler, and look like they worked — while the click-through path was never exercised at all. `tests/e2e/windows-native-checklist.spec.ts` does click HUD test IDs and stays green for exactly that reason; it proves renderer wiring, not reachability. Use computer-use (`mouse_move` → `left_click`), and never conclude from a passing injected click that a user could have clicked it. (Until #385 the lift was Electron's `{ forward: true }` — a global `WH_MOUSE_LL` hook on Windows — which Windows can revoke without telling the app, leaving the HUD painted and permanently dead. The poll replaced it.)
- The bar is always vertical and folds: folded it shows only the drag handle, **camera**, **record** and an expand chevron at the bottom (`launch-expand-button`, remembered across launches). Expanded, top→bottom: drag handle; **source** button (`Screen` until a source is picked, then its name); system audio; microphone; **camera**; a gear, *Device settings*, which picks the microphone and the camera, shows a level meter and a preview, and holds the record options (auto-zoom in the full edition, *Hide desktop icons* on Windows, webcam preview) and the **capture settings** (workspace, format, after-capture steps, floating button, shortcuts, keep in tray); cursor mode (editable or system cursor — full edition only); **record**; *Open Studio* while idle, or pause, restart and cancel while recording; language (the locale code, e.g. `EN`); *Hide recording bar*; *Quit*; the collapse chevron. On Linux there is no source button (the portal asks when recording starts).
- Record is never disabled for want of a source. With none picked, its tooltip reads "Choose a screen or window to record", and a click opens the picker, then starts recording once a source is chosen.
- The HUD has no screenshot buttons: captures start from the tray, the global shortcuts or the floating button.

**The tray icon** (notification area on Windows, the desktop's indicator area on Linux)

- **Closing the last window does not quit**: the app stays in the tray (`keepInTrayOnClose`, on by default on both platforms; `onAllWindowsClosed` in `electron/trayLifecycle.ts`). The first time, a notification says it is still running. Quitting is the tray's *Quit* or the HUD's *Quit*. With the setting off, closing the last window quits as before. A CLI run still ends when its work does.
- The tray icon is therefore the reliable way to refocus the app: **a click brings back the app's window** (`showMainWindow`: the HUD, or the editor while it is open, recreating the HUD when nothing is open), and so does its menu's *Open*. **A double-click opens the gallery** (on Windows the first click of it still shows the HUD). Its icon swaps to a red dot while recording.
- **Right-click → context menu**, when idle: *Open*; the capture items — *Capture region*, *Capture full screen*, *Capture previous region*, *Capture window*, *Scrolling capture*, *Pick a colour*, *Read QR code or barcode*, *Capture Android screen*, then *Record video*, *Record an area*, then *Open gallery* and the *Show capture button* checkbox; *Update to <version>* (only while a background check has found one; the same click as the HUD's and the editor's blue update button); *Check for Updates*; the anonymous usage-count checkbox where offered; *Quit*. While recording, only ***Stop Recording*** (mirrors the HUD's stop). Tooltip shows `iprint` or `Recording: <source>`. Use this to stop a recording if the HUD isn't reachable.
- On Debian's GNOME the tray needs the AppIndicator extension; without it the icon does not show and the app, closed, is reachable only by launching it again (`second-instance` brings the window back) or by its shortcuts.

**Global shortcuts and the floating button**

- One global shortcut per capture action (`shortcuts` in `capture-settings.json`): `Ctrl+F10` capture region, `Ctrl+Shift+F10` full screen, `Ctrl+Shift+O` open the app; the rest unbound by default. A key another program already holds (Ctrl+F10 was taken on the reference machine) is reported at startup by a *Shortcut unavailable* notification and shows as taken in the capture settings — test that case by holding the key in another program first. On a Linux session that grants no global shortcuts, captures stay on the tray and the floating button.
- The **floating capture button** is a 48×48 always-on-top window that never takes focus (`focusable: false`); a click starts a region capture, a right-click opens its menu, a drag moves it and snaps it to the nearest screen edge. It is hidden during captures and recordings and content-protected like the HUD. Drive it with real mouse moves and clicks, like the HUD.

**Updates**

- **Run the update pass on every release and after any change to the update path.** A build with a broken updater can only be left through that updater, so a defect here strands every user who installs it. What to run, and how to get a newer version to update to: [Updating in place](technical-documentation/testing/manual-e2e-checklist.md#updating-in-place--post-212), in the checklist.
- **It needs an installed build.** The background check and the blue update button both require `app.isPackaged`: a dev build shows neither, and that absence proves nothing.
- **While the repository is private the update check gets a 404 and must fail silently.** It starts working on its own when the repository goes public.
- **On Linux only the base `.deb` is updated.** A `resources/full/` left at the old version counts as absent, so the app falls back to the simple editor until the matching `iprint-editor-completo` is installed with `apt`.
- **Only the click installs.** Quitting with the button showing must install nothing — and with the app living in the tray, closing the window is not quitting. If an update installs on its own, at quit or at any other moment, that is a defect, not a feature to note.

**End-to-end flow (record → edit)**

1. On the HUD: click the **camera** toggle (the gear picks which camera), then the **source** button → pick the *Screens*/*Windows* tab → select a thumbnail → **Select**. On Linux there is no source button, and the portal's picker appears once you press record.
2. Click **record**; the HUD switches to a red stop button with a running timer, beside pause, restart and cancel (a countdown overlay may show first).
3. Stop via the HUD's red button (or tray → *Stop Recording*). An editor window opens with the recording:
   - **full edition:** the full editor in Edit mode with the screen recording, the webcam PiP and, when the cursor was recorded as editable, zooms already placed where it clicked or paused (*Auto-zoom after recording*, on by default);
   - **simple edition:** the simple editor — a `<video>` preview, trim and cut on its timeline, *Save* as MP4 or GIF.
4. Exercise the feature in the editor (e.g. full editor, Full Camera: press **C** to add a segment on the timeline, scrub to see the webcam grow to fullscreen and ease back; **Ctrl+Z** / **Ctrl+Shift+Z**, or the top bar's arrows, undo/redo).
5. Capture a screenshot as proof. Clean up: quit the app (*Quit* on the HUD, or tray → *Quit* — closing the window only sends it to the tray); for a dev build, also stop `npm run dev` and remove temporary worktree junctions.

The other way in, in the full edition, is the editor's **Record** mode. Its **Start recording** closes the editor and hands over to the HUD, which starts the take by itself. *Record an area* (tray or floating button) picks a rectangle on the capture overlay, frames it with a dashed red border and records the whole display tagged with that area; the simple editor crops to it when saving.

**Capture flow (screenshot → edit)**

1. Tray → *Capture region*, or Ctrl+F10, or a click on the floating button. The screens freeze; releasing a dragged region captures it at once (or click a highlighted window to capture it), Esc to cancel.
2. The after-capture steps run (by default: save to `Pictures/iprint`, copy to the clipboard, open the image editor).
3. In the image editor, draw, then *Copy and close* or save; the editable document lands in the workspace's `Originals/` as `<name>.iprint.json`.
4. Tray → *Open gallery* shows the workspace.

**Judging the rendered picture**

- A preview screenshot is a **downscaled** view of the compositor's output (a 1920-wide render shown in a ~600px pane, then downscaled again by the screenshot). Fine detail — a corner radius, a 1° edge slope, a soft shadow — does not survive that, and squinting at it produces confident wrong conclusions. To decide anything about pixels, **export and measure**: `Export → Advanced → MP4, 1080p`, then `ffmpeg -ss <t> -i out.mp4 -frames:v 1 -c:v ppm frame.ppm` and walk the raw bytes (a P6 PPM is a 15-line parser) for the exact edges. That is what settled a "the tilt is truncated" report: measured right edge 1539 px against a computed corner at 1540 — no clipping at all, the real defect was elsewhere. The same goes for a screenshot iprint saved: open the file and measure it.
- In a source checkout, ffmpeg lives at `crates/thirdparty/ffmpeg-*/bin/ffmpeg.exe` (also needed on `PATH` for the compositor addon to load). Measuring a CI artifact's export needs any `ffmpeg`/`ffprobe`, not this one.

## PR & commit conventions

- Branch from `main`; never push to it directly.
- Commit messages: short imperative summary, optional body. Recent style mixes conventional-ish prefixes (`ci:`, `chore:`, `fix:`) with plain messages — either is fine, just be consistent within a PR.
- **PR titles must follow Conventional Commits** (`feat:`, `fix:`, `chore:`, `refactor:`, `perf:`, `docs:`, `test:`, `build:`, `ci:`, `style:`, `revert:`). Enforced by the `semantic-pr` job in `ci.yml`. This feeds GitHub's auto-generated release notes with clean categories.
- Open PR via `gh pr create` once CI is green.
- PR template is in `.github/pull_request_template.md`.

## Release flow

There is no release-candidate workflow and no release branch. A release is:

1. Bump the version in `package.json` (and `package-lock.json`) in a commit.
2. Run `build.yml` by hand (`workflow_dispatch`) with `release_tag` set to `v<that version>`. It builds Windows x64, Windows arm64 and Linux, and `publish-release` creates or updates the GitHub release; it refuses a tag that does not match the version.

`build.yml` with `release_tag` empty builds the same artifacts and publishes nothing: that is the build to test before releasing. The only credential is the automatic `GITHUB_TOKEN`; the whisper-stt binaries come from an earlier run of `build-whisper-stt.yml` in the same repository. **Full guide: `technical-documentation/engineering/release-and-secrets.md`.** Read it before touching a release.

## Security

- Never commit secrets. `.env.example` exists; real `.env` is gitignored.
- Native helpers run with the user's privileges and see the whole screen; treat code in `electron/native/` as security-sensitive.
- Renderer → main IPC is a trust boundary: main validates paths and payloads (see [Capture features](#capture-features)).

## Specialized notes

- **Native capture is platform-fragile**: Windows uses WGC (C++/Win32), Linux uses the xdg-desktop-portal ScreenCast + PipeWire helper (Rust). CI checks the compositor on Windows and Linux. These checks do not exercise real capture, permissions or devices; manual smoke tests on the affected platforms are still required for native changes. See [CI coverage](technical-documentation/engineering/ci-workflows.md#tier-1-application-and-documentation-ci).
- **Linux: X11 vs Wayland.** Screenshots go through `desktopCapturer`, which on Wayland passes through the portal and may ask for permission. The window highlight and automatic scrolling exist on Windows and X11 only (`xprop`/`xwininfo`, `xdotool`); on Wayland the floating button cannot choose its position or promise to stay on top. *Hide desktop icons* is Windows only.
- **Rendering is native**: the Rust compositor in `crates/compositor/` renders the full editor's preview and every export, MP4 and GIF. It runs on Direct3D 11 on Windows and wgpu on Linux, with a CPU fallback. It ships only with the full edition. The capture features and the simple editor never use it: the image editor draws with Canvas 2D, the simple editor and image format conversion use the ffmpeg CLI. Details: `technical-documentation/README.md`, then `architecture/native-compositor.md`.
- **i18n**: 3 locales (`en`, `pt-BR`, `es`) in `src/i18n/locales/<locale>/` (e.g. `src/i18n/locales/en/capture.json`). Every new string goes into all three. The `i18n:check` script validates them — run it after touching translation files.
- **Build pipeline**: the platform `build:*` scripts are full electron-builder runs. For iterating on renderer only, use `npm run build-vite` (Vite + tsc, no packaging).
- **Product constraints**: the project is free forever and explicitly "not production-grade". Don't add paywalls, premium tiers, or logic that gates a feature on who the user is, and don't add upsell language to the README or UI copy. This is a hard constraint, not a judgement call. (The edition check gates on what is installed, not on the user; a flag that hides an unfinished capture backend is fine too — it gates on readiness.)
