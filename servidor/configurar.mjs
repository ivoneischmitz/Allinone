// Configura o servidor do AppMensagens na primeira vez (e pode ser rodado de novo sem estragar nada).
//
// O que faz, na ordem:
//   1. lê o .env;
//   2. gera a configuração do Synapse e aponta para o Postgres;
//   3. para cada ponte ligada em COMPOSE_PROFILES: gera o config.yaml, ajusta os campos obrigatórios,
//      gera o registration.yaml e o registra no Synapse.
//
// Uso: node configurar.mjs   (na pasta servidor, com o Docker rodando)

import { execSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import YAML from "yaml";

const raiz = dirname(fileURLToPath(import.meta.url));
const dados = join(raiz, "dados");

const PONTES = ["whatsapp", "telegram", "instagram", "messenger", "signal"];

function falhar(mensagem) {
    console.error(`\nERRO: ${mensagem}`);
    process.exit(1);
}

function lerEnv() {
    const arquivo = join(raiz, ".env");
    if (!existsSync(arquivo)) falhar("não achei o .env. Copie o .env.exemplo para .env e preencha.");
    const env = {};
    for (const linha of readFileSync(arquivo, "utf8").split(/\r?\n/)) {
        const m = linha.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/);
        if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
    }
    for (const chave of ["DOMINIO", "ADMIN_USUARIO", "POSTGRES_PASSWORD"]) {
        if (!env[chave]) falhar(`preencha ${chave} no .env.`);
    }
    if (/[@:/\s]/.test(env.DOMINIO)) falhar("DOMINIO deve ser só o nome (ex.: localhost ou chat.meudominio.com).");
    return env;
}

function docker(argumentos) {
    console.log(`> docker compose ${argumentos}`);
    execSync(`docker compose ${argumentos}`, { cwd: raiz, stdio: "inherit" });
}

function lerYaml(arquivo) {
    const doc = YAML.parseDocument(readFileSync(arquivo, "utf8"));
    if (doc.errors.length) falhar(`YAML inválido em ${arquivo}: ${doc.errors[0].message}`);
    return doc;
}

function gravarYaml(arquivo, doc) {
    writeFileSync(arquivo, doc.toString({ lineWidth: 0 }));
}

function pontesLigadas(env) {
    const pedidas = (env.COMPOSE_PROFILES ?? "").split(",").map((p) => p.trim()).filter(Boolean);
    const desconhecidas = pedidas.filter((p) => !PONTES.includes(p));
    if (desconhecidas.length) falhar(`ponte desconhecida em COMPOSE_PROFILES: ${desconhecidas.join(", ")}`);
    return pedidas;
}

function configurarSynapse(env, registros) {
    const pasta = join(dados, "synapse");
    const arquivo = join(pasta, "homeserver.yaml");
    if (!existsSync(arquivo)) {
        console.log("\n== Gerando a configuração do Synapse ==");
        docker(
            `run --rm --no-deps -e SYNAPSE_SERVER_NAME=${env.DOMINIO} -e SYNAPSE_REPORT_STATS=no synapse generate`,
        );
        if (!existsSync(arquivo)) falhar("o Synapse não gerou o homeserver.yaml.");
    }

    const doc = lerYaml(arquivo);
    const nomeAtual = doc.getIn(["server_name"]);
    if (nomeAtual !== env.DOMINIO) {
        falhar(
            `o Synapse já foi gerado com server_name "${nomeAtual}", e o .env pede "${env.DOMINIO}". ` +
                "O nome não muda depois de criado: volte o DOMINIO ou apague dados/ para recomeçar do zero.",
        );
    }
    doc.setIn(
        ["database"],
        doc.createNode({
            name: "psycopg2",
            args: {
                user: "mensagens",
                password: env.POSTGRES_PASSWORD,
                dbname: "synapse",
                host: "postgres",
                cp_min: 5,
                cp_max: 10,
            },
        }),
    );
    doc.setIn(["max_upload_size"], "100M");
    doc.setIn(["app_service_config_files"], doc.createNode(registros));
    gravarYaml(arquivo, doc);
    console.log(`Synapse configurado (${registros.length} ponte(s) registrada(s)).`);
}

function configurarPonte(ponte, env) {
    const servico = `mautrix-${ponte}`;
    const pasta = join(dados, servico);
    const config = join(pasta, "config.yaml");
    const registro = join(pasta, "registration.yaml");
    mkdirSync(pasta, { recursive: true });

    console.log(`\n== Ponte ${ponte} ==`);
    if (!existsSync(config)) {
        // Na primeira execução, a imagem só cria o config.yaml de exemplo e sai.
        docker(`run --rm --no-deps ${servico}`);
        if (!existsSync(config)) falhar(`a ponte ${ponte} não gerou o config.yaml.`);
    }

    const doc = lerYaml(config);
    const porta = doc.getIn(["appservice", "port"]);
    if (!porta) falhar(`não achei appservice.port no config da ponte ${ponte}.`);

    doc.setIn(["homeserver", "address"], "http://synapse:8008");
    doc.setIn(["homeserver", "domain"], env.DOMINIO);
    doc.setIn(["appservice", "address"], `http://${servico}:${porta}`);
    doc.setIn(["appservice", "hostname"], "0.0.0.0");
    doc.setIn(["database", "type"], "postgres");
    doc.setIn(
        ["database", "uri"],
        `postgres://mensagens:${encodeURIComponent(env.POSTGRES_PASSWORD)}@postgres/mautrix_${ponte}?sslmode=disable`,
    );
    doc.setIn(
        ["bridge", "permissions"],
        doc.createNode({
            "*": "relay",
            [env.DOMINIO]: "user",
            [`@${env.ADMIN_USUARIO}:${env.DOMINIO}`]: "admin",
        }),
    );

    // O Telegram pode exigir as credenciais de API do my.telegram.org.
    for (const caminho of [["network"], ["telegram"]]) {
        if (doc.hasIn([...caminho, "api_id"])) {
            if (env.TELEGRAM_API_ID && env.TELEGRAM_API_HASH) {
                doc.setIn([...caminho, "api_id"], Number(env.TELEGRAM_API_ID));
                doc.setIn([...caminho, "api_hash"], env.TELEGRAM_API_HASH);
            } else {
                console.warn("AVISO: a ponte do Telegram pede TELEGRAM_API_ID e TELEGRAM_API_HASH no .env.");
            }
        }
    }
    gravarYaml(config, doc);

    if (!existsSync(registro)) {
        // Na segunda execução, com o config válido, a imagem gera o registration.yaml e sai.
        docker(`run --rm --no-deps ${servico}`);
        if (!existsSync(registro)) falhar(`a ponte ${ponte} não gerou o registration.yaml.`);
    }

    const destino = join(dados, "synapse", "pontes", `${ponte}.yaml`);
    mkdirSync(dirname(destino), { recursive: true });
    copyFileSync(registro, destino);

    const bot = doc.getIn(["appservice", "bot", "username"]);
    console.log(`Ponte ${ponte} pronta. Bot: @${bot}:${env.DOMINIO}`);
    return { registro: `/data/pontes/${ponte}.yaml`, ponte, bot };
}

const env = lerEnv();
const pontes = pontesLigadas(env);
mkdirSync(dados, { recursive: true });

// O Synapse primeiro, para a pasta dele existir; depois as pontes; por fim, o registro delas no Synapse.
configurarSynapse(env, []);
const prontas = pontes.map((ponte) => configurarPonte(ponte, env));
configurarSynapse(env, prontas.map((p) => p.registro));

// O app web lê este arquivo (servido como /config.json) para saber o nome do bot de cada ponte.
const bots = Object.fromEntries(prontas.filter((p) => p.bot).map((p) => [p.ponte, p.bot]));
writeFileSync(join(dados, "web-config.json"), JSON.stringify({ dominio: env.DOMINIO, bots }, null, 2));

console.log(`
Configuração concluída. Próximos passos:
  1. docker compose up -d --build
  2. docker compose exec synapse register_new_matrix_user -c /data/homeserver.yaml -u ${env.ADMIN_USUARIO} -a http://localhost:8008
  3. Abra http://localhost:${env.PORTA_WEB || 8080} e entre com esse usuário.

App web no Vercel: crie a variável VITE_BOTS com este valor:
  ${JSON.stringify(Object.fromEntries(Object.entries(bots).map(([ponte, bot]) => [ponte, `@${bot}:${env.DOMINIO}`])))}
`);
