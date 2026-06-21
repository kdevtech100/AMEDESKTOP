const { app, BrowserWindow, session } = require('electron');
const serve = require('electron-serve');

const serveFn = typeof serve === 'function' ? serve : serve.default;
const loadURL = serveFn({ directory: 'dist' });

let mainWindow;

function createWindow() {
    mainWindow = new BrowserWindow({
        width: 1200,
        height: 800,
        webPreferences: {
            nodeIntegration: false,
            contextIsolation: true,
            webSecurity: false,
            preload: require('path').join(__dirname, 'preload.js'),
        },
        autoHideMenuBar: true,
    });

    // Grant geolocation permission — must use setPermissionCheckHandler too
    session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
        if (permission === 'geolocation') {
            callback(true);
        } else {
            callback(false);
        }
    });

    // This is the critical one — Electron 20+ requires both handlers
    session.defaultSession.setPermissionCheckHandler((webContents, permission) => {
        if (permission === 'geolocation') return true;
        return false;
    });

    const isDev = process.env.NODE_ENV?.trim() === 'development' || !app.isPackaged;
    if (isDev) {
        mainWindow.loadURL('http://localhost:8081');
        mainWindow.webContents.openDevTools();
    } else {
        loadURL(mainWindow);
    }

    mainWindow.on('closed', () => { mainWindow = null; });
}

app.on('ready', createWindow);

app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
    if (mainWindow === null) createWindow();
});