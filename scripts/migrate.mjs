import dotenv from "dotenv";
import { readFile } from "node:fs/promises";
import { Client } from "pg";

dotenv.config({ path: ".env.local" });
dotenv.config();

const connectionString = process.env.DIRECT_URL || process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("Define DIRECT_URL (recomendado) ou DATABASE_URL antes da migração.");
}

const hostname = new URL(connectionString).hostname;
if (hostname.includes("-pooler")) {
  throw new Error("A migração deve usar a ligação direta do Neon. Coloca-a em DIRECT_URL.");
}

const sql = await readFile(new URL("../db/migrations/0001_init.sql", import.meta.url), "utf8");
const client = new Client({ connectionString });

try {
  await client.connect();
  await client.query(sql);
  console.log("Migração 0001 aplicada com sucesso.");
} catch (error) {
  console.error("Falha na migração Neon:", error instanceof Error ? error.message : "erro desconhecido");
  process.exitCode = 1;
} finally {
  await client.end().catch(() => undefined);
}
