const lista = document.getElementById("contas");

document.getElementById("adicionar").addEventListener("click", () => window.appMensagens.adicionar());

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

window.appMensagens.aoMudarEstado(({ contas, ativa }) => {
    lista.replaceChildren(
        ...contas.map((conta) => {
            const botao = document.createElement("button");
            botao.dataset.id = conta.id;
            botao.className = conta.id === ativa ? "conta ativa" : "conta";
            botao.style.setProperty("--cor", conta.cor);
            botao.title = `${conta.nome}${conta.naoLidas ? ` · ${conta.naoLidas} não lida(s)` : ""}\nBotão direito: recarregar, sair da conta, remover`;
            botao.textContent = conta.sigla;
            if (conta.naoLidas) {
                const contador = document.createElement("span");
                contador.className = "contador";
                contador.textContent = conta.naoLidas > 99 ? "99+" : String(conta.naoLidas);
                botao.append(contador);
            }
            return botao;
        }),
    );
});
