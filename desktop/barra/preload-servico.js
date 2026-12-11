// Roda nas abas dos serviços. Só avisa o programa quando uma notificação é clicada,
// para ele aparecer já na aba certa. A página não ganha nenhum outro acesso.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("__appMensagensNotificacao", () => ipcRenderer.send("notificacao-clicada"));

try {
    contextBridge.executeInMainWorld({
        func: () => {
            const Original = window.Notification;
            if (!Original) return;
            const avisar = window.__appMensagensNotificacao;
            window.Notification = class Notification extends Original {
                constructor(titulo, opcoes) {
                    super(titulo, opcoes);
                    this.addEventListener("click", () => avisar());
                }
            };
        },
    });
} catch {
    // API experimental do Electron: sem ela, a notificação aparece igual, só não troca de aba ao clicar.
}
