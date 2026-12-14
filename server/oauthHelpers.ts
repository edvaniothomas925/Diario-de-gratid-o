import crypto from 'node:crypto';

const STATE_TTL_MS = 10 * 60 * 1000;
const MAX_PENDING_STATES = 1000;
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const SESSION_TTL_SHORT_MS = 24 * 60 * 60 * 1000;

interface PendingStateEntry {
  nonceHash: string;
  expiresAt: number;
  rememberMe: boolean;
}

const globalStore = globalThis as typeof globalThis & {
  __oauthPendingStates?: Map<string, PendingStateEntry>;
};

const pendingStates = (globalStore.__oauthPendingStates ??= new Map());

export const STATE_COOKIE_NAME = 'oauth_state_nonce';
export const SESSION_COOKIE_NAME = 'oauth_session';

export function getAppUrl(): string {
  const raw = process.env['APP_URL'] || 'http://localhost:3000';
  return raw.replace(/\/+$/, '');
}

export function getExpectedOrigin(): string {
  return new URL(getAppUrl()).origin;
}

export function isAllowedRequestOrigin(
  originHeader: string | undefined,
  hostHeader?: string | undefined,
  forwardedProto?: string | undefined,
): boolean {
  if (!originHeader) return false;
  if (process.env['APP_URL'] && originHeader === getExpectedOrigin()) {
    return true;
  }
  if (hostHeader) {
    const proto = forwardedProto === 'https' ? 'https' : 'http';
    if (originHeader === `${proto}://${hostHeader}` || originHeader === `https://${hostHeader}`) {
      return true;
    }
  }
  return !process.env['APP_URL'] && !hostHeader && originHeader === 'http://localhost:3000';
}

export function getRedirectUri(
  callbackPath = '/auth/callback',
  hostHeader?: string,
  forwardedProto?: string,
): string {
  const envUrl = process.env['APP_URL'];
  if (envUrl && /^https?:\/\//i.test(envUrl)) {
    return `${envUrl.replace(/\/+$/, '')}${callbackPath}`;
  }
  if (hostHeader) {
    const proto = forwardedProto === 'https' || hostHeader.endsWith('.run.app' || '.vercel.app') ? 'https' : 'http';
    return `${proto}://${hostHeader}${callbackPath}`;
  }
  return `${getAppUrl()}${callbackPath}`;
}

export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export function createOAuthState(rememberMe = true): { state: string; nonce: string } {
  const now = Date.now();
  for (const [key, entry] of pendingStates.entries()) {
    if (entry.expiresAt <= now) pendingStates.delete(key);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldestKey = pendingStates.keys().next().value;
    if (!oldestKey) break;
    pendingStates.delete(oldestKey);
  }
  const state = crypto.randomBytes(32).toString('hex');
  const nonce = crypto.randomBytes(32).toString('hex');
  pendingStates.set(state, {
    nonceHash: sha256Hex(nonce),
    expiresAt: now + STATE_TTL_MS,
    rememberMe,
  });
  return { state, nonce };
}

export function consumeOAuthState(
  incomingState: string | undefined,
  cookieNonce: string | undefined,
): { valid: boolean; rememberMe: boolean } {
  if (!incomingState || !cookieNonce) return { valid: false, rememberMe: true };
  const entry = pendingStates.get(incomingState);
  if (!entry) return { valid: false, rememberMe: true };
  pendingStates.delete(incomingState);
  if (entry.expiresAt <= Date.now()) return { valid: false, rememberMe: entry.rememberMe };

  const expectedBuf = Buffer.from(entry.nonceHash, 'utf8');
  const actualBuf = Buffer.from(sha256Hex(cookieNonce), 'utf8');
  const valid =
    expectedBuf.length === actualBuf.length &&
    crypto.timingSafeEqual(expectedBuf, actualBuf);
  return { valid, rememberMe: entry.rememberMe };
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const actualBuf = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  return actualBuf.length === expectedBuf.length && crypto.timingSafeEqual(actualBuf, expectedBuf);
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderOAuthCallbackHtml(
  success: boolean,
  errorMessage?: string,
): string {
  const payload = success
    ? { type: 'OAUTH_AUTH_SUCCESS' }
    : { type: 'OAUTH_AUTH_ERROR', error: errorMessage || 'Authentication failed' };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const titleText = success
    ? 'Autenticação concluída!'
    : 'Não foi possível concluir o login';
  const statusText = success
    ? 'Você já está conectado. Esta janela será fechada automaticamente para você voltar ao Diário da Gratidão.'
    : escapeHtml(
        errorMessage ||
          'Ocorreu um problema na autenticação. Feche esta janela e tente novamente no Diário da Gratidão.',
      );

  return `<!doctype html>
<html lang="pt-BR">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Autenticação Google</title>
    <style>
      body {
        margin: 0;
        min-height: 100vh;
        display: flex;
        align-items: center;
        justify-content: center;
        background: #0b1120;
        color: #f1f5f9;
        font-family: system-ui, -apple-system, sans-serif;
        padding: 24px;
        text-align: center;
      }
      .card {
        max-width: 400px;
        background: #111827;
        border: 1px solid #1e293b;
        border-radius: 20px;
        padding: 28px 24px;
      }
      h1 { font-size: 18px; margin: 0 0 10px; }
      p { font-size: 14px; color: #94a3b8; line-height: 1.5; margin: 0 0 20px; }
      button {
        background: #2ec4b6;
        color: #0b1120;
        border: 0;
        border-radius: 9999px;
        padding: 10px 22px;
        font-weight: 700;
        font-size: 14px;
        cursor: pointer;
      }
    </style>
  </head>
  <body>
    <div class="card">
      <h1>${titleText}</h1>
      <p>${statusText}</p>
      <button type="button" onclick="window.close()">Fechar janela</button>
    </div>
    <script>
      (function () {
        var msg = ${safeJson};
        var isSuccess = ${success ? 'true' : 'false'};
        try {
          if (window.opener && !window.opener.closed) {
            window.opener.postMessage(msg, window.location.origin);
          }
        } catch (e) {}
        try {
          if (typeof BroadcastChannel !== 'undefined') {
            var ch = new BroadcastChannel('oauth_auth_channel');
            ch.postMessage(msg);
            ch.close();
          }
        } catch (e) {}
        if (isSuccess) {
          try {
            window.close();
          } catch (e) {}
          setTimeout(function () {
            try { window.close(); } catch (e) {}
          }, 150);
        }
      })();
    </script>
  </body>
</html>`;
}
