const { app, BrowserWindow, session, dialog } = require('electron');
const { autoUpdater } = require('electron-updater');
const serve = require('electron-serve');
const path = require('path');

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
            preload: path.join(__dirname, 'preload.js'),
        },
        autoHideMenuBar: true,
    });

    // Geolocation permissions
    session.defaultSession.setPermissionRequestHandler(
        (webContents, permission, callback) => {
            callback(permission === 'geolocation');
        }
    );

    session.defaultSession.setPermissionCheckHandler(
        (webContents, permission) => {
            return permission === 'geolocation';
        }
    );

    const isDev =
        process.env.NODE_ENV?.trim() === 'development' ||
        !app.isPackaged;

    if (isDev) {
        mainWindow.loadURL('http://localhost:8081');
        mainWindow.webContents.openDevTools();
    } else {
        loadURL(mainWindow);

        // Check for updates after app starts
        autoUpdater.checkForUpdatesAndNotify();
    }

    mainWindow.on('closed', () => {
        mainWindow = null;
    });
}

// Update available
autoUpdater.on('update-available', () => {
    console.log('Update available. Downloading...');
});

// Update downloaded
autoUpdater.on('update-downloaded', async () => {
    const result = await dialog.showMessageBox({
        type: 'info',
        title: 'Update Available',
        message:
            'A new version has been downloaded. Restart now to install it?',
        buttons: ['Restart Now', 'Later'],
    });

    if (result.response === 0) {
        autoUpdater.quitAndInstall();
    }
});

// Errors
autoUpdater.on('error', (err) => {
    console.error('Auto Update Error:', err);
});

app.whenReady().then(() => {
    createWindow();
});

app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
        app.quit();
    }
});

app.on('activate', () => {
    if (mainWindow === null) {
        createWindow();
    }
});