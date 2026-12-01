#pragma once

// One-shot subcommands for iprint's screenshot side, dispatched from wmain before any
// recording setup. Both speak physical pixels, like the rest of this helper (dpi_awareness.h).

// `--list-windows`: one JSON line per visible, non-cloaked, non-minimized top-level window,
// top of the z-order first: {"x","y","width","height","pid","title"} in DWM frame bounds.
int runListWindows();

// `--scroll <x> <y> <delta>`: moves the cursor to (x, y) and sends one wheel event of `delta`
// (WHEEL_DELTA = 120 per notch, negative scrolls down) to whatever is under it.
int runScroll(int x, int y, int delta);
