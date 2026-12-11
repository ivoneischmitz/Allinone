// Roda nas abas dos serviços. Copia cada notificação para a caixa de entrada "Todas" e avisa o programa
// quando uma notificação é clicada. A página não ganha nenhum outro acesso.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("__appMensagens", {
    clicou: () => ipcRenderer.send("notificacao-clicada"),
    nova: (dados) => ipcRenderer.send("notificacao-nova", dados),
});

// "Abrir" uma mensagem da caixa "Todas" repete o clique na notificação original:
// o próprio serviço abre a conversa certa.
ipcRenderer.on("abrir-notificacao", (_evento, ref) => {
    try {
        contextBridge.executeInMainWorld({
            func: (ref) => window.__appMensagensAbertas?.get(ref)?.dispatchEvent(new Event("click")),
            args: [ref],
        });
    } catch {
        // Sem a API experimental, a aba do serviço abre, mas não a conversa.
    }
});

try {
    contextBridge.executeInMainWorld({
        func: () => {
            const ponte = window.__appMensagens;
            const abertas = new Map();
            window.__appMensagensAbertas = abertas;
            let sequencia = 0;

            // A foto do remetente vira data: URL, porque o endereço blob: só vale dentro da página do serviço.
            const fotoComoDataUrl = async (url) => {
                if (typeof url !== "string" || !url) return "";
                try {
                    const arquivo = await (await fetch(url)).blob();
                    if (arquivo.size > 60_000 || !arquivo.type.startsWith("image/")) return "";
                    return await new Promise((resolver) => {
                        const leitor = new FileReader();
                        leitor.onload = () => resolver(String(leitor.result));
                        leitor.onerror = () => resolver("");
                        leitor.readAsDataURL(arquivo);
                    });
                } catch {
                    return "";
                }
            };
            const copiar = (titulo, opcoes, ref) => {
                const o = opcoes ?? {};
                void fotoComoDataUrl(o.icon).then((icone) =>
                    ponte.nova({ ref, titulo: String(titulo ?? ""), corpo: String(o.body ?? ""), icone }),
                );
            };

            const Original = window.Notification;
            if (Original) {
                window.Notification = class Notification extends Original {
                    constructor(titulo, opcoes) {
                        super(titulo, opcoes);
                        const ref = `n${Date.now()}-${++sequencia}`;
                        abertas.set(ref, this);
                        if (abertas.size > 200) abertas.delete(abertas.keys().next().value);
                        this.addEventListener("click", () => ponte.clicou());
                        copiar(titulo, opcoes, ref);
                    }
                };
            }
            // Notificação mostrada pelo service worker da página: entra na caixa, mas não dá para repetir o clique.
            const registro = window.ServiceWorkerRegistration?.prototype;
            if (registro?.showNotification) {
                const mostrarOriginal = registro.showNotification;
                registro.showNotification = function (titulo, opcoes) {
                    copiar(titulo, opcoes, "");
                    return mostrarOriginal.call(this, titulo, opcoes);
                };
            }
        },
    });
} catch {
    // API experimental do Electron: sem ela, as notificações aparecem igual, mas não entram na caixa "Todas".
}
