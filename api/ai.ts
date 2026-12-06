import { authenticateRequest, assertSameOrigin, getPool, sendJson } from "./_lib/server";

const DEFAULT_MODEL = process.env.CLOUDFLARE_AI_MODEL || "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
const MAX_INPUT_CHARS = 20000;
const MAX_OUTPUT_TOKENS = 8192;

function normalizeJsonSchema(value: any): any {
  if (Array.isArray(value)) return value.map(normalizeJsonSchema);
  if (!value || typeof value !== "object") return value;

  const normalized: Record<string, any> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (key === "type" && typeof entry === "string") {
      normalized[key] = entry.toLowerCase();
    } else {
      normalized[key] = normalizeJsonSchema(entry);
    }
  }
  return normalized;
}

function getInstruction(value: any): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value?.parts)) {
    return value.parts.map((part: any) => typeof part?.text === "string" ? part.text : "").filter(Boolean).join("\n");
  }
  return "";
}

function boundedNumber(value: unknown, fallback: number, min: number, max: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.min(Math.max(parsed, min), max) : fallback;
}

export default async function handler(req: any, res: any) {
  try {
    if (req.method !== "POST") return sendJson(res, 405, { error: "Método não permitido." });
    assertSameOrigin(req);

    const principal = await authenticateRequest(req, true);
    const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
    const apiToken = process.env.CLOUDFLARE_AI_API_TOKEN || process.env.CLOUDFLARE_API_TOKEN;

    if (!accountId || !apiToken) {
      return sendJson(res, 503, { error: "A integração Cloudflare Workers AI ainda não está configurada no servidor." });
    }

    const body = req.body || {};
    const contents = typeof body.contents === "string" ? body.contents : "";
    if (!contents.trim() || contents.length > MAX_INPUT_CHARS) {
      return sendJson(res, 400, { error: "O pedido deve conter texto com até 20.000 caracteres." });
    }

    const quota = principal.isAdmin ? 200 : 25;
    const usage = await getPool().query(
      `INSERT INTO ai_usage (user_id, usage_date, request_count)
       VALUES ($1, CURRENT_DATE, 1)
       ON CONFLICT (user_id, usage_date)
       DO UPDATE SET request_count = ai_usage.request_count + 1
       WHERE ai_usage.request_count < $2
       RETURNING request_count`,
      [principal.appUid, quota],
    );
    if (!usage.rowCount) {
      return sendJson(res, 429, {
        error: "Atingiste o limite diário de reflexões com IA. Volta amanhã.",
        code: "AI_DAILY_LIMIT",
      });
    }

    const suppliedConfig = body.config && typeof body.config === "object" ? body.config : {};
    const systemInstruction = getInstruction(suppliedConfig.systemInstruction);
    const messages = [
      {
        role: "system",
        content: systemInstruction || "És um assistente útil do Diário da Gratidão. Responde em português claro, natural e acolhedor. Segue rigorosamente o formato solicitado pelo utilizador.",
      },
      { role: "user", content: contents },
    ];

    const payload: Record<string, any> = {
      messages,
      stream: false,
      temperature: boundedNumber(suppliedConfig.temperature, 0.6, 0, 2),
      max_tokens: boundedNumber(suppliedConfig.maxOutputTokens, 4096, 128, MAX_OUTPUT_TOKENS),
    };

    if (suppliedConfig.topP !== undefined) payload.top_p = boundedNumber(suppliedConfig.topP, 0.9, 0.001, 1);
    if (suppliedConfig.topK !== undefined) payload.top_k = Math.round(boundedNumber(suppliedConfig.topK, 40, 1, 50));

    if (suppliedConfig.responseMimeType === "application/json") {
      if (suppliedConfig.responseSchema && typeof suppliedConfig.responseSchema === "object") {
        payload.response_format = {
          type: "json_schema",
          json_schema: normalizeJsonSchema(suppliedConfig.responseSchema),
        };
      } else {
        payload.response_format = { type: "json_object" };
      }
    }

    const endpoint = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/run/${DEFAULT_MODEL}`;
    const upstream = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(55000),
    });

    const envelope = await upstream.json().catch(() => null);
    if (!upstream.ok || envelope?.success === false) {
      const cloudflareMessage = Array.isArray(envelope?.errors)
        ? envelope.errors.map((item: any) => item?.message).filter(Boolean).join("; ")
        : "";
      console.error("Cloudflare Workers AI request failed:", upstream.status, cloudflareMessage || "upstream error");
      return sendJson(res, 502, {
        error: upstream.status === 401 || upstream.status === 403
          ? "A Cloudflare recusou o acesso à IA. Confirma se o token tem a permissão Workers AI Read."
          : "A Cloudflare não conseguiu gerar a resposta neste momento.",
        code: "CLOUDFLARE_AI_ERROR",
      });
    }

    const result = envelope?.result ?? envelope;
    const generated = result?.choices?.[0]?.message?.content ?? result?.response;
    const text = typeof generated === "string"
      ? generated
      : generated && typeof generated === "object"
        ? JSON.stringify(generated)
        : "";

    if (!text) {
      console.error("Cloudflare Workers AI returned an empty response.");
      return sendJson(res, 502, { error: "A IA devolveu uma resposta vazia. Tenta novamente.", code: "AI_EMPTY_RESPONSE" });
    }

    return sendJson(res, 200, { text, model: result?.model || DEFAULT_MODEL });
  } catch (error: any) {
    const status = Number(error?.statusCode) || 500;
    if (status >= 500) console.error("API AI error:", error?.message || "unknown error");
    return sendJson(res, status, {
      error: status >= 500 ? "Não foi possível gerar a resposta com IA agora." : error?.message || "Pedido inválido.",
      code: error?.code || "AI_REQUEST_FAILED",
    });
  }
}
