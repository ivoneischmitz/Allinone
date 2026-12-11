/// <reference types="vite/client" />

interface ImportMetaEnv {
    /** Endereço HTTPS do servidor Matrix, ex.: https://matrix.meudominio.com (deploy no Vercel). */
    readonly VITE_SERVIDOR?: string;
    /** Bots das pontes do servidor em JSON, com o ID completo. Ex.: {"whatsapp":"@whatsappbot:meudominio.com"} */
    readonly VITE_BOTS?: string;
}

interface ImportMeta {
    readonly env: ImportMetaEnv;
}
