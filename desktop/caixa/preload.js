const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("caixa", {
    aoMudar: (funcao) => ipcRenderer.on("mensagens", (_evento, dados) => funcao(dados)),
    abrir: (id) => ipcRenderer.send("abrir-mensagem", id),
    limpar: () => ipcRenderer.send("limpar-mensagens"),
    marcarLidas: () => ipcRenderer.send("marcar-lidas"),
});
