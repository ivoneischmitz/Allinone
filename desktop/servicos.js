// Cada serviço abre a versão web oficial numa aba própria, com a sessão (login) guardada à parte.
const TIPOS = {
    whatsapp: { nome: "WhatsApp", cor: "#25d366", sigla: "WA", url: "https://web.whatsapp.com/" },
    telegram: { nome: "Telegram", cor: "#2aabee", sigla: "TG", url: "https://web.telegram.org/a/" },
    instagram: { nome: "Instagram", cor: "#e1306c", sigla: "IG", url: "https://www.instagram.com/direct/inbox/" },
    messenger: { nome: "Messenger", cor: "#0084ff", sigla: "FB", url: "https://www.messenger.com/" },
    // O Google recusa login em navegador embutido: o Chat abre no Edge (ou Chrome), em janela de app própria.
    googlechat: { nome: "Google Chat", cor: "#00ac47", sigla: "GC", url: "https://chat.google.com/", externo: true },
};

/** Não lidas a partir do título da página: os serviços mostram "(3) WhatsApp", "(12) Messenger" etc. */
function naoLidasDoTitulo(titulo) {
    const achado = /\((\d+)\+?\)/.exec(titulo ?? "");
    return achado ? Number(achado[1]) : 0;
}

module.exports = { TIPOS, naoLidasDoTitulo };
