import {
  authenticateRequest,
  assertSameOrigin,
  getPool,
  requireAdmin,
  sendJson,
} from "../_lib/server";

const MODEL = process.env.CLOUDFLARE_AI_MODEL || "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
const MAX_ITEMS = 5;
const ARTICLE_CATEGORIES = ["Ciência", "Guia", "Inspiração", "Carreira"];
const MISSION_CATEGORIES = ["Diário", "Social", "Físico", "Mental"];

type ContentDraft = {
  kind: "article" | "mission";
  title: string;
  category: string;
  excerpt: string;
  content: string;
  description: string;
  points: number;
};

function jsonSchema() {
  return {
    type: "object",
    properties: {
      summary: { type: "string" },
      items: {
        type: "array",
        items: {
          type: "object",
          properties: {
            kind: { type: "string", enum: ["article", "mission"] },
            title: { type: "string" },
            category: { type: "string" },
            excerpt: { type: "string" },
            content: { type: "string" },
            description: { type: "string" },
            points: { type: "number" },
          },
          required: ["kind", "title", "category", "excerpt", "content", "description", "points"],
          additionalProperties: false,
        },
      },
    },
    required: ["summary", "items"],
    additionalProperties: false,
  };
}

function parseGeneratedJson(value: unknown): any {
  if (typeof value !== "string") throw new Error("A IA devolveu uma resposta inválida.");
  const cleaned = value.trim().replace(/^\u0060\u0060\u0060(?:json)?\s*/i, "").replace(/\s*\u0060\u0060\u0060$/, "");
  try {
    return JSON.parse(cleaned);
  } catch {
    throw Object.assign(new Error("A IA devolveu um formato inesperado. Gera novamente."), { statusCode: 502 });
  }
}

function validateDraft(value: any): ContentDraft {
  const kind = value?.kind;
  if (kind !== "article" && kind !== "mission") {
    throw Object.assign(new Error("A IA devolveu um tipo de conteúdo inválido."), { statusCode: 502 });
  }

  const title = typeof value.title === "string" ? value.title.trim().slice(0, 160) : "";
  const category = typeof value.category === "string" ? value.category.trim() : "";
  const excerpt = typeof value.excerpt === "string" ? value.excerpt.trim().slice(0, 500) : "";
  const content = typeof value.content === "string" ? value.content.trim().slice(0, 18000) : "";
  const description = typeof value.description === "string" ? value.description.trim().slice(0, 2500) : "";
  const points = Math.round(Number(value.points));

  if (!title) throw Object.assign(new Error("Um conteúdo gerado veio sem título."), { statusCode: 502 });

  if (kind === "article") {
    if (!ARTICLE_CATEGORIES.includes(category) || !excerpt || content.length < 100) {
      throw Object.assign(new Error("A IA gerou um artigo incompleto. Gera novamente."), { statusCode: 502 });
    }
    return { kind, title, category, excerpt, content, description: "", points: 0 };
  }

  if (!MISSION_CATEGORIES.includes(category) || !description || !Number.isFinite(points) || points < 0 || points > 1000) {
    throw Object.assign(new Error("A IA gerou uma missão incompleta. Gera novamente."), { statusCode: 502 });
  }
  return { kind, title, category, excerpt: "", content: "", description, points };
}

function validatePublishedDraft(value: any): ContentDraft {
  return validateDraft(value);
}

async function generateDrafts(instruction: string) {
  const pool = getPool();
  const [posts, missions] = await Promise.all([
    pool.query("SELECT title, category FROM posts ORDER BY timestamp DESC LIMIT 20"),
    pool.query("SELECT title, category FROM missions ORDER BY timestamp DESC LIMIT 30"),
  ]);

  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  const apiToken = process.env.CLOUDFLARE_AI_API_TOKEN || process.env.CLOUDFLARE_API_TOKEN;
  if (!accountId || !apiToken) {
    throw Object.assign(new Error("A integração Cloudflare Workers AI não está configurada."), { statusCode: 503 });
  }

  const system = [
    "És o responsável editorial do Diário da Gratidão.",
    "Recebes instruções de um administrador para criar novos artigos e/ou missões para a aplicação.",
    "Responde sempre em português natural, claro e acolhedor, adequado a leitores de Angola e de países lusófonos.",
    "Cria apenas conteúdos novos. Não alteres, não publiques por tua iniciativa, não apagues nem desatives conteúdos existentes.",
    "O administrador vai rever os rascunhos antes de decidir publicá-los.",
    "Se pedirem artigos, cria artigos completos, úteis, originais e estruturados em Markdown, sem inventar estudos, estatísticas, diagnósticos ou citações.",
    "Se pedirem missões, cria desafios simples, seguros, concretos e realizáveis, com uma instrução clara e pontos proporcionais ao esforço.",
    "Não apresentes aconselhamento médico, psicológico ou financeiro como substituto de profissionais.",
    "Categorias de artigo permitidas: Ciência, Guia, Inspiração, Carreira.",
    "Categorias de missão permitidas: Diário, Social, Físico, Mental.",
    "Gera entre 1 e 5 conteúdos no total, respeitando a quantidade e os tipos pedidos. Se a instrução não indicar quantidade, gera um único conteúdo.",
    "Para cada artigo, preenche kind=article, title, category, excerpt e content. Deixa description vazio e points=0.",
    "Para cada missão, preenche kind=mission, title, category, description e points (0 a 1000). Deixa excerpt e content vazios.",
    "Devolve exclusivamente um objeto JSON com summary e items. Não incluas Markdown fora do JSON.",
  ].join("\n");

  const user = [
    "INSTRUÇÃO DO ADMINISTRADOR:",
    instruction,
    "",
    "CONTEÚDOS RECENTES PARA EVITAR REPETIÇÕES:",
    "ARTIGOS: " + JSON.stringify(posts.rows),
    "MISSÕES: " + JSON.stringify(missions.rows),
  ].join("\n");

  const upstream = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/run/${MODEL}`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
        stream: false,
        temperature: 0.65,
        max_tokens: 6000,
        response_format: { type: "json_schema", json_schema: jsonSchema() },
      }),
      signal: AbortSignal.timeout(55000),
    },
  );

  const envelope = await upstream.json().catch(() => null);
  if (!upstream.ok || envelope?.success === false) {
    const detail = Array.isArray(envelope?.errors)
      ? envelope.errors.map((item: any) => item?.message).filter(Boolean).join("; ")
      : "";
    console.error("Workers AI content assistant failed:", upstream.status, detail || "upstream error");
    throw Object.assign(new Error("A IA não conseguiu preparar os conteúdos. Tenta novamente."), { statusCode: 502 });
  }

  const result = envelope?.result ?? envelope;
  const generated = result?.choices?.[0]?.message?.content ?? result?.response;
  const parsed = parseGeneratedJson(generated);
  if (!Array.isArray(parsed?.items) || parsed.items.length < 1 || parsed.items.length > MAX_ITEMS) {
    throw Object.assign(new Error("A IA não devolveu uma lista válida de conteúdos."), { statusCode: 502 });
  }

  const items = parsed.items.map(validateDraft);
  return {
    summary: typeof parsed.summary === "string" ? parsed.summary.slice(0, 600) : "Rascunhos preparados para revisão.",
    items,
    model: result?.model || MODEL,
  };
}

async function publishDrafts(itemsInput: unknown) {
  if (!Array.isArray(itemsInput) || itemsInput.length < 1 || itemsInput.length > MAX_ITEMS) {
    throw Object.assign(new Error("Seleciona entre 1 e 5 conteúdos para publicar."), { statusCode: 400 });
  }

  const items = itemsInput.map(validatePublishedDraft);
  const pool = getPool();
  const client = await pool.connect();
  const timestamp = Date.now();
  const date = new Intl.DateTimeFormat("pt-PT", {
    day: "2-digit",
    month: "long",
    year: "numeric",
    timeZone: "Africa/Luanda",
  }).format(new Date(timestamp));

  const created: Array<{ id: string; kind: string; title: string }> = [];
  try {
    await client.query("BEGIN");
    for (const item of items) {
      if (item.kind === "article") {
        const result = await client.query(
          `INSERT INTO posts (title, excerpt, content, category, date, timestamp)
           VALUES ($1, $2, $3, $4, $5, $6)
           RETURNING id`,
          [item.title, item.excerpt, item.content, item.category, date, timestamp],
        );
        created.push({ id: String(result.rows[0].id), kind: item.kind, title: item.title });
      } else {
        const result = await client.query(
          `INSERT INTO missions (title, description, points, category, active, timestamp)
           VALUES ($1, $2, $3, $4, TRUE, $5)
           RETURNING id`,
          [item.title, item.description, item.points, item.category, timestamp],
        );
        created.push({ id: String(result.rows[0].id), kind: item.kind, title: item.title });
      }
    }
    await client.query("COMMIT");
    return created;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export default async function handler(req: any, res: any) {
  try {
    if (req.method !== "POST") return sendJson(res, 405, { error: "Método não permitido." });
    assertSameOrigin(req);

    const principal = await authenticateRequest(req, true);
    requireAdmin(principal);

    const body = req.body || {};
    if (body.mode === "generate") {
      const instruction = typeof body.instruction === "string" ? body.instruction.trim() : "";
      if (!instruction || instruction.length > 3000) {
        return sendJson(res, 400, { error: "Escreve uma instrução com até 3.000 caracteres." });
      }

      const usage = await getPool().query(
        `INSERT INTO ai_usage (user_id, usage_date, request_count)
         VALUES ($1, CURRENT_DATE, 1)
         ON CONFLICT (user_id, usage_date)
         DO UPDATE SET request_count = ai_usage.request_count + 1
         WHERE ai_usage.request_count < 200
         RETURNING request_count`,
        [principal!.appUid],
      );
      if (!usage.rowCount) {
        return sendJson(res, 429, { error: "Atingiste o limite diário de 200 pedidos de IA para administração." });
      }

      const plan = await generateDrafts(instruction);
      return sendJson(res, 200, plan);
    }

    if (body.mode === "publish") {
      const created = await publishDrafts(body.items);
      return sendJson(res, 201, { created });
    }

    return sendJson(res, 400, { error: "Modo de operação inválido." });
  } catch (error: any) {
    const status = Number(error?.statusCode) || 500;
    if (status >= 500) console.error("Admin content assistant error:", error?.message || "unknown error");
    return sendJson(res, status, {
      error: status >= 500 ? error?.message || "Não foi possível concluir a operação de conteúdo." : error?.message || "Pedido inválido.",
      code: error?.code || "ADMIN_CONTENT_FAILED",
    });
  }
}
