import type { MatrixClient, Room } from "matrix-js-sdk";

export type IdServico = "whatsapp" | "telegram" | "instagram" | "messenger" | "signal" | "matrix";

export interface Servico {
    id: IdServico;
    nome: string;
    cor: string;
    sigla: string;
    /**
     * ID completo do bot da ponte (@whatsappbot:dominio), só quando a configuração do servidor o informa.
     * Sem ele não se adivinha nome: num servidor sem a ponte, "@whatsappbot" pode ser a conta de um estranho.
     */
    bot?: string;
    /** Prefixos dos usuários-fantasma que a ponte cria para os contatos (username_template). */
    prefixos: string[];
    /** Valores de protocol.id no estado m.bridge que a ponte publica nas salas. */
    protocolos: string[];
    comoEntrar?: string;
    /** Comando que inicia o login na conversa com o bot. */
    comandoLogin?: string;
}

export const SERVICOS: Servico[] = [
    {
        id: "whatsapp",
        nome: "WhatsApp",
        cor: "#25d366",
        sigla: "WA",
        prefixos: ["whatsapp_"],
        protocolos: ["whatsapp"],
        comandoLogin: "login qr",
        comoEntrar: "No celular: WhatsApp > Configurações > Aparelhos conectados > Conectar aparelho, e leia o QR code.",
    },
    {
        id: "telegram",
        nome: "Telegram",
        cor: "#2aabee",
        sigla: "TG",
        prefixos: ["telegram_"],
        protocolos: ["telegram"],
        comandoLogin: "login qr",
        comoEntrar: "No celular: Telegram > Configurações > Dispositivos > Conectar dispositivo, e leia o QR code.",
    },
    {
        id: "instagram",
        nome: "Instagram",
        cor: "#e1306c",
        sigla: "IG",
        prefixos: ["instagram_"],
        protocolos: ["instagram"],
        comandoLogin: "login",
        comoEntrar: "O bot vai pedir os cookies da sua sessão do instagram.com. Siga as instruções que ele mandar.",
    },
    {
        id: "messenger",
        nome: "Messenger",
        cor: "#0084ff",
        sigla: "FB",
        prefixos: ["meta_", "facebook_", "messenger_"],
        protocolos: ["facebook", "messenger", "meta", "facebook-messenger"],
        comandoLogin: "login",
        comoEntrar: "O bot vai pedir os cookies da sua sessão do facebook.com/messenger.com. Siga as instruções dele.",
    },
    {
        id: "signal",
        nome: "Signal",
        cor: "#3a76f0",
        sigla: "SG",
        prefixos: ["signal_"],
        protocolos: ["signal"],
        comandoLogin: "login",
        comoEntrar: "No celular: Signal > Configurações > Aparelhos vinculados > +, e leia o QR code.",
    },
];

export const MATRIX: Servico = { id: "matrix", nome: "Matrix", cor: "#8b949e", sigla: "MX", prefixos: [], protocolos: [] };

export function servicoPorId(id: IdServico): Servico {
    return SERVICOS.find((s) => s.id === id) ?? MATRIX;
}

/**
 * Aplica os bots que o servidor publicou em /config.json (gerado pelo configurar.mjs) ou que vieram de VITE_BOTS.
 * Aceita o ID completo (@bot:dominio) ou só o nome, quando a configuração traz o domínio.
 */
export function aplicarConfigServidor(config: { dominio?: unknown; bots?: unknown }): void {
    if (!config.bots || typeof config.bots !== "object") return;
    const bots = config.bots as Record<string, unknown>;
    const dominio = typeof config.dominio === "string" ? config.dominio.trim() : "";
    for (const servico of SERVICOS) {
        const valor = typeof bots[servico.id] === "string" ? (bots[servico.id] as string).trim() : "";
        if (/^@[^:\s]+:[^\s]+$/.test(valor)) servico.bot = valor;
        else if (dominio && /^[^@:\s]+$/.test(valor)) servico.bot = `@${valor}:${dominio}`;
    }
}

function localpart(userId: string): string {
    return userId.slice(1, userId.indexOf(":") > 0 ? userId.indexOf(":") : undefined);
}

function dominioDe(userId: string): string {
    return userId.slice(userId.indexOf(":") + 1);
}

/** O bot da ponte, se ele for do mesmo servidor da conta: as pontes só criam usuários no próprio servidor. */
export function botDoServico(servico: Servico, meuDominio: string): string | undefined {
    return servico.bot && dominioDe(servico.bot) === meuDominio ? servico.bot : undefined;
}

export function servicoDoUsuario(userId: string, meuDominio: string): Servico | undefined {
    if (dominioDe(userId) !== meuDominio) return undefined;
    const local = localpart(userId);
    return SERVICOS.find(
        (s) => botDoServico(s, meuDominio) && (s.bot === userId || s.prefixos.some((p) => local.startsWith(p))),
    );
}

export interface InfoSala {
    servico: Servico;
    /** Sala de conversa com o bot da ponte: é onde se faz login e se dão comandos. */
    controle: boolean;
}

const cache = new WeakMap<Room, { chave: string; info: InfoSala }>();

export function infoSala(client: MatrixClient, room: Room): InfoSala {
    const membros = room.getMembers().filter((m) => m.membership === "join" || m.membership === "invite");
    const chave = `${membros.length}|${room.currentState.getStateEvents("m.bridge").length}`;
    const guardado = cache.get(room);
    if (guardado && guardado.chave === chave) return guardado.info;

    const info = calcular(client, room, membros.map((m) => m.userId));
    cache.set(room, { chave, info });
    return info;
}

function calcular(client: MatrixClient, room: Room, membros: string[]): InfoSala {
    // 1º: o estado m.bridge (ou o antigo uk.half-shot.bridge) que as pontes mautrix publicam nos portais.
    for (const tipo of ["m.bridge", "uk.half-shot.bridge"]) {
        for (const ev of room.currentState.getStateEvents(tipo)) {
            const protocolo = String(ev.getContent()?.protocol?.id ?? "").toLowerCase();
            const servico = SERVICOS.find((s) => s.protocolos.includes(protocolo));
            if (servico) return { servico, controle: false };
        }
    }

    const eu = client.getUserId() ?? "";
    const meuDominio = dominioDe(eu);
    const outros = membros.filter((m) => m !== eu);

    // 2º: conversa só com o bot da ponte.
    if (outros.length === 1) {
        const servico = SERVICOS.find((s) => botDoServico(s, meuDominio) === outros[0]);
        if (servico) return { servico, controle: true };
    }

    // 3º: algum contato-fantasma da ponte na sala.
    for (const membro of outros) {
        const servico = servicoDoUsuario(membro, meuDominio);
        if (servico) return { servico, controle: false };
    }
    return { servico: MATRIX, controle: false };
}
