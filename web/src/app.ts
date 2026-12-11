import {
    ClientEvent,
    Direction,
    NotificationCountType,
    Preset,
    RoomEvent,
    type MatrixClient,
    type MatrixEvent,
    type Room,
} from "matrix-js-sdk";
import { limparCacheMidia, urlMidia } from "./midia";
import { botDoServico, infoSala, MATRIX, SERVICOS, servicoPorId, type IdServico, type Servico } from "./servicos";

type Filtro = "todos" | IdServico;

interface Estado {
    filtro: Filtro;
    salaAtual: string | null;
    busca: string;
    tela: "caixa" | "conectar";
    pronto: boolean;
}

const TIPOS_MENSAGEM = new Set(["m.room.message", "m.sticker"]);

export function iniciarApp(raiz: HTMLElement, client: MatrixClient, aoSair: () => void): void {
    const estado: Estado = { filtro: "todos", salaAtual: null, busca: "", tela: "caixa", pronto: false };
    const meuId = client.getUserId()!;
    const meuDominio = meuId.slice(meuId.indexOf(":") + 1);

    raiz.innerHTML = `
      <div class="app">
        <nav class="trilho" aria-label="Serviços"></nav>
        <aside class="lista">
          <header class="lista-topo">
            <h1 id="titulo-lista">Todas as conversas</h1>
            <input id="busca" type="search" placeholder="Buscar conversa" autocomplete="off" />
          </header>
          <div id="aviso-sync" class="aviso">Sincronizando com o servidor…</div>
          <ul id="salas" class="salas"></ul>
        </aside>
        <main class="painel" id="painel"></main>
      </div>`;

    const app = raiz.querySelector<HTMLElement>(".app")!;
    const trilho = raiz.querySelector<HTMLElement>(".trilho")!;
    const listaSalas = raiz.querySelector<HTMLUListElement>("#salas")!;
    const painel = raiz.querySelector<HTMLElement>("#painel")!;
    const busca = raiz.querySelector<HTMLInputElement>("#busca")!;
    const avisoSync = raiz.querySelector<HTMLElement>("#aviso-sync")!;
    const tituloLista = raiz.querySelector<HTMLElement>("#titulo-lista")!;

    // ---------- utilidades ----------

    function salasVisiveis(): Room[] {
        return client
            .getVisibleRooms()
            .filter((r) => r.getMyMembership() === "join" || r.getMyMembership() === "invite");
    }

    function naoLidas(room: Room): number {
        return room.getUnreadNotificationCount(NotificationCountType.Total);
    }

    function ultimaMensagem(room: Room): MatrixEvent | undefined {
        const eventos = room.getLiveTimeline().getEvents();
        for (let i = eventos.length - 1; i >= 0; i--) {
            if (visivel(eventos[i])) return eventos[i];
        }
        return undefined;
    }

    function visivel(ev: MatrixEvent): boolean {
        if (!TIPOS_MENSAGEM.has(ev.getType())) return false;
        // Edições aparecem aplicadas na mensagem original.
        return !ev.isRelation("m.replace");
    }

    function nomeRemetente(room: Room, userId: string | undefined): string {
        if (!userId) return "";
        if (userId === meuId) return "Você";
        return room.getMember(userId)?.name ?? userId;
    }

    function resumo(ev: MatrixEvent | undefined): string {
        if (!ev) return "";
        if (ev.isRedacted()) return "Mensagem apagada";
        const c = ev.getContent();
        switch (c.msgtype) {
            case "m.image":
                return "📷 Foto";
            case "m.video":
                return "🎬 Vídeo";
            case "m.audio":
                return "🎤 Áudio";
            case "m.file":
                return `📎 ${c.body ?? "Arquivo"}`;
            case "m.location":
                return "📍 Localização";
        }
        if (ev.getType() === "m.sticker") return "Figurinha";
        return String(c.body ?? "");
    }

    function servicoAtivo(): Servico | null {
        return estado.filtro === "todos" ? null : servicoPorId(estado.filtro);
    }

    // ---------- trilho de serviços ----------

    function renderTrilho(): void {
        const contagem = new Map<Filtro, number>([["todos", 0]]);
        const presentes = new Set<IdServico>();
        for (const room of salasVisiveis()) {
            const info = infoSala(client, room);
            presentes.add(info.servico.id);
            const n = naoLidas(room) + (room.getMyMembership() === "invite" ? 1 : 0);
            contagem.set("todos", (contagem.get("todos") ?? 0) + n);
            contagem.set(info.servico.id, (contagem.get(info.servico.id) ?? 0) + n);
        }
        const servicos = [...SERVICOS, ...(presentes.has("matrix") ? [MATRIX] : [])];
        const botao = (id: Filtro, sigla: string, nome: string, cor: string) => {
            const n = contagem.get(id) ?? 0;
            const ativo = estado.tela === "caixa" && estado.filtro === id;
            return `<button class="servico ${ativo ? "ativo" : ""}" data-filtro="${id}" title="${esc(nome)}"
                      style="--cor:${cor}" aria-pressed="${ativo}">
                      <span class="sigla">${sigla}</span>
                      ${n ? `<span class="badge">${n > 99 ? "99+" : n}</span>` : ""}
                    </button>`;
        };
        const notificacoes =
            "Notification" in window && Notification.permission === "default"
                ? `<button class="acao" id="ativar-notificacoes" title="Ativar notificações">🔔</button>`
                : "";
        trilho.innerHTML = `
            ${botao("todos", "★", "Todas as conversas", "#5b8def")}
            <div class="separador"></div>
            ${servicos.map((s) => botao(s.id, s.sigla, s.nome, s.cor)).join("")}
            <div class="espaco"></div>
            ${notificacoes}
            <button class="acao ${estado.tela === "conectar" ? "ativo" : ""}" id="abrir-conectar" title="Conectar serviços">＋</button>
            <button class="acao" id="sair" title="Sair">⏻</button>`;
        const total = contagem.get("todos") ?? 0;
        document.title = total ? `(${total}) AppMensagens` : "AppMensagens";
    }

    trilho.addEventListener("click", (e) => {
        const alvo = (e.target as HTMLElement).closest("button");
        if (!alvo) return;
        if (alvo.dataset.filtro) {
            estado.filtro = alvo.dataset.filtro as Filtro;
            if (estado.tela === "conectar") {
                estado.tela = "caixa";
                renderPainel();
            }
            agendar();
        } else if (alvo.id === "abrir-conectar") {
            estado.tela = "conectar";
            estado.salaAtual = null;
            app.classList.add("com-painel");
            renderPainel();
            agendar();
        } else if (alvo.id === "ativar-notificacoes") {
            void Notification.requestPermission().then(agendar);
        } else if (alvo.id === "sair") {
            if (confirm("Sair desta conta neste navegador?")) aoSair();
        }
    });

    // ---------- lista de conversas ----------

    function renderLista(): void {
        const servico = servicoAtivo();
        tituloLista.textContent = servico ? servico.nome : "Todas as conversas";
        const termo = estado.busca.trim().toLowerCase();
        const salas = salasVisiveis()
            .map((room) => ({ room, info: infoSala(client, room) }))
            .filter(({ info }) => !servico || info.servico.id === servico.id)
            .filter(({ room }) => !termo || room.name.toLowerCase().includes(termo))
            .sort((a, b) => {
                // Convites primeiro; depois a atividade mais recente.
                const ca = a.room.getMyMembership() === "invite" ? 1 : 0;
                const cb = b.room.getMyMembership() === "invite" ? 1 : 0;
                return cb - ca || b.room.getLastActiveTimestamp() - a.room.getLastActiveTimestamp();
            });

        if (!salas.length) {
            listaSalas.innerHTML = estado.pronto
                ? `<li class="vazio">${
                      termo
                          ? "Nenhuma conversa com esse nome."
                          : "Nenhuma conversa ainda. Use o botão ＋ para conectar um serviço."
                  }</li>`
                : "";
            return;
        }

        listaSalas.innerHTML = salas
            .map(({ room, info }) => {
                const convite = room.getMyMembership() === "invite";
                const ultima = ultimaMensagem(room);
                const n = naoLidas(room);
                const quem = ultima && room.getJoinedMemberCount() > 2 ? `${nomeRemetente(room, ultima.getSender())}: ` : "";
                const preview = convite
                    ? "Convite para conversar"
                    : ultima
                      ? (ultima.getSender() === meuId ? "Você: " : quem) + resumo(ultima)
                      : info.controle
                        ? "Conversa com o bot da ponte"
                        : "";
                const ts = ultima?.getTs() ?? room.getLastActiveTimestamp();
                return `
                  <li>
                    <button class="sala ${room.roomId === estado.salaAtual ? "atual" : ""} ${n ? "nao-lida" : ""}"
                            data-sala="${esc(room.roomId)}">
                      ${avatar(room, info.servico)}
                      <span class="sala-texto">
                        <span class="sala-linha">
                          <span class="sala-nome">${esc(room.name)}${info.controle ? ' <span class="etiqueta">bot</span>' : ""}</span>
                          <span class="sala-hora">${ts > 0 ? hora(ts) : ""}</span>
                        </span>
                        <span class="sala-linha">
                          <span class="sala-previa">${esc(preview)}</span>
                          ${convite ? '<span class="badge novo">novo</span>' : n ? `<span class="badge">${n}</span>` : ""}
                        </span>
                      </span>
                    </button>
                  </li>`;
            })
            .join("");
        preencherAvatares(listaSalas);
    }

    function avatar(room: Room, servico: Servico): string {
        const mxc = room.getMxcAvatarUrl() ?? room.getAvatarFallbackMember()?.getMxcAvatarUrl() ?? "";
        const iniciais = esc(
            room.name
                .replace(/[^\p{L}\p{N} ]/gu, "")
                .split(" ")
                .filter(Boolean)
                .slice(0, 2)
                .map((p) => p[0])
                .join("")
                .toUpperCase() || "?",
        );
        return `<span class="avatar" style="--cor:${servico.cor}">
                  <span class="iniciais">${iniciais}</span>
                  ${mxc ? `<img alt="" data-mxc="${esc(mxc)}" hidden />` : ""}
                  <span class="marca" title="${esc(servico.nome)}">${servico.sigla}</span>
                </span>`;
    }

    function preencherAvatares(dentro: HTMLElement): void {
        for (const img of dentro.querySelectorAll<HTMLImageElement>("img[data-mxc]")) {
            void urlMidia(client, img.dataset.mxc, 96).then((url) => {
                if (url) {
                    img.src = url;
                    img.hidden = false;
                }
            });
        }
    }

    listaSalas.addEventListener("click", (e) => {
        const alvo = (e.target as HTMLElement).closest<HTMLElement>("[data-sala]");
        if (alvo) abrirSala(alvo.dataset.sala!);
    });

    busca.addEventListener("input", () => {
        estado.busca = busca.value;
        agendar();
    });

    // ---------- conversa ----------

    function abrirSala(roomId: string): void {
        estado.salaAtual = roomId;
        estado.tela = "caixa";
        app.classList.add("com-painel");
        renderPainel();
        agendar();
    }

    function renderPainel(): void {
        if (estado.tela === "conectar") {
            renderConectar();
            return;
        }
        const room = estado.salaAtual ? client.getRoom(estado.salaAtual) : null;
        if (!room) {
            app.classList.remove("com-painel");
            painel.innerHTML = `<div class="boas-vindas">
                <img src="/icone.svg" alt="" width="72" height="72" />
                <h2>Suas mensagens num lugar só</h2>
                <p>Escolha uma conversa à esquerda, ou use <b>＋</b> para conectar WhatsApp, Telegram, Instagram, Messenger e Signal.</p>
              </div>`;
            return;
        }
        const info = infoSala(client, room);
        const convite = room.getMyMembership() === "invite";
        painel.innerHTML = `
          <header class="conversa-topo" style="--cor:${info.servico.cor}">
            <button class="voltar" id="voltar" title="Voltar">←</button>
            ${avatar(room, info.servico)}
            <div class="conversa-titulo">
              <h2>${esc(room.name)}</h2>
              <span>${esc(info.servico.nome)}${info.controle ? " · bot da ponte" : ""}${
                  room.getJoinedMemberCount() > 2 ? ` · ${room.getJoinedMemberCount()} participantes` : ""
              }</span>
            </div>
          </header>
          <div class="mensagens" id="mensagens"></div>
          ${
              convite
                  ? `<div class="convite">Você foi convidado para esta conversa.
                       <button id="aceitar">Aceitar</button><button id="recusar" class="secundario">Recusar</button></div>`
                  : `<form class="envio" id="envio">
                       <label class="anexo" title="Enviar arquivo">📎<input type="file" id="arquivo" hidden /></label>
                       <textarea id="texto" rows="1" placeholder="Mensagem para ${esc(info.servico.nome)}" enterkeyhint="send"></textarea>
                       <button type="submit" title="Enviar">➤</button>
                     </form>`
          }`;
        preencherAvatares(painel.querySelector(".conversa-topo")!);
        painel.querySelector("#voltar")!.addEventListener("click", () => {
            estado.salaAtual = null;
            app.classList.remove("com-painel");
            renderPainel();
            agendar();
        });
        if (convite) {
            painel.querySelector("#aceitar")!.addEventListener("click", () => void client.joinRoom(room.roomId).then(renderPainel));
            painel.querySelector("#recusar")!.addEventListener("click", () => {
                void client.leave(room.roomId);
                estado.salaAtual = null;
                renderPainel();
            });
        } else {
            ligarEnvio(room);
        }
        renderMensagens(true);
    }

    function ligarEnvio(room: Room): void {
        const form = painel.querySelector<HTMLFormElement>("#envio")!;
        const texto = painel.querySelector<HTMLTextAreaElement>("#texto")!;
        const arquivo = painel.querySelector<HTMLInputElement>("#arquivo")!;
        const ajustarAltura = () => {
            texto.style.height = "auto";
            texto.style.height = `${Math.min(texto.scrollHeight + 2, 160)}px`;
            texto.style.overflowY = texto.scrollHeight > 160 ? "auto" : "hidden";
        };
        texto.addEventListener("input", ajustarAltura);
        ajustarAltura();
        texto.addEventListener("keydown", (e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
                e.preventDefault();
                form.requestSubmit();
            }
        });
        form.addEventListener("submit", (e) => {
            e.preventDefault();
            const corpo = texto.value.trim();
            if (!corpo) return;
            texto.value = "";
            ajustarAltura();
            client.sendTextMessage(room.roomId, corpo).catch((erro) => alert(`Não foi possível enviar: ${erro?.message ?? erro}`));
        });
        arquivo.addEventListener("change", () => {
            const f = arquivo.files?.[0];
            arquivo.value = "";
            if (f) void enviarArquivo(room, f);
        });
        if (window.matchMedia("(pointer: fine)").matches) texto.focus();
    }

    async function enviarArquivo(room: Room, f: File): Promise<void> {
        try {
            const { content_uri } = await client.uploadContent(f, { name: f.name, type: f.type });
            const tipo = f.type.startsWith("image/")
                ? "m.image"
                : f.type.startsWith("video/")
                  ? "m.video"
                  : f.type.startsWith("audio/")
                    ? "m.audio"
                    : "m.file";
            await client.sendMessage(room.roomId, {
                msgtype: tipo,
                body: f.name,
                url: content_uri,
                info: { mimetype: f.type, size: f.size },
            } as never);
        } catch (erro) {
            alert(`Não foi possível enviar o arquivo: ${(erro as Error)?.message ?? erro}`);
        }
    }

    let carregandoAntigas = false;

    function renderMensagens(rolarAoFim: boolean): void {
        const caixa = painel.querySelector<HTMLElement>("#mensagens");
        const room = estado.salaAtual ? client.getRoom(estado.salaAtual) : null;
        if (!caixa || !room) return;

        const pertoDoFim = caixa.scrollHeight - caixa.scrollTop - caixa.clientHeight < 120;
        const alturaAntes = caixa.scrollHeight;
        const topoAntes = caixa.scrollTop;
        const grupo = room.getJoinedMemberCount() > 2;
        const eventos = room.getLiveTimeline().getEvents().filter(visivel);

        let html = "";
        let diaAnterior = "";
        let remetenteAnterior = "";
        for (const ev of eventos) {
            const dia = new Date(ev.getTs()).toDateString();
            if (dia !== diaAnterior) {
                html += `<div class="dia"><span>${dataDia(ev.getTs())}</span></div>`;
                diaAnterior = dia;
                remetenteAnterior = "";
            }
            const meu = ev.getSender() === meuId;
            const mostrarNome = grupo && !meu && ev.getSender() !== remetenteAnterior;
            remetenteAnterior = ev.getSender() ?? "";
            const status = ev.status ? ` <span class="status" title="${ev.status}">${ev.status === "not_sent" ? "⚠" : "🕓"}</span>` : "";
            const editada = ev.replacingEvent() ? ' <span class="editada">editada</span>' : "";
            html += `
              <div class="msg ${meu ? "minha" : ""} ${ev.getContent().msgtype === "m.notice" ? "aviso-bot" : ""}">
                ${mostrarNome ? `<div class="autor">${esc(nomeRemetente(room, ev.getSender()))}</div>` : ""}
                <div class="balao">${corpoMensagem(ev)}<span class="hora">${hora(ev.getTs())}${editada}${status}</span></div>
              </div>`;
        }
        caixa.innerHTML =
            (room.getLiveTimeline().getPaginationToken(Direction.Backward) !== null
                ? `<div class="mais"><button id="antigas">Carregar mensagens anteriores</button></div>`
                : "") + (html || `<div class="vazio">Nenhuma mensagem por aqui ainda.</div>`);

        for (const img of caixa.querySelectorAll<HTMLImageElement>("img[data-mxc]")) {
            void urlMidia(client, img.dataset.mxc).then((url) => {
                if (url) img.src = url;
                img.classList.toggle("falhou", !url);
            });
        }
        for (const link of caixa.querySelectorAll<HTMLAnchorElement>("a[data-mxc]")) {
            link.addEventListener("click", (e) => {
                e.preventDefault();
                void urlMidia(client, link.dataset.mxc).then((url) => {
                    if (!url) return alert("Não consegui baixar o arquivo.");
                    const a = document.createElement("a");
                    a.href = url;
                    a.download = link.dataset.nome ?? "arquivo";
                    a.click();
                });
            });
        }
        caixa.querySelector("#antigas")?.addEventListener("click", () => void carregarAntigas(room));

        if (rolarAoFim || pertoDoFim) caixa.scrollTop = caixa.scrollHeight;
        else caixa.scrollTop = topoAntes + (caixa.scrollHeight - alturaAntes) * (carregandoAntigas ? 1 : 0);

        marcarLida(room);
    }

    async function carregarAntigas(room: Room): Promise<void> {
        if (carregandoAntigas) return;
        carregandoAntigas = true;
        try {
            await client.scrollback(room, 30);
        } finally {
            renderMensagens(false);
            carregandoAntigas = false;
        }
    }

    function corpoMensagem(ev: MatrixEvent): string {
        if (ev.isRedacted()) return `<span class="apagada">Mensagem apagada</span>`;
        const c = ev.getContent();
        const legenda = (texto: unknown) => (texto && c.filename && texto !== c.filename ? `<div>${textoRico(String(texto))}</div>` : "");
        if (ev.getType() === "m.sticker" || c.msgtype === "m.image") {
            return `<img class="foto" alt="${esc(String(c.body ?? "imagem"))}" data-mxc="${esc(String(c.url ?? ""))}" loading="lazy" />${legenda(c.body)}`;
        }
        if (c.msgtype === "m.video" || c.msgtype === "m.audio" || c.msgtype === "m.file") {
            const icone = c.msgtype === "m.video" ? "🎬" : c.msgtype === "m.audio" ? "🎤" : "📎";
            const nome = String(c.filename ?? c.body ?? "arquivo");
            return `<a class="arquivo" href="#" data-mxc="${esc(String(c.url ?? ""))}" data-nome="${esc(nome)}">${icone} ${esc(nome)}</a>${legenda(c.body)}`;
        }
        if (c.msgtype === "m.location") {
            const geo = String(c.geo_uri ?? "").replace(/^geo:/, "").split(";")[0];
            const href = geo ? `https://www.openstreetmap.org/?mlat=${geo.split(",")[0]}&mlon=${geo.split(",")[1]}` : "";
            return href
                ? `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">📍 ${esc(String(c.body ?? "Localização"))}</a>`
                : `📍 ${esc(String(c.body ?? "Localização"))}`;
        }
        const corpo = String(c.body ?? "");
        return `<div class="texto ${c.msgtype === "m.emote" ? "emote" : ""}">${textoRico(corpo)}</div>`;
    }

    function marcarLida(room: Room): void {
        if (document.hidden || room.roomId !== estado.salaAtual) return;
        const eventos = room.getLiveTimeline().getEvents();
        const ultimo = eventos[eventos.length - 1];
        if (!ultimo || ultimo.status || ultimo.getSender() === meuId) return;
        const id = ultimo.getId();
        // O recibo só volta no próximo sync: sem este controle, cada nova renderização mandaria outro.
        if (!id || room.getEventReadUpTo(meuId) === id || recibosEnviados.get(room.roomId) === id) return;
        recibosEnviados.set(room.roomId, id);
        client.sendReadReceipt(ultimo).catch(() => recibosEnviados.delete(room.roomId));
    }
    const recibosEnviados = new Map<string, string>();

    // ---------- conectar serviços ----------

    function salaDeControle(servico: Servico): Room | undefined {
        return salasVisiveis().find((r) => {
            const info = infoSala(client, r);
            return info.controle && info.servico.id === servico.id;
        });
    }

    function renderConectar(): void {
        painel.innerHTML = `
          <header class="conversa-topo">
            <button class="voltar" id="voltar" title="Voltar">←</button>
            <div class="conversa-titulo"><h2>Conectar serviços</h2><span>Cada serviço é ligado por uma ponte no seu servidor.</span></div>
          </header>
          <div class="conectar">
            <p class="explica">Ao conectar, o app abre uma conversa com o bot da ponte e manda o comando de login.
               O bot responde com o QR code ou com as instruções. Depois de uns minutos, suas conversas aparecem aqui.</p>
            ${SERVICOS.some((s) => botDoServico(s, meuDominio)) ? "" : `
              <p class="explica sem-pontes">O servidor <b>${esc(meuDominio)}</b> não tem pontes configuradas para este app.
                 As pontes rodam no seu próprio servidor (veja o README). Em servidores públicos, como o matrix.org,
                 não converse com contas que se dizem “bot do WhatsApp”: elas não são pontes e podem ser golpe.</p>`}
            ${SERVICOS.map((s) => {
                const bot = botDoServico(s, meuDominio);
                if (!bot) {
                    return `
                  <section class="cartao indisponivel" style="--cor:${s.cor}">
                    <div class="cartao-topo">
                      <span class="avatar"><span class="iniciais">${s.sigla}</span></span>
                      <div><h3>${s.nome}</h3><small>Ponte não configurada neste servidor</small></div>
                    </div>
                  </section>`;
                }
                const controle = salaDeControle(s);
                return `
                  <section class="cartao" style="--cor:${s.cor}">
                    <div class="cartao-topo">
                      <span class="avatar"><span class="iniciais">${s.sigla}</span></span>
                      <div><h3>${s.nome}</h3><small>Bot: ${esc(bot)}</small></div>
                    </div>
                    <p>${esc(s.comoEntrar ?? "")}</p>
                    <div class="cartao-acoes">
                      <button data-conectar="${s.id}">Conectar</button>
                      ${controle ? `<button class="secundario" data-contas="${s.id}">Ver contas conectadas</button>
                                    <button class="secundario" data-abrir="${esc(controle.roomId)}">Abrir conversa com o bot</button>` : ""}
                    </div>
                  </section>`;
            }).join("")}
          </div>`;
        painel.querySelector("#voltar")!.addEventListener("click", () => {
            estado.tela = "caixa";
            app.classList.remove("com-painel");
            renderPainel();
            agendar();
        });
        painel.querySelector(".conectar")!.addEventListener("click", (e) => {
            const alvo = (e.target as HTMLElement).closest<HTMLButtonElement>("button");
            if (!alvo) return;
            if (alvo.dataset.abrir) abrirSala(alvo.dataset.abrir);
            const id = (alvo.dataset.conectar ?? alvo.dataset.contas) as IdServico | undefined;
            if (!id) return;
            const servico = servicoPorId(id);
            const comando = alvo.dataset.conectar ? (servico.comandoLogin ?? "login") : "list-logins";
            alvo.disabled = true;
            alvo.textContent = "Falando com o bot…";
            comandarBot(servico, comando)
                .then((roomId) => abrirSala(roomId))
                .catch((erro) => {
                    alert(`Não foi possível falar com o bot do ${servico.nome}: ${erro?.message ?? erro}`);
                    renderConectar();
                });
        });
    }

    async function comandarBot(servico: Servico, comando: string): Promise<string> {
        const botId = botDoServico(servico, meuDominio);
        if (!botId) throw new Error("a ponte não está configurada neste servidor");
        let room = salaDeControle(servico);
        if (!room) {
            const { room_id } = await client.createRoom({
                is_direct: true,
                preset: Preset.TrustedPrivateChat,
                invite: [botId],
                name: `${servico.nome} (bot)`,
            });
            room = await esperar(() => client.getRoom(room_id) ?? undefined, 10_000, "a sala não apareceu");
        }
        // O bot entra sozinho quando é convidado; o comando só chega depois que ele entrou.
        const sala = room;
        await esperar(
            () => (sala.getMember(botId)?.membership === "join" ? true : undefined),
            20_000,
            "o bot não entrou na conversa. A ponte está rodando? (docker compose ps)",
        );
        await client.sendTextMessage(sala.roomId, comando);
        return sala.roomId;
    }

    function esperar<T>(teste: () => T | undefined, limiteMs: number, erro: string): Promise<T> {
        return new Promise((resolve, reject) => {
            const inicio = Date.now();
            const tentar = () => {
                const valor = teste();
                if (valor !== undefined) return resolve(valor);
                if (Date.now() - inicio > limiteMs) return reject(new Error(erro));
                setTimeout(tentar, 400);
            };
            tentar();
        });
    }

    // ---------- eventos do Matrix ----------

    let agendado = false;
    function agendar(): void {
        if (agendado) return;
        agendado = true;
        requestAnimationFrame(() => {
            agendado = false;
            renderTrilho();
            renderLista();
        });
    }

    client.on(ClientEvent.Sync, (estadoSync) => {
        if (estadoSync === "PREPARED") {
            estado.pronto = true;
            avisoSync.hidden = true;
            renderPainel();
        } else if (estadoSync === "ERROR" || estadoSync === "RECONNECTING") {
            avisoSync.hidden = false;
            avisoSync.textContent = "Sem conexão com o servidor. Tentando de novo…";
        } else if (estadoSync === "SYNCING") {
            avisoSync.hidden = true;
        }
        agendar();
    });

    client.on(RoomEvent.Timeline, (ev, room, paraOInicio) => {
        if (!room) return;
        agendar();
        if (room.roomId === estado.salaAtual && estado.tela === "caixa" && !paraOInicio) renderMensagens(false);
        if (estado.pronto && !paraOInicio) notificar(ev, room);
    });
    client.on(RoomEvent.LocalEchoUpdated, (_ev, room) => {
        if (room.roomId === estado.salaAtual) renderMensagens(false);
    });
    client.on(RoomEvent.Receipt, agendar);
    client.on(RoomEvent.Name, agendar);

    // As pontes convidam você para cada conversa nova. Convite do seu próprio servidor é aceito sozinho.
    client.on(RoomEvent.MyMembership, (room, membro) => {
        agendar();
        if (membro !== "invite") return;
        const quem = room.getDMInviter() ?? room.getMember(meuId)?.events.member?.getSender();
        if (quem && quem.endsWith(`:${meuDominio}`)) client.joinRoom(room.roomId).catch(() => undefined);
    });

    document.addEventListener("visibilitychange", () => {
        const room = estado.salaAtual ? client.getRoom(estado.salaAtual) : null;
        if (room) marcarLida(room);
    });

    function notificar(ev: MatrixEvent, room: Room): void {
        if (!visivel(ev) || ev.getSender() === meuId) return;
        if (!document.hidden && room.roomId === estado.salaAtual) return;
        if (!("Notification" in window) || Notification.permission !== "granted") return;
        const info = infoSala(client, room);
        const quem = room.getJoinedMemberCount() > 2 ? `${nomeRemetente(room, ev.getSender())}: ` : "";
        const n = new Notification(`${room.name} · ${info.servico.nome}`, {
            body: quem + resumo(ev),
            tag: room.roomId,
            icon: "/icone.svg",
        });
        n.onclick = () => {
            window.focus();
            abrirSala(room.roomId);
            n.close();
        };
    }

    renderPainel();
    agendar();
}

export function encerrarApp(): void {
    limparCacheMidia();
}

// ---------- formatação ----------

function esc(texto: string): string {
    return texto.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/** Texto escapado, com links clicáveis (só http/https) e quebras de linha. */
function textoRico(texto: string): string {
    return esc(texto)
        .replace(/\bhttps?:\/\/[^\s<]+[^\s<.,;:!?)\]'"]/g, (url) => `<a href="${url}" target="_blank" rel="noopener noreferrer">${url}</a>`)
        .replace(/\n/g, "<br />");
}

function hora(ts: number): string {
    const d = new Date(ts);
    const hoje = new Date();
    if (d.toDateString() === hoje.toDateString()) return d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
    const ontem = new Date(hoje);
    ontem.setDate(hoje.getDate() - 1);
    if (d.toDateString() === ontem.toDateString()) return "ontem";
    return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
}

function dataDia(ts: number): string {
    const d = new Date(ts);
    const hoje = new Date();
    if (d.toDateString() === hoje.toDateString()) return "Hoje";
    const ontem = new Date(hoje);
    ontem.setDate(hoje.getDate() - 1);
    if (d.toDateString() === ontem.toDateString()) return "Ontem";
    return d.toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long" });
}
