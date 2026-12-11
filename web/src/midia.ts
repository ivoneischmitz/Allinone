import type { MatrixClient } from "matrix-js-sdk";

// O Synapse atual exige autenticação para baixar mídia (MSC3916): a URL sozinha não serve no <img>.
// Baixamos com o token e entregamos um blob: local, guardado em cache por mxc + tamanho.
const cache = new Map<string, Promise<string | null>>();

export function urlMidia(client: MatrixClient, mxc: string | undefined | null, tamanho?: number): Promise<string | null> {
    if (!mxc || !mxc.startsWith("mxc://")) return Promise.resolve(null);
    const chave = `${mxc}|${tamanho ?? ""}`;
    let pendente = cache.get(chave);
    if (!pendente) {
        pendente = baixar(client, mxc, tamanho);
        cache.set(chave, pendente);
        // Falha não fica em cache: a próxima tela tenta de novo.
        void pendente.then((url) => url ?? cache.delete(chave));
    }
    return pendente;
}

async function baixar(client: MatrixClient, mxc: string, tamanho?: number): Promise<string | null> {
    const url = tamanho
        ? client.mxcUrlToHttp(mxc, tamanho, tamanho, "crop", false, true, true)
        : client.mxcUrlToHttp(mxc, undefined, undefined, undefined, false, true, true);
    if (!url) return null;
    try {
        const resposta = await fetch(url, { headers: { Authorization: `Bearer ${client.getAccessToken()}` } });
        if (!resposta.ok) return null;
        return URL.createObjectURL(await resposta.blob());
    } catch {
        return null;
    }
}

export function limparCacheMidia(): void {
    for (const pendente of cache.values()) {
        void pendente.then((url) => url && URL.revokeObjectURL(url));
    }
    cache.clear();
}
