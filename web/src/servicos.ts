import type { MatrixClient, Room } from "matrix-js-sdk";

export type IdServico = "whatsapp" | "telegram" | "instagram" | "messenger" | "signal" | "matrix";

export interface Servico {
    id: IdServico;
    nome: string;
    cor: string;
    sigla: string;
    /** Usuário do bot da ponte (o padrão do config.yaml; o /config.json do servidor pode trocar). */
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
        bot: "whatsappbot",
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
        bot: "telegrambot",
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
        bot: "instagrambot",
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
        bot: "metabot",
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
        bot: "signalbot",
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

/** Aplica os nomes de bot que o servidor publicou em /config.json (gerado pelo configurar.mjs). */
export function aplicarConfigServidor(config: { bots?: Partial<Record<IdServico, string>> }): void {
    for (const servico of SERVICOS) {
        const bot = config.bots?.[servico.id];
        if (bot) servico.bot = bot;
    }
}

function localpart(userId: string): string {
    return userId.slice(1, userId.indexOf(":") > 0 ? userId.indexOf(":") : undefined);
}

export function servicoDoUsuario(userId: string): Servico | undefined {
    const local = localpart(userId);
    return SERVICOS.find((s) => s.bot === local || s.prefixos.some((p) => local.startsWith(p)));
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

    const eu = client.getUserId();
    const outros = membros.filter((m) => m !== eu);

    // 2º: conversa só com o bot da ponte.
    if (outros.length === 1) {
        const local = localpart(outros[0]);
        const servico = SERVICOS.find((s) => s.bot === local);
        if (servico) return { servico, controle: true };
    }

    // 3º: algum contato-fantasma da ponte na sala.
    for (const membro of outros) {
        const servico = servicoDoUsuario(membro);
        if (servico) return { servico, controle: false };
    }
    return { servico: MATRIX, controle: false };
}
