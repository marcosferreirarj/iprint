import { type BrowserWindow, dialog } from "electron";

/**
 * The window a message box should be attached to, or null to show it unowned. Owned whenever
 * possible: on Windows and most Linux WMs an unowned dialog opens behind the `alwaysOnTop`
 * HUD and overlays, with no taskbar entry to recover it.
 */
export function messageBoxOwner(parent: BrowserWindow | null | undefined): BrowserWindow | null {
	if (!parent || parent.isDestroyed()) {
		return null;
	}
	return parent;
}

export function showMessageBoxOver(
	parent: BrowserWindow | null | undefined,
	options: Electron.MessageBoxOptions,
): Promise<Electron.MessageBoxReturnValue> {
	const owner = messageBoxOwner(parent);
	return owner ? dialog.showMessageBox(owner, options) : dialog.showMessageBox(options);
}

/** File panels follow the same ownership rules as message boxes (#743). */
export function showSaveDialogOver(
	parent: BrowserWindow | null | undefined,
	options: Electron.SaveDialogOptions,
): Promise<Electron.SaveDialogReturnValue> {
	const owner = messageBoxOwner(parent);
	return owner ? dialog.showSaveDialog(owner, options) : dialog.showSaveDialog(options);
}

export function showOpenDialogOver(
	parent: BrowserWindow | null | undefined,
	options: Electron.OpenDialogOptions,
): Promise<Electron.OpenDialogReturnValue> {
	const owner = messageBoxOwner(parent);
	return owner ? dialog.showOpenDialog(owner, options) : dialog.showOpenDialog(options);
}
