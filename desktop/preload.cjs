const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("universalNotch", {
  layout: () => ipcRenderer.invoke("notch:layout"),
  setExpanded: (expanded, reducedMotion) => ipcRenderer.invoke("notch:expand", expanded, reducedMotion),
  openWorkspace: (project, thread) => ipcRenderer.invoke(
    "notch:workspace", project, thread, window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  ),
  onLayout: listener => {
    const wrapped = (_event, layout) => listener(layout);
    ipcRenderer.on("notch:layout-changed", wrapped);
    return () => ipcRenderer.removeListener("notch:layout-changed", wrapped);
  },
});
