const lista = document.getElementById("lista");
const filtros = document.getElementById("filtros");
let filtro = "todos";
let ultimo = { mensagens: [], contas: [] };

const hora = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" });
const data = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "long" });

function rotuloDoDia(quando) {
    const dia = new Date(quando).toDateString();
    if (dia === new Date().toDateString()) return "Hoje";
    if (dia === new Date(Date.now() - 86_400_000).toDateString()) return "Ontem";
    return data.format(quando);
}

function elemento(tag, classe, texto) {
    const el = document.createElement(tag);
    if (classe) el.className = classe;
    if (texto !== undefined) el.textContent = texto;
    return el;
}

function iniciais(nome) {
    return (nome.match(/\p{L}|\p{N}/gu) ?? ["?"]).slice(0, 2).join("").toUpperCase();
}

function desenharFiltros() {
    const tipos = [...new Map(ultimo.contas.map((c) => [c.tipo, c])).values()];
    const botao = (valor, texto, cor) => {
        const b = elemento("button", valor === filtro ? "filtro ativo" : "filtro", texto);
        b.dataset.filtro = valor;
        if (cor) b.style.setProperty("--cor", cor);
        return b;
    };
    filtros.replaceChildren(botao("todos", "Todos"), ...tipos.map((t) => botao(t.tipo, t.nomeServico, t.cor)));
}

function desenharLista() {
    const visiveis = ultimo.mensagens.filter((m) => filtro === "todos" || m.tipo === filtro).reverse();
    const variasContas = new Set(ultimo.contas.map((c) => c.tipo)).size < ultimo.contas.length;
    if (!visiveis.length) {
        const vazio = elemento("div", "vazio");
        vazio.append(
            elemento("h2", "", "Nenhuma mensagem ainda"),
            elemento(
                "p",
                "",
                "As mensagens novas de cada serviço aparecem aqui, marcadas com o serviço de onde vieram. " +
                    "Elas vêm das notificações: deixe as notificações ligadas em cada serviço. " +
                    "A conversa que estiver aberta na tela não gera notificação.",
            ),
        );
        lista.replaceChildren(vazio);
        return;
    }
    const itens = [];
    let diaAnterior = "";
    for (const m of visiveis) {
        const dia = rotuloDoDia(m.quando);
        if (dia !== diaAnterior) {
            itens.push(elemento("div", "dia", dia));
            diaAnterior = dia;
        }
        const item = elemento("button", m.lida ? "mensagem" : "mensagem nao-lida");
        item.dataset.id = m.id;
        item.style.setProperty("--cor", m.cor);
        item.title = m.lida ? `Abrir no ${m.nome}` : `Não lida · clique para abrir no ${m.nome}`;

        const avatar = elemento("span", "avatar");
        if (m.icone) {
            const img = elemento("img");
            img.src = m.icone;
            img.alt = "";
            avatar.append(img);
        } else {
            avatar.append(elemento("span", "iniciais", iniciais(m.titulo || m.nome)));
        }
        avatar.append(elemento("span", "selo", m.sigla));

        const texto = elemento("span", "texto");
        const topo = elemento("span", "linha");
        topo.append(
            elemento("span", "remetente", m.titulo || m.nome),
            elemento("span", "servico", variasContas || (m.nomeConta && m.nomeConta !== m.nome) ? m.nomeConta : m.nome),
            elemento("time", "hora", hora.format(m.quando)),
        );
        if (!m.lida) topo.append(elemento("span", "ponto"));
        texto.append(topo, elemento("span", "corpo", m.corpo));
        item.append(avatar, texto);
        itens.push(item);
    }
    lista.replaceChildren(...itens);
}

filtros.addEventListener("click", (evento) => {
    const botao = evento.target.closest("button[data-filtro]");
    if (!botao) return;
    filtro = botao.dataset.filtro;
    desenharFiltros();
    desenharLista();
});

lista.addEventListener("click", (evento) => {
    const item = evento.target.closest("button[data-id]");
    if (item) window.caixa.abrir(item.dataset.id);
});

document.getElementById("limpar").addEventListener("click", () => window.caixa.limpar());
const marcarLidas = document.getElementById("marcar-lidas");
marcarLidas.addEventListener("click", () => window.caixa.marcarLidas());

window.caixa.aoMudar((dados) => {
    ultimo = dados;
    marcarLidas.disabled = !dados.mensagens.some((m) => !m.lida);
    if (filtro !== "todos" && !dados.contas.some((c) => c.tipo === filtro)) filtro = "todos";
    desenharFiltros();
    desenharLista();
});
