const { app, BaseWindow, WebContentsView, Menu, Tray, dialog, ipcMain, nativeImage, session, shell } = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const { TIPOS, naoLidasDoTitulo } = require("./servicos");

const LARGURA_BARRA = 72;
const ICONE = path.join(__dirname, "icone.png");

if (!app.requestSingleInstanceLock()) app.quit();

/** @type {BaseWindow} */
let janela;
/** @type {WebContentsView} */
let barra;
let bandeja;
let saindo = false;
let totalAnterior = 0;
/** id da conta -> { conta, view, naoLidas } */
const abas = new Map();
let config;

// ---------- contas (abas) guardadas entre aberturas ----------

const arquivoConfig = () => path.join(app.getPath("userData"), "contas.json");

function lerConfig() {
    try {
        const lido = JSON.parse(fs.readFileSync(arquivoConfig(), "utf8"));
        const contas = Array.isArray(lido.contas)
            ? lido.contas.filter((c) => c && TIPOS[c.tipo] && /^[a-z]+-\d+$/.test(c.id) && typeof c.nome === "string")
            : [];
        return { contas, ativa: typeof lido.ativa === "string" ? lido.ativa : null };
    } catch {
        return { contas: Object.entries(TIPOS).map(([tipo, t]) => ({ id: `${tipo}-1`, tipo, nome: t.nome })), ativa: null };
    }
}

function salvarConfig() {
    fs.writeFileSync(arquivoConfig(), JSON.stringify(config, null, 2));
}

// ---------- abas dos serviços ----------

// Sem os nomes "Electron" e do app no navegador: o WhatsApp Web recusa navegadores que não reconhece.
const agenteDeUsuario = (ses) => ses.getUserAgent().replace(/\s(Electron|AppMensagens|appmensagens-desktop)\/\S+/gi, "");

function prepararSessao(conta) {
    const ses = session.fromPartition(`persist:${conta.id}`);
    ses.setUserAgent(agenteDeUsuario(ses));
    // Notificações e microfone (mensagem de voz). Câmera, localização e o resto ficam negados.
    const permitir = (permissao, tiposDeMidia) =>
        permissao === "notifications" ||
        permissao === "clipboard-sanitized-write" ||
        permissao === "fullscreen" ||
        (permissao === "media" && tiposDeMidia.length > 0 && tiposDeMidia.every((t) => t === "audio"));
    ses.setPermissionRequestHandler((_wc, permissao, responder, detalhes) =>
        responder(permitir(permissao, detalhes?.mediaTypes ?? [])),
    );
    ses.setPermissionCheckHandler((_wc, permissao, _origem, detalhes) =>
        permitir(permissao, detalhes?.mediaType ? [detalhes.mediaType] : []),
    );
    return ses;
}

function abrirNoNavegador(url) {
    try {
        const { protocol } = new URL(url);
        if (protocol === "https:" || protocol === "http:") void shell.openExternal(url);
    } catch {
        // URL inválida: ignora.
    }
}

function criarAba(conta) {
    prepararSessao(conta);
    const view = new WebContentsView({
        webPreferences: {
            partition: `persist:${conta.id}`,
            preload: path.join(__dirname, "barra", "preload-servico.js"),
            contextIsolation: true,
            sandbox: true,
            nodeIntegration: false,
            spellcheck: true,
        },
    });
    const wc = view.webContents;
    // Link externo abre no navegador do Windows, não dentro do programa.
    wc.setWindowOpenHandler(({ url }) => {
        abrirNoNavegador(url);
        return { action: "deny" };
    });
    wc.on("page-title-updated", (_evento, titulo) => {
        const aba = abas.get(conta.id);
        if (!aba) return;
        aba.naoLidas = naoLidasDoTitulo(titulo);
        enviarEstado();
    });
    wc.on("render-process-gone", (_evento, detalhes) => {
        if (detalhes.reason !== "clean-exit") wc.reload();
    });
    view.setVisible(false);
    janela.contentView.addChildView(view);
    void wc.loadURL(TIPOS[conta.tipo].url);
    abas.set(conta.id, { conta, view, naoLidas: 0 });
}

function mostrar(id) {
    if (!abas.has(id)) id = config.contas[0]?.id ?? null;
    config.ativa = id;
    for (const [idAba, aba] of abas) aba.view.setVisible(idAba === id);
    posicionar();
    if (id) abas.get(id).view.webContents.focus();
    salvarConfig();
    enviarEstado();
}

function posicionar() {
    const { width, height } = janela.getContentBounds();
    barra.setBounds({ x: 0, y: 0, width: LARGURA_BARRA, height });
    for (const { view } of abas.values()) view.setBounds({ x: LARGURA_BARRA, y: 0, width: Math.max(0, width - LARGURA_BARRA), height });
}

function enviarEstado() {
    const contas = config.contas.map((c) => ({ ...c, ...TIPOS[c.tipo], url: undefined, naoLidas: abas.get(c.id)?.naoLidas ?? 0 }));
    const total = contas.reduce((soma, c) => soma + c.naoLidas, 0);
    barra.webContents.send("estado", { contas, ativa: config.ativa });
    janela.setTitle(total ? `(${total}) AppMensagens` : "AppMensagens");
    bandeja?.setToolTip(total ? `AppMensagens: ${total} não lida(s)` : "AppMensagens");
    if (total > totalAnterior && !janela.isFocused()) janela.flashFrame(true);
    totalAnterior = total;
}

function adicionarConta(tipo) {
    let n = 1;
    while (config.contas.some((c) => c.id === `${tipo}-${n}`)) n++;
    const conta = { id: `${tipo}-${n}`, tipo, nome: n === 1 ? TIPOS[tipo].nome : `${TIPOS[tipo].nome} ${n}` };
    config.contas.push(conta);
    criarAba(conta);
    mostrar(conta.id);
}

async function confirmar(mensagem, detalhe, botao) {
    const { response } = await dialog.showMessageBox(janela, {
        type: "warning",
        buttons: [botao, "Cancelar"],
        defaultId: 1,
        cancelId: 1,
        message: mensagem,
        detail: detalhe,
    });
    return response === 0;
}

async function sairDaConta(id) {
    const aba = abas.get(id);
    if (!aba) return;
    const ok = await confirmar(
        `Sair da conta em "${aba.conta.nome}"?`,
        "O login desta aba é apagado deste computador. Para voltar, será preciso entrar de novo (no WhatsApp, ler o QR code).",
        "Sair da conta",
    );
    if (!ok) return;
    await aba.view.webContents.session.clearStorageData();
    void aba.view.webContents.loadURL(TIPOS[aba.conta.tipo].url);
}

async function removerAba(id) {
    const aba = abas.get(id);
    if (!aba) return;
    const ok = await confirmar(
        `Remover a aba "${aba.conta.nome}"?`,
        "A aba some e o login dela é apagado deste computador.",
        "Remover",
    );
    if (!ok) return;
    await aba.view.webContents.session.clearStorageData();
    janela.contentView.removeChildView(aba.view);
    aba.view.webContents.close();
    abas.delete(id);
    config.contas = config.contas.filter((c) => c.id !== id);
    mostrar(config.ativa === id ? config.contas[0]?.id : config.ativa);
}

function menuDaConta(id) {
    const aba = abas.get(id);
    if (!aba) return;
    Menu.buildFromTemplate([
        { label: "Recarregar", click: () => aba.view.webContents.reload() },
        { label: "Sair da conta…", click: () => void sairDaConta(id) },
        { type: "separator" },
        { label: "Remover aba…", click: () => void removerAba(id) },
    ]).popup({ window: janela });
}

function menuAdicionar() {
    Menu.buildFromTemplate(
        Object.entries(TIPOS).map(([tipo, t]) => ({ label: `Adicionar ${t.nome}`, click: () => adicionarConta(tipo) })),
    ).popup({ window: janela });
}

// ---------- janela, barra lateral e bandeja ----------

function mostrarJanela() {
    if (janela.isMinimized()) janela.restore();
    janela.show();
    janela.focus();
}

function criarJanela() {
    janela = new BaseWindow({ width: 1280, height: 820, minWidth: 640, minHeight: 480, title: "AppMensagens", icon: ICONE });
    janela.setMenu?.(null);

    barra = new WebContentsView({
        webPreferences: { preload: path.join(__dirname, "barra", "preload.js"), contextIsolation: true, sandbox: true },
    });
    barra.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    barra.webContents.on("will-navigate", (evento) => evento.preventDefault());
    janela.contentView.addChildView(barra);
    barra.webContents.on("did-finish-load", enviarEstado);
    void barra.webContents.loadFile(path.join(__dirname, "barra", "index.html"));

    for (const conta of config.contas) criarAba(conta);
    mostrar(config.ativa);

    janela.on("resize", posicionar);
    janela.on("focus", () => janela.flashFrame(false));
    // Fechar só esconde: o programa segue na bandeja recebendo as notificações.
    janela.on("close", (evento) => {
        if (saindo) return;
        evento.preventDefault();
        janela.hide();
    });
}

function criarBandeja() {
    bandeja = new Tray(nativeImage.createFromPath(ICONE).resize({ width: 16, height: 16 }));
    bandeja.setToolTip("AppMensagens");
    bandeja.setContextMenu(
        Menu.buildFromTemplate([
            { label: "Abrir AppMensagens", click: mostrarJanela },
            { type: "separator" },
            { label: "Sair", click: () => app.quit() },
        ]),
    );
    bandeja.on("click", mostrarJanela);
}

// Só a barra lateral fala com o processo principal.
const daBarra = (evento) => evento.sender === barra?.webContents;

ipcMain.on("selecionar", (evento, id) => daBarra(evento) && typeof id === "string" && mostrar(id));
ipcMain.on("menu-da-conta", (evento, id) => daBarra(evento) && typeof id === "string" && menuDaConta(id));
ipcMain.on("adicionar", (evento) => daBarra(evento) && menuAdicionar());
ipcMain.on("notificacao-clicada", (evento) => {
    const aba = [...abas.values()].find((a) => a.view.webContents === evento.sender);
    if (!aba) return;
    mostrarJanela();
    mostrar(aba.conta.id);
});

app.on("second-instance", () => janela && mostrarJanela());
app.on("before-quit", () => (saindo = true));
app.on("window-all-closed", () => app.quit());

app.whenReady().then(() => {
    app.setAppUserModelId("com.appmensagens.desktop");
    config = lerConfig();
    criarJanela();
    criarBandeja();
});
