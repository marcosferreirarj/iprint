# Capture features

The screenshot side of iprint and the windows around it: region capture, the floating button,
scrolling capture, area recording, the image editor, the gallery, the simple video editor, the
QR/barcode reader, Android capture and the browser extension. Everything here exists in **both
editions**; none of it depends on the Rust compositor. The product plan behind it is
[`docs/screenpresso-parity.md`](../../docs/screenpresso-parity.md) (Portuguese); this page
describes the code.

## Wiring

[`electron/captureFeatures.ts`](../../electron/captureFeatures.ts) is the single entry point.
`main.ts` calls `registerCaptureFeatures(host)` once after app ready; it registers every
feature's IPC and restores the floating button. The same file builds the action map
(`captureActionHandlers`) that the tray menu (`captureTrayItems`), the global shortcuts
(`registerActionShortcuts` in `electron/globalShortcut.ts`) and the floating button's menu all
call, so a capture started from any of them runs the same code.

| Layer | Where | Role |
|---|---|---|
| Main, per feature | `electron/{capture,gallery,image-editor,simple-editor,edition,codes,android}/` | IPC handlers (`ipc.ts`), window factories (`window.ts`), pure decisions kept apart from IO so they are unit-tested |
| Shared contract | `src/native/iprint/<feature>.ts` | Types and channel names, imported by main, preload and renderer alike |
| Preload | `electron/<feature>/preloadApi.ts` | `create<Feature>Api(ipcRenderer)`, exposed by `electron/preload.ts` as `window.iprintAPI.<feature>` |
| Renderer | `src/components/{capture,gallery,image-editor,simple-editor,codes,android}/` | One React window per feature |
| Pure libraries | `src/lib/capture/` (selection, stitching, accelerators), `src/lib/image-document/` | Shared by main and renderer |

### `window.iprintAPI` and module augmentation

[`src/native/iprint/api.ts`](../../src/native/iprint/api.ts) declares an empty
`interface IprintApi {}`. Each feature adds its own namespace from its own file:

```ts
declare module "./api" {
	interface IprintApi {
		gallery: GalleryApi;
	}
}
```

so adding a feature never edits a shared list of types. The renderer reads the object through
`iprint()` in `src/native/iprint/runtime.ts` (a function, so tests can stub the global). The
namespaces today are `capture`, `gallery`, `imageEditor`, `simpleEditor`, `edition`, `codes` and
`android`. This is separate from the older `window.electronAPI` the HUD and the full editor use.

### Windows

Every feature window is the same renderer bundle routed by the `windowType` query, like the HUD
and the editor. [`electron/rendererWindow.ts`](../../electron/rendererWindow.ts) holds the shared
plumbing: `rendererWebPreferences()` (preload, context isolation, no node integration) and
`loadRenderer(win, query)` (dev server URL or `dist/index.html`). `src/App.tsx` maps
`region-overlay`, `capture-button`, `scroll-control`, `gallery`, `image-editor`, `simple-editor`,
`codes-result` and `android-capture` to their components; the heavy ones are lazy imports.

Main-process strings (notifications, the floating button's menu) come from the renderer's
`capture` locale namespace through `captureT` in `electron/capture/i18n.ts`; tray labels come from
`mainT("tray", ...)`.

## Capture settings

[`electron/capture/captureSettings.ts`](../../electron/capture/captureSettings.ts) keeps its own
file, `<userData>/capture-settings.json`, apart from `app-settings.ts`, so a corrupt capture file
can never cost the recording setup. The zod schema gives every field its own `.catch()` default:
one bad value falls back alone. Writes are atomic (temp file + `renameSyncWithFallback`).

It holds: workspaces and the active one, image format and JPEG quality, the file-name pattern
(`iprint_{yyyy}-{MM}-{dd}_{HH}-{mm}-{ss}`), cursor and all-displays options, the after-capture
steps, the last region, the floating button's visibility and per-display positions, one shortcut
per action, `keepInTrayOnClose` (default **on** on every platform), the one-time tray notice flag,
gallery cleanup and the webcam-preview option. The settings UI is
`src/components/capture/CaptureSettingsPanel.tsx`, mounted in the HUD's gear panel
(`HudDeviceSettings.tsx`).

Default shortcuts: `Control+F10` region, `Control+Shift+F10` full screen,
`CommandOrControl+Shift+O` open the app, the rest unbound. `checkShortcut` answers `free`, `ours`,
`taken` or `invalid` by probing `globalShortcut.register`; a key another program holds (Ctrl+F10
was taken on the reference machine) is reported by a "Shortcut unavailable" notification at
startup and as `taken` in the settings.

## Workspace layout

A workspace is a plain folder ([`electron/capture/workspace.ts`](../../electron/capture/workspace.ts)),
`Pictures/iprint` by default:

```
<workspace>/
  iprint_2026-01-05_09-07-03.png        final images
  recording-<id>.mp4                    screen recordings, beside their .cursor.json,
                                        .session.json and -webcam.* companions
  Originals/<name>.iprint.json          the editable document of each edited image
  Thumbnails/<name>.<mtime>.<w>x<h>.png the gallery's thumbnail cache
```

`Originals/` and `Thumbnails/` are hidden with `attrib +h` on Windows. On Linux they stay visible:
a leading dot would change the documented layout. `uniquePath` never overwrites (`name (2).png`).

Recordings land in the **active** workspace unless the user picked a recordings folder in the
full editor: `RecordingsDirManager.followWorkspace`, called by `syncRecordingsDirToWorkspace` in
`electron/main.ts` at startup, when the gallery changes workspace and when a take ends (a take
keeps the folder it started in). The media-links registry stays in `userData/recordings`.

## Image encoding

[`electron/capture/imageEncode.ts`](../../electron/capture/imageEncode.ts) is the one place a PNG
becomes the chosen format: PNG and JPEG through Electron's `nativeImage`; WebP, BMP, TIFF and GIF
through the bundled ffmpeg CLI (`resolveFfmpeg`, shipped by both editions). GIF builds its own
palette (`palettegen`/`paletteuse`). `encodeImage` throws when ffmpeg is needed and absent; the
post-capture step then saves PNG and says so. `decodeToPng` reads anything back the same way.
Capture, the image editor and the gallery all go through it.

## Capture flows

[`electron/capture/captureService.ts`](../../electron/capture/captureService.ts) exports each
action as a plain function: `captureRegion`, `captureWindowUnderCursor`, `captureFullscreen`,
`capturePreviousRegion`, `pickColor`, `captureScrolling`, `selectRecordingArea`, and
`captureRegionFor(use)` for the QR reader. `exclusive()` runs one flow at a time (a second trigger
is dropped) and turns failures into a notification.

1. **Freeze.** `grabDisplays()` (`screens.ts`) makes one `desktopCapturer.getSources` call with a
   thumbnail as large as the displays: the thumbnail *is* the capture. 10 s timeout. The floating
   button is hidden around the grab (`hideFloatingButtonWhile`). On Wayland the grab goes through
   the portal and may ask for permission.
2. **Overlay.** `openOverlay()` (`overlayWindow.ts`) opens one frameless, always-on-top
   (`screen-saver` level) window per display, full screen on Linux so panels stay below. The
   renderer (`RegionOverlay.tsx`) asks for its display's frozen frame as raw BGRA pixels over IPC
   (no `file://`, no relaxed web security; a PNG per display blocked main for up to ~0.9 s each).
   The window is shown only once the frame is drawn, with a 3 s fallback. Modes: `region`, `window`, `color`, `scroll`,
   `recordArea`. Confirming or cancelling on any display closes them all; closing one by other
   means is a cancel. The answer crosses a trust boundary and is checked by
   `parseOverlayResult`.
3. **Crop.** `cropGrab()` cuts the display-relative DIP rect out of the physical-pixel frame,
   drawing the built-in arrow cursor first when "include cursor" is on.
4. **Post-capture.** `planPostCapture(settings)` (`postCapture.ts`) is a pure plan: resize, border,
   watermark, save, clipboard, open editor or gallery. Clipboard-only wins over save; neither
   saved nor copied falls back to save; the editor opens only a saved file. The border is pixel
   work in main (`bitmap.ts`); the watermark is drawn by a canvas in a hidden sandboxed window
   created only when it is enabled.

Full screen takes the display under the cursor, or every display composed as laid out on the
desktop (`fullscreenAllDisplays`). Previous region reuses `lastRegion` without the overlay, and
falls back to the overlay when its display is gone. The colour picker copies the hex under the
click.

### Window rects

The overlay highlights the window under the cursor from a list made before it opens
([`windowRects.ts`](../../electron/capture/windowRects.ts)), top first, without iprint's own
windows:

- **Windows:** the `wgc-capture` helper's `--list-windows` (EnumWindows + DWM frame bounds), JSON
  lines in physical pixels, converted with `screen.screenToDipRect`. The helper is found the same
  way the recorder finds it (`OPENSCREEN_WGC_CAPTURE_EXE` first).
- **X11:** `xprop -root _NET_CLIENT_LIST_STACKING` for the order, one `xwininfo -root -tree` for
  the frames, `xprop -id` per window to skip hidden ones and our own PID.
- **Wayland:** none; the protocol gives no way to see other windows.

Any failure is an empty list: the highlight is off, never an error.

### Scrolling capture

[`scrollSession.ts`](../../electron/capture/scrollSession.ts) runs one session: a dashed frame
around the region, a small non-focusable control window beside it (`ScrollControl.tsx`), and
frames collected until *Finish*. The decisions are pure in `scrollCapture.ts`.

- **Manual.** Electron sees no global mouse-up, so the region is grabbed every 400 ms and a grab
  becomes a frame once it has settled (equal to the previous poll) and differs from the last kept
  frame. On Wayland every grab can raise the portal, so there is no polling: *Add frame* is the
  trigger.
- **Automatic.** Wheel events are injected (`nativeInput.ts`) at the region's centre, about half
  the region per step, until a scroll changes nothing or 40 frames: on Windows the helper's
  `--scroll x y delta` (SendInput), on X11 `xdotool` when installed. Elsewhere the button is not
  offered (`autoAvailable`).
- **Stitching.** `findVerticalOverlap` and `stitchImages` in `src/lib/capture/stitch.ts` drop the
  rows each frame repeats from the one above and stack the rest.

### Floating button

[`floatingButton.ts`](../../electron/capture/floatingButton.ts): a 48×48 transparent window,
always on top (`keepAlwaysOnTop`), `focusable: false` so a click never takes focus from the
program being captured, content-protected. The renderer (`FloatingButton.tsx`) reports press,
release and right-click (native menu); between the two, main follows the OS cursor
(`screen.getCursorScreenPoint()`), treats a move under 4 px as a click (region capture), and on
release snaps the window to a work-area edge within 24 px and stores the position per display.
On Windows, while one of the app's own windows is in front, a press on a window that cannot
activate reaches it only as `WM_MOUSEACTIVATE` (Chromium discards the press itself), so main
takes the press from that message (`hookWindowMessage`). It is hidden
while a grab runs and for the whole of a recording (`setFloatingButtonRecording`), and toggled
from the tray, the settings and its own menu. On Wayland the compositor decides where it goes
and whether it stays on top.

## Area recording

*Record an area* picks a rectangle on the overlay (`recordArea` mode), draws a dashed frame just
**outside** it (`recordingAreaFrame.ts`, click-through, content-protected, outside so it never
lands in the crop even where content protection does not exist) and calls
`host.startRecording({ area })`. `startAreaRecording` in `electron/ipc/handlers.ts` arms the area,
selects that display as the source (except where the Linux portal owns the choice) and starts the
take through the HUD. The take records the **whole display**; when it starts, the armed area
becomes the take's area and is written as `captureArea` (DIP rect plus the display's DIP size)
into `<name>.session.json`.

The crop happens at save. The simple editor reads `captureArea` (`simple-editor/recording.ts`)
and scales it to video pixels by the display size, not by a scale factor, so a downscaled
recording still crops the right place. The full editor does not read `captureArea` yet. Cropping
inside the helpers (`CopySubresourceRegion` in `wgc-capture`, a frame crop in
`pipewire-capture`) is the later option if recording the whole display costs too much.

## Image editor

`src/components/image-editor/` in its own window (`electron/image-editor/window.ts`), on a
Canvas 2D renderer (`src/lib/image-document/render.ts`), never the compositor.

**Document model** ([`src/lib/image-document/schema.ts`](../../src/lib/image-document/schema.ts),
version 1): the original image as base64 PNG, a list of image **operations** (crop, rotate,
cut-out of a row or column band, resize, canvas size), vector **items** (arrow, rectangle,
ellipse, polygon, freehand, highlighter, text, text box, balloon, numbered step, blur, mosaic,
stamp, magnifier, bracket) and frame **effects** (border, rounded corners, torn edge, reflection,
shadow, grayscale). Every item kind shares one style shape and each reads the fields it needs;
rect-like items store two corners in drag order so rotation and flips need no per-kind code.
Parsing is lenient: an item that does not parse is dropped, not the document. Undo/redo is a
snapshot history (`history.ts`).

Saving (`electron/image-editor/files.ts`) writes the flattened image in its format and the
document to `Originals/<name>.iprint.json` beside it; opening an image with a document restores
the items. *Copy and close* copies the flattened image and closes the window.

## Gallery

`src/components/gallery/` with IO in `electron/gallery/`: decisions in `library.ts`, file work in
`ops.ts`, a thin `ipc.ts`. A virtualised thumbnail grid of the active workspace, watched with
`fs.watch`. Thumbnails are cached in `Thumbnails/` under a name that carries mtime and size, so an
edit makes a new one and the grid knows dimensions without decoding.

Every removal goes to the OS trash (`shell.trashItem`), never `unlink`; the editable document
follows its image through rename, move and trash. Renaming to another extension converts. Other
operations: move, save as, batch resize, renumber, copy/paste image, import, drag out
(`webContents.startDrag`), stitch (vertical or horizontal), and the **document generator**
(`document.ts`): HTML, PDF (the same HTML through `printToPDF`) or animated GIF through ffmpeg.
Automatic cleanup of old captures (off by default) runs when the gallery opens.

Videos (`isVideoName`: `.mp4`, `.webm`, `.mov`, `.mkv`, not a `-webcam` track) are listed too,
with a first-frame thumbnail through ffmpeg. Opening one goes to the edition's video editor
(`openVideoInEditor` in `electron/main.ts`), refused while a take runs or the open editor has
unsaved changes. Only open, preview, delete (companions included, `videoCompanions`) and drag out
apply to a video: the rest would leave its companion files behind.

The renderer can only name files inside a known workspace: `known()` in `ipc.ts` refuses
anything else, and `knownImages()` also refuses videos to the image-only operations.

## Simple editor

The simple edition's video editor (`src/components/simple-editor/`, `electron/simple-editor/`),
opened by `createEditorWindowWrapper` after a recording when the full editor is not installed.
Preview is a plain `<video>`; the timeline keeps a list of kept segments (trim the ends, cut the
middle). Export is the bundled ffmpeg CLI, built by the pure
[`ffmpegArgs.ts`](../../electron/simple-editor/ffmpegArgs.ts):

- **MP4:** stream copy when nothing forces a re-encode (`canStreamCopy`), otherwise one filter
  graph: per-segment `trim`/`atrim` + `concat`, the `captureArea` crop, the webcam (when recorded
  and kept) as a fixed bottom-right overlay a quarter of the frame wide, microphone and system
  audio mixed with `amix`. H.264 dimensions are forced even.
- **GIF:** palette per export (`palettegen`/`paletteuse`), 15 fps and 800 px wide by default.

The recording comes from the session manifest the recorder writes; a video without one is a
plain file. The path each window edits is held in main per `webContents` id, so the IPC never
reads a path the renderer chose. One export runs at a time; closing the window cancels it.

In the simple edition the HUD records with the system cursor and hides auto-zoom
(`LaunchWindow.tsx`): both need the compositor.

## Editions and packaging

[`electron/edition.ts`](../../electron/edition.ts): the full video editor is installed when
`<resources>/full/manifest.json` exists **and** its `version` equals the app version. A dev
checkout is always full. `window.iprintAPI.edition.isFull()` exposes it; main calls
`fullEditionInstalled()` directly. The decision is what is on disk, never who the user is.

`resources/full/` mirrors `resources/` (`full/electron/native/bin/<tag>/`, `full/mediapipe/`):
the compositor addon, speech-to-text and webcam segmentation. The capture helpers, the cursor
sampler and the ffmpeg CLI with its libraries stay in the base. `scripts/before-pack.cjs` writes
the manifest; the base and full `extraResources` filters in `electron-builder.json5` must be
complements, which `scripts/before-pack.test.mjs` checks.

- **Windows:** one NSIS installer. `build/installer.nsh` (via `nsis.include`) adds a *Full video
  editor* page, unchecked on a first install; unchecked deletes `resources\full` after install.
  `customInit` reads the current state, so a silent update keeps the previous choice; running the
  installer again changes it.
- **Linux:** two packages from `scripts/build-deb-full.mjs`: `iprint` (base, rebuilt with
  `--prepackaged` so `latest-linux.yml` hashes the right file) and
  `iprint-editor-completo_<version>_<arch>.deb`, only `resources/full/`, with
  `Depends: iprint (= <version>)`. electron-updater updates only the base package; a `full/` left
  at the old version counts as absent until the matching package is installed, so the app falls
  back to the simple editor.

Packaging details: [build-and-packaging.md](../engineering/build-and-packaging.md).

## QR and barcode reader

Tray → *Read QR code or barcode*: `captureRegionFor(showCodesForImage)` picks a region on the
overlay without saving anything and decodes it with `zxing-wasm`
([`electron/codes/readCodes.ts`](../../electron/codes/readCodes.ts)): QR, Data Matrix, Aztec,
PDF417, EAN, UPC, Code 128/39. The `.wasm` is inlined into the main bundle as base64 (about 1.3 MB),
because `node_modules` is not packaged and zxing-wasm would otherwise fetch it from a CDN. The
result window lists each code; only `http:`/`https:` texts can be opened, the rest is copy-only.

## Android capture

Tray → *Capture Android screen* opens `AndroidCaptureWindow`. `electron/android/adb.ts` finds
`adb` on `PATH`, under `ANDROID_HOME` / `ANDROID_SDK_ROOT`, or in the SDK's default folder (it is
not bundled), lists devices with `adb devices -l`, and takes the screen with
`adb -s <serial> exec-out screencap -p` (binary-safe, checked for the PNG signature). The image
goes through the same post-capture pipeline as a screenshot (`postProcessCapture`).

## Browser extension

[`extension/`](../../extension/README.md) is a standalone Manifest V3 extension (Chrome, Edge,
Firefox 128+), loaded unpacked; it has no build step and does not talk to the app. It captures
the visible part or the whole page of the active tab by scrolling it (`captureVisibleTab`, at most
two calls a second), hides fixed elements after the first screen, splits pages taller than
16384 px into several images and downloads them to `Downloads/iprint/`. Permissions:
`activeTab`, `scripting`, `downloads`. The pure parts are in `extension/lib/plan.js` with a
Vitest test.
