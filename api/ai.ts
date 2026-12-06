import { GoogleGenAI } from "@google/genai";
import { authenticateRequest, assertSameOrigin, getPool, sendJson } from "./_lib/server";

const ALLOWED_MODELS = new Set([
  "gemini-3-flash-preview",
  "gemini-2.5-flash",
]);

const ALLOWED_CONFIG_KEYS = new Set([
  "temperature",
  "topP",
  "topK",
  "maxOutputTokens",
  "responseMimeType",
  "responseSchema",
  "systemInstruction",
  "stopSequences",
  "thinkingConfig",
]);

export default async function handler(req: any, res: any) {
  try {
    if (req.method !== "POST") return sendJson(res, 405, { error: "Método não permitido." });
    assertSameOrigin(req);

    const principal = await authenticateRequest(req, true);
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return sendJson(res, 503, { error: "A geração por IA ainda não está configurada no servidor." });
    }

    const body = req.body || {};
    const model = typeof body.model === "string" ? body.model : "gemini-3-flash-preview";
    const contents = typeof body.contents === "string" ? body.contents : "";

    if (!ALLOWED_MODELS.has(model)) {
      return sendJson(res, 400, { error: "Modelo de IA não permitido." });
    }
    if (!contents.trim() || contents.length > 20000) {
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
    const config: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(suppliedConfig)) {
      if (ALLOWED_CONFIG_KEYS.has(key)) config[key] = value;
    }
    const requestedTokens = Number(config.maxOutputTokens || 4096);
    config.maxOutputTokens = Math.min(Math.max(requestedTokens, 128), 8192);

    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model,
      contents,
      config: config as any,
    });

    return sendJson(res, 200, { text: response.text || "" });
  } catch (error: any) {
    const status = Number(error?.statusCode) || 500;
    if (status >= 500) console.error("API AI error:", error?.message || "unknown error");
    return sendJson(res, status, {
      error: status >= 500 ? "Não foi possível gerar a reflexão agora." : error?.message || "Pedido inválido.",
      code: error?.code || "AI_REQUEST_FAILED",
    });
  }
}
