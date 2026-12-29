const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('arena', {
    call: (name, arg) => ipcRenderer.invoke('api', name, arg),
    onTerminal: fn => ipcRenderer.on('terminal', (_e, data) => fn(data)),
    onDebug: fn => ipcRenderer.on('debug', (_e, data) => fn(data)),
    onMatch: fn => ipcRenderer.on('match', (_e, data) => fn(data))
})
