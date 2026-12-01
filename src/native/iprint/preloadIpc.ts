import type { IpcRenderer } from "electron";

/** The slice of ipcRenderer a feature's preload API is built from. */
export type PreloadIpc = Pick<IpcRenderer, "invoke" | "on" | "removeListener" | "send">;
