// Cada serviço abre a versão web oficial numa aba própria, com a sessão (login) guardada à parte.
const TIPOS = {
    whatsapp: { nome: "WhatsApp", cor: "#25d366", sigla: "WA", url: "https://web.whatsapp.com/" },
    telegram: { nome: "Telegram", cor: "#2aabee", sigla: "TG", url: "https://web.telegram.org/a/" },
    instagram: { nome: "Instagram", cor: "#e1306c", sigla: "IG", url: "https://www.instagram.com/direct/inbox/" },
    messenger: { nome: "Messenger", cor: "#0084ff", sigla: "FB", url: "https://www.messenger.com/" },
};

/** Não lidas a partir do título da página: os serviços mostram "(3) WhatsApp", "(12) Messenger" etc. */
function naoLidasDoTitulo(titulo) {
    const achado = /\((\d+)\+?\)/.exec(titulo ?? "");
    return achado ? Number(achado[1]) : 0;
}

module.exports = { TIPOS, naoLidasDoTitulo };
