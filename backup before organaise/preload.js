// Preload script — contextBridge placeholder
// GPS is handled via navigator.geolocation in the renderer
// Electron session permission handlers in main.js allow it
const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('isElectron', true);