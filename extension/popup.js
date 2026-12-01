// The popup only picks the mode: the capture runs in the background, which outlives the popup.
const { chrome } = globalThis;
for (const button of document.querySelectorAll("button[data-mode]")) {
	button.addEventListener("click", async () => {
		const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
		await chrome.runtime.sendMessage({ type: "iprint-capture", mode: button.dataset.mode, tab });
		window.close();
	});
}
