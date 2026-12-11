const lista = document.getElementById("contas");
const todas = document.getElementById("todas");

document.getElementById("adicionar").addEventListener("click", () => window.appMensagens.adicionar());
todas.addEventListener("click", () => window.appMensagens.selecionar("todas"));

function contador(numero) {
    const elemento = document.createElement("span");
    elemento.className = "contador";
    elemento.textContent = numero > 99 ? "99+" : String(numero);
    return elemento;
}

lista.addEventListener("click", (evento) => {
    const botao = evento.target.closest("button[data-id]");
    if (botao) window.appMensagens.selecionar(botao.dataset.id);
});

lista.addEventListener("contextmenu", (evento) => {
    const botao = evento.target.closest("button[data-id]");
    if (!botao) return;
    evento.preventDefault();
    window.appMensagens.menuDaConta(botao.dataset.id);
});

window.appMensagens.aoMudarEstado(({ contas, ativa, novas }) => {
    todas.className = ativa === "todas" ? "conta ativa" : "conta";
    todas.replaceChildren("☰", ...(novas ? [contador(novas)] : []));
    todas.title = novas ? `Todas as mensagens · ${novas} nova(s)` : "Todas as mensagens";
    lista.replaceChildren(
        ...contas.map((conta) => {
            const botao = document.createElement("button");
            botao.dataset.id = conta.id;
            botao.className = conta.id === ativa ? "conta ativa" : "conta";
            botao.style.setProperty("--cor", conta.cor);
            botao.title = `${conta.nome}${conta.naoLidas ? ` · ${conta.naoLidas} não lida(s)` : ""}\nBotão direito: recarregar, sair da conta, remover`;
            botao.textContent = conta.sigla;
            if (conta.externo) {
                botao.classList.add("externo");
                botao.title = `${conta.nome}: abre no navegador, numa janela própria\nBotão direito: remover`;
            }
            if (conta.naoLidas) botao.append(contador(conta.naoLidas));
            return botao;
        }),
    );
});
