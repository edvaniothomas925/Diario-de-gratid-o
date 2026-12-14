import crypto from 'node:crypto';
import { ensureSchema } from './db.ts';

export interface AutopilotConfig {
  enabled: boolean;
  autoArticles: boolean;
  autoMissions: boolean;
  autoExercises: boolean;
  autoAchievements: boolean;
  antiCheatStrict: boolean;
  lastRunAt: number;
  lastSummary: string;
}

const DEFAULT_CONFIG: AutopilotConfig = {
  enabled: true,
  autoArticles: true,
  autoMissions: true,
  autoExercises: true,
  autoAchievements: true,
  antiCheatStrict: true,
  lastRunAt: 0,
  lastSummary: 'Controlador autônomo pronto para gerenciar o sistema.',
};

const CONFIG_KEY = 'ai_autopilot_config_v1';
const AUTOPILOT_INTERVAL_MS = 12 * 60 * 60 * 1000;
let isCycleRunning = false;

export type AchievementRuleType = 'entries_count' | 'streak' | 'points' | 'completions_count';

export interface EvaluatedAchievement {
  id: string;
  name: string;
  desc: string;
  icon: string;
  ruleType: AchievementRuleType;
  threshold: number;
  progress: number;
  earned: boolean;
}

export function stripHtml(input: string): string {
  return input
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function repairJsonStringLiterals(input: string): string {
  let out = '';
  let inString = false;
  let escaped = false;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (inString) {
      if (escaped) {
        out += ch;
        escaped = false;
      } else if (ch === '\\') {
        out += ch;
        escaped = true;
      } else if (ch === '"') {
        out += ch;
        inString = false;
      } else if (ch === '\n') {
        out += '\\n';
      } else if (ch === '\r') {
        out += '\\r';
      } else if (ch === '\t') {
        out += '\\t';
      } else {
        out += ch;
      }
    } else {
      if (ch === '"') inString = true;
      out += ch;
    }
  }
  return out;
}

function extractJsonObject(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  let candidate = fenced && fenced[1] ? fenced[1].trim() : trimmed;
  if (!(candidate.startsWith('{') && candidate.endsWith('}'))) {
    const first = candidate.indexOf('{');
    const last = candidate.lastIndexOf('}');
    if (first !== -1 && last > first) {
      candidate = candidate.slice(first, last + 1);
    }
  }
  return repairJsonStringLiterals(candidate);
}

export async function runWorkersAIJson<T>(systemPrompt: string, userPrompt: string, maxTokens = 1400): Promise<T | null> {
  const accountId = process.env['CLOUDFLARE_ACCOUNT_ID'];
  const apiToken = process.env['CLOUDFLARE_API_TOKEN'];
  if (!accountId || !apiToken) return null;

  const rawModel = process.env['CLOUDFLARE_AI_MODEL'] || '@cf/meta/llama-3.1-8b-instruct';
  const preferredModel = /^@(cf|hf)\/[a-zA-Z0-9_.-]+(?:\/[a-zA-Z0-9_.-]+)+$/.test(rawModel)
    ? rawModel
    : '@cf/meta/llama-3.1-8b-instruct';
  const fallbackModel = '@cf/meta/llama-3.1-8b-instruct';
  const candidateModels =
    preferredModel === fallbackModel ? [preferredModel] : [preferredModel, fallbackModel];

  for (let i = 0; i < candidateModels.length; i += 1) {
    const model = candidateModels[i];
    try {
      const resp = await fetch(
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
            max_tokens: maxTokens,
          }),
        },
      );

      const parsed = (await resp.json()) as {
        success?: boolean;
        errors?: Array<{ message?: string }>;
        result?: { response?: unknown };
      };

      if (resp.ok && parsed.success !== false) {
        const rawText =
          typeof parsed.result?.response === 'string'
            ? parsed.result.response
            : JSON.stringify(parsed.result?.response ?? '');
        const jsonText = extractJsonObject(rawText);
        return JSON.parse(jsonText) as T;
      }

      const errMsg = parsed.errors?.[0]?.message || '';
      const isModelIssue = /free plan|upgrade to access|no such model|not available/i.test(errMsg);
      if (!isModelIssue || i === candidateModels.length - 1) {
        console.warn('Workers AI controller error:', errMsg || resp.status);
        return null;
      }
    } catch (err) {
      console.warn('Workers AI call failed:', err);
    }
  }
  return null;
}

export async function getAutopilotConfig(): Promise<AutopilotConfig> {
  if (!process.env['DATABASE_URL']) return { ...DEFAULT_CONFIG };
  const sql = await ensureSchema();
  const rows = (await sql`SELECT value FROM app_meta WHERE key = ${CONFIG_KEY} LIMIT 1`) as Array<{ value: string }>;
  if (!rows[0]) {
    await sql`
      INSERT INTO app_meta (key, value)
      VALUES (${CONFIG_KEY}, ${JSON.stringify(DEFAULT_CONFIG)})
      ON CONFLICT (key) DO NOTHING
    `;
    return { ...DEFAULT_CONFIG };
  }
  try {
    return { ...DEFAULT_CONFIG, ...(JSON.parse(rows[0].value) as Partial<AutopilotConfig>) };
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

export async function saveAutopilotConfig(partial: Partial<AutopilotConfig>): Promise<AutopilotConfig> {
  const current = await getAutopilotConfig();
  const next: AutopilotConfig = {
    enabled: typeof partial.enabled === 'boolean' ? partial.enabled : current.enabled,
    autoArticles: typeof partial.autoArticles === 'boolean' ? partial.autoArticles : current.autoArticles,
    autoMissions: typeof partial.autoMissions === 'boolean' ? partial.autoMissions : current.autoMissions,
    autoExercises: typeof partial.autoExercises === 'boolean' ? partial.autoExercises : current.autoExercises,
    autoAchievements:
      typeof partial.autoAchievements === 'boolean' ? partial.autoAchievements : current.autoAchievements,
    antiCheatStrict:
      typeof partial.antiCheatStrict === 'boolean' ? partial.antiCheatStrict : current.antiCheatStrict,
    lastRunAt: typeof partial.lastRunAt === 'number' ? partial.lastRunAt : current.lastRunAt,
    lastSummary: typeof partial.lastSummary === 'string' ? partial.lastSummary : current.lastSummary,
  };
  const sql = await ensureSchema();
  await sql`
    INSERT INTO app_meta (key, value)
    VALUES (${CONFIG_KEY}, ${JSON.stringify(next)})
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value
  `;
  return next;
}

export async function recordAuditLog(params: {
  actionType: string;
  targetId?: string | null;
  summary: string;
  status?: 'approved' | 'blocked' | 'info';
  userId?: string | null;
}) {
  try {
    const sql = await ensureSchema();
    await sql`
      INSERT INTO ai_audit_logs (id, action_type, target_id, summary, status, user_id, timestamp)
      VALUES (
        ${crypto.randomUUID()},
        ${params.actionType},
        ${params.targetId || null},
        ${params.summary.slice(0, 500)},
        ${params.status || 'approved'},
        ${params.userId || null},
        ${Date.now()}
      )
    `;
  } catch (err) {
    console.warn('Audit log write warning:', err);
  }
}

export async function getRecentAuditLogs(limit = 30) {
  const sql = await ensureSchema();
  const rows = (await sql`
    SELECT id, action_type, target_id, summary, status, user_id, timestamp
    FROM ai_audit_logs
    ORDER BY timestamp DESC
    LIMIT ${Math.min(Math.max(limit, 1), 100)}
  `) as Array<{
    id: string;
    action_type: string;
    target_id: string | null;
    summary: string;
    status: string;
    user_id: string | null;
    timestamp: string | number;
  }>;

  return rows.map((r) => ({
    id: r.id,
    actionType: r.action_type,
    targetId: r.target_id,
    summary: r.summary,
    status: r.status,
    userId: r.user_id,
    timestamp: Number(r.timestamp),
  }));
}

export async function ensureStarterAchievements(): Promise<void> {
  const sql = await ensureSchema();
  const [{ count }] = (await sql`SELECT COUNT(*)::int AS count FROM global_achievements`) as Array<{ count: number }>;
  if (Number(count || 0) > 0) return;

  const now = Date.now();
  const starters: Array<{
    id: string;
    name: string;
    desc: string;
    icon: string;
    ruleType: AchievementRuleType;
    threshold: number;
  }> = [
    {
      id: 'ach-starter-1',
      name: 'Primeiro passo',
      desc: 'Salve 1 registro verdadeiro no diário',
      icon: '🌱',
      ruleType: 'entries_count',
      threshold: 1,
    },
    {
      id: 'ach-starter-2',
      name: 'Constante',
      desc: 'Mantenha 7 dias seguidos de escrita',
      icon: '🔥',
      ruleType: 'streak',
      threshold: 7,
    },
    {
      id: 'ach-starter-3',
      name: 'Praticante',
      desc: 'Conclua 5 práticas ou missões verificadas',
      icon: '🌿',
      ruleType: 'completions_count',
      threshold: 5,
    },
    {
      id: 'ach-starter-4',
      name: 'Dedicado',
      desc: 'Alcance 300 pontos com práticas autênticas',
      icon: '✦',
      ruleType: 'points',
      threshold: 300,
    },
    {
      id: 'ach-starter-5',
      name: 'Arquivo vivo',
      desc: 'Registre 30 momentos no seu diário',
      icon: '📖',
      ruleType: 'entries_count',
      threshold: 30,
    },
    {
      id: 'ach-starter-6',
      name: 'Hábito firme',
      desc: 'Alcance 30 dias seguidos de constância',
      icon: '☀️',
      ruleType: 'streak',
      threshold: 30,
    },
  ];

  for (const ach of starters) {
    await sql`
      INSERT INTO global_achievements (id, name, desc_text, icon, rule_type, threshold, active, timestamp)
      VALUES (${ach.id}, ${ach.name}, ${ach.desc}, ${ach.icon}, ${ach.ruleType}, ${ach.threshold}, true, ${now})
      ON CONFLICT (id) DO NOTHING
    `;
  }
}

export async function getUserEvaluatedAchievements(params: {
  entriesCount: number;
  completionsCount: number;
  streak: number;
  points: number;
}): Promise<EvaluatedAchievement[]> {
  await ensureStarterAchievements();
  const sql = await ensureSchema();
  const rows = (await sql`
    SELECT id, name, desc_text, icon, rule_type, threshold
    FROM global_achievements
    WHERE active = true
    ORDER BY timestamp ASC
  `) as Array<{
    id: string;
    name: string;
    desc_text: string;
    icon: string;
    rule_type: string | null;
    threshold: number | string | null;
  }>;

  return rows.map((r) => {
    const rule = (
      ['entries_count', 'streak', 'points', 'completions_count'].includes(r.rule_type || '')
        ? r.rule_type
        : 'points'
    ) as AchievementRuleType;
    const threshold = Math.max(1, Number(r.threshold ?? 100));
    let progress = params.points;
    if (rule === 'entries_count') progress = params.entriesCount;
    else if (rule === 'streak') progress = params.streak;
    else if (rule === 'completions_count') progress = params.completionsCount;

    return {
      id: r.id,
      name: r.name,
      desc: r.desc_text,
      icon: r.icon,
      ruleType: rule,
      threshold,
      progress,
      earned: progress >= threshold,
    };
  });
}

function hasSpamPattern(text: string): string | null {
  if (/(.)\1{5,}/i.test(text)) {
    return 'Texto com repetição excessiva de caracteres não é aceito.';
  }
  const words = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);
  if (words.length < 4) {
    return 'Escreva pelo menos 4 palavras reais descrevendo sua prática.';
  }
  const uniqueRatio = new Set(words).size / words.length;
  if (words.length >= 6 && uniqueRatio < 0.4) {
    return 'Evite repetir as mesmas palavras; conte brevemente sua experiência real.';
  }
  const alphaChars = (text.match(/\p{L}/gu) || []).length;
  if (alphaChars < 14) {
    return 'Inclua uma breve reflexão real com letras e palavras completas.';
  }
  return null;
}

export function validateDiaryEntryAntiSpam(rawHtml: string): { valid: boolean; reason?: string; plainText: string } {
  const plainText = stripHtml(rawHtml);
  if (plainText.length < 10) {
    return { valid: false, reason: 'Escreva pelo menos 10 caracteres com uma reflexão real.', plainText };
  }
  if (/(.)\1{6,}/i.test(plainText)) {
    return { valid: false, reason: 'Evite sequências repetitivas de caracteres.', plainText };
  }
  const alphaChars = (plainText.match(/\p{L}/gu) || []).length;
  if (alphaChars < 6) {
    return { valid: false, reason: 'Escreva palavras reais para salvar no diário.', plainText };
  }
  return { valid: true, plainText };
}

export async function verifyPracticeCompletionWithAI(params: {
  userId: string;
  itemId: string;
  type: 'mission' | 'exercise';
  itemTitle: string;
  itemDescription: string;
  reflectionText: string;
}): Promise<{ approved: boolean; reason: string; aiChecked: boolean }> {
  const cleanReflection = stripHtml(params.reflectionText);
  if (cleanReflection.length < 20) {
    return {
      approved: false,
      reason: 'Para evitar marcações automáticas, descreva em pelo menos 20 caracteres como você realizou esta prática.',
      aiChecked: false,
    };
  }

  const spamIssue = hasSpamPattern(cleanReflection);
  if (spamIssue) {
    await recordAuditLog({
      actionType: 'anti_cheat_block',
      targetId: params.itemId,
      userId: params.userId,
      status: 'blocked',
      summary: `Bloqueio heurístico em "${params.itemTitle}": ${spamIssue}`,
    });
    return { approved: false, reason: spamIssue, aiChecked: false };
  }

  const sql = await ensureSchema();
  const now = Date.now();
  const dayAgo = now - 24 * 60 * 60 * 1000;

  // Cooldown: at least 15 seconds between completions
  const recentCompletions = (await sql`
    SELECT timestamp FROM completions WHERE user_id = ${params.userId} ORDER BY timestamp DESC LIMIT 1
  `) as Array<{ timestamp: string | number }>;
  if (recentCompletions[0] && now - Number(recentCompletions[0].timestamp) < 15_000) {
    await recordAuditLog({
      actionType: 'anti_cheat_block',
      targetId: params.itemId,
      userId: params.userId,
      status: 'blocked',
      summary: `Cooldown anti-burla acionado (<15s) para "${params.itemTitle}".`,
    });
    return {
      approved: false,
      reason: 'Aguarde alguns segundos antes de concluir outra atividade.',
      aiChecked: false,
    };
  }

  // Daily cap: max 5 mission/exercise completions per 24h
  const [{ count: dailyCount }] = (await sql`
    SELECT COUNT(*)::int AS count FROM completions WHERE user_id = ${params.userId} AND timestamp > ${dayAgo}
  `) as Array<{ count: number }>;
  if (Number(dailyCount || 0) >= 5) {
    await recordAuditLog({
      actionType: 'anti_cheat_block',
      targetId: params.itemId,
      userId: params.userId,
      status: 'blocked',
      summary: `Limite diário de 5 atividades atingido pelo usuário.`,
    });
    return {
      approved: false,
      reason: 'Você atingiu o limite diário de 5 práticas validadas hoje. Volte amanhã para manter seu ritmo saudável.',
      aiChecked: false,
    };
  }

  // Replay guard: check if user posted exact same reflection text in entries in last 24h
  const recentEntries = (await sql`
    SELECT content FROM entries WHERE user_id = ${params.userId} AND timestamp > ${dayAgo} LIMIT 15
  `) as Array<{ content: string }>;
  const normalizedTarget = cleanReflection.toLowerCase();
  if (recentEntries.some((e) => stripHtml(e.content).toLowerCase() === normalizedTarget)) {
    await recordAuditLog({
      actionType: 'anti_cheat_block',
      targetId: params.itemId,
      userId: params.userId,
      status: 'blocked',
      summary: `Texto repetido detectado na tentativa de concluir "${params.itemTitle}".`,
    });
    return {
      approved: false,
      reason: 'Você já utilizou este mesmo texto recentemente. Escreva uma reflexão nova para esta prática.',
      aiChecked: false,
    };
  }

  const config = await getAutopilotConfig();
  if (!config.antiCheatStrict) {
    return { approved: true, reason: 'Validado pelas regras locais.', aiChecked: false };
  }

  const aiDecision = await runWorkersAIJson<{ approved?: boolean; reason?: string }>(
    'Você é o moderador anti-fraude do Diário da Gratidão. Avalie se o relato do usuário demonstra uma reflexão humana minimamente coerente com o exercício ou missão (não precisa ser longo ou perfeito, apenas genuíno e não spam/teclado aleatório/burla). Responda APENAS JSON válido: {"approved": boolean, "reason": "motivo curto em português"}',
    `Atividade (${params.type}): "${params.itemTitle}" — ${params.itemDescription}\nRelato enviado pelo usuário: "${cleanReflection}"`,
    220,
  );

  if (aiDecision && typeof aiDecision.approved === 'boolean') {
    if (!aiDecision.approved) {
      await recordAuditLog({
        actionType: 'anti_cheat_block',
        targetId: params.itemId,
        userId: params.userId,
        status: 'blocked',
        summary: `IA bloqueou conclusão de "${params.itemTitle}": ${aiDecision.reason || 'Relato inconsistente'}`,
      });
      return {
        approved: false,
        reason: aiDecision.reason || 'A IA não identificou uma reflexão consistente com a prática.',
        aiChecked: true,
      };
    }
    return {
      approved: true,
      reason: aiDecision.reason || 'Prática validada pela IA.',
      aiChecked: true,
    };
  }

  return { approved: true, reason: 'Prática validada.', aiChecked: false };
}

export async function runAutopilotCycle(
  reason: 'scheduled' | 'manual',
  force = false,
): Promise<{ executed: boolean; summary: string; actions: string[] }> {
  if (!process.env['DATABASE_URL']) {
    return { executed: false, summary: 'Banco de dados não configurado.', actions: [] };
  }
  if (isCycleRunning) {
    return { executed: false, summary: 'Um ciclo autônomo já está em execução.', actions: [] };
  }

  isCycleRunning = true;
  const actions: string[] = [];

  try {
    const config = await getAutopilotConfig();
    if (!force && !config.enabled) {
      return { executed: false, summary: 'Controle autônomo pausado.', actions: [] };
    }

    const sql = await ensureSchema();
    await ensureStarterAchievements();

    const [{ count: postsCountRaw }] = (await sql`SELECT COUNT(*)::int AS count FROM posts`) as Array<{ count: number }>;
    const [{ count: missionsCountRaw }] = (await sql`SELECT COUNT(*)::int AS count FROM missions WHERE active = true`) as Array<{ count: number }>;
    const [{ count: exercisesCountRaw }] = (await sql`SELECT COUNT(*)::int AS count FROM practical_exercises WHERE active = true`) as Array<{ count: number }>;
    const needsBootstrap =
      Number(postsCountRaw || 0) === 0 ||
      Number(missionsCountRaw || 0) === 0 ||
      Number(exercisesCountRaw || 0) === 0;

    const now = Date.now();
    if (!force && !needsBootstrap && config.lastRunAt && now - config.lastRunAt < AUTOPILOT_INTERVAL_MS) {
      return { executed: false, summary: 'Ciclo recente já executado.', actions: [] };
    }
    if (!force && needsBootstrap && config.lastRunAt && now - config.lastRunAt < 60_000) {
      return { executed: false, summary: 'Aguardando intervalo mínimo antes de nova tentativa.', actions: [] };
    }

    // 1. Control Articles
    if (config.autoArticles) {
      const existingPosts = (await sql`
        SELECT title, timestamp FROM posts ORDER BY timestamp DESC LIMIT 12
      `) as Array<{ title: string; timestamp: string | number }>;
      const latestPostAge = existingPosts[0] ? now - Number(existingPosts[0].timestamp) : Infinity;

      if (force || existingPosts.length < 4 || latestPostAge > 48 * 60 * 60 * 1000) {
        const existingTitles = existingPosts.map((p) => p.title).join('; ');
        const aiArticle = await runWorkersAIJson<{
          title?: string;
          excerpt?: string;
          content?: string;
          category?: string;
        }>(
          'Você é o editor-chefe de um jornal de psicologia positiva e atenção plena em português brasileiro. Responda EXCLUSIVAMENTE com um objeto JSON válido em uma única linha (escape quebras de linha como \\n dentro das strings): {"title": string, "excerpt": string, "content": string (Markdown com subtítulos ** e \\n\\n entre parágrafos), "category": "Ciência" | "Guia" | "Inspiração" | "Carreira"}',
          `Crie 1 novo artigo editorial original e prático sobre gratidão, atenção plena ou bem-estar emocional (350-500 palavras). Evite repetir estes títulos existentes: ${existingTitles || 'nenhum'}.`,
          1600,
        );

        if (aiArticle?.title && aiArticle?.content) {
          const validCats = ['Ciência', 'Guia', 'Inspiração', 'Carreira'];
          const category = validCats.includes(aiArticle.category || '') ? aiArticle.category! : 'Ciência';
          const postId = crypto.randomUUID();
          const dateLabel = new Intl.DateTimeFormat('pt-BR', {
            day: '2-digit',
            month: 'long',
            year: 'numeric',
          }).format(new Date(now));

          await sql`
            INSERT INTO posts (id, title, excerpt, content, category, date, timestamp)
            VALUES (
              ${postId},
              ${aiArticle.title.trim().slice(0, 300)},
              ${(aiArticle.excerpt || aiArticle.content.slice(0, 140)).trim().slice(0, 500)},
              ${aiArticle.content.trim()},
              ${category},
              ${dateLabel},
              ${now}
            )
          `;
          actions.push(`Artigo publicado: "${aiArticle.title.trim()}"`);
          await recordAuditLog({
            actionType: 'ai_create_article',
            targetId: postId,
            summary: `IA publicou novo artigo (${category}): ${aiArticle.title.trim()}`,
          });
        }
      }
    }

    // 2. Control Active Missions (rotate excess, keep pool of up to 5)
    if (config.autoMissions) {
      const activeMissions = (await sql`
        SELECT id, title, timestamp FROM missions WHERE active = true ORDER BY timestamp ASC
      `) as Array<{ id: string; title: string; timestamp: string | number }>;

      if (force || activeMissions.length < 4) {
        if (activeMissions.length >= 5) {
          const oldest = activeMissions[0];
          await sql`UPDATE missions SET active = false WHERE id = ${oldest.id}`;
          actions.push(`Missão rotacionada: "${oldest.title}"`);
        }

        const aiMission = await runWorkersAIJson<{
          title?: string;
          description?: string;
          points?: number;
          category?: string;
        }>(
          'Você é o curador de hábitos do Diário da Gratidão. Responda EXCLUSIVAMENTE JSON válido: {"title": string, "description": string, "points": number (entre 10 e 30), "category": "Diário" | "Social" | "Físico" | "Mental"}',
          `Crie 1 missão prática realista para hoje diferente destas: ${activeMissions.map((m) => m.title).join('; ')}.`,
          500,
        );

        if (aiMission?.title && aiMission?.description) {
          const validCats = ['Diário', 'Social', 'Físico', 'Mental'];
          const category = validCats.includes(aiMission.category || '') ? aiMission.category! : 'Diário';
          const points = Math.min(Math.max(Math.round(Number(aiMission.points || 15)), 10), 30);
          const missionId = crypto.randomUUID();
          await sql`
            INSERT INTO missions (id, title, description, points, category, active, timestamp)
            VALUES (${missionId}, ${aiMission.title.trim().slice(0, 160)}, ${aiMission.description.trim().slice(0, 1000)}, ${points}, ${category}, true, ${now})
          `;
          actions.push(`Missão ativada: "${aiMission.title.trim()}" (+${points} pts)`);
          await recordAuditLog({
            actionType: 'ai_create_mission',
            targetId: missionId,
            summary: `IA ativou missão "${aiMission.title.trim()}" (+${points} pts)`,
          });
        }
      }
    }

    // 3. Control Guided Exercises (rotate excess, keep pool of up to 6)
    if (config.autoExercises) {
      const activeExercises = (await sql`
        SELECT id, title, timestamp FROM practical_exercises WHERE active = true ORDER BY timestamp ASC
      `) as Array<{ id: string; title: string; timestamp: string | number }>;

      if (force || activeExercises.length < 4) {
        if (activeExercises.length >= 6) {
          const oldest = activeExercises[0];
          await sql`UPDATE practical_exercises SET active = false WHERE id = ${oldest.id}`;
          actions.push(`Exercício arquivado: "${oldest.title}"`);
        }

        const aiExercise = await runWorkersAIJson<{
          title?: string;
          description?: string;
          time?: string;
          difficulty?: string;
        }>(
          'Você cria roteiros guiados curtos de reflexão para o Diário da Gratidão. Responda EXCLUSIVAMENTE JSON válido: {"title": string, "description": string, "time": "3 min" | "5 min" | "7 min" | "10 min", "difficulty": "Iniciante" | "Intermediário" | "Avançado" | "Criativo"}',
          `Crie 1 exercício prático de escrita reflexiva distinto destes: ${activeExercises.map((e) => e.title).join('; ')}.`,
          500,
        );

        if (aiExercise?.title && aiExercise?.description) {
          const validDiff = ['Iniciante', 'Intermediário', 'Avançado', 'Criativo'];
          const difficulty = validDiff.includes(aiExercise.difficulty || '') ? aiExercise.difficulty! : 'Iniciante';
          const exId = crypto.randomUUID();
          await sql`
            INSERT INTO practical_exercises (id, title, description, time, difficulty, active, timestamp)
            VALUES (
              ${exId},
              ${aiExercise.title.trim().slice(0, 160)},
              ${aiExercise.description.trim().slice(0, 1500)},
              ${(aiExercise.time || '5 min').slice(0, 30)},
              ${difficulty},
              true,
              ${now}
            )
          `;
          actions.push(`Exercício publicado: "${aiExercise.title.trim()}"`);
          await recordAuditLog({
            actionType: 'ai_create_exercise',
            targetId: exId,
            summary: `IA publicou exercício guiado "${aiExercise.title.trim()}" (${difficulty})`,
          });
        }
      }
    }

    // 4. Control Achievements (keep dynamic verified milestones up to 10)
    if (config.autoAchievements) {
      const existingAch = (await sql`
        SELECT id, name FROM global_achievements WHERE active = true ORDER BY timestamp DESC
      `) as Array<{ id: string; name: string }>;

      if (force && existingAch.length < 10) {
        const aiAch = await runWorkersAIJson<{
          name?: string;
          desc?: string;
          icon?: string;
          ruleType?: AchievementRuleType;
          threshold?: number;
        }>(
          'Você gerencia conquistas verificáveis no servidor. Responda EXCLUSIVAMENTE JSON válido: {"name": string, "desc": string, "icon": string (1 emoji), "ruleType": "entries_count" | "streak" | "points" | "completions_count", "threshold": number}',
          `Crie 1 nova conquista realista com regra numérica verificável pelo servidor (evite nomes repetidos: ${existingAch.map((a) => a.name).join(', ')}).`,
          350,
        );

        if (aiAch?.name && aiAch?.desc) {
          const validRules: AchievementRuleType[] = ['entries_count', 'streak', 'points', 'completions_count'];
          const ruleType = validRules.includes(aiAch.ruleType as AchievementRuleType)
            ? (aiAch.ruleType as AchievementRuleType)
            : 'entries_count';
          const threshold =
            ruleType === 'points'
              ? Math.min(Math.max(Math.round(Number(aiAch.threshold || 150)), 50), 2000)
              : Math.min(Math.max(Math.round(Number(aiAch.threshold || 5)), 2), 60);
          const achId = crypto.randomUUID();
          await sql`
            INSERT INTO global_achievements (id, name, desc_text, icon, rule_type, threshold, active, timestamp)
            VALUES (
              ${achId},
              ${aiAch.name.trim().slice(0, 120)},
              ${aiAch.desc.trim().slice(0, 300)},
              ${(aiAch.icon || '🌿').slice(0, 12)},
              ${ruleType},
              ${threshold},
              true,
              ${now}
            )
          `;
          actions.push(`Conquista criada: "${aiAch.name.trim()}" (${ruleType} >= ${threshold})`);
          await recordAuditLog({
            actionType: 'ai_create_achievement',
            targetId: achId,
            summary: `IA criou conquista "${aiAch.name.trim()}" (${ruleType} >= ${threshold})`,
          });
        }
      }
    }

    const summary =
      actions.length > 0
        ? `Ciclo (${reason}) concluiu ${actions.length} ação(ões): ${actions[0]}`
        : `Ciclo (${reason}) verificado — conteúdo atualizado e equilibrado.`;

    const [{ count: postsAfter }] = (await sql`SELECT COUNT(*)::int AS count FROM posts`) as Array<{ count: number }>;
    if (actions.length > 0 || Number(postsAfter || 0) > 0) {
      await saveAutopilotConfig({ lastRunAt: now, lastSummary: summary });
    }
    return { executed: true, summary, actions };
  } finally {
    isCycleRunning = false;
  }
}

export function scheduleAutopilot() {
  if (!process.env['DATABASE_URL']) return;
  setTimeout(() => {
    runAutopilotCycle('scheduled', false).catch((err) => {
      console.warn('Initial AI autopilot check skipped:', err);
    });
  }, 4_000);

  setInterval(() => {
    runAutopilotCycle('scheduled', false).catch((err) => {
      console.warn('Periodic AI autopilot check warning:', err);
    });
  }, 6 * 60 * 60 * 1000);
}
