import { attachDatabasePool } from "@vercel/functions";
import { Pool } from "pg";
import { createRemoteJWKSet, jwtVerify, type JWTPayload } from "jose";

let pool: Pool | null = null;
let remoteJwks: ReturnType<typeof createRemoteJWKSet> | null = null;

export function getPool(): Pool {
  if (pool) return pool;

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL não está configurada na Vercel.");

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

type NeonClaims = JWTPayload & {
  sub?: string;
  email?: string;
  emailVerified?: boolean;
  email_verified?: boolean;
  name?: string;
  image?: string | null;
};

export type AppPrincipal = {
  uid: string;
  appUid: string;
  email: string | null;
  name: string | null;
  image: string | null;
  emailVerified: boolean;
  isAdmin: boolean;
};

function isAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  const allowed = (process.env.ADMIN_EMAILS || "")
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
  return allowed.includes(email.toLowerCase());
}

function getJwks() {
  if (remoteJwks) return remoteJwks;
  const jwksUrl = process.env.NEON_AUTH_JWKS_URL;
  if (!jwksUrl) throw new Error("NEON_AUTH_JWKS_URL não está configurada na Vercel.");
  remoteJwks = createRemoteJWKSet(new URL(jwksUrl));
  return remoteJwks;
}

function getAuthIssuer() {
  const baseUrl = process.env.NEON_AUTH_BASE_URL;
  if (!baseUrl) throw new Error("NEON_AUTH_BASE_URL não está configurada na Vercel.");
  return new URL(baseUrl).origin;
}

/**
 * Connects a Neon Auth identity to an existing imported profile.
 * Legacy Firestore/Firebase user IDs stay intact, preserving entries,
 * streaks, points and completions. Email matching is allowed only when
 * Neon Auth asserts that the email is verified and the match is unique.
 */
async function resolveAppUser(claims: NeonClaims): Promise<string> {
  const subject = typeof claims.sub === "string" ? claims.sub : "";
  if (!subject) throw Object.assign(new Error("Token Neon sem identificador de utilizador."), { statusCode: 401, code: "INVALID_TOKEN" });

  const email = typeof claims.email === "string" ? claims.email.trim().toLowerCase() : null;
  const name = (typeof claims.name === "string" && claims.name.trim()
    ? claims.name.trim()
    : email?.split("@")[0] || "Utilizador").slice(0, 100);
  const verified = claims.emailVerified === true || claims.email_verified === true;
  const database = getPool();

  const bySubject = await database.query("SELECT id FROM users WHERE auth_subject = $1 LIMIT 1", [subject]);
  if (bySubject.rowCount) return String(bySubject.rows[0].id);

  if (verified && email) {
    const byEmail = await database.query(
      "SELECT id, auth_subject FROM users WHERE LOWER(email) = $1 ORDER BY created_at ASC LIMIT 2",
      [email],
    );

    if (byEmail.rowCount > 1) {
      throw Object.assign(
        new Error("Existem vários perfis antigos com este e-mail. É necessária uma associação manual para proteger os dados."),
        { statusCode: 409, code: "ACCOUNT_LINK_AMBIGUOUS" },
      );
    }

    if (byEmail.rowCount === 1) {
      const legacyId = String(byEmail.rows[0].id);
      const currentSubject = byEmail.rows[0].auth_subject as string | null;
      if (currentSubject && currentSubject !== subject) {
        throw Object.assign(new Error("Este perfil já está associado a outra conta."), {
          statusCode: 409,
          code: "ACCOUNT_ALREADY_LINKED",
        });
      }

      const linked = await database.query(
        "UPDATE users SET auth_subject = $1, updated_at = NOW() WHERE id = $2 AND (auth_subject IS NULL OR auth_subject = $1) RETURNING id",
        [subject, legacyId],
      );
      if (linked.rowCount) return String(linked.rows[0].id);
    }
  }

  const created = await database.query(
    `INSERT INTO users (id, auth_subject, email, display_name)
     VALUES ($1, $1, $2, $3)
     ON CONFLICT (id) DO UPDATE SET
       auth_subject = COALESCE(users.auth_subject, EXCLUDED.auth_subject),
       email = COALESCE(users.email, EXCLUDED.email),
       display_name = CASE
         WHEN users.display_name = '' THEN EXCLUDED.display_name
         ELSE users.display_name
       END,
       updated_at = NOW()
     RETURNING id`,
    [subject, email, name],
  );
  return String(created.rows[0].id);
}

export async function authenticateRequest(req: any, required = true): Promise<AppPrincipal | null> {
  const header = req.headers?.authorization || req.headers?.Authorization;
  const match = typeof header === "string" ? header.match(/^Bearer\s+(.+)$/i) : null;

  if (!match) {
    if (required) throw Object.assign(new Error("Sessão necessária."), { statusCode: 401, code: "AUTH_REQUIRED" });
    return null;
  }

  let claims: NeonClaims;
  try {
    const verified = await jwtVerify(match[1], getJwks(), {
      algorithms: ["EdDSA"],
      issuer: getAuthIssuer(),
      audience: getAuthIssuer(),
    });
    claims = verified.payload as NeonClaims;
  } catch {
    throw Object.assign(new Error("Sessão Neon inválida ou expirada. Inicia sessão novamente."), {
      statusCode: 401,
      code: "INVALID_TOKEN",
    });
  }

  const uid = String(claims.sub || "");
  const appUid = await resolveAppUser(claims);
  const email = typeof claims.email === "string" ? claims.email : null;
  const emailVerified = claims.emailVerified === true || claims.email_verified === true;

  return {
    uid,
    appUid,
    email,
    name: typeof claims.name === "string" ? claims.name : null,
    image: typeof claims.image === "string" ? claims.image : null,
    emailVerified,
    isAdmin: emailVerified && isAdminEmail(email),
  };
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
