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
    return servidorDoBuild() ?? window.location.origin;
}

export function servidorDoBuild(): string | null {
    const valor = import.meta.env.VITE_SERVIDOR?.trim();
    return valor ? valor.replace(/\/+$/, "") : null;
}

/** Confere se o endereço responde como servidor Matrix (no Vercel, a própria página responde com o index.html). */
export async function ehServidorMatrix(baseUrl: string): Promise<boolean> {
    try {
        const resposta = await fetch(`${baseUrl.replace(/\/+$/, "")}/_matrix/client/versions`, {
            signal: AbortSignal.timeout(5000),
        });
        if (!resposta.ok) return false;
        const corpo = (await resposta.json()) as { versions?: unknown };
        return Array.isArray(corpo.versions);
    } catch {
        return false;
    }
}

/**
 * Páginas do serviço de contas do servidor (MSC2965, ex.: account.matrix.org): a da conta, onde se troca ou
 * recupera a senha, e a de cadastro. Servidor sem esse serviço devolve null: conta e senha ficam com o administrador.
 */
export async function paginasDaConta(baseUrl: string): Promise<{ conta: string; cadastro: string } | null> {
    const url = baseUrl.replace(/\/+$/, "");
    for (const caminho of ["/_matrix/client/v1/auth_metadata", "/_matrix/client/unstable/org.matrix.msc2965/auth_metadata"]) {
        try {
            const resposta = await fetch(url + caminho, { signal: AbortSignal.timeout(5000) });
            if (!resposta.ok) continue;
            const { account_management_uri: conta, issuer } = (await resposta.json()) as {
                account_management_uri?: unknown;
                issuer?: unknown;
            };
            if (typeof conta === "string" && /^https:\/\//.test(conta) && typeof issuer === "string" && /^https:\/\//.test(issuer))
                return { conta, cadastro: new URL("register", issuer.endsWith("/") ? issuer : `${issuer}/`).href };
        } catch {
            // Servidor fora do ar ou sem CORS: tenta o próximo caminho.
        }
    }
    return null;
}

export async function entrar(baseUrl: string, usuario: string, senha: string): Promise<Sessao> {
    const url = baseUrl.replace(/\/+$/, "");
    const temporario = createClient({ baseUrl: url });
    const login = usuario.trim();
    // "nome@dominio" sem ":" é e-mail; "@nome:servidor" e "nome" são ID do Matrix.
    const ehEmail = /^[^@\s:]+@[^@\s:]+\.[^@\s:]+$/.test(login);
    const resposta = await temporario
        .loginRequest({
            type: "m.login.password",
            identifier: ehEmail
                ? { type: "m.id.thirdparty", medium: "email", address: login }
                : { type: "m.id.user", user: login },
            password: senha,
            initial_device_display_name: `AppMensagens (${navigator.platform || "web"})`,
        })
        .catch((falha: { errcode?: string }) => {
            // O matrix.org, por exemplo, responde M_UNKNOWN "Unsupported login identifier" ao e-mail.
            if (ehEmail && falha?.errcode !== "M_FORBIDDEN" && falha?.errcode !== "M_LIMIT_EXCEEDED")
                throw new Error("Este servidor não aceita entrar com e-mail. Use o nome de usuário (sem @ e sem :servidor).");
            throw falha;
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
