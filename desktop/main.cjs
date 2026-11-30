const { app, BrowserWindow, Menu, ipcMain, nativeImage, powerMonitor, screen, shell } = require("electron");
const { execFile } = require("node:child_process");
const path = require("node:path");
const { setTimeout: delay } = require("node:timers/promises");
const { promisify } = require("node:util");
const { appOrigin, placement, selectDisplay } = require("./placement.cjs");

const platform = process.platform;
const origin = appOrigin(app.isPackaged ? require("./generated/release.json").origin :
  process.env.READCODE_DESKTOP_ORIGIN || "http://localhost:3000", !app.isPackaged);
const notchUrl = new URL("/desktop-notch", origin).href;
const iconPath = path.join(__dirname, "assets", "readcode.png");
const partition = "persist:readcode";
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const probe = promisify(execFile);
const notchOpenDuration = 290;
const notchCloseDuration = 210;
let workspace;
let workspaceNeedsReload = false;
let notch;
let housingCap;
let capReady = false;
let housings = [];
let layout;
let expanded = false;
let locked = false;
let wantsNotch = true;
let quitting = false;
let probeVersion = 0;
let moveTimer;
let reconnectTimer;
let resizeTimer;
let handoff;
let handoffRevision = 0;
let workspaceReturnRevision = 0;

function secureWindow(window, overlay) {
  const contents = window.webContents;
  contents.setWindowOpenHandler(({ url }) => {
    const target = URL.parse(url);
    if (target?.protocol === "https:" && !target.username && !target.password) void shell.openExternal(target.href).catch(console.error);
    return { action: "deny" };
  });
  const restrict = event => {
    if (event.isMainFrame === false && !overlay) return;
    const target = URL.parse(event.url);
    if (overlay ? event.url === notchUrl : target?.origin === origin ||
      ["https://github.com", "https://accounts.google.com"].includes(target?.origin) &&
      /^\/(login|oauth|signin|o\/oauth2|v3\/signin)(\/|$)/.test(target.pathname)) return;
    event.preventDefault();
  };
  contents.on("will-navigate", restrict);
  contents.on("will-redirect", restrict);
  contents.on("will-attach-webview", event => event.preventDefault());
}

function openWorkspace(project, thread, navigateToWorkspace = false) {
  if ((project != null && (typeof project !== "string" || !uuid.test(project))) ||
      (thread != null && (typeof thread !== "string" || !uuid.test(thread)))) return;
  if (!workspace || workspace.isDestroyed()) {
    workspace = new BrowserWindow({
      width: 1280, height: 820, minWidth: 360, minHeight: 400, show: false,
      backgroundColor: "#080808", icon: iconPath,
      webPreferences: { partition, preload: path.join(__dirname, "workspace-preload.cjs"),
        sandbox: true, contextIsolation: true, nodeIntegration: false },
    });
    secureWindow(workspace, false);
    workspace.on("ready-to-show", () => workspace?.show());
    workspace.on("move", () => {
      clearTimeout(moveTimer);
      moveTimer = setTimeout(reposition, 100);
    });
    workspace.on("focus", hideNotch);
    workspace.on("blur", () => setImmediate(showNotch));
    workspace.on("enter-full-screen", hideNotch);
    workspace.on("leave-full-screen", () => { reposition(); showNotch(); });
    workspace.on("closed", () => { workspace = undefined; showNotch(); });
  } else {
    if (workspace.isMinimized()) workspace.restore();
    workspace.show();
    workspace.focus();
    const current = URL.parse(workspace.webContents.getURL());
    const onWorkspace = current?.origin === origin && current.pathname === "/workspace";
    if (!project && (workspace.webContents.isLoadingMainFrame() ||
        (!workspaceNeedsReload && (!navigateToWorkspace || onWorkspace)))) return;
  }
  const window = workspace;
  const target = new URL("/workspace", origin);
  if (project) target.searchParams.set("project", project);
  if (project && thread) target.searchParams.set("thread", thread);
  workspaceNeedsReload = false;
  void window.loadURL(target.href).catch(error => {
    if (window !== workspace || error.code === "ERR_ABORTED") return;
    workspaceNeedsReload = true;
    console.error(error);
  });
}

function reposition(animate = false) {
  if (!notch || notch.isDestroyed()) return;
  const preferred = workspace && !workspace.isDestroyed() ?
    screen.getDisplayMatching(workspace.getBounds()) : screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const { display, housing } = selectDisplay(screen.getAllDisplays(), preferred, housings);
  const next = placement(display, housing, expanded, platform);
  resizeNotch(next.bounds, animate === true);
  notch.setAlwaysOnTop(true, housing ? "status" : "floating");
  layout = { ...next.layout, expanded, handoff };
  if (next.housingBounds) {
    const cap = nativeHousingCap();
    cap.setBounds(next.housingBounds);
    if (capReady && notch.isVisible() && !locked) {
      cap.showInactive();
      if (Math.abs(cap.getBounds().y - next.housingBounds.y) > 2) {
        cap.hide();
        layout.mode = "physical-edge";
      }
    }
  } else housingCap?.hide();
  if (!notch.webContents.isLoadingMainFrame()) notch.webContents.send("notch:layout-changed", layout);
}

function resizeNotch(target, animate) {
  clearInterval(resizeTimer);
  if (!animate || !notch.isVisible() || platform !== "win32") {
    notch.setBounds(target, animate);
    return;
  }
  const start = notch.getBounds();
  const duration = expanded ? notchOpenDuration : notchCloseDuration;
  const started = performance.now();
  let previous = start;
  resizeTimer = setInterval(() => {
    if (notch.isDestroyed() || !notch.isVisible()) {
      clearInterval(resizeTimer);
      return;
    }
    const elapsed = Math.min(1, (performance.now() - started) / duration);
    const ease = 1 - (1 - elapsed) ** 3;
    const bounds = {
      x: Math.round(start.x + (target.x - start.x) * ease),
      y: Math.round(start.y + (target.y - start.y) * ease),
      width: Math.round(start.width + (target.width - start.width) * ease),
      height: Math.round(start.height + (target.height - start.height) * ease),
    };
    if (bounds.x !== previous.x || bounds.y !== previous.y ||
        bounds.width !== previous.width || bounds.height !== previous.height) {
      notch.setBounds(bounds);
      previous = bounds;
    }
    if (elapsed === 1) clearInterval(resizeTimer);
  }, 16);
}

function nativeHousingCap() {
  if (housingCap && !housingCap.isDestroyed()) return housingCap;
  housingCap = new BrowserWindow({
    frame: false, show: false, focusable: false, skipTaskbar: true, hasShadow: false,
    movable: false, resizable: false, fullscreenable: false, enableLargerThanScreen: true,
    backgroundColor: "#000", webPreferences: { sandbox: true, nodeIntegration: false },
  });
  housingCap.setIgnoreMouseEvents(true);
  housingCap.setAlwaysOnTop(true, "status");
  housingCap.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: false });
  void housingCap.loadURL("data:text/html,<meta charset=utf-8><body style=background:black>").then(() => {
    capReady = true;
    reposition();
  }).catch(console.error);
  return housingCap;
}

async function refreshDisplays() {
  if (platform === "darwin") {
    const version = ++probeVersion;
    const binary = app.isPackaged ? path.join(process.resourcesPath, "notch-geometry") :
      path.join(__dirname, "generated", "notch-geometry");
    let next = [];
    try {
      const { stdout } = await probe(binary, [], { timeout: 3000, maxBuffer: 16 * 1024 });
      const parsed = JSON.parse(stdout);
      if (Array.isArray(parsed)) next = parsed.filter(item => item &&
        ["id", "x", "y", "width", "depth"].every(key => Number.isFinite(item[key])));
    } catch (error) {
      console.warn("Mac camera housing geometry unavailable", error.message);
    }
    if (version !== probeVersion) return;
    housings = next;
  }
  reposition();
}

function showNotch() {
  const workspaceActive = workspace?.isVisible() && (workspace.isFullScreen() || workspace.isFocused());
  if (!wantsNotch || locked || quitting || workspaceActive ||
      !notch || notch.isDestroyed() || !notch.webContents.getURL()) return;
  if (notch.isVisible()) return;
  notch.showInactive();
  reposition();
}

function hideNotch() {
  clearInterval(resizeTimer);
  notch?.hide();
  housingCap?.hide();
}

function openNotchFromWorkspace(project, thread, reducedMotion) {
  if (locked || !notch || notch.isDestroyed() || notch.webContents.getURL() !== notchUrl ||
      (project != null && (typeof project !== "string" || !uuid.test(project))) ||
      (thread != null && (typeof thread !== "string" || !uuid.test(thread)))) return false;
  const window = workspace;
  const revision = ++handoffRevision;
  function handoffToNotch() {
    if (workspace !== window || window.isDestroyed() || revision !== handoffRevision || locked) return;
    handoff = { project, thread, revision };
    const item = Menu.getApplicationMenu()?.getMenuItemById("show-notch");
    if (item) item.checked = true;
    wantsNotch = true;
    window.hide();
    expanded = reducedMotion === true;
    reposition();
    showNotch();
    if (!expanded) {
      expanded = true;
      reposition(true);
    }
    notch.focus();
  }
  if (window.isFullScreen()) {
    window.once("leave-full-screen", handoffToNotch);
    window.setFullScreen(false);
  } else handoffToNotch();
  return true;
}

function dismissNotch() {
  hideNotch();
  wantsNotch = false;
  const item = Menu.getApplicationMenu()?.getMenuItemById("show-notch");
  if (item) item.checked = false;
}

async function loadNotchPage() {
  clearTimeout(reconnectTimer);
  try {
    const recovered = notch.webContents.getURL().startsWith("data:");
    await notch.loadURL(notchUrl);
    if (recovered && workspaceNeedsReload) openWorkspace();
  } catch (error) {
    if (quitting || notch.isDestroyed()) return;
    console.warn("Readcode notch connection failed", error.message);
    const icon = nativeImage.createFromPath(iconPath).resize({ width: 29, height: 29 }).toDataURL();
    const label = !app.isPackaged && ["localhost", "127.0.0.1", "[::1]"].includes(new URL(origin).hostname)
      ? "Local web app offline" : "Readcode server unavailable";
    const markup = `<meta charset="utf-8"><style>
      body{margin:0;background:transparent}
      main{display:flex;align-items:center;justify-content:center;gap:8px;height:100vh;box-sizing:border-box;border:1px solid #333;border-radius:16px;background:#000;color:#eee;font:600 13px system-ui}
      </style><main><img src="${icon}" width="29" height="29" alt="">${label}</main>`;
    await notch.loadURL(`data:text/html,${encodeURIComponent(markup)}`);
    showNotch();
    reconnectTimer = setTimeout(() => {
      if (!quitting && !notch.isDestroyed()) void loadNotchPage().catch(console.error);
    }, 10000);
  }
}

function mountNotch() {
  notch = new BrowserWindow({
    width: 238, height: 38, frame: false, transparent: true, backgroundColor: "#00000000",
    show: false, hasShadow: false, useContentSize: true, skipTaskbar: true, alwaysOnTop: true,
    movable: false, resizable: false, maximizable: false, minimizable: false, fullscreenable: false,
    webPreferences: { partition, preload: path.join(__dirname, "preload.cjs"), sandbox: true,
      contextIsolation: true, nodeIntegration: false, backgroundThrottling: false },
  });
  secureWindow(notch, true);
  if (platform === "darwin") notch.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: false });
  notch.on("ready-to-show", showNotch);
  notch.on("close", event => {
    if (quitting) return;
    event.preventDefault();
    dismissNotch();
  });
  notch.webContents.on("render-process-gone", dismissNotch);
  const authorize = event => event.sender === notch.webContents && event.senderFrame === notch.webContents.mainFrame &&
    event.senderFrame.url === notchUrl;
  ipcMain.handle("notch:layout", event => authorize(event) ? layout : undefined);
  ipcMain.handle("notch:expand", (event, value, reducedMotion) => {
    if (!authorize(event) || typeof value !== "boolean") return;
    if (value === expanded) return layout;
    workspaceReturnRevision++;
    expanded = value;
    reposition(reducedMotion !== true);
    return layout;
  });
  ipcMain.handle("notch:workspace", async (event, project, thread, reducedMotion) => {
    if (!authorize(event)) return;
    const animate = expanded && notch.isVisible() && reducedMotion !== true;
    const revision = ++workspaceReturnRevision;
    expanded = false;
    reposition(animate);
    if (animate) await delay(notchCloseDuration);
    if (!expanded && !quitting && !locked && revision === workspaceReturnRevision) {
      openWorkspace(project, thread, true);
    }
  });
  return refreshDisplays().then(loadNotchPage);
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("before-quit", () => {
    quitting = true;
    clearTimeout(reconnectTimer);
    clearInterval(resizeTimer);
  });
  app.on("second-instance", () => { if (app.isReady()) openWorkspace(); });
  app.on("activate", () => openWorkspace());
  void app.whenReady().then(async () => {
    app.setName("Readcode");
    if (platform === "win32") app.setAppUserModelId("app.readcode.desktop");
    if (platform === "darwin") app.dock.setIcon(iconPath);
    openWorkspace();
    ipcMain.handle("workspace:notch", (event, project, thread, reducedMotion) => {
      if (!workspace || workspace.isDestroyed() || event.sender !== workspace.webContents ||
          event.senderFrame !== workspace.webContents.mainFrame) return false;
      const sender = URL.parse(event.senderFrame.url);
      if (sender?.origin !== origin) return false;
      if (sender.pathname === "/workspace") return openNotchFromWorkspace(project, thread, reducedMotion);
      if (["/sign-in", "/sign-up"].includes(sender.pathname) && project == null && thread == null) {
        return openNotchFromWorkspace(undefined, undefined, reducedMotion);
      }
      return false;
    });
    const session = workspace.webContents.session;
    session.setPermissionRequestHandler((_contents, _permission, decide) => decide(false));
    session.setPermissionCheckHandler(() => false);
    Menu.setApplicationMenu(Menu.buildFromTemplate([
      { label: "Readcode", submenu: [
        { label: "Open workspace", click: () => openWorkspace(undefined, undefined, true) },
        { id: "show-notch", label: "Show Universal Notch", type: "checkbox", checked: true, click: item => {
          wantsNotch = item.checked;
          if (wantsNotch) {
            if (notch.webContents.isCrashed()) void loadNotchPage().then(showNotch).catch(console.error);
            else showNotch();
          } else hideNotch();
        } },
        { role: "quit" },
      ] },
      { role: "editMenu" },
    ]));
    await mountNotch();
    for (const event of ["display-added", "display-removed", "display-metrics-changed"]) screen.on(event, refreshDisplays);
    powerMonitor.on("lock-screen", () => { locked = true; hideNotch(); });
    powerMonitor.on("unlock-screen", () => { locked = false; showNotch(); });
    powerMonitor.on("suspend", hideNotch);
    powerMonitor.on("resume", () => { void refreshDisplays().then(showNotch); });
  }).catch(error => {
    console.error("Readcode could not start Universal Notch", error);
  });
}
