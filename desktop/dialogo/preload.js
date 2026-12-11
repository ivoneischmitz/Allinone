const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("dialogo", {
    renomear: (nome) => ipcRenderer.send("renomear", nome),
});
