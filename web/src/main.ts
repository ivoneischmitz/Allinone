import "./style.css";
import { HttpApiEvent, type MatrixClient } from "matrix-js-sdk";
import { encerrarApp, iniciarApp } from "./app";
import { aplicarConfigServidor } from "./servicos";
import {
    criarCliente,
    ehServidorMatrix,
    entrar,
    esquecerSessao,
    explicarErro,
    paginasDaConta,
    servidorDoBuild,
    servidorPadrao,
    sessaoSalva,
    type Sessao,
} from "./sessao";

const raiz = document.querySelector<HTMLElement>("#app")!;
let client: MatrixClient | null = null;

async function carregarConfigServidor(): Promise<void> {
    // No Vercel não há config.json gerado pelo servidor: os nomes dos bots podem vir do build.
    const bots = import.meta.env.VITE_BOTS?.trim();
    if (bots) {
        try {
            aplicarConfigServidor({ bots: JSON.parse(bots) });
        } catch {
            console.warn("VITE_BOTS não é um JSON válido; nenhuma ponte foi configurada por ele.");
        }
    }
    try {
        const resposta = await fetch("/config.json", { cache: "no-store" });
        if (resposta.ok) aplicarConfigServidor(await resposta.json());
    } catch {
        // Sem config do servidor, nenhuma ponte fica disponível para conectar.
    }
}

// O que a pessoa digitou em "Usuário" e "Servidor" sobrevive a um login que falhou.
let servidorDigitado: string | null = null;
let usuarioDigitado = "";

const escaparAtributo = (texto: string) => texto.replace(/[&"<]/g, (c) => `&#${c.charCodeAt(0)};`);

function telaLogin(erro?: string): void {
    // Com VITE_SERVIDOR definida no build, o servidor é fixo e o campo some da tela.
    const fixo = servidorDoBuild();
    const servidor = fixo ?? servidorDigitado ?? servidorPadrao();
    const campoServidor = fixo
        ? `<input name="servidor" type="hidden" value="${escaparAtributo(fixo)}" />`
        : `<details ${erro ? "open" : ""}>
            <summary>Servidor</summary>
            <label>Endereço do servidor Matrix<input name="servidor" type="url" value="${escaparAtributo(servidor)}"
                   placeholder="https://matrix.seudominio.com" required /></label>
            <small class="dica" hidden>Não há servidor Matrix neste endereço. Informe o endereço HTTPS do seu servidor.</small>
          </details>`;
    raiz.innerHTML = `
      <div class="login">
        <form class="login-cartao" id="login">
          <img src="/icone.svg" alt="" width="64" height="64" />
          <h1>AppMensagens</h1>
          <p>WhatsApp, Telegram, Instagram, Messenger e Signal numa caixa de entrada só.</p>
          <label>Usuário ou e-mail<input name="usuario" autocomplete="username" required ${usuarioDigitado ? "" : "autofocus"}
                 value="${escaparAtributo(usuarioDigitado)}" /></label>
          <label>Senha<input name="senha" type="password" autocomplete="current-password" required ${usuarioDigitado ? "autofocus" : ""} /></label>
          ${campoServidor}
          <div class="erro" role="alert">${erro ? erro.replace(/</g, "&lt;") : ""}</div>
          <button type="submit">Entrar</button>
          <div class="links-conta">
            <button type="button" class="link-conta" data-pagina="cadastro">Criar conta</button>
            <button type="button" class="link-conta" data-pagina="conta">Esqueci a senha</button>
          </div>
          <div class="recuperar" role="status"></div>
        </form>
      </div>`;
    const form = raiz.querySelector<HTMLFormElement>("#login")!;
    form.addEventListener("submit", async (e) => {
        e.preventDefault();
        const dados = new FormData(form);
        servidorDigitado = String(dados.get("servidor"));
        usuarioDigitado = String(dados.get("usuario"));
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
    for (const botao of form.querySelectorAll<HTMLButtonElement>(".link-conta"))
        botao.addEventListener("click", () => void mostrarPaginaDaConta(form, botao.dataset.pagina === "cadastro"));
    if (!fixo && servidorDigitado === null) void conferirServidorPadrao(form, servidor);
}

// Mostra um link em vez de abrir uma aba: window.open depois de um await costuma ser bloqueado.
async function mostrarPaginaDaConta(form: HTMLFormElement, cadastro: boolean): Promise<void> {
    const campo = form.querySelector<HTMLInputElement>('input[name="servidor"]')!;
    const aviso = form.querySelector<HTMLElement>(".recuperar")!;
    if (!campo.value.trim() || !campo.checkValidity()) {
        form.querySelector("details")!.open = true;
        aviso.textContent = "Informe primeiro o endereço do servidor.";
        campo.focus();
        return;
    }
    aviso.textContent = "Procurando a página da conta…";
    const paginas = await paginasDaConta(campo.value.trim());
    if (!paginas) {
        aviso.textContent = cadastro
            ? "Este servidor não tem cadastro aberto. Peça uma conta ao administrador do servidor."
            : "Este servidor não tem página para recuperar a senha. Peça ao administrador do servidor para redefini-la.";
        return;
    }
    const pagina = cadastro ? paginas.cadastro : paginas.conta;
    aviso.textContent = "";
    const link = document.createElement("a");
    link.href = pagina;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = `Abrir ${new URL(pagina).host}`;
    if (cadastro) aviso.append("Crie a conta com usuário e senha em ", link, ". Depois volte aqui e entre com eles.");
    else aviso.append("Troque ou recupere a senha na página da conta: ", link, ". Se não estiver conectado lá, use “Forgot password?”.");
}

/** Sem VITE_SERVIDOR, a sugestão é o próprio endereço da página: só vale se ali houver um servidor Matrix (Docker). */
async function conferirServidorPadrao(form: HTMLFormElement, sugerido: string): Promise<void> {
    if (await ehServidorMatrix(sugerido)) return;
    const campo = form.querySelector<HTMLInputElement>('input[name="servidor"]');
    if (!campo || !form.isConnected || campo.value !== sugerido) return;
    campo.value = "";
    form.querySelector("details")!.open = true;
    const dica = form.querySelector<HTMLElement>(".dica")!;
    dica.hidden = false;
    campo.addEventListener("input", () => (dica.hidden = true), { once: true });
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
