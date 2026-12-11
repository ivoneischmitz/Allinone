import { defineConfig } from "vite";

// Em desenvolvimento, o Vite repassa a API do Matrix para o Synapse local,
// do mesmo jeito que o nginx faz no Docker: o app sempre fala com a própria origem.
const synapse = process.env.SYNAPSE_URL ?? "http://localhost:8008";

export default defineConfig({
    server: {
        port: 5173,
        proxy: {
            "/_matrix": { target: synapse, changeOrigin: true },
            "/_synapse/client": { target: synapse, changeOrigin: true },
        },
    },
});
