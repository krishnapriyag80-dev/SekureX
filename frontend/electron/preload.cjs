const { contextBridge, shell } = require("electron");

contextBridge.exposeInMainWorld("electronAPI", {
  platform: process.platform,
  isElectron: true,
  openExternal: (url) => {
    try {
      shell.openExternal(url);
    } catch (e) {
      console.error("openExternal error:", e);
    }
  }
});
