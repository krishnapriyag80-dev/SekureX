const { app, BrowserWindow, shell } = require("electron");
const path = require("path");
const fs = require("fs");

function createWindow() {
  const win = new BrowserWindow({
    width: 1120,
    height: 760,
    minWidth: 700,
    minHeight: 550,
    title: "Sekurex | Zero-Knowledge Blind Messenger",
    backgroundColor: "#07090e",
    autoHideMenuBar: true,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, "preload.cjs"),
      plugins: true
    }
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: "deny" };
  });

  const distPath = path.resolve(__dirname, "../dist/index.html");
  const isDev = process.env.NODE_ENV === "development" || process.env.ELECTRON_IS_DEV === "1";

  if (isDev) {
    win.loadURL("http://localhost:5173").catch(() => {
      console.log("Dev server not responding, loading local dist build:", distPath);
      win.loadFile(distPath);
    });
  } else {
    if (fs.existsSync(distPath)) {
      win.loadFile(distPath);
    } else {
      console.log("dist/index.html not found, falling back to dev server http://localhost:5173");
      win.loadURL("http://localhost:5173");
    }
  }

  win.webContents.on("did-fail-load", (event, errorCode, errorDescription) => {
    console.error("Electron failed to load:", errorCode, errorDescription);
  });
}

app.whenReady().then(() => {
  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});
