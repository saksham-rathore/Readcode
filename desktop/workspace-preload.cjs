const { contextBridge, ipcRenderer } = require("electron");

if (process.isMainFrame && ["/workspace", "/sign-in", "/sign-up"].includes(location.pathname)) {
  contextBridge.exposeInMainWorld("readcodeDesktop", {
    openNotch: (project, thread) => ipcRenderer.invoke(
      "workspace:notch", project, thread, window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    ),
  });
}
