// The preload exposes this as `window.iprintAPI.imageEditor`. The factory lives with the types so
// the renderer and the main process share one list of channels.
export { createImageEditorApi } from "../../src/native/iprint/imageEditor";
