import { captureFileName, layoutTiles, planScrollPositions } from "./lib/plan.js";

const { chrome } = globalThis;

// chrome.tabs.captureVisibleTab allows 2 calls a second (MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND).
const CAPTURE_INTERVAL_MS = 550;
let busy = false;

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
	if (message?.type !== "iprint-capture" || !message.tab) return;
	sendResponse({ ok: true });
	if (busy) return;
	busy = true;
	setBadge("…");
	const run = message.mode === "visible" ? captureVisible : captureFullPage;
	run(message.tab)
		.then(() => setBadge(""))
		.catch((error) => {
			console.error("[iprint] capture failed", error);
			setBadge("!", String(error?.message ?? error));
		})
		.finally(() => {
			busy = false;
		});
});

function setBadge(text, title = "") {
	chrome.action.setBadgeText({ text });
	chrome.action.setTitle({ title: title ? `iprint: ${title}` : "iprint" });
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function inPage(tabId, func, ...args) {
	return chrome.scripting
		.executeScript({ target: { tabId }, func, args })
		.then(([result]) => result?.result);
}

let lastCaptureAt = 0;
async function captureFrame(windowId) {
	const wait = lastCaptureAt + CAPTURE_INTERVAL_MS - Date.now();
	if (wait > 0) await sleep(wait);
	lastCaptureAt = Date.now();
	const dataUrl = await chrome.tabs.captureVisibleTab(windowId, { format: "png" });
	return createImageBitmap(await (await fetch(dataUrl)).blob());
}

async function captureVisible(tab) {
	const bitmap = await captureFrame(tab.windowId);
	const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
	canvas.getContext("2d").drawImage(bitmap, 0, 0);
	await download(await canvas.convertToBlob({ type: "image/png" }), name(tab, "visible"));
}

async function captureFullPage(tab) {
	const page = await inPage(tab.id, preparePage);
	const frames = [];
	try {
		for (const [index, y] of planScrollPositions(page.pageHeight, page.viewportHeight).entries()) {
			const scrollY = await inPage(tab.id, scrollPageTo, y);
			frames.push({ scrollY, bitmap: await captureFrame(tab.windowId) });
			// Fixed headers and sticky bars stay in the first frame only.
			if (index === 0) await inPage(tab.id, hideFixedElements);
		}
	} finally {
		await inPage(tab.id, restorePage);
	}

	const first = frames[0].bitmap;
	const images = layoutTiles(
		frames.map((f) => ({ scrollY: f.scrollY, height: f.bitmap.height })),
		// The bitmap/viewport ratio is the real device scale: devicePixelRatio times page zoom.
		{ pageHeight: page.pageHeight, scale: first.height / page.viewportHeight, width: first.width },
	);
	const date = new Date();
	for (const [part, image] of images.entries()) {
		const canvas = new OffscreenCanvas(first.width, image.height);
		const ctx = canvas.getContext("2d");
		for (const d of image.draws) {
			const bitmap = frames[d.frame].bitmap;
			ctx.drawImage(bitmap, 0, d.sy, bitmap.width, d.sh, 0, d.dy, bitmap.width, d.sh);
		}
		const blob = await canvas.convertToBlob({ type: "image/png" });
		await download(blob, name(tab, "page", date, part, images.length));
	}
}

function name(tab, kind, date = new Date(), part = 0, parts = 1) {
	const host = URL.canParse(tab.url ?? "") ? new URL(tab.url).hostname : "";
	return captureFileName(kind, host, date, part, parts);
}

async function download(blob, filename) {
	// Firefox's event page has object URLs; Chrome's service worker does not, so it gets a data URL.
	const url = URL.createObjectURL ? URL.createObjectURL(blob) : await toDataUrl(blob);
	try {
		await chrome.downloads.download({ url, filename, conflictAction: "uniquify", saveAs: false });
	} finally {
		if (url.startsWith("blob:")) setTimeout(() => URL.revokeObjectURL(url), 60_000);
	}
}

async function toDataUrl(blob) {
	const bytes = new Uint8Array(await blob.arrayBuffer());
	let binary = "";
	for (let i = 0; i < bytes.length; i += 0x8000) {
		binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
	}
	return `data:${blob.type};base64,${btoa(binary)}`;
}

// --- Injected into the page (each runs in the tab's isolated world, which keeps globals) ---

function preparePage() {
	const root = document.documentElement;
	globalThis.__iprint = {
		scrollX: window.scrollX,
		scrollY: window.scrollY,
		scrollBehavior: root.style.scrollBehavior,
		hidden: [],
	};
	root.style.scrollBehavior = "auto";
	return {
		pageHeight: Math.max(root.scrollHeight, document.body?.scrollHeight ?? 0),
		viewportHeight: window.innerHeight,
	};
}

async function scrollPageTo(y) {
	window.scrollTo(0, y);
	// Two frames for layout and paint, plus a moment for lazy images and scroll handlers.
	await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
	await new Promise((resolve) => setTimeout(resolve, 150));
	return window.scrollY;
}

function hideFixedElements() {
	const state = globalThis.__iprint;
	for (const el of document.querySelectorAll("body *")) {
		const position = getComputedStyle(el).position;
		if (position !== "fixed" && position !== "sticky") continue;
		state.hidden.push([
			el,
			el.style.getPropertyValue("visibility"),
			el.style.getPropertyPriority("visibility"),
		]);
		el.style.setProperty("visibility", "hidden", "important");
	}
}

function restorePage() {
	const state = globalThis.__iprint;
	if (!state) return;
	for (const [el, value, priority] of state.hidden) {
		if (value) el.style.setProperty("visibility", value, priority);
		else el.style.removeProperty("visibility");
	}
	window.scrollTo(state.scrollX, state.scrollY);
	document.documentElement.style.scrollBehavior = state.scrollBehavior;
	delete globalThis.__iprint;
}
