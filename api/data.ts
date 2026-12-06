import {
  authenticateRequest,
  assertSameOrigin,
  getPool,
  requireAdmin,
  sendJson,
  type AppPrincipal,
} from "./_lib/server";

type RequestBody = {
  operation: "health" | "list" | "get" | "create" | "set" | "delete";
  path?: string;
  data?: Record<string, unknown>;
  merge?: boolean;
  orderBy?: { field: string; direction: "asc" | "desc" };
  limit?: { value: number };
  where?: Array<{ field: string; operator: string; value: unknown }>;
  startAfter?: { id: string };
};

const cleanPath = (value: unknown): string[] => {
  if (typeof value !== "string" || value.length > 300) {
    throw Object.assign(new Error("Caminho inválido."), { statusCode: 400 });
  }
  const parts = value.split("/").filter(Boolean);
  if (!parts.length || parts.some((part) => part === "." || part === "..")) {
    throw Object.assign(new Error("Caminho inválido."), { statusCode: 400 });
  }
  return parts;
};

const camelize = (row: Record<string, any>) =>
  Object.fromEntries(
    Object.entries(row).map(([key, value]) => [
      key.replace(/_([a-z])/g, (_, letter) => letter.toUpperCase()),
      value,
    ]),
  );

function mapProfile(row: any, principal: AppPrincipal) {
  if (!row) return null;
  return {
    uid: row.id,
    displayName: row.display_name,
    email: row.email,
    streak: Number(row.streak || 0),
    points: Number(row.points || 0),
    lastEntryDate: row.last_entry_date ? String(row.last_entry_date).slice(0, 10) : null,
    role: principal.isAdmin ? "admin" : "user",
    avatarUrl: row.avatar_url ?? null,
    notificationsEnabled: Boolean(row.notifications_enabled),
    notificationTime: row.notification_time ?? "20:00",
  };
}

function mapRow(row: any, kind: string, principal?: AppPrincipal | null) {
  if (!row) return null;
  if (kind === "users") return mapProfile(row, principal as AppPrincipal);
  const value = camelize(row);
  if (Object.prototype.hasOwnProperty.call(value, "timestamp")) value.timestamp = Number(value.timestamp);
  if (kind === "entries") value.uid = row.user_id;
  if (kind === "comments") value.userId = row.user_id;
  if (kind === "completions") {
    value.id = row.reference_id;
    value.missionId = row.reference_id;
  }
  if (kind === "posts") value.imageUrl = row.image_url ?? null;
  if (kind === "globalAchievements") value.desc = row.description ?? "";
  return value;
}

function assertOwner(principal: AppPrincipal | null, uid: string): string {
  if (!principal) {
    throw Object.assign(new Error("Sessão necessária."), { statusCode: 401, code: "AUTH_REQUIRED" });
  }
  if (uid === principal.uid || uid === principal.appUid) return principal.appUid;
  if (principal.isAdmin) return uid;
  throw Object.assign(new Error("Não tens permissão para aceder a estes dados."), {
    statusCode: 403,
    code: "FORBIDDEN",
  });
}

function requirePathAdmin(principal: AppPrincipal | null) {
  requireAdmin(principal);
}

function listSpec(parts: string[], principal: AppPrincipal | null) {
  if (parts[0] === "users" && parts.length === 3) {
    const uid = assertOwner(principal, parts[1]);
    if (parts[2] === "entries") return { table: "entries", kind: "entries", whereSql: "user_id = $1", params: [uid] };
    if (parts[2] === "completions") return { table: "completions", kind: "completions", whereSql: "user_id = $1", params: [uid] };
  }

  if (parts[0] === "posts" && parts.length === 3 && parts[2] === "comments") {
    return { table: "post_comments", kind: "comments", whereSql: "post_id = $1", params: [parts[1]] };
  }

  const publicTables: Record<string, { table: string; kind: string }> = {
    posts: { table: "posts", kind: "posts" },
    missions: { table: "missions", kind: "missions" },
    practical_exercises: { table: "practical_exercises", kind: "practicalExercises" },
    global_achievements: { table: "global_achievements", kind: "globalAchievements" },
  };

  if (parts.length === 1 && publicTables[parts[0]]) {
    return { ...publicTables[parts[0]], whereSql: "TRUE", params: [] as unknown[] };
  }

  if (parts.length === 1 && parts[0] === "contacts") {
    requirePathAdmin(principal);
    return { table: "contacts", kind: "contacts", whereSql: "TRUE", params: [] as unknown[] };
  }

  throw Object.assign(new Error("Coleção não reconhecida."), { statusCode: 404, code: "NOT_FOUND" });
}

function documentSpec(parts: string[], principal: AppPrincipal | null) {
  if (parts[0] === "users" && parts.length === 2) {
    const uid = assertOwner(principal, parts[1]);
    return { table: "users", kind: "users", whereSql: "id = $1", params: [uid] };
  }
  if (parts[0] === "users" && parts.length === 4 && parts[2] === "entries") {
    const uid = assertOwner(principal, parts[1]);
    return { table: "entries", kind: "entries", whereSql: "user_id = $1 AND id = $2", params: [uid, parts[3]] };
  }
  if (parts[0] === "users" && parts.length === 4 && parts[2] === "completions") {
    const uid = assertOwner(principal, parts[1]);
    return { table: "completions", kind: "completions", whereSql: "user_id = $1 AND reference_id = $2", params: [uid, parts[3]] };
  }
  if (parts.length === 2 && ["posts", "missions", "practical_exercises", "global_achievements"].includes(parts[0])) {
    const table = parts[0] === "practical_exercises" ? "practical_exercises" : parts[0];
    const kind = parts[0] === "practical_exercises" ? "practicalExercises" :
      parts[0] === "global_achievements" ? "globalAchievements" : parts[0];
    return { table, kind, whereSql: "id = $1", params: [parts[1]] };
  }
  if (parts[0] === "posts" && parts.length === 4 && parts[2] === "comments") {
    return { table: "post_comments", kind: "comments", whereSql: "post_id = $1 AND id = $2", params: [parts[1], parts[3]] };
  }
  if (parts.length === 2 && parts[0] === "contacts") {
    requirePathAdmin(principal);
    return { table: "contacts", kind: "contacts", whereSql: "id = $1", params: [parts[1]] };
  }
  if (parts.length === 2 && parts[0] === "test" && parts[1] === "connection") {
    return { table: "health", kind: "health", whereSql: "TRUE", params: [] };
  }
  throw Object.assign(new Error("Documento não reconhecido."), { statusCode: 404, code: "NOT_FOUND" });
}

async function listDocuments(body: RequestBody, principal: AppPrincipal | null) {
  const parts = cleanPath(body.path);
  const spec = listSpec(parts, principal);
  const params: unknown[] = [...spec.params];
  const filters: string[] = [spec.whereSql];

  const filterFields: Record<string, string> = {
    category: "category",
    active: "active",
    read: "read",
  };

  for (const filter of body.where ?? []) {
    if (filter.operator !== "==" || !filterFields[filter.field]) {
      throw Object.assign(new Error("Filtro não suportado."), { statusCode: 400 });
    }
    params.push(filter.value);
    filters.push(`${filterFields[filter.field]} = $${params.length}`);
  }

  const sortableFields: Record<string, string> = {
    timestamp: "timestamp",
    points: "points",
    title: "title",
    createdAt: "created_at",
  };
  const requestedOrder = body.orderBy;
  const orderField = requestedOrder && sortableFields[requestedOrder.field]
    ? sortableFields[requestedOrder.field]
    : (spec.table === "missions" ? "points" : "timestamp");
  const orderDirection = requestedOrder?.direction === "asc" ? "ASC" : "DESC";
  const rowLimit = Math.min(Math.max(Number(body.limit?.value || 100), 1), 100);

  if (body.startAfter?.id && orderField === "timestamp" && spec.table !== "contacts") {
    params.push(body.startAfter.id);
    const cursorParam = params.length;
    filters.push(`(timestamp, id) < (SELECT timestamp, id FROM ${spec.table} WHERE id = $${cursorParam})`);
  }

  const sql = `SELECT * FROM ${spec.table} WHERE ${filters.join(" AND ")} ORDER BY ${orderField} ${orderDirection}, id ${orderDirection} LIMIT ${rowLimit}`;
  const result = await getPool().query(sql, params);
  return result.rows.map((row) => mapRow(row, spec.kind, principal));
}

async function getDocument(path: string, principal: AppPrincipal | null) {
  const parts = cleanPath(path);
  const spec = documentSpec(parts, principal);
  if (spec.kind === "health") {
    await getPool().query("SELECT 1");
    return { connected: true };
  }
  const result = await getPool().query(
    `SELECT * FROM ${spec.table} WHERE ${spec.whereSql} LIMIT 1`,
    spec.params,
  );
  return mapRow(result.rows[0] ?? null, spec.kind, principal);
}

async function upsertUserProfile(pathParts: string[], data: Record<string, unknown>, principal: AppPrincipal) {
  const uid = assertOwner(principal, pathParts[1]);
  const pool = getPool();
  const current = await pool.query("SELECT id FROM users WHERE id = $1", [uid]);

  const fields: Array<[string, string, unknown]> = [];
  if (typeof data.displayName === "string" && data.displayName.trim()) {
    fields.push(["display_name", "displayName", data.displayName.trim().slice(0, 100)]);
  }
  if (Object.prototype.hasOwnProperty.call(data, "avatarUrl")) {
    const avatar = data.avatarUrl;
    if (avatar === null || (typeof avatar === "string" && avatar.length <= 1_500_000)) {
      fields.push(["avatar_url", "avatarUrl", avatar]);
    }
  }
  if (typeof data.notificationsEnabled === "boolean") {
    fields.push(["notifications_enabled", "notificationsEnabled", data.notificationsEnabled]);
  }
  if (typeof data.notificationTime === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(data.notificationTime)) {
    fields.push(["notification_time", "notificationTime", data.notificationTime]);
  }

  const displayName = typeof data.displayName === "string" && data.displayName.trim()
    ? data.displayName.trim().slice(0, 100)
    : String(principal.name || principal.email?.split("@")[0] || "Utilizador").slice(0, 100);

  if (current.rowCount === 0) {
    await pool.query(
      `INSERT INTO users (id, email, display_name) VALUES ($1, $2, $3)
       ON CONFLICT (id) DO NOTHING`,
      [uid, principal.email ?? null, displayName],
    );
  }

  if (fields.length) {
    const assignments = fields.map(([column], index) => `${column} = $${index + 2}`);
    const values = fields.map(([, , value]) => value);
    await pool.query(
      `UPDATE users SET ${assignments.join(", ")}, updated_at = NOW() WHERE id = $1`,
      [uid, ...values],
    );
  }
  return { ok: true };
}

async function createEntry(pathParts: string[], data: Record<string, unknown>, principal: AppPrincipal) {
  const uid = assertOwner(principal, pathParts[1]);
  const content = typeof data.content === "string" ? data.content.trim() : "";
  if (!content || content.length > 20000) {
    throw Object.assign(new Error("O registo deve conter entre 1 e 20.000 caracteres."), { statusCode: 400 });
  }

  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    await client.query(
      `INSERT INTO users (id, email, display_name)
       VALUES ($1, $2, $3)
       ON CONFLICT (id) DO NOTHING`,
      [uid, principal.email ?? null, String(principal.name || principal.email?.split("@")[0] || "Utilizador")],
    );

    const now = Date.now();
    const entry = await client.query(
      `INSERT INTO entries (user_id, content, date, timestamp)
       VALUES ($1, $2, NOW(), $3) RETURNING *`,
      [uid, content, now],
    );

    await client.query(
      `UPDATE users
       SET streak = CASE
         WHEN last_entry_date = CURRENT_DATE THEN streak
         WHEN last_entry_date = CURRENT_DATE - 1 THEN streak + 1
         ELSE 1
       END,
       last_entry_date = CURRENT_DATE,
       updated_at = NOW()
       WHERE id = $1`,
      [uid],
    );

    await client.query("COMMIT");
    return { id: entry.rows[0].id };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function completeActivity(pathParts: string[], data: Record<string, unknown>, principal: AppPrincipal) {
  const uid = assertOwner(principal, pathParts[1]);
  const referenceId = pathParts[3];

  if (pathParts[2] !== "completions" || !referenceId) {
    throw Object.assign(new Error("Conclusão inválida."), { statusCode: 400 });
  }

  const type = data.type === "exercise" ? "exercise" : data.type === "mission" ? "mission" : null;
  if (!type) throw Object.assign(new Error("Tipo de atividade inválido."), { statusCode: 400 });

  const client = await getPool().connect();
  try {
    await client.query("BEGIN");

    let points = 15;
    if (type === "mission") {
      const mission = await client.query(
        "SELECT points FROM missions WHERE id = $1 AND active = TRUE LIMIT 1",
        [referenceId],
      );
      if (!mission.rowCount) {
        throw Object.assign(new Error("Esta missão já não está disponível."), { statusCode: 404 });
      }
      points = Math.max(0, Math.min(Number(mission.rows[0].points) || 0, 1000));
    } else {
      const exercise = await client.query(
        "SELECT id FROM practical_exercises WHERE id = $1 AND active = TRUE LIMIT 1",
        [referenceId],
      );
      if (!exercise.rowCount) {
        throw Object.assign(new Error("Este exercício já não está disponível."), { statusCode: 404 });
      }
    }

    await client.query(
      `INSERT INTO users (id, email, display_name)
       VALUES ($1, $2, $3)
       ON CONFLICT (id) DO NOTHING`,
      [uid, principal.email ?? null, String(principal.name || principal.email?.split("@")[0] || "Utilizador")],
    );

    const inserted = await client.query(
      `INSERT INTO completions (user_id, reference_id, type, timestamp)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (user_id, reference_id) DO NOTHING
       RETURNING reference_id`,
      [uid, referenceId, type, Date.now()],
    );

    if (!inserted.rowCount) {
      throw Object.assign(new Error("Esta atividade já foi concluída."), { statusCode: 409, code: "ALREADY_COMPLETED" });
    }

    await client.query(
      "UPDATE users SET points = points + $2, updated_at = NOW() WHERE id = $1",
      [uid, points],
    );

    await client.query("COMMIT");
    return { id: referenceId, pointsAwarded: points };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

const contentTables: Record<string, { table: string; columns: Record<string, string>; kind: string }> = {
  posts: {
    table: "posts",
    kind: "posts",
    columns: {
      title: "title", excerpt: "excerpt", content: "content", category: "category",
      date: "date", timestamp: "timestamp", imageUrl: "image_url",
    },
  },
  missions: {
    table: "missions",
    kind: "missions",
    columns: { title: "title", description: "description", points: "points", category: "category", active: "active", timestamp: "timestamp" },
  },
  practical_exercises: {
    table: "practical_exercises",
    kind: "practicalExercises",
    columns: { title: "title", description: "description", time: "time", difficulty: "difficulty", active: "active", timestamp: "timestamp" },
  },
  global_achievements: {
    table: "global_achievements",
    kind: "globalAchievements",
    columns: { name: "name", desc: "description", description: "description", icon: "icon", timestamp: "timestamp", active: "active" },
  },
};

async function upsertContent(pathParts: string[], data: Record<string, unknown>) {
  if (pathParts.length !== 2 || !contentTables[pathParts[0]]) {
    throw Object.assign(new Error("Documento não suportado para edição."), { statusCode: 400 });
  }
  const spec = contentTables[pathParts[0]];
  const id = pathParts[1];
  const values = Object.entries(spec.columns)
    .filter(([key]) => Object.prototype.hasOwnProperty.call(data, key))
    .reduce((acc, [key, column]) => {
      if (!acc.some(([, existingColumn]) => existingColumn === column)) {
        acc.push([key, column, data[key]]);
      }
      return acc;
    }, [] as Array<[string, string, unknown]>);

  if (!values.length) return { ok: true };
  const columns = ["id", ...values.map(([, column]) => column)];
  const params = [id, ...values.map(([, , value]) => value)];
  const placeholders = params.map((_, index) => `$${index + 1}`);
  const update = values.map(([, column]) => `${column} = EXCLUDED.${column}`);
  await getPool().query(
    `INSERT INTO ${spec.table} (${columns.join(", ")})
     VALUES (${placeholders.join(", ")})
     ON CONFLICT (id) DO UPDATE SET ${update.join(", ")}`,
    params,
  );
  return { ok: true };
}

async function createDocument(pathParts: string[], data: Record<string, unknown>, principal: AppPrincipal | null) {
  const joined = pathParts.join("/");
  if (pathParts[0] === "contacts" && pathParts.length === 1) {
    const name = typeof data.name === "string" ? data.name.trim().slice(0, 100) : "";
    const email = typeof data.email === "string" ? data.email.trim().slice(0, 254) : "";
    const message = typeof data.message === "string" ? data.message.trim().slice(0, 5000) : "";
    if (!name || !/^\S+@\S+\.\S+$/.test(email) || !message) {
      throw Object.assign(new Error("Preenche nome, e-mail válido e mensagem."), { statusCode: 400 });
    }
    const result = await getPool().query(
      "INSERT INTO contacts (name, email, message, timestamp, read) VALUES ($1, $2, $3, $4, FALSE) RETURNING id",
      [name, email, message, Date.now()],
    );
    return { id: result.rows[0].id };
  }

  if (pathParts[0] === "users" && pathParts.length === 3 && pathParts[2] === "entries") {
    if (!principal) throw Object.assign(new Error("Sessão necessária."), { statusCode: 401 });
    return createEntry(pathParts, data, principal);
  }

  if (pathParts[0] === "posts" && pathParts.length === 3 && pathParts[2] === "comments") {
    if (!principal) throw Object.assign(new Error("Inicia sessão para comentar."), { statusCode: 401 });
    const content = typeof data.content === "string" ? data.content.trim().slice(0, 2000) : "";
    if (!content) throw Object.assign(new Error("O comentário não pode estar vazio."), { statusCode: 400 });
    const result = await getPool().query(
      `INSERT INTO post_comments (post_id, user_id, user_name, content, timestamp)
       VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [pathParts[1], principal.appUid, String(principal.name || principal.email?.split("@")[0] || "Utilizador").slice(0, 100), content, Date.now()],
    );
    return { id: result.rows[0].id };
  }

  const contentSpec = contentTables[pathParts[0]];
  if (contentSpec && pathParts.length === 1) {
    requirePathAdmin(principal);
    const id = crypto.randomUUID();
    const result = await upsertContent([pathParts[0], id], data);
    return { id, ...result };
  }

  throw Object.assign(new Error(`Criação não suportada: ${joined}`), { statusCode: 404, code: "NOT_FOUND" });
}

async function setDocument(pathParts: string[], data: Record<string, unknown>, principal: AppPrincipal | null) {
  if (pathParts[0] === "users" && pathParts.length === 2) {
    if (!principal) throw Object.assign(new Error("Sessão necessária."), { statusCode: 401 });
    return upsertUserProfile(pathParts, data, principal);
  }
  if (pathParts[0] === "users" && pathParts.length === 4 && pathParts[2] === "completions") {
    if (!principal) throw Object.assign(new Error("Sessão necessária."), { statusCode: 401 });
    return completeActivity(pathParts, data, principal);
  }
  if (contentTables[pathParts[0]]) {
    requirePathAdmin(principal);
    return upsertContent(pathParts, data);
  }
  if (pathParts[0] === "contacts" && pathParts.length === 2) {
    requirePathAdmin(principal);
    await getPool().query("UPDATE contacts SET read = $2 WHERE id = $1", [pathParts[1], Boolean(data.read)]);
    return { ok: true };
  }
  throw Object.assign(new Error("Este documento não pode ser atualizado."), { statusCode: 403 });
}

async function deleteDocument(pathParts: string[], principal: AppPrincipal | null) {
  const joined = pathParts.join("/");
  if (pathParts[0] === "users" && pathParts.length === 4 && pathParts[2] === "entries") {
    const uid = assertOwner(principal, pathParts[1]);
    await getPool().query("DELETE FROM entries WHERE user_id = $1 AND id = $2", [uid, pathParts[3]]);
    return { ok: true };
  }
  if (pathParts[0] === "posts" && pathParts.length === 4 && pathParts[2] === "comments") {
    requirePathAdmin(principal);
    await getPool().query("DELETE FROM post_comments WHERE post_id = $1 AND id = $2", [pathParts[1], pathParts[3]]);
    return { ok: true };
  }
  if (pathParts[0] === "contacts" && pathParts.length === 2) {
    requirePathAdmin(principal);
    await getPool().query("DELETE FROM contacts WHERE id = $1", [pathParts[1]]);
    return { ok: true };
  }
  if (pathParts.length === 2 && ["posts", "missions", "practical_exercises", "global_achievements"].includes(pathParts[0])) {
    requirePathAdmin(principal);
    const table = pathParts[0];
    if (table === "posts") {
      await getPool().query("DELETE FROM post_comments WHERE post_id = $1", [pathParts[1]]);
    }
    await getPool().query(`DELETE FROM ${table} WHERE id = $1`, [pathParts[1]]);
    return { ok: true };
  }
  throw Object.assign(new Error(`Eliminação não autorizada: ${joined}`), { statusCode: 403 });
}

export default async function handler(req: any, res: any) {
  try {
    if (req.method !== "POST") return sendJson(res, 405, { error: "Método não permitido." });
    assertSameOrigin(req);

    const body = (req.body || {}) as RequestBody;
    const size = Buffer.byteLength(JSON.stringify(body));
    if (size > 3_500_000) return sendJson(res, 413, { error: "Pedido demasiado grande." });

    if (body.operation === "health") {
      await getPool().query("SELECT 1");
      return sendJson(res, 200, { ok: true, database: "neon" });
    }

    const isPublicContactCreate = body.operation === "create" && body.path === "contacts";
    const isPublicRead = body.operation === "list" || body.operation === "get";
    const principal = await authenticateRequest(req, !(isPublicContactCreate || isPublicRead));

    if (body.operation === "list") {
      const items = await listDocuments(body, principal);
      return sendJson(res, 200, { items });
    }
    if (body.operation === "get" && body.path) {
      const item = await getDocument(body.path, principal);
      return sendJson(res, 200, { item });
    }
    if (body.operation === "create" && body.path) {
      const id = await createDocument(cleanPath(body.path), body.data ?? {}, principal);
      return sendJson(res, 201, id);
    }
    if (body.operation === "set" && body.path) {
      const result = await setDocument(cleanPath(body.path), body.data ?? {}, principal);
      return sendJson(res, 200, result);
    }
    if (body.operation === "delete" && body.path) {
      const result = await deleteDocument(cleanPath(body.path), principal);
      return sendJson(res, 200, result);
    }

    return sendJson(res, 400, { error: "Operação inválida." });
  } catch (error: any) {
    const status = Number(error?.statusCode) || 500;
    if (status >= 500) console.error("API data error:", error?.message || "unknown error");
    return sendJson(res, status, {
      error: status >= 500 ? "Erro interno do servidor." : error?.message || "Pedido inválido.",
      code: error?.code || "REQUEST_FAILED",
    });
  }
}
