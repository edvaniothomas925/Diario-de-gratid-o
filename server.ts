import 'dotenv/config';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import cookieParser from 'cookie-parser';
import {
  ensureSchema,
  mapUserProfile,
  type DbUserRow,
} from './server/db.ts';
import {
  SESSION_COOKIE_NAME,
  SESSION_TTL_MS,
  SESSION_TTL_SHORT_MS,
  STATE_COOKIE_NAME,
  consumeOAuthState,
  createOAuthState,
  getRedirectUri,
  hashPassword,
  isAllowedRequestOrigin,
  renderOAuthCallbackHtml,
  sha256Hex,
  verifyPassword,
} from './server/oauthHelpers.ts';
import {
  getAutopilotConfig,
  saveAutopilotConfig,
  runAutopilotCycle,
  scheduleAutopilot,
  getRecentAuditLogs,
  getUserEvaluatedAchievements,
  validateDiaryEntryAntiSpam,
  verifyPracticeCompletionWithAI,
  recordAuditLog,
  type AchievementRuleType,
} from './server/aiController.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env['PORT'] || 3000);
const HOST = '0.0.0.0';

const ADMIN_EMAILS = new Set(
  (process.env['ADMIN_EMAILS'] || process.env['ADMIN_EMAIL'] || '')
    .split(',')
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean),
);

function isAdminEmail(email: string | null | undefined): boolean {
  return Boolean(email && ADMIN_EMAILS.has(email.trim().toLowerCase()));
}

const GOOGLE_AUTHORIZE_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_USERINFO_URL = 'https://openidconnect.googleapis.com/v1/userinfo';

const BASE_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/',
};

const STATE_COOKIE_BASE = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/auth/callback',
};

interface AuthRequest extends Request {
  user?: DbUserRow;
}

function getTodayUtcDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function getYesterdayUtcDate(): string {
  return new Date(Date.now() - 86400000).toISOString().slice(0, 10);
}

function formatPtBrDate(ts: number): string {
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  }).format(new Date(ts));
}

function checkOrigin(req: Request, res: Response, next: NextFunction): void {
  const origin = req.headers.origin;
  const host = req.headers['x-forwarded-host'] as string | undefined ?? req.headers.host;
  const proto = req.headers['x-forwarded-proto'] as string | undefined;
  if (!isAllowedRequestOrigin(origin, host, proto)) {
    res.status(403).json({ error: 'Origem da requisição não permitida.' });
    return;
  }
  next();
}

async function createSessionForUser(userId: string, rememberMe = true): Promise<string> {
  const sql = await ensureSchema();
  const sessionId = crypto.randomBytes(32).toString('hex');
  const sessionHash = sha256Hex(sessionId);
  const ttl = rememberMe ? SESSION_TTL_MS : SESSION_TTL_SHORT_MS;
  const expiresAt = Date.now() + ttl;
  await sql`
    INSERT INTO sessions (session_hash, user_id, expires_at, remember_me)
    VALUES (${sessionHash}, ${userId}, ${expiresAt}, ${rememberMe})
  `;
  return sessionId;
}

function setSessionCookie(res: Response, sessionId: string, rememberMe: boolean): void {
  if (rememberMe) {
    res.cookie(SESSION_COOKIE_NAME, sessionId, {
      ...BASE_COOKIE_OPTIONS,
      maxAge: SESSION_TTL_MS,
    });
  } else {
    res.cookie(SESSION_COOKIE_NAME, sessionId, BASE_COOKIE_OPTIONS);
  }
}

async function getAuthenticatedUser(req: Request, res?: Response): Promise<DbUserRow | null> {
  const sessionId = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  if (!sessionId) return null;
  const sql = await ensureSchema();
  const sessionHash = sha256Hex(sessionId);
  const now = Date.now();
  const rows = (await sql`
    SELECT u.id, u.email, u.display_name, u.avatar_url, u.streak, u.points,
           u.last_entry_date, u.role, u.notifications_enabled, u.notification_time,
           s.expires_at AS session_expires_at, s.remember_me AS session_remember_me
    FROM sessions s
    INNER JOIN users u ON u.id = s.user_id
    WHERE s.session_hash = ${sessionHash} AND s.expires_at > ${now}
    LIMIT 1
  `) as Array<DbUserRow & { session_expires_at?: string | number; session_remember_me?: boolean }>;
  const row = rows[0];
  if (!row) return null;

  // Slide 30-day persistent sessions when over halfway through
  if (row.session_remember_me && res) {
    const remaining = Number(row.session_expires_at || 0) - now;
    if (remaining < SESSION_TTL_MS / 2) {
      const nextExpiry = now + SESSION_TTL_MS;
      await sql`UPDATE sessions SET expires_at = ${nextExpiry} WHERE session_hash = ${sessionHash}`;
      setSessionCookie(res, sessionId, true);
    }
  }
  return row;
}

async function requireAuth(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const user = await getAuthenticatedUser(req);
    if (!user) {
      res.status(401).json({ error: 'Não autenticado. Faça login para continuar.' });
      return;
    }
    req.user = user;
    next();
  } catch (err) {
    console.error('Auth middleware error:', err);
    const message = err instanceof Error && err.message.includes('DATABASE_URL')
      ? err.message
      : 'Erro ao validar sessão.';
    res.status(503).json({ error: message });
  }
}

function requireAdmin(req: AuthRequest, res: Response, next: NextFunction): void {
  if (!req.user || (req.user.role !== 'admin' && !isAdminEmail(req.user.email))) {
    res.status(403).json({ error: 'Acesso restrito a administradores.' });
    return;
  }
  next();
}

function handleRouteError(res: Response, err: unknown, fallbackMessage: string): void {
  console.error(fallbackMessage, err);
  if (err instanceof Error && err.message.includes('DATABASE_URL')) {
    res.status(503).json({ error: 'Banco de dados Neon (DATABASE_URL) não configurado em Settings > Secrets.' });
    return;
  }
  res.status(500).json({ error: fallbackMessage });
}

function buildSchemaExample(schema: unknown): unknown {
  if (!schema || typeof schema !== 'object') return schema;
  const s = schema as Record<string, unknown>;
  const t = String(s['type'] || '').toUpperCase();
  if (t === 'OBJECT' && s['properties'] && typeof s['properties'] === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(s['properties'] as Record<string, unknown>)) {
      out[key] = buildSchemaExample(val);
    }
    return out;
  }
  if (t === 'ARRAY') {
    return [buildSchemaExample(s['items'])];
  }
  if (t === 'NUMBER' || t === 'INTEGER') return 10;
  if (t === 'BOOLEAN') return true;
  if (Array.isArray(s['enum']) && s['enum'].length > 0) {
    return s['enum'].join(' | ');
  }
  return typeof s['description'] === 'string' ? `<${s['description']}>` : '<texto>';
}

function extractJsonText(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  let candidate = fenced && fenced[1] ? fenced[1].trim() : trimmed;
  if (!(candidate.startsWith('{') && candidate.endsWith('}'))) {
    const firstBrace = candidate.indexOf('{');
    const lastBrace = candidate.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      candidate = candidate.slice(firstBrace, lastBrace + 1);
    }
  }
  try {
    const parsed = JSON.parse(candidate) as Record<string, unknown>;
    if (
      parsed &&
      typeof parsed === 'object' &&
      !Array.isArray(parsed) &&
      String(parsed['type'] || '').toUpperCase() === 'OBJECT' &&
      parsed['properties'] &&
      typeof parsed['properties'] === 'object'
    ) {
      return JSON.stringify(parsed['properties']);
    }
  } catch {
    // Return candidate as-is if not strict JSON yet
  }
  return candidate;
}

const app = express();

async function configureApp() {
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  // --- Google OAuth Routes ---
  app.get('/api/auth/google/url', (req: Request, res: Response) => {
    const clientId = process.env['GOOGLE_CLIENT_ID'];
    const clientSecret = process.env['GOOGLE_CLIENT_SECRET'];
    if (!clientId || !clientSecret) {
      res.status(500).json({
        error: 'GOOGLE_CLIENT_ID ou GOOGLE_CLIENT_SECRET não estão configurados em Settings > Secrets.',
      });
      return;
    }

    const rememberMe = req.query['remember'] !== '0';
    const { state, nonce } = createOAuthState(rememberMe);
    res.cookie(STATE_COOKIE_NAME, nonce, {
      ...STATE_COOKIE_BASE,
      maxAge: 10 * 60 * 1000,
    });

    const host = (req.headers['x-forwarded-host'] as string | undefined) ?? req.headers.host;
    const proto = req.headers['x-forwarded-proto'] as string | undefined;

    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: getRedirectUri('/auth/callback', host, proto),
      response_type: 'code',
      scope: 'openid email profile',
      state,
      prompt: 'select_account',
    });

    res.json({ url: `${GOOGLE_AUTHORIZE_URL}?${params.toString()}` });
  });

  app.get(['/auth/callback', '/auth/callback/', '/api/auth/callback', '/api/auth/callback/'], async (req: Request, res: Response) => {
    const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
    const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
    const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
    const stateNonce = req.cookies?.[STATE_COOKIE_NAME] as string | undefined;

    res.clearCookie(STATE_COOKIE_NAME, STATE_COOKIE_BASE);

    if (error) {
      res.status(400).type('html').send(renderOAuthCallbackHtml(false, `Google retornou erro: ${error}`));
      return;
    }
    if (!code) {
      res.status(400).type('html').send(renderOAuthCallbackHtml(false, 'Código de autorização ausente.'));
      return;
    }
    const stateResult = consumeOAuthState(state, stateNonce);
    if (!stateResult.valid) {
      const reason = !stateNonce
        ? 'Cookie de segurança OAuth ausente (verifique se cookies de terceiros estão permitidos ou abra o app em uma nova aba).'
        : 'Sessão de autenticação expirada ou inválida. Tente novamente.';
      res.status(400).type('html').send(renderOAuthCallbackHtml(false, reason));
      return;
    }

    try {
      const clientId = process.env['GOOGLE_CLIENT_ID'] || '';
      const clientSecret = process.env['GOOGLE_CLIENT_SECRET'] || '';
      if (!clientId || !clientSecret) {
        throw new Error('GOOGLE_CLIENT_ID ou GOOGLE_CLIENT_SECRET ausentes no servidor.');
      }

      const host = (req.headers['x-forwarded-host'] as string | undefined) ?? req.headers.host;
      const proto = req.headers['x-forwarded-proto'] as string | undefined;
      const redirectUri = getRedirectUri('/auth/callback', host, proto);

      const tokenResp = await fetch(GOOGLE_TOKEN_URL, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          client_id: clientId,
          client_secret: clientSecret,
          code,
          redirect_uri: redirectUri,
        }),
      });

      const tokenData = (await tokenResp.json()) as {
        access_token?: string;
        error?: string;
        error_description?: string;
      };
      if (!tokenResp.ok || !tokenData.access_token) {
        const detail = tokenData.error_description || tokenData.error || 'Falha ao trocar código Google OAuth.';
        throw new Error(`Google token error: ${detail}`);
      }

      const userResp = await fetch(GOOGLE_USERINFO_URL, {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
      });
      const profile = (await userResp.json()) as {
        sub?: string;
        email?: string;
        name?: string;
        picture?: string;
      };
      if (!userResp.ok || !profile.sub || !profile.email) {
        throw new Error('Não foi possível obter perfil do Google.');
      }

      const sql = await ensureSchema();
      const email = profile.email.toLowerCase().trim();
      const displayName = (profile.name || email.split('@')[0] || 'Usuário').slice(0, 100);
      const role = isAdminEmail(email) ? 'admin' : 'user';
      const now = Date.now();

      const existing = (await sql`
        SELECT id, role FROM users WHERE email = ${email} LIMIT 1
      `) as Array<{ id: string; role: string }>;

      let userId: string;
      if (existing[0]) {
        userId = existing[0].id;
        const resolvedRole = isAdminEmail(email) ? 'admin' : existing[0].role;
        await sql`
          UPDATE users
          SET display_name = COALESCE(NULLIF(display_name, ''), ${displayName}),
              avatar_url = COALESCE(avatar_url, ${profile.picture || null}),
              role = ${resolvedRole}
          WHERE id = ${userId}
        `;
      } else {
        userId = `google_${profile.sub}`;
        await sql`
          INSERT INTO users (id, email, display_name, avatar_url, streak, points, role, created_at)
          VALUES (${userId}, ${email}, ${displayName}, ${profile.picture || null}, 0, 0, ${role}, ${now})
        `;
      }

      const sessionId = await createSessionForUser(userId, stateResult.rememberMe);
      setSessionCookie(res, sessionId, stateResult.rememberMe);

      res.type('html').send(renderOAuthCallbackHtml(true));
    } catch (err) {
      console.error('Google OAuth callback error:', err);
      const msg = err instanceof Error ? err.message : 'Erro na autenticação com o Google.';
      res.status(500).type('html').send(renderOAuthCallbackHtml(false, msg));
    }
  });

  // --- Email/Password Auth & Session Routes ---
  app.post('/api/auth/signup', checkOrigin, async (req: Request, res: Response) => {
    try {
      const emailRaw = typeof req.body?.email === 'string' ? req.body.email : '';
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      const nameRaw = typeof req.body?.name === 'string' ? req.body.name : '';

      const email = emailRaw.toLowerCase().trim();
      const displayName = nameRaw.trim().slice(0, 100);

      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        res.status(400).json({ error: 'E-mail inválido.' });
        return;
      }
      if (password.length < 6) {
        res.status(400).json({ error: 'A senha deve ter pelo menos 6 caracteres.' });
        return;
      }
      if (!displayName) {
        res.status(400).json({ error: 'Informe seu nome.' });
        return;
      }

      const sql = await ensureSchema();
      const existing = (await sql`SELECT id FROM users WHERE email = ${email} LIMIT 1`) as Array<{ id: string }>;
      if (existing[0]) {
        res.status(409).json({ error: 'Este e-mail já está em uso.' });
        return;
      }

      const userId = crypto.randomUUID();
      const passwordHash = hashPassword(password);
      const role = isAdminEmail(email) ? 'admin' : 'user';
      const now = Date.now();

      const inserted = (await sql`
        INSERT INTO users (id, email, password_hash, display_name, streak, points, role, created_at)
        VALUES (${userId}, ${email}, ${passwordHash}, ${displayName}, 0, 0, ${role}, ${now})
        RETURNING id, email, display_name, avatar_url, streak, points, last_entry_date, role, notifications_enabled, notification_time
      `) as DbUserRow[];

      const rememberMe = req.body?.rememberMe !== false;
      const sessionId = await createSessionForUser(userId, rememberMe);
      setSessionCookie(res, sessionId, rememberMe);

      res.status(201).json({ user: mapUserProfile(inserted[0]) });
    } catch (err) {
      handleRouteError(res, err, 'Erro ao criar conta.');
    }
  });

  app.post('/api/auth/login', checkOrigin, async (req: Request, res: Response) => {
    try {
      const emailRaw = typeof req.body?.email === 'string' ? req.body.email : '';
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      const rememberMe = req.body?.rememberMe !== false;
      const email = emailRaw.toLowerCase().trim();

      if (!email || !password) {
        res.status(400).json({ error: 'Informe e-mail e senha.' });
        return;
      }

      const sql = await ensureSchema();
      const rows = (await sql`
        SELECT id, email, password_hash, display_name, avatar_url, streak, points,
               last_entry_date, role, notifications_enabled, notification_time
        FROM users
        WHERE email = ${email}
        LIMIT 1
      `) as DbUserRow[];

      const user = rows[0];
      if (!user || !user.password_hash || !verifyPassword(password, user.password_hash)) {
        res.status(401).json({ error: 'E-mail ou senha incorretos.' });
        return;
      }

      if (isAdminEmail(email) && user.role !== 'admin') {
        await sql`UPDATE users SET role = 'admin' WHERE id = ${user.id}`;
        user.role = 'admin';
      }

      const sessionId = await createSessionForUser(user.id, rememberMe);
      setSessionCookie(res, sessionId, rememberMe);

      res.json({ user: mapUserProfile(user) });
    } catch (err) {
      handleRouteError(res, err, 'Erro ao entrar.');
    }
  });

  app.get('/api/auth/me', async (req: Request, res: Response) => {
    try {
      if (!process.env['DATABASE_URL']) {
        res.json({ user: null, dbConfigured: false });
        return;
      }
      const user = await getAuthenticatedUser(req, res);
      res.json({ user: user ? mapUserProfile(user) : null, dbConfigured: true });
    } catch (err) {
      console.error('GET /api/auth/me error:', err);
      res.json({ user: null, dbConfigured: false });
    }
  });

  app.post('/api/auth/logout', checkOrigin, async (req: Request, res: Response) => {
    try {
      const sessionId = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
      if (sessionId && process.env['DATABASE_URL']) {
        const sql = await ensureSchema();
        await sql`DELETE FROM sessions WHERE session_hash = ${sha256Hex(sessionId)}`;
      }
    } catch (err) {
      console.error('Logout cleanup error:', err);
    }
    res.clearCookie(SESSION_COOKIE_NAME, BASE_COOKIE_OPTIONS);
    res.json({ ok: true });
  });

  // --- User Profile & Stats ---
  app.patch('/api/user/profile', checkOrigin, requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const user = req.user!;
      const sql = await ensureSchema();

      const displayName =
        typeof req.body?.displayName === 'string' && req.body.displayName.trim()
          ? req.body.displayName.trim().slice(0, 100)
          : user.display_name;

      const avatarUrl =
        req.body?.avatarUrl !== undefined
          ? typeof req.body.avatarUrl === 'string' && req.body.avatarUrl.length <= 350_000
            ? req.body.avatarUrl
            : user.avatar_url
          : user.avatar_url;

      const notificationsEnabled =
        typeof req.body?.notificationsEnabled === 'boolean'
          ? req.body.notificationsEnabled
          : user.notifications_enabled;

      const notificationTime =
        typeof req.body?.notificationTime === 'string' && /^\d{2}:\d{2}$/.test(req.body.notificationTime)
          ? req.body.notificationTime
          : user.notification_time || '20:00';

      const updated = (await sql`
        UPDATE users
        SET display_name = ${displayName},
            avatar_url = ${avatarUrl},
            notifications_enabled = ${notificationsEnabled},
            notification_time = ${notificationTime}
        WHERE id = ${user.id}
        RETURNING id, email, display_name, avatar_url, streak, points, last_entry_date, role, notifications_enabled, notification_time
      `) as DbUserRow[];

      res.json({ user: mapUserProfile(updated[0]) });
    } catch (err) {
      handleRouteError(res, err, 'Erro ao atualizar perfil.');
    }
  });

  app.get('/api/user/stats', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const sql = await ensureSchema();
      const user = req.user!;
      const userId = user.id;
      const entriesCountRows = (await sql`
        SELECT COUNT(*)::int AS count FROM entries WHERE user_id = ${userId}
      `) as Array<{ count: number }>;
      const completionRows = (await sql`
        SELECT mission_id FROM completions WHERE user_id = ${userId}
      `) as Array<{ mission_id: string }>;

      const entriesCount = Number(entriesCountRows[0]?.count ?? 0);
      const completionsCount = completionRows.length;
      const achievements = await getUserEvaluatedAchievements({
        entriesCount,
        completionsCount,
        streak: Number(user.streak || 0),
        points: Number(user.points || 0),
      });

      res.json({
        entriesCount,
        completionsCount,
        completedIds: completionRows.map((r) => r.mission_id),
        achievements,
      });
    } catch (err) {
      handleRouteError(res, err, 'Erro ao buscar estatísticas.');
    }
  });

  // --- Diary Entries ---
  app.get('/api/entries', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const sql = await ensureSchema();
      const rows = (await sql`
        SELECT id, user_id, content, date, timestamp
        FROM entries
        WHERE user_id = ${req.user!.id}
        ORDER BY timestamp DESC
        LIMIT 200
      `) as Array<{ id: string; user_id: string; content: string; date: string; timestamp: string | number }>;

      res.json({
        entries: rows.map((r) => ({
          id: r.id,
          uid: r.user_id,
          content: r.content,
          date: r.date,
          timestamp: Number(r.timestamp),
        })),
      });
    } catch (err) {
      handleRouteError(res, err, 'Erro ao carregar entradas.');
    }
  });

  app.post('/api/entries', checkOrigin, requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const content = typeof req.body?.content === 'string' ? req.body.content.trim() : '';
      if (!content || content.length > 20000) {
        res.status(400).json({ error: 'Conteúdo da entrada inválido.' });
        return;
      }

      const antiSpam = validateDiaryEntryAntiSpam(content);
      if (!antiSpam.valid) {
        res.status(400).json({ error: antiSpam.reason });
        return;
      }

      const sql = await ensureSchema();
      const user = req.user!;
      const now = Date.now();
      const hourAgo = now - 60 * 60 * 1000;

      const recentSame = (await sql`
        SELECT content FROM entries
        WHERE user_id = ${user.id} AND timestamp > ${hourAgo}
        ORDER BY timestamp DESC LIMIT 10
      `) as Array<{ content: string }>;

      if (recentSame.some((r) => r.content.trim().toLowerCase() === content.toLowerCase())) {
        res.status(409).json({ error: 'Este registro já foi salvo recentemente.' });
        return;
      }

      const id = crypto.randomUUID();
      const dateStr = new Date(now).toISOString();

      await sql`
        INSERT INTO entries (id, user_id, content, date, timestamp)
        VALUES (${id}, ${user.id}, ${content}, ${dateStr}, ${now})
      `;

      const today = getTodayUtcDate();
      const yesterday = getYesterdayUtcDate();
      let updatedUser = mapUserProfile(user);

      if (user.last_entry_date !== today) {
        const nextStreak = user.last_entry_date === yesterday ? Number(user.streak || 0) + 1 : 1;
        const updatedRows = (await sql`
          UPDATE users
          SET streak = ${nextStreak}, last_entry_date = ${today}
          WHERE id = ${user.id}
          RETURNING id, email, display_name, avatar_url, streak, points, last_entry_date, role, notifications_enabled, notification_time
        `) as DbUserRow[];
        updatedUser = mapUserProfile(updatedRows[0]);
      }

      res.status(201).json({
        entry: { id, uid: user.id, content, date: dateStr, timestamp: now },
        user: updatedUser,
      });
    } catch (err) {
      handleRouteError(res, err, 'Erro ao salvar entrada.');
    }
  });

  app.delete('/api/entries/:id', checkOrigin, requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const id = String(req.params['id'] || '');
      if (!id) {
        res.status(400).json({ error: 'ID inválido.' });
        return;
      }
      const sql = await ensureSchema();
      await sql`
        DELETE FROM entries WHERE id = ${id} AND user_id = ${req.user!.id}
      `;
      res.json({ ok: true });
    } catch (err) {
      handleRouteError(res, err, 'Erro ao excluir entrada.');
    }
  });

  // --- Missions, Practical Exercises & Completions ---
  app.get('/api/missions', async (req: Request, res: Response) => {
    try {
      if (!process.env['DATABASE_URL']) {
        res.json({ missions: [] });
        return;
      }
      const sql = await ensureSchema();
      const includeInactive = req.query['all'] === '1';
      const user = includeInactive ? await getAuthenticatedUser(req) : null;
      const isAdmin = Boolean(user && (user.role === 'admin' || isAdminEmail(user.email)));

      const rows = (isAdmin
        ? await sql`SELECT id, title, description, points, category, active, timestamp FROM missions ORDER BY points DESC`
        : await sql`SELECT id, title, description, points, category, active, timestamp FROM missions WHERE active = true ORDER BY points DESC`) as Array<{
        id: string;
        title: string;
        description: string;
        points: number | string;
        category: string;
        active: boolean;
        timestamp: string | number;
      }>;

      res.json({
        missions: rows.map((r) => ({
          id: r.id,
          title: r.title,
          description: r.description,
          points: Number(r.points),
          category: r.category,
          active: Boolean(r.active),
          timestamp: Number(r.timestamp),
        })),
      });
    } catch (err) {
      handleRouteError(res, err, 'Erro ao buscar missões.');
    }
  });

  app.post('/api/missions', checkOrigin, requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const id = typeof req.body?.id === 'string' && req.body.id ? req.body.id : crypto.randomUUID();
      const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 200) : '';
      const description = typeof req.body?.description === 'string' ? req.body.description.trim().slice(0, 5000) : '';
      const points = Number(req.body?.points ?? 10);
      const category = typeof req.body?.category === 'string' ? req.body.category.trim().slice(0, 100) : 'Diário';
      const active = typeof req.body?.active === 'boolean' ? req.body.active : true;
      const timestamp = Number(req.body?.timestamp ?? Date.now());

      if (!title || !description) {
        res.status(400).json({ error: 'Título e descrição são obrigatórios.' });
        return;
      }

      const sql = await ensureSchema();
      await sql`
        INSERT INTO missions (id, title, description, points, category, active, timestamp)
        VALUES (${id}, ${title}, ${description}, ${points}, ${category}, ${active}, ${timestamp})
        ON CONFLICT (id) DO UPDATE SET
          title = EXCLUDED.title,
          description = EXCLUDED.description,
          points = EXCLUDED.points,
          category = EXCLUDED.category,
          active = EXCLUDED.active
      `;
      res.status(201).json({ mission: { id, title, description, points, category, active, timestamp } });
    } catch (err) {
      handleRouteError(res, err, 'Erro ao salvar missão.');
    }
  });

  app.delete('/api/missions/:id', checkOrigin, requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const sql = await ensureSchema();
      await sql`DELETE FROM missions WHERE id = ${String(req.params['id'] || '')}`;
      res.json({ ok: true });
    } catch (err) {
      handleRouteError(res, err, 'Erro ao excluir missão.');
    }
  });

  app.get('/api/exercises', async (req: Request, res: Response) => {
    try {
      if (!process.env['DATABASE_URL']) {
        res.json({ exercises: [] });
        return;
      }
      const sql = await ensureSchema();
      const includeInactive = req.query['all'] === '1';
      const user = includeInactive ? await getAuthenticatedUser(req) : null;
      const isAdmin = Boolean(user && (user.role === 'admin' || isAdminEmail(user.email)));

      const rows = (isAdmin
        ? await sql`SELECT id, title, description, time, difficulty, active, timestamp FROM practical_exercises ORDER BY timestamp DESC`
        : await sql`SELECT id, title, description, time, difficulty, active, timestamp FROM practical_exercises WHERE active = true ORDER BY timestamp DESC`) as Array<{
        id: string;
        title: string;
        description: string;
        time: string;
        difficulty: string;
        active: boolean;
        timestamp: string | number;
      }>;

      res.json({
        exercises: rows.map((r) => ({
          id: r.id,
          title: r.title,
          description: r.description,
          time: r.time,
          difficulty: r.difficulty,
          active: Boolean(r.active),
          timestamp: Number(r.timestamp),
        })),
      });
    } catch (err) {
      handleRouteError(res, err, 'Erro ao buscar exercícios.');
    }
  });

  app.post('/api/exercises', checkOrigin, requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const id = typeof req.body?.id === 'string' && req.body.id ? req.body.id : crypto.randomUUID();
      const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 200) : '';
      const description = typeof req.body?.description === 'string' ? req.body.description.trim().slice(0, 5000) : '';
      const time = typeof req.body?.time === 'string' ? req.body.time.trim().slice(0, 50) : '5 min';
      const difficulty = typeof req.body?.difficulty === 'string' ? req.body.difficulty.trim().slice(0, 50) : 'Iniciante';
      const active = typeof req.body?.active === 'boolean' ? req.body.active : true;
      const timestamp = Number(req.body?.timestamp ?? Date.now());

      if (!title || !description) {
        res.status(400).json({ error: 'Título e descrição são obrigatórios.' });
        return;
      }

      const sql = await ensureSchema();
      await sql`
        INSERT INTO practical_exercises (id, title, description, time, difficulty, active, timestamp)
        VALUES (${id}, ${title}, ${description}, ${time}, ${difficulty}, ${active}, ${timestamp})
        ON CONFLICT (id) DO UPDATE SET
          title = EXCLUDED.title,
          description = EXCLUDED.description,
          time = EXCLUDED.time,
          difficulty = EXCLUDED.difficulty,
          active = EXCLUDED.active
      `;
      res.status(201).json({ exercise: { id, title, description, time, difficulty, active, timestamp } });
    } catch (err) {
      handleRouteError(res, err, 'Erro ao salvar exercício.');
    }
  });

  app.delete('/api/exercises/:id', checkOrigin, requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const sql = await ensureSchema();
      await sql`DELETE FROM practical_exercises WHERE id = ${String(req.params['id'] || '')}`;
      res.json({ ok: true });
    } catch (err) {
      handleRouteError(res, err, 'Erro ao excluir exercício.');
    }
  });

  app.post('/api/completions', checkOrigin, requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const itemId = typeof req.body?.itemId === 'string' ? req.body.itemId : '';
      const type = req.body?.type === 'exercise' ? 'exercise' : 'mission';
      const reflectionText = typeof req.body?.reflectionText === 'string' ? req.body.reflectionText.trim() : '';
      const saveToDiary = req.body?.saveToDiary !== false;

      if (!itemId) {
        res.status(400).json({ error: 'Item inválido.' });
        return;
      }

      const sql = await ensureSchema();
      const user = req.user!;

      const existing = (await sql`
        SELECT mission_id FROM completions WHERE user_id = ${user.id} AND mission_id = ${itemId} LIMIT 1
      `) as Array<{ mission_id: string }>;

      if (existing[0]) {
        res.status(409).json({ error: 'Você já concluiu esta atividade!' });
        return;
      }

      let pointsAwarded = 15;
      let itemTitle = '';
      let itemDescription = '';

      if (type === 'mission') {
        const mRows = (await sql`
          SELECT title, description, points FROM missions WHERE id = ${itemId} AND active = true LIMIT 1
        `) as Array<{ title: string; description: string; points: number | string }>;
        if (!mRows[0]) {
          res.status(404).json({ error: 'Missão não encontrada.' });
          return;
        }
        itemTitle = mRows[0].title;
        itemDescription = mRows[0].description;
        pointsAwarded = Math.min(Math.max(Number(mRows[0].points), 5), 50);
      } else {
        const eRows = (await sql`
          SELECT title, description FROM practical_exercises WHERE id = ${itemId} AND active = true LIMIT 1
        `) as Array<{ title: string; description: string }>;
        if (!eRows[0]) {
          res.status(404).json({ error: 'Exercício não encontrado.' });
          return;
        }
        itemTitle = eRows[0].title;
        itemDescription = eRows[0].description;
      }

      const verification = await verifyPracticeCompletionWithAI({
        userId: user.id,
        itemId,
        type,
        itemTitle,
        itemDescription,
        reflectionText,
      });

      if (!verification.approved) {
        res.status(400).json({ error: verification.reason, blockedByAntiCheat: true });
        return;
      }

      const now = Date.now();
      await sql`
        INSERT INTO completions (user_id, mission_id, type, timestamp)
        VALUES (${user.id}, ${itemId}, ${type}, ${now})
      `;

      let streakIncrement = 0;
      const today = getTodayUtcDate();
      const yesterday = getYesterdayUtcDate();

      if (saveToDiary && reflectionText.length >= 20) {
        const safeText = reflectionText
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;');
        const safeTitle = itemTitle
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;');
        const formattedHtml = `<p><strong>${safeTitle}</strong></p><p>${safeText}</p>`;
        await sql`
          INSERT INTO entries (id, user_id, content, date, timestamp)
          VALUES (${crypto.randomUUID()}, ${user.id}, ${formattedHtml}, ${new Date(now).toISOString()}, ${now})
        `;
        if (user.last_entry_date !== today) {
          streakIncrement = 1;
        }
      }

      const nextStreak =
        streakIncrement > 0
          ? user.last_entry_date === yesterday
            ? Number(user.streak || 0) + 1
            : 1
          : Number(user.streak || 0);
      const nextLastEntryDate = streakIncrement > 0 ? today : user.last_entry_date;

      const updatedUsers = (await sql`
        UPDATE users
        SET points = points + ${pointsAwarded},
            streak = ${nextStreak},
            last_entry_date = ${nextLastEntryDate}
        WHERE id = ${user.id}
        RETURNING id, email, display_name, avatar_url, streak, points, last_entry_date, role, notifications_enabled, notification_time
      `) as DbUserRow[];

      await recordAuditLog({
        actionType: 'verified_completion',
        targetId: itemId,
        userId: user.id,
        status: 'approved',
        summary: `Prática verificada (${type}${verification.aiChecked ? ' + IA' : ''}): "${itemTitle}" (+${pointsAwarded} pts)`,
      });

      res.status(201).json({
        pointsAwarded,
        verificationReason: verification.reason,
        aiChecked: verification.aiChecked,
        user: mapUserProfile(updatedUsers[0]),
      });
    } catch (err) {
      handleRouteError(res, err, 'Erro ao concluir atividade.');
    }
  });

  // --- Blog Posts & Comments ---
  app.get('/api/posts', async (req: Request, res: Response) => {
    try {
      if (!process.env['DATABASE_URL']) {
        res.json({ posts: [] });
        return;
      }
      const sql = await ensureSchema();
      const category = typeof req.query['category'] === 'string' ? req.query['category'] : 'Tudo';
      const limitVal = Math.min(Math.max(Number(req.query['limit'] || 50), 1), 100);
      const offsetVal = Math.max(Number(req.query['offset'] || 0), 0);

      const rows = (category && category !== 'Tudo'
        ? await sql`
            SELECT id, title, excerpt, content, category, date, timestamp, image_url
            FROM posts
            WHERE category = ${category}
            ORDER BY timestamp DESC
            LIMIT ${limitVal} OFFSET ${offsetVal}
          `
        : await sql`
            SELECT id, title, excerpt, content, category, date, timestamp, image_url
            FROM posts
            ORDER BY timestamp DESC
            LIMIT ${limitVal} OFFSET ${offsetVal}
          `) as Array<{
        id: string;
        title: string;
        excerpt: string;
        content: string;
        category: string;
        date: string;
        timestamp: string | number;
        image_url: string | null;
      }>;

      res.json({
        posts: rows.map((r) => ({
          id: r.id,
          title: r.title,
          excerpt: r.excerpt,
          content: r.content,
          category: r.category,
          date: r.date,
          timestamp: Number(r.timestamp),
          imageUrl: r.image_url || undefined,
        })),
      });
    } catch (err) {
      handleRouteError(res, err, 'Erro ao buscar artigos.');
    }
  });

  app.post('/api/posts', checkOrigin, requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const id = typeof req.body?.id === 'string' && req.body.id ? req.body.id : crypto.randomUUID();
      const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 500) : '';
      const excerpt = typeof req.body?.excerpt === 'string' ? req.body.excerpt.trim().slice(0, 2000) : '';
      const content = typeof req.body?.content === 'string' ? req.body.content.trim() : '';
      const category = typeof req.body?.category === 'string' ? req.body.category.trim().slice(0, 100) : 'Ciência';
      const imageUrl = typeof req.body?.imageUrl === 'string' ? req.body.imageUrl.trim().slice(0, 1000) : null;
      const timestamp = Number(req.body?.timestamp ?? Date.now());
      const date = typeof req.body?.date === 'string' && req.body.date ? req.body.date : formatPtBrDate(timestamp);

      if (!title || !content) {
        res.status(400).json({ error: 'Título e conteúdo são obrigatórios.' });
        return;
      }

      const sql = await ensureSchema();
      await sql`
        INSERT INTO posts (id, title, excerpt, content, category, date, timestamp, image_url)
        VALUES (${id}, ${title}, ${excerpt}, ${content}, ${category}, ${date}, ${timestamp}, ${imageUrl})
        ON CONFLICT (id) DO UPDATE SET
          title = EXCLUDED.title,
          excerpt = EXCLUDED.excerpt,
          content = EXCLUDED.content,
          category = EXCLUDED.category,
          date = EXCLUDED.date,
          timestamp = EXCLUDED.timestamp,
          image_url = EXCLUDED.image_url
      `;

      res.status(201).json({
        post: { id, title, excerpt, content, category, date, timestamp, imageUrl: imageUrl || undefined },
      });
    } catch (err) {
      handleRouteError(res, err, 'Erro ao salvar artigo.');
    }
  });

  app.delete('/api/posts/:id', checkOrigin, requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const sql = await ensureSchema();
      await sql`DELETE FROM posts WHERE id = ${String(req.params['id'] || '')}`;
      res.json({ ok: true });
    } catch (err) {
      handleRouteError(res, err, 'Erro ao excluir artigo.');
    }
  });

  app.get('/api/posts/:postId/comments', async (req: Request, res: Response) => {
    try {
      if (!process.env['DATABASE_URL']) {
        res.json({ comments: [] });
        return;
      }
      const sql = await ensureSchema();
      const postId = String(req.params['postId'] || '');
      const rows = (await sql`
        SELECT id, user_id, user_name, content, timestamp
        FROM post_comments
        WHERE post_id = ${postId}
        ORDER BY timestamp DESC
        LIMIT 100
      `) as Array<{
        id: string;
        user_id: string;
        user_name: string;
        content: string;
        timestamp: string | number;
      }>;

      res.json({
        comments: rows.map((r) => ({
          id: r.id,
          userId: r.user_id,
          userName: r.user_name,
          content: r.content,
          timestamp: Number(r.timestamp),
        })),
      });
    } catch (err) {
      handleRouteError(res, err, 'Erro ao carregar comentários.');
    }
  });

  app.post('/api/posts/:postId/comments', checkOrigin, requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const postId = String(req.params['postId'] || '');
      const content = typeof req.body?.content === 'string' ? req.body.content.trim().slice(0, 2000) : '';
      if (!postId || !content) {
        res.status(400).json({ error: 'Comentário inválido.' });
        return;
      }

      const sql = await ensureSchema();
      const user = req.user!;
      const id = crypto.randomUUID();
      const timestamp = Date.now();

      await sql`
        INSERT INTO post_comments (id, post_id, user_id, user_name, content, timestamp)
        VALUES (${id}, ${postId}, ${user.id}, ${user.display_name}, ${content}, ${timestamp})
      `;

      res.status(201).json({
        comment: { id, userId: user.id, userName: user.display_name, content, timestamp },
      });
    } catch (err) {
      handleRouteError(res, err, 'Erro ao postar comentário.');
    }
  });

  // --- Global Achievements ---
  app.get('/api/achievements', async (_req: Request, res: Response) => {
    try {
      if (!process.env['DATABASE_URL']) {
        res.json({ achievements: [] });
        return;
      }
      const sql = await ensureSchema();
      const rows = (await sql`
        SELECT id, name, desc_text, icon, rule_type, threshold, active, timestamp
        FROM global_achievements
        ORDER BY timestamp DESC
      `) as Array<{
        id: string;
        name: string;
        desc_text: string;
        icon: string;
        rule_type: string | null;
        threshold: number | string | null;
        active: boolean;
        timestamp: string | number;
      }>;

      res.json({
        achievements: rows.map((r) => ({
          id: r.id,
          name: r.name,
          desc: r.desc_text,
          icon: r.icon,
          ruleType: r.rule_type || 'points',
          threshold: Number(r.threshold ?? 100),
          active: Boolean(r.active),
          timestamp: Number(r.timestamp),
        })),
      });
    } catch (err) {
      handleRouteError(res, err, 'Erro ao carregar conquistas.');
    }
  });

  app.post('/api/achievements', checkOrigin, requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const id = crypto.randomUUID();
      const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 200) : '';
      const desc = typeof req.body?.desc === 'string' ? req.body.desc.trim().slice(0, 1000) : '';
      const icon = typeof req.body?.icon === 'string' ? req.body.icon.trim().slice(0, 20) : '🌱';
      const validRules: AchievementRuleType[] = ['entries_count', 'streak', 'points', 'completions_count'];
      const ruleType = validRules.includes(req.body?.ruleType) ? (req.body.ruleType as AchievementRuleType) : 'points';
      const threshold = Math.min(Math.max(Math.round(Number(req.body?.threshold ?? 100)), 1), 10000);
      const timestamp = Date.now();
      if (!name || !desc) {
        res.status(400).json({ error: 'Nome e descrição são obrigatórios.' });
        return;
      }

      const sql = await ensureSchema();
      await sql`
        INSERT INTO global_achievements (id, name, desc_text, icon, rule_type, threshold, active, timestamp)
        VALUES (${id}, ${name}, ${desc}, ${icon}, ${ruleType}, ${threshold}, true, ${timestamp})
      `;
      res.status(201).json({
        achievement: { id, name, desc, icon, ruleType, threshold, active: true, timestamp },
      });
    } catch (err) {
      handleRouteError(res, err, 'Erro ao salvar conquista.');
    }
  });

  app.delete('/api/achievements/:id', checkOrigin, requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const sql = await ensureSchema();
      await sql`DELETE FROM global_achievements WHERE id = ${String(req.params['id'] || '')}`;
      res.json({ ok: true });
    } catch (err) {
      handleRouteError(res, err, 'Erro ao excluir conquista.');
    }
  });

  // --- AI Autonomous System Controller Routes (Admin) ---
  app.get('/api/ai/autopilot/status', requireAuth, requireAdmin, async (_req: AuthRequest, res: Response) => {
    try {
      const sql = await ensureSchema();
      const [config, logs, pCount, mCount, eCount, aCount] = await Promise.all([
        getAutopilotConfig(),
        getRecentAuditLogs(25),
        sql`SELECT COUNT(*)::int AS count FROM posts`,
        sql`SELECT COUNT(*)::int AS count FROM missions WHERE active = true`,
        sql`SELECT COUNT(*)::int AS count FROM practical_exercises WHERE active = true`,
        sql`SELECT COUNT(*)::int AS count FROM global_achievements WHERE active = true`,
      ]);

      res.json({
        config,
        logs,
        counts: {
          posts: Number((pCount as Array<{ count: number }>)[0]?.count ?? 0),
          activeMissions: Number((mCount as Array<{ count: number }>)[0]?.count ?? 0),
          activeExercises: Number((eCount as Array<{ count: number }>)[0]?.count ?? 0),
          activeAchievements: Number((aCount as Array<{ count: number }>)[0]?.count ?? 0),
        },
      });
    } catch (err) {
      handleRouteError(res, err, 'Erro ao carregar estado do controlador IA.');
    }
  });

  app.patch('/api/ai/autopilot/config', checkOrigin, requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const updated = await saveAutopilotConfig(req.body || {});
      await recordAuditLog({
        actionType: 'ai_config_update',
        userId: req.user!.id,
        status: 'info',
        summary: `Configuração autônoma atualizada (Autopilot: ${updated.enabled ? 'Ativo' : 'Pausado'}, Anti-burla: ${updated.antiCheatStrict ? 'Rigoroso' : 'Padrão'}).`,
      });
      res.json({ config: updated });
    } catch (err) {
      handleRouteError(res, err, 'Erro ao atualizar configuração autônoma.');
    }
  });

  app.post('/api/ai/autopilot/run', checkOrigin, requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const result = await runAutopilotCycle('manual', true);
      const [config, logs] = await Promise.all([getAutopilotConfig(), getRecentAuditLogs(25)]);
      res.json({ ...result, config, logs });
    } catch (err) {
      handleRouteError(res, err, 'Erro ao executar ciclo autônomo da IA.');
    }
  });

  // --- Contact Messages ---
  app.post('/api/contacts', checkOrigin, async (req: Request, res: Response) => {
    try {
      const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 200) : '';
      const email = typeof req.body?.email === 'string' ? req.body.email.trim().slice(0, 200) : '';
      const message = typeof req.body?.message === 'string' ? req.body.message.trim().slice(0, 5000) : '';
      if (!name || !email || !message) {
        res.status(400).json({ error: 'Preencha todos os campos.' });
        return;
      }

      const sql = await ensureSchema();
      const id = crypto.randomUUID();
      const timestamp = Date.now();
      await sql`
        INSERT INTO contacts (id, name, email, message, timestamp, read)
        VALUES (${id}, ${name}, ${email}, ${message}, ${timestamp}, false)
      `;
      res.status(201).json({ ok: true });
    } catch (err) {
      handleRouteError(res, err, 'Erro ao enviar mensagem.');
    }
  });

  app.get('/api/contacts', requireAuth, requireAdmin, async (_req: AuthRequest, res: Response) => {
    try {
      const sql = await ensureSchema();
      const rows = (await sql`
        SELECT id, name, email, message, timestamp, read
        FROM contacts
        ORDER BY timestamp DESC
      `) as Array<{
        id: string;
        name: string;
        email: string;
        message: string;
        timestamp: string | number;
        read: boolean;
      }>;

      res.json({
        messages: rows.map((r) => ({
          id: r.id,
          name: r.name,
          email: r.email,
          message: r.message,
          timestamp: Number(r.timestamp),
          read: Boolean(r.read),
        })),
      });
    } catch (err) {
      handleRouteError(res, err, 'Erro ao carregar mensagens.');
    }
  });

  app.patch('/api/contacts/:id/read', checkOrigin, requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const sql = await ensureSchema();
      await sql`UPDATE contacts SET read = true WHERE id = ${String(req.params['id'] || '')}`;
      res.json({ ok: true });
    } catch (err) {
      handleRouteError(res, err, 'Erro ao atualizar mensagem.');
    }
  });

  app.delete('/api/contacts/:id', checkOrigin, requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const sql = await ensureSchema();
      await sql`DELETE FROM contacts WHERE id = ${String(req.params['id'] || '')}`;
      res.json({ ok: true });
    } catch (err) {
      handleRouteError(res, err, 'Erro ao excluir mensagem.');
    }
  });

  // --- Cloudflare Workers AI Route (Rate-Limited) ---
  const aiRateMap = new Map<string, number[]>();
  app.post('/api/ai/generate', checkOrigin, requireAuth, async (req: AuthRequest, res: Response) => {
    const accountId = process.env['CLOUDFLARE_ACCOUNT_ID'];
    const apiToken = process.env['CLOUDFLARE_API_TOKEN'];
    if (!accountId || !apiToken) {
      res.status(500).json({
        error: 'CLOUDFLARE_ACCOUNT_ID ou CLOUDFLARE_API_TOKEN não configurados em Settings > Secrets.',
      });
      return;
    }

    const user = req.user!;
    const now = Date.now();
    const hourWindow = 60 * 60 * 1000;
    const maxCalls = user.role === 'admin' ? 150 : 25;
    const history = (aiRateMap.get(user.id) || []).filter((ts) => now - ts < hourWindow);
    if (history.length >= maxCalls) {
      res.status(429).json({ error: 'Limite horário de solicitações à IA atingido. Tente novamente mais tarde.' });
      return;
    }
    history.push(now);
    aiRateMap.set(user.id, history);

    try {
      const contents = typeof req.body?.contents === 'string' ? req.body.contents : '';
      const config = req.body?.config as { responseMimeType?: string; responseSchema?: unknown } | undefined;
      if (!contents.trim() || contents.length > 15000) {
        res.status(400).json({ error: 'Prompt inválido.' });
        return;
      }

      const rawModel = process.env['CLOUDFLARE_AI_MODEL'] || '@cf/meta/llama-3.1-8b-instruct';
      const preferredModel = /^@(cf|hf)\/[a-zA-Z0-9_.-]+(?:\/[a-zA-Z0-9_.-]+)+$/.test(rawModel)
        ? rawModel
        : '@cf/meta/llama-3.1-8b-instruct';
      const fallbackModel = '@cf/meta/llama-3.1-8b-instruct';
      const candidateModels = preferredModel === fallbackModel
        ? [preferredModel]
        : [preferredModel, fallbackModel];

      const wantsJson = config?.responseMimeType === 'application/json';
      const systemPrompt = wantsJson
        ? 'Você é um assistente de bem-estar e gratidão em português brasileiro. Responda EXCLUSIVAMENTE com JSON válido preenchido com valores reais (nunca retorne definições de schema como "type" ou "properties"), sem texto extra ou markdown.'
        : 'Você é um mentor acolhedor de bem-estar e gratidão em português brasileiro. Seja positivo, conciso e inspirador.';

      const userPrompt =
        wantsJson && config?.responseSchema
          ? `${contents}\n\nFormato JSON esperado (preencha cada campo com valores reais):\n${JSON.stringify(buildSchemaExample(config.responseSchema), null, 2)}`
          : contents;

      let cfData: {
        success?: boolean;
        errors?: Array<{ message?: string }>;
        result?: { response?: unknown };
      } | null = null;
      let lastErrMsg = 'Falha na chamada ao Cloudflare Workers AI.';

      for (let i = 0; i < candidateModels.length; i += 1) {
        const model = candidateModels[i];
        const cfResponse = await fetch(
          `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/run/${model}`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${apiToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              messages: [
                { role: 'system', content: systemPrompt },
                { role: 'user', content: userPrompt },
              ],
              max_tokens: 1800,
            }),
          },
        );

        const parsed = (await cfResponse.json()) as {
          success?: boolean;
          errors?: Array<{ message?: string }>;
          result?: { response?: unknown };
        };

        if (cfResponse.ok && parsed.success !== false) {
          cfData = parsed;
          break;
        }

        lastErrMsg = parsed.errors?.[0]?.message || 'Falha na chamada ao Cloudflare Workers AI.';
        const isPlanOrModelError =
          /free plan|upgrade to access|no such model|not available/i.test(lastErrMsg);
        if (!isPlanOrModelError || i === candidateModels.length - 1) {
          throw new Error(lastErrMsg);
        }
      }

      if (!cfData) {
        throw new Error(lastErrMsg);
      }

      const rawResult = cfData.result?.response;
      let text = typeof rawResult === 'string' ? rawResult : JSON.stringify(rawResult ?? '');
      if (wantsJson) {
        text = extractJsonText(text);
      }

      res.json({ text });
    } catch (err) {
      console.error('Cloudflare Workers AI error:', err);
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Erro ao gerar conteúdo com Cloudflare Workers AI.',
      });
    }
  });

  // --- Vite Middleware (Dev) or Static Assets (Prod) ---
  if (!process.env['VERCEL'] && process.env['NODE_ENV'] === 'production') {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get(/.*/, (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else if (!process.env['VERCEL']) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        host: HOST,
        port: PORT,
        allowedHosts: true,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

}

// Vercel imports this app from api/[...path].ts. The promise ensures all
// middleware and routes are registered before a request is dispatched.
export const appReady = configureApp();
export { app };

// Keep the same Express server for local development and traditional hosting.
if (!process.env['VERCEL']) {
  appReady.then(() => {
    app.listen(PORT, HOST, () => {
      console.log(`Server running at http://${HOST}:${PORT}`);
      scheduleAutopilot();
    });
  }).catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}
