// Acha, na página do serviço, a conversa de um contato pelo nome: quem acabou de mandar mensagem está no
// alto da lista de conversas, à esquerda, em todos os serviços (WhatsApp, Telegram, Messenger, Instagram,
// Google Chat). Devolve o centro do nome, em pixels da página, para o programa clicar como a pessoa clicaria.
// O texto roda dentro da página: não pode usar nada deste módulo.
const ACHAR_CONVERSA = `((nome) => {
    const normalizar = (texto) => (texto ?? "").replace(/\\s+/g, " ").trim().toLocaleLowerCase();
    const alvo = normalizar(nome);
    if (!alvo) return null;
    const achados = [];
    for (const el of document.querySelectorAll("span, div, a, h2, h3, p")) {
        if (el.children.length > 3) continue;
        // O título guarda o nome inteiro, inclusive com emoji, que no texto vira imagem.
        if (normalizar(el.getAttribute("title")) !== alvo && normalizar(el.textContent) !== alvo) continue;
        const r = el.getBoundingClientRect();
        // Só a lista de conversas: metade esquerda, à vista. O cabeçalho da conversa aberta fica à direita.
        if (!r.width || !r.height || r.left > innerWidth * 0.5 || r.top < 0 || r.bottom > innerHeight) continue;
        achados.push(r);
    }
    // A lista de conversas é a coluna mais à esquerda; o cabeçalho da conversa aberta vem depois dela, mesmo
    // quando fica mais alto. Dentro da mesma coluna, vale o mais alto: a conversa mais recente.
    achados.sort((a, b) => Math.round(a.left / 40) - Math.round(b.left / 40) || a.top - b.top);
    const r = achados[0];
    return r ? { x: Math.round(r.left + Math.min(r.width, 120) / 2), y: Math.round(r.top + r.height / 2) } : null;
})`;

const pausa = (ms) => new Promise((resolver) => setTimeout(resolver, ms));

/**
 * A aba que estava escondida leva um instante para ganhar tamanho, e até lá nada está à vista:
 * tenta achar a conversa algumas vezes. `procurar` roda ACHAR_CONVERSA na página e devolve o ponto ou null.
 */
async function acharComEspera(procurar, tentativas = 10) {
    for (let i = 0; i < tentativas; i++) {
        const ponto = await procurar().catch(() => null);
        if (ponto) return ponto;
        await pausa(200);
    }
    return null;
}

module.exports = { ACHAR_CONVERSA, acharComEspera };
