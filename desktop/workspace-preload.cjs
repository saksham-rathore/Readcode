const { contextBridge, ipcRenderer } = require("electron");

if (process.isMainFrame && location.pathname === "/workspace") {
  contextBridge.exposeInMainWorld("readcodeDesktop", {
    openNotch: (project, thread) => ipcRenderer.invoke("workspace:notch", project, thread),
  });
}
