import dotenv from "dotenv";
import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { Client } from "pg";

dotenv.config({ path: ".env.local" });
dotenv.config();

const required = ["FIREBASE_SERVICE_ACCOUNT_JSON", "FIREBASE_PROJECT_ID", "FIRESTORE_DATABASE_ID", "DIRECT_URL"];
for (const key of required) {
  if (!process.env[key]) throw new Error("Define " + key + " antes de executar a importação.");
}

const connectionString = process.env.DIRECT_URL;
if (new URL(connectionString).hostname.includes("-pooler")) {
  throw new Error("Usa a ligação direta do Neon em DIRECT_URL, sem -pooler.");
}

const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
if (serviceAccount.project_id !== process.env.FIREBASE_PROJECT_ID) {
  throw new Error("FIREBASE_PROJECT_ID não corresponde à service account.");
}

const app = getApps()[0] || initializeApp({
  credential: cert({
    projectId: serviceAccount.project_id,
    clientEmail: serviceAccount.client_email,
    privateKey: String(serviceAccount.private_key || "").replace(/\\n/g, "\n"),
  }),
  projectId: serviceAccount.project_id,
});

const firestore = getFirestore(app, process.env.FIRESTORE_DATABASE_ID);
const sql = new Client({ connectionString });

function dateValue(value) {
  if (value && typeof value.toDate === "function") return value.toDate();
  if (value instanceof Date) return value;
  if (typeof value === "number") return new Date(value);
  if (typeof value === "string") {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  if (value && typeof value.seconds === "number") {
    return new Date(value.seconds * 1000 + Math.floor((value.nanoseconds || 0) / 1_000_000));
  }
  return new Date();
}

function timestampValue(value, fallback) {
  if (typeof value === "number" && Number.isFinite(value)) return Math.trunc(value);
  if (value && typeof value.toMillis === "function") return value.toMillis();
  if (value instanceof Date) return value.getTime();
  if (value && typeof value.seconds === "number") {
    return value.seconds * 1000 + Math.floor((value.nanoseconds || 0) / 1_000_000);
  }
  if (typeof value === "string") {
    const numeric = Number(value);
    if (Number.isFinite(numeric) && numeric > 0) return Math.trunc(numeric);
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback ? dateValue(fallback).getTime() : Date.now();
}

function dateOnly(value) {
  if (!value) return null;
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value)) return value.slice(0, 10);
  return dateValue(value).toISOString().slice(0, 10);
}

function asText(value, fallback = "") {
  if (typeof value === "string") return value;
  if (value === null || value === undefined) return fallback;
  return String(value);
}

function asBoolean(value, fallback = false) {
  return typeof value === "boolean" ? value : fallback;
}

const counts = {
  users: 0,
  entries: 0,
  completions: 0,
  posts: 0,
  comments: 0,
  missions: 0,
  practical_exercises: 0,
  contacts: 0,
  global_achievements: 0,
};

async function importUsers() {
  const users = await firestore.collection("users").get();

  for (const document of users.docs) {
    const data = document.data();
    const displayName = asText(data.displayName, "Utilizador").slice(0, 100);
    const avatarUrl = typeof data.avatarUrl === "string" && data.avatarUrl.length <= 1_500_000
      ? data.avatarUrl
      : null;

    await sql.query(
      "INSERT INTO users (id, email, display_name, streak, points, last_entry_date, avatar_url, notifications_enabled, notification_time) " +
      "VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) " +
      "ON CONFLICT (id) DO UPDATE SET " +
      "email = COALESCE(EXCLUDED.email, users.email), " +
      "display_name = CASE WHEN EXCLUDED.display_name <> '' THEN EXCLUDED.display_name ELSE users.display_name END, " +
      "streak = GREATEST(users.streak, EXCLUDED.streak), " +
      "points = GREATEST(users.points, EXCLUDED.points), " +
      "last_entry_date = GREATEST(users.last_entry_date, EXCLUDED.last_entry_date), " +
      "avatar_url = COALESCE(EXCLUDED.avatar_url, users.avatar_url), " +
      "notifications_enabled = EXCLUDED.notifications_enabled, " +
      "notification_time = EXCLUDED.notification_time, updated_at = NOW()",
      [
        document.id,
        typeof data.email === "string" ? data.email : null,
        displayName,
        Math.max(0, Number(data.streak) || 0),
        Math.max(0, Number(data.points) || 0),
        dateOnly(data.lastEntryDate),
        avatarUrl,
        asBoolean(data.notificationsEnabled),
        /^\d{2}:\d{2}$/.test(asText(data.notificationTime)) ? data.notificationTime : "20:00",
      ],
    );
    counts.users++;

    const entries = await document.ref.collection("entries").get();
    for (const entryDoc of entries.docs) {
      const entry = entryDoc.data();
      const content = asText(entry.content).slice(0, 20_000);
      if (!content.trim()) continue;
      const timestamp = timestampValue(entry.timestamp, entry.date);
      await sql.query(
        "INSERT INTO entries (id, user_id, content, date, timestamp) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (id) DO NOTHING",
        [entryDoc.id, document.id, content, dateValue(entry.date || timestamp), timestamp],
      );
      counts.entries++;
    }

    const completions = await document.ref.collection("completions").get();
    for (const completionDoc of completions.docs) {
      const completion = completionDoc.data();
      const referenceId = asText(completion.missionId, completionDoc.id);
      const type = completion.type === "exercise" ? "exercise" : "mission";
      const timestamp = timestampValue(completion.timestamp);
      await sql.query(
        "INSERT INTO completions (user_id, reference_id, type, timestamp) VALUES ($1,$2,$3,$4) ON CONFLICT (user_id, reference_id) DO NOTHING",
        [document.id, referenceId, type, timestamp],
      );
      counts.completions++;
    }
  }
}

async function importPosts() {
  const posts = await firestore.collection("posts").get();
  for (const document of posts.docs) {
    const data = document.data();
    await sql.query(
      "INSERT INTO posts (id, title, excerpt, content, category, date, timestamp, image_url) " +
      "VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (id) DO NOTHING",
      [
        document.id,
        asText(data.title, "Sem título"),
        asText(data.excerpt),
        asText(data.content),
        asText(data.category, "Inspiração"),
        asText(data.date),
        timestampValue(data.timestamp, data.date),
        typeof data.imageUrl === "string" ? data.imageUrl : null,
      ],
    );
    counts.posts++;

  }
}

async function importComments() {
  const comments = await firestore.collectionGroup("comments").get();
  for (const commentDoc of comments.docs) {
    const comment = commentDoc.data();
    const postRef = commentDoc.ref.parent.parent;
    if (!postRef) continue;

    const content = asText(comment.content).trim().slice(0, 2000);
    if (!content) continue;
    await sql.query(
      "INSERT INTO post_comments (id, post_id, user_id, user_name, content, timestamp) " +
      "VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (post_id, id) DO NOTHING",
      [
        commentDoc.id,
        postRef.id,
        asText(comment.userId, "unknown"),
        asText(comment.userName, "Utilizador").slice(0, 100),
        content,
        timestampValue(comment.timestamp),
      ],
    );
    counts.comments++;
  }
}

async function importMissions() {
  const missions = await firestore.collection("missions").get();
  for (const document of missions.docs) {
    const data = document.data();
    await sql.query(
      "INSERT INTO missions (id, title, description, points, category, active, timestamp) " +
      "VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (id) DO NOTHING",
      [
        document.id,
        asText(data.title, "Missão"),
        asText(data.description),
        Math.min(1000, Math.max(0, Number(data.points) || 0)),
        asText(data.category, "Diário"),
        asBoolean(data.active, true),
        timestampValue(data.timestamp),
      ],
    );
    counts.missions++;
  }
}

async function importExercises() {
  const exercises = await firestore.collection("practical_exercises").get();
  for (const document of exercises.docs) {
    const data = document.data();
    await sql.query(
      "INSERT INTO practical_exercises (id, title, description, time, difficulty, active, timestamp) " +
      "VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (id) DO NOTHING",
      [
        document.id,
        asText(data.title, "Exercício"),
        asText(data.description),
        asText(data.time, "5 min"),
        asText(data.difficulty, "Iniciante"),
        asBoolean(data.active, true),
        timestampValue(data.timestamp),
      ],
    );
    counts.practical_exercises++;
  }
}

async function importContacts() {
  const contacts = await firestore.collection("contacts").get();
  for (const document of contacts.docs) {
    const data = document.data();
    await sql.query(
      "INSERT INTO contacts (id, name, email, message, timestamp, read) " +
      "VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (id) DO NOTHING",
      [
        document.id,
        asText(data.name, "Visitante").slice(0, 100),
        asText(data.email).slice(0, 254),
        asText(data.message).slice(0, 5000),
        timestampValue(data.timestamp),
        asBoolean(data.read),
      ],
    );
    counts.contacts++;
  }
}

async function importGlobalAchievements() {
  const achievements = await firestore.collection("global_achievements").get();
  for (const document of achievements.docs) {
    const data = document.data();
    await sql.query(
      "INSERT INTO global_achievements (id, name, description, icon, timestamp, active) " +
      "VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (id) DO NOTHING",
      [
        document.id,
        asText(data.name, "Conquista"),
        asText(data.description || data.desc),
        asText(data.icon, "🏆"),
        timestampValue(data.timestamp),
        asBoolean(data.active, true),
      ],
    );
    counts.global_achievements++;
  }
}

try {
  await sql.connect();
  console.log("A ler dados do Firestore e a importar para Neon...");
  await importUsers();
  await importPosts();
  await importComments();
  await importMissions();
  await importExercises();
  await importContacts();
  await importGlobalAchievements();
  console.log("Importação concluída. Documentos processados:", counts);
  console.log("O Firestore original não foi alterado.");
} catch (error) {
  console.error("Importação interrompida. Podes executar novamente sem duplicar IDs:", error instanceof Error ? error.message : "erro desconhecido");
  process.exitCode = 1;
} finally {
  await sql.end().catch(() => undefined);
  await app.delete().catch(() => undefined);
}
