const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');

function createWindow() {
  const win = new BrowserWindow({
    width: 640,
    height: 600,
    minWidth: 520,
    minHeight: 480,
    backgroundColor: '#0e1116',
    title: 'CFB 27 RTG — Skill Points Editor',
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
    },
  });
  win.setMenuBarVisibility(false);
  win.loadFile(path.join(__dirname, 'index.html'));
}

app.whenReady().then(createWindow);
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });

ipcMain.handle('open-save', async () => {
  const r = await dialog.showOpenDialog({ title: 'Open CFB 27 RTG save', properties: ['openFile'] });
  return r.canceled ? null : r.filePaths[0];
});

ipcMain.handle('save-as', async (e, defaultName) => {
  const r = await dialog.showSaveDialog({ title: 'Save edited file', defaultPath: defaultName });
  return r.canceled ? null : r.filePath;
});

ipcMain.handle('message', async (e, opts) => {
  await dialog.showMessageBox(opts);
});
