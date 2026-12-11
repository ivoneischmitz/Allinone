-- Roda uma única vez, quando o Postgres sobe com a pasta de dados vazia.
-- Cada programa tem o seu banco: a ponte nunca divide banco com o Synapse.
CREATE DATABASE synapse;
CREATE DATABASE mautrix_whatsapp;
CREATE DATABASE mautrix_telegram;
CREATE DATABASE mautrix_instagram;
CREATE DATABASE mautrix_messenger;
CREATE DATABASE mautrix_signal;
