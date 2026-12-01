import { useCallback, useEffect, useState } from "react";
import { iprint } from "@/native/iprint/runtime";

export interface HudRecordOptionPatch {
	autoZoomEnabled?: boolean;
	hideDesktopIcons?: boolean;
	showWebcamPreview?: boolean;
}

/**
 * The HUD's record options (plan 3.4) and which edition is installed (plan 3.3).
 *
 * Auto-zoom and hiding the desktop icons are recording prefs, shared with the editor's Record
 * mode through the main process; the webcam preview is a capture setting. `isFullEdition` is
 * null until the main process answers, and callers behave as before meanwhile.
 */
export function useHudRecordOptions() {
	const [isFullEdition, setIsFullEdition] = useState<boolean | null>(null);
	const [prefs, setPrefs] = useState({ autoZoomEnabled: true, hideDesktopIcons: false });
	const [showWebcamPreview, setShowWebcamPreview] = useState(true);

	useEffect(() => {
		let cancelled = false;
		let receivedNewerSnapshot = false;
		// Absent outside Electron (the browser shim); the defaults above then stand.
		const api = iprint();
		void api?.edition
			.isFull()
			.then((full) => {
				if (!cancelled) setIsFullEdition(full);
			})
			.catch((error) => console.warn("Failed to read the installed edition:", error));
		void api?.capture
			.getSettings()
			.then((settings) => {
				if (!cancelled) setShowWebcamPreview(settings.showWebcamPreview);
			})
			.catch((error) => console.warn("Failed to read the capture settings:", error));

		const apply = (next: { autoZoomEnabled: boolean; hideDesktopIcons: boolean }) => {
			if (!cancelled) {
				setPrefs({
					autoZoomEnabled: next.autoZoomEnabled,
					hideDesktopIcons: next.hideDesktopIcons,
				});
			}
		};
		const stop = window.electronAPI?.onRecordingPrefsChanged?.((next) => {
			receivedNewerSnapshot = true;
			apply(next);
		});
		void window.electronAPI
			?.getRecordingPrefs?.()
			.then((next) => {
				if (next && !receivedNewerSnapshot) apply(next);
			})
			.catch((error) => console.warn("Failed to read the recording prefs:", error));
		return () => {
			cancelled = true;
			stop?.();
		};
	}, []);

	const update = useCallback((patch: HudRecordOptionPatch) => {
		const { showWebcamPreview: preview, ...recordingPatch } = patch;
		if (preview !== undefined) {
			setShowWebcamPreview(preview);
			void iprint()
				?.capture.updateSettings({ showWebcamPreview: preview })
				.catch((error) => console.warn("Failed to save the webcam preview setting:", error));
		}
		if (Object.keys(recordingPatch).length > 0) {
			setPrefs((previous) => ({ ...previous, ...recordingPatch }));
			void window.electronAPI
				?.setRecordingPrefs?.(recordingPatch)
				.catch((error) => console.warn("Failed to persist the recording prefs:", error));
		}
	}, []);

	return { isFullEdition, ...prefs, showWebcamPreview, update };
}
