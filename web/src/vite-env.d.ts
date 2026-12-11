/// <reference types="vite/client" />

interface ImportMetaEnv {
    /** Endereço HTTPS do servidor Matrix, ex.: https://matrix.meudominio.com (deploy no Vercel). */
    readonly VITE_SERVIDOR?: string;
    /** Nomes dos bots das pontes em JSON, se forem diferentes do padrão. Ex.: {"messenger":"facebookbot"} */
    readonly VITE_BOTS?: string;
}

interface ImportMeta {
    readonly env: ImportMetaEnv;
}
