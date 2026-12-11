import { createClient, type MatrixClient } from "matrix-js-sdk";

const CHAVE = "appmensagens.sessao";

export interface Sessao {
    baseUrl: string;
    userId: string;
    accessToken: string;
    deviceId: string;
}

export function sessaoSalva(): Sessao | null {
    try {
        const bruto = localStorage.getItem(CHAVE);
        if (!bruto) return null;
        const s = JSON.parse(bruto) as Partial<Sessao>;
        return s.baseUrl && s.userId && s.accessToken && s.deviceId ? (s as Sessao) : null;
    } catch {
        return null;
    }
}

export function esquecerSessao(): void {
    localStorage.removeItem(CHAVE);
}

/**
 * Servidor Matrix sugerido no login.
 * No Vercel (app e servidor em endereços diferentes), vem de VITE_SERVIDOR, definida no build.
 * No Docker, o nginx repassa /_matrix, e o servidor é o próprio endereço da página.
 */
export function servidorPadrao(): string {
    const doBuild = import.meta.env.VITE_SERVIDOR?.trim();
    return doBuild ? doBuild.replace(/\/+$/, "") : window.location.origin;
}

export async function entrar(baseUrl: string, usuario: string, senha: string): Promise<Sessao> {
    const url = baseUrl.replace(/\/+$/, "");
    const temporario = createClient({ baseUrl: url });
    const resposta = await temporario.loginRequest({
        type: "m.login.password",
        identifier: { type: "m.id.user", user: usuario.trim() },
        password: senha,
        initial_device_display_name: `AppMensagens (${navigator.platform || "web"})`,
    });
    const sessao: Sessao = {
        baseUrl: url,
        userId: resposta.user_id,
        accessToken: resposta.access_token,
        deviceId: resposta.device_id,
    };
    localStorage.setItem(CHAVE, JSON.stringify(sessao));
    return sessao;
}

export function criarCliente(sessao: Sessao): MatrixClient {
    return createClient({
        baseUrl: sessao.baseUrl,
        userId: sessao.userId,
        accessToken: sessao.accessToken,
        deviceId: sessao.deviceId,
    });
}

/** Mensagem legível para os erros mais comuns do login. */
export function explicarErro(erro: unknown): string {
    const e = erro as { errcode?: string; httpStatus?: number; message?: string; data?: { error?: string } };
    if (e?.errcode === "M_FORBIDDEN") return "Usuário ou senha incorretos.";
    if (e?.errcode === "M_LIMIT_EXCEEDED") return "Muitas tentativas. Espere um pouco e tente de novo.";
    if (e?.errcode === "M_UNKNOWN_TOKEN") return "A sessão expirou. Entre de novo.";
    if (e instanceof TypeError) return "Não consegui falar com o servidor. Ele está no ar e o endereço está certo?";
    return e?.data?.error ?? e?.message ?? String(erro);
}
