import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth, type DecodedIdToken } from "firebase-admin/auth";
import { attachDatabasePool } from "@vercel/functions";
import { Pool } from "pg";

let pool: Pool | null = null;

export function getPool(): Pool {
  if (pool) return pool;

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL não está configurada na Vercel.");
  }

  pool = new Pool({
    connectionString,
    max: 5,
    idleTimeoutMillis: 10000,
    connectionTimeoutMillis: 10000,
    allowExitOnIdle: true,
  });

  attachDatabasePool(pool);
  return pool;
}

function getFirebaseAdminApp() {
  const existing = getApps()[0];
  if (existing) return existing;

  const serviceAccountJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!serviceAccountJson) {
    throw new Error("FIREBASE_SERVICE_ACCOUNT_JSON não está configurada na Vercel.");
  }

  const serviceAccount = JSON.parse(serviceAccountJson);
  const projectId = serviceAccount.project_id || process.env.FIREBASE_PROJECT_ID;
  if (!projectId || (process.env.FIREBASE_PROJECT_ID && serviceAccount.project_id &&
      process.env.FIREBASE_PROJECT_ID !== serviceAccount.project_id)) {
    throw new Error("A service account Firebase não corresponde ao FIREBASE_PROJECT_ID configurado.");
  }
  return initializeApp({
    credential: cert({
      projectId,
      clientEmail: serviceAccount.client_email,
      privateKey: String(serviceAccount.private_key || "").replace(/\\n/g, "\n"),
    }),
    projectId,
  });
}

export type AppPrincipal = DecodedIdToken & { isAdmin: boolean };

export function isAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  const configured = (process.env.ADMIN_EMAILS || "")
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
  return configured.includes(email.toLowerCase());
}

export async function authenticateRequest(
  req: any,
  required = true,
): Promise<AppPrincipal | null> {
  const header = req.headers?.authorization || req.headers?.Authorization;
  const match = typeof header === "string" ? header.match(/^Bearer\s+(.+)$/i) : null;

  if (!match) {
    if (required) throw Object.assign(new Error("Sessão necessária."), { statusCode: 401, code: "AUTH_REQUIRED" });
    return null;
  }

  try {
    const decoded = await getAuth(getFirebaseAdminApp()).verifyIdToken(match[1]);
    return Object.assign(decoded, { isAdmin: decoded.email_verified === true && isAdminEmail(decoded.email) });
  } catch {
    throw Object.assign(new Error("Sessão inválida ou expirada. Inicia sessão novamente."), {
      statusCode: 401,
      code: "INVALID_TOKEN",
    });
  }
}

export function assertSameOrigin(req: any) {
  const origin = req.headers?.origin;
  const host = req.headers?.host;
  if (!origin || !host) return;

  let originHost = "";
  try {
    originHost = new URL(origin).host;
  } catch {
    throw Object.assign(new Error("Origem inválida."), { statusCode: 403, code: "INVALID_ORIGIN" });
  }

  if (originHost !== host) {
    throw Object.assign(new Error("Pedido de outra origem bloqueado."), { statusCode: 403, code: "INVALID_ORIGIN" });
  }
}

export function requireAdmin(principal: AppPrincipal | null) {
  if (!principal?.isAdmin) {
    throw Object.assign(new Error("Esta operação exige permissões de administrador."), {
      statusCode: 403,
      code: "ADMIN_REQUIRED",
    });
  }
}

export function sendJson(res: any, status: number, payload: unknown) {
  res.status(status).setHeader("Cache-Control", "no-store, max-age=0");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  return res.json(payload);
}
