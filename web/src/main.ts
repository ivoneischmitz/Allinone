import "./style.css";
import { HttpApiEvent, type MatrixClient } from "matrix-js-sdk";
import { encerrarApp, iniciarApp } from "./app";
import { aplicarConfigServidor } from "./servicos";
import { criarCliente, entrar, esquecerSessao, explicarErro, servidorPadrao, sessaoSalva, type Sessao } from "./sessao";

const raiz = document.querySelector<HTMLElement>("#app")!;
let client: MatrixClient | null = null;

async function carregarConfigServidor(): Promise<void> {
    // No Vercel não há config.json gerado pelo servidor: os nomes dos bots podem vir do build.
    const bots = import.meta.env.VITE_BOTS?.trim();
    if (bots) {
        try {
            aplicarConfigServidor({ bots: JSON.parse(bots) });
        } catch {
            console.warn("VITE_BOTS não é um JSON válido; usando os nomes padrão dos bots.");
        }
    }
    try {
        const resposta = await fetch("/config.json", { cache: "no-store" });
        if (resposta.ok) aplicarConfigServidor(await resposta.json());
    } catch {
        // Sem config do servidor, valem os nomes de bot padrão das pontes.
    }
}

function telaLogin(erro?: string): void {
    raiz.innerHTML = `
      <div class="login">
        <form class="login-cartao" id="login">
          <img src="/icone.svg" alt="" width="64" height="64" />
          <h1>AppMensagens</h1>
          <p>WhatsApp, Telegram, Instagram, Messenger e Signal numa caixa de entrada só.</p>
          <label>Usuário<input name="usuario" autocomplete="username" required autofocus /></label>
          <label>Senha<input name="senha" type="password" autocomplete="current-password" required /></label>
          <details>
            <summary>Servidor</summary>
            <label>Endereço do servidor Matrix<input name="servidor" type="url" value="${servidorPadrao()}" required /></label>
          </details>
          <div class="erro" role="alert">${erro ? erro.replace(/</g, "&lt;") : ""}</div>
          <button type="submit">Entrar</button>
        </form>
      </div>`;
    const form = raiz.querySelector<HTMLFormElement>("#login")!;
    form.addEventListener("submit", async (e) => {
        e.preventDefault();
        const dados = new FormData(form);
        const botao = form.querySelector("button")!;
        botao.disabled = true;
        botao.textContent = "Entrando…";
        try {
            const sessao = await entrar(String(dados.get("servidor")), String(dados.get("usuario")), String(dados.get("senha")));
            await abrir(sessao);
        } catch (falha) {
            telaLogin(explicarErro(falha));
        }
    });
}

async function abrir(sessao: Sessao): Promise<void> {
    client = criarCliente(sessao);
    const atual = client;
    // Token revogado (logout em outro lugar, senha trocada): volta para o login.
    atual.on(HttpApiEvent.SessionLoggedOut, () => void sair(false));
    iniciarApp(raiz, atual, () => void sair(true));
    await atual.startClient({ initialSyncLimit: 20 });
}

async function sair(avisarServidor: boolean): Promise<void> {
    const atual = client;
    client = null;
    if (atual) {
        if (avisarServidor) await atual.logout(true).catch(() => undefined);
        atual.stopClient();
    }
    encerrarApp();
    esquecerSessao();
    telaLogin();
}

await carregarConfigServidor();
const salva = sessaoSalva();
if (salva) void abrir(salva);
else telaLogin();
