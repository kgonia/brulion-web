// Optional native-host bridge seam. In the standalone web build, every entry is a no-op so
// the page runs purely in the browser via worker.js.
export const HOST = false;
export const hostInfo = null;
export const hostRefreshInfo = async () => null;
export const hostChooseLora = null;
export const hostPresets = () => ({});
export const hostSave = async () => false;
export const hostSyncGallery = async () => null;
export const hostTrash = async () => {};
export const hostWorker = () => null;
