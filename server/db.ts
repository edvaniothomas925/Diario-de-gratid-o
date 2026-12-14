import { neon } from '@neondatabase/serverless';

export const ADMIN_EMAIL = 'edvaniothomas925@gmail.com';

const globalStore = globalThis as typeof globalThis & {
  __neonSchemaReadyPromise?: Promise<void>;
};

export function getSql() {
  const url = process.env['DATABASE_URL'];
  if (!url) {
    throw new Error('DATABASE_URL is not configured in Settings > Secrets.');
  }
  return neon(url);
}

export async function ensureSchema(): Promise<ReturnType<typeof neon>> {
  const sql = getSql();
  if (!globalStore.__neonSchemaReadyPromise) {
    globalStore.__neonSchemaReadyPromise = (async () => {
      await sql`
        CREATE TABLE IF NOT EXISTS users (
          id TEXT PRIMARY KEY,
          email TEXT UNIQUE NOT NULL,
          password_hash TEXT,
          display_name TEXT NOT NULL,
          avatar_url TEXT,
          streak INTEGER NOT NULL DEFAULT 0,
          points INTEGER NOT NULL DEFAULT 0,
          last_entry_date TEXT,
          role TEXT NOT NULL DEFAULT 'user',
          notifications_enabled BOOLEAN NOT NULL DEFAULT false,
          notification_time TEXT NOT NULL DEFAULT '20:00',
          created_at BIGINT NOT NULL
        )
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS sessions (
          session_hash TEXT PRIMARY KEY,
          user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          expires_at BIGINT NOT NULL,
          remember_me BOOLEAN NOT NULL DEFAULT true
        )
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS entries (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          content TEXT NOT NULL,
          date TEXT NOT NULL,
          timestamp BIGINT NOT NULL
        )
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS completions (
          user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          mission_id TEXT NOT NULL,
          type TEXT NOT NULL DEFAULT 'mission',
          timestamp BIGINT NOT NULL,
          PRIMARY KEY (user_id, mission_id)
        )
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS posts (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          excerpt TEXT NOT NULL,
          content TEXT NOT NULL,
          category TEXT NOT NULL,
          date TEXT NOT NULL,
          timestamp BIGINT NOT NULL,
          image_url TEXT
        )
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS post_comments (
          id TEXT PRIMARY KEY,
          post_id TEXT NOT NULL,
          user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          user_name TEXT NOT NULL,
          content TEXT NOT NULL,
          timestamp BIGINT NOT NULL
        )
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS missions (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          description TEXT NOT NULL,
          points INTEGER NOT NULL DEFAULT 10,
          category TEXT NOT NULL,
          active BOOLEAN NOT NULL DEFAULT true,
          timestamp BIGINT NOT NULL
        )
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS practical_exercises (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          description TEXT NOT NULL,
          time TEXT NOT NULL,
          difficulty TEXT NOT NULL,
          active BOOLEAN NOT NULL DEFAULT true,
          timestamp BIGINT NOT NULL
        )
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS global_achievements (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          desc_text TEXT NOT NULL,
          icon TEXT NOT NULL,
          rule_type TEXT NOT NULL DEFAULT 'points',
          threshold INTEGER NOT NULL DEFAULT 100,
          active BOOLEAN NOT NULL DEFAULT true,
          timestamp BIGINT NOT NULL
        )
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS ai_audit_logs (
          id TEXT PRIMARY KEY,
          action_type TEXT NOT NULL,
          target_id TEXT,
          summary TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'approved',
          user_id TEXT,
          timestamp BIGINT NOT NULL
        )
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS contacts (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          email TEXT NOT NULL,
          message TEXT NOT NULL,
          timestamp BIGINT NOT NULL,
          read BOOLEAN NOT NULL DEFAULT false
        )
      `;

      // Ensure columns exist if tables pre-existed with an older schema
      await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS password_hash TEXT`;
      await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS display_name TEXT NOT NULL DEFAULT 'Usuário'`;
      await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url TEXT`;
      await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS streak INTEGER NOT NULL DEFAULT 0`;
      await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS points INTEGER NOT NULL DEFAULT 0`;
      await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS last_entry_date TEXT`;
      await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'user'`;
      await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS notifications_enabled BOOLEAN NOT NULL DEFAULT false`;
      await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS notification_time TEXT NOT NULL DEFAULT '20:00'`;
      await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS created_at BIGINT NOT NULL DEFAULT 0`;

      await sql`ALTER TABLE sessions ADD COLUMN IF NOT EXISTS session_hash TEXT`;
      await sql`ALTER TABLE sessions ADD COLUMN IF NOT EXISTS user_id TEXT`;
      await sql`ALTER TABLE sessions ADD COLUMN IF NOT EXISTS expires_at BIGINT NOT NULL DEFAULT 0`;
      await sql`ALTER TABLE sessions ADD COLUMN IF NOT EXISTS remember_me BOOLEAN NOT NULL DEFAULT true`;
      await sql`CREATE UNIQUE INDEX IF NOT EXISTS sessions_session_hash_idx ON sessions (session_hash)`;

      await sql`ALTER TABLE entries ADD COLUMN IF NOT EXISTS id TEXT`;
      await sql`ALTER TABLE entries ADD COLUMN IF NOT EXISTS user_id TEXT`;
      await sql`ALTER TABLE entries ADD COLUMN IF NOT EXISTS content TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE entries ADD COLUMN IF NOT EXISTS date TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE entries ADD COLUMN IF NOT EXISTS timestamp BIGINT NOT NULL DEFAULT 0`;

      await sql`ALTER TABLE completions ADD COLUMN IF NOT EXISTS user_id TEXT`;
      await sql`ALTER TABLE completions ADD COLUMN IF NOT EXISTS mission_id TEXT`;
      await sql`ALTER TABLE completions ADD COLUMN IF NOT EXISTS type TEXT NOT NULL DEFAULT 'mission'`;
      await sql`ALTER TABLE completions ADD COLUMN IF NOT EXISTS timestamp BIGINT NOT NULL DEFAULT 0`;

      await sql`ALTER TABLE posts ADD COLUMN IF NOT EXISTS id TEXT`;
      await sql`ALTER TABLE posts ADD COLUMN IF NOT EXISTS title TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE posts ADD COLUMN IF NOT EXISTS excerpt TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE posts ADD COLUMN IF NOT EXISTS content TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE posts ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT 'Ciência'`;
      await sql`ALTER TABLE posts ADD COLUMN IF NOT EXISTS date TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE posts ADD COLUMN IF NOT EXISTS image_url TEXT`;
      await sql`ALTER TABLE posts ADD COLUMN IF NOT EXISTS timestamp BIGINT NOT NULL DEFAULT 0`;

      await sql`ALTER TABLE post_comments ADD COLUMN IF NOT EXISTS id TEXT`;
      await sql`ALTER TABLE post_comments ADD COLUMN IF NOT EXISTS post_id TEXT`;
      await sql`ALTER TABLE post_comments ADD COLUMN IF NOT EXISTS user_id TEXT`;
      await sql`ALTER TABLE post_comments ADD COLUMN IF NOT EXISTS user_name TEXT NOT NULL DEFAULT 'Usuário'`;
      await sql`ALTER TABLE post_comments ADD COLUMN IF NOT EXISTS content TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE post_comments ADD COLUMN IF NOT EXISTS timestamp BIGINT NOT NULL DEFAULT 0`;

      await sql`ALTER TABLE missions ADD COLUMN IF NOT EXISTS id TEXT`;
      await sql`ALTER TABLE missions ADD COLUMN IF NOT EXISTS title TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE missions ADD COLUMN IF NOT EXISTS description TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE missions ADD COLUMN IF NOT EXISTS points INTEGER NOT NULL DEFAULT 10`;
      await sql`ALTER TABLE missions ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT 'Diário'`;
      await sql`ALTER TABLE missions ADD COLUMN IF NOT EXISTS active BOOLEAN NOT NULL DEFAULT true`;
      await sql`ALTER TABLE missions ADD COLUMN IF NOT EXISTS timestamp BIGINT NOT NULL DEFAULT 0`;

      await sql`ALTER TABLE practical_exercises ADD COLUMN IF NOT EXISTS id TEXT`;
      await sql`ALTER TABLE practical_exercises ADD COLUMN IF NOT EXISTS title TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE practical_exercises ADD COLUMN IF NOT EXISTS description TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE practical_exercises ADD COLUMN IF NOT EXISTS time TEXT NOT NULL DEFAULT '5 min'`;
      await sql`ALTER TABLE practical_exercises ADD COLUMN IF NOT EXISTS difficulty TEXT NOT NULL DEFAULT 'Iniciante'`;
      await sql`ALTER TABLE practical_exercises ADD COLUMN IF NOT EXISTS active BOOLEAN NOT NULL DEFAULT true`;
      await sql`ALTER TABLE practical_exercises ADD COLUMN IF NOT EXISTS timestamp BIGINT NOT NULL DEFAULT 0`;

      await sql`ALTER TABLE contacts ADD COLUMN IF NOT EXISTS id TEXT`;
      await sql`ALTER TABLE contacts ADD COLUMN IF NOT EXISTS name TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE contacts ADD COLUMN IF NOT EXISTS email TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE contacts ADD COLUMN IF NOT EXISTS message TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE contacts ADD COLUMN IF NOT EXISTS timestamp BIGINT NOT NULL DEFAULT 0`;
      await sql`ALTER TABLE contacts ADD COLUMN IF NOT EXISTS read BOOLEAN NOT NULL DEFAULT false`;

      await sql`ALTER TABLE global_achievements ADD COLUMN IF NOT EXISTS id TEXT`;
      await sql`ALTER TABLE global_achievements ADD COLUMN IF NOT EXISTS name TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE global_achievements ADD COLUMN IF NOT EXISTS desc_text TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE global_achievements ADD COLUMN IF NOT EXISTS icon TEXT NOT NULL DEFAULT '🌱'`;
      await sql`ALTER TABLE global_achievements ADD COLUMN IF NOT EXISTS rule_type TEXT NOT NULL DEFAULT 'points'`;
      await sql`ALTER TABLE global_achievements ADD COLUMN IF NOT EXISTS threshold INTEGER NOT NULL DEFAULT 100`;
      await sql`ALTER TABLE global_achievements ADD COLUMN IF NOT EXISTS active BOOLEAN NOT NULL DEFAULT true`;
      await sql`ALTER TABLE global_achievements ADD COLUMN IF NOT EXISTS timestamp BIGINT NOT NULL DEFAULT 0`;

      const tableSpecs: Array<{
        table: string;
        expected: Set<string>;
        epochCols: Set<string>;
      }> = [
        {
          table: 'users',
          expected: new Set([
            'id',
            'email',
            'password_hash',
            'display_name',
            'avatar_url',
            'streak',
            'points',
            'last_entry_date',
            'role',
            'notifications_enabled',
            'notification_time',
            'created_at',
          ]),
          epochCols: new Set(['created_at']),
        },
        {
          table: 'sessions',
          expected: new Set(['session_hash', 'user_id', 'expires_at', 'remember_me']),
          epochCols: new Set(['expires_at']),
        },
        {
          table: 'entries',
          expected: new Set(['id', 'user_id', 'content', 'date', 'timestamp']),
          epochCols: new Set(['timestamp']),
        },
        {
          table: 'completions',
          expected: new Set(['user_id', 'mission_id', 'type', 'timestamp']),
          epochCols: new Set(['timestamp']),
        },
        {
          table: 'posts',
          expected: new Set(['id', 'title', 'excerpt', 'content', 'category', 'date', 'timestamp', 'image_url']),
          epochCols: new Set(['timestamp']),
        },
        {
          table: 'post_comments',
          expected: new Set(['id', 'post_id', 'user_id', 'user_name', 'content', 'timestamp']),
          epochCols: new Set(['timestamp']),
        },
        {
          table: 'missions',
          expected: new Set(['id', 'title', 'description', 'points', 'category', 'active', 'timestamp']),
          epochCols: new Set(['timestamp']),
        },
        {
          table: 'practical_exercises',
          expected: new Set(['id', 'title', 'description', 'time', 'difficulty', 'active', 'timestamp']),
          epochCols: new Set(['timestamp']),
        },
        {
          table: 'global_achievements',
          expected: new Set(['id', 'name', 'desc_text', 'icon', 'rule_type', 'threshold', 'active', 'timestamp']),
          epochCols: new Set(['timestamp']),
        },
        {
          table: 'ai_audit_logs',
          expected: new Set(['id', 'action_type', 'target_id', 'summary', 'status', 'user_id', 'timestamp']),
          epochCols: new Set(['timestamp']),
        },
        {
          table: 'contacts',
          expected: new Set(['id', 'name', 'email', 'message', 'timestamp', 'read']),
          epochCols: new Set(['timestamp']),
        },
      ];

      for (const spec of tableSpecs) {
        const cols = (await sql`
          SELECT column_name, data_type, is_nullable, column_default
          FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = ${spec.table}
        `) as Array<{
          column_name: string;
          data_type: string;
          is_nullable: string;
          column_default: string | null;
        }>;

        const colNames = new Set(cols.map((c) => c.column_name));
        if (spec.table === 'global_achievements') {
          if (colNames.has('description')) {
            await sql`ALTER TABLE global_achievements ALTER COLUMN description DROP NOT NULL`;
            await sql`
              UPDATE global_achievements
              SET desc_text = description
              WHERE (desc_text = '' OR desc_text IS NULL) AND description IS NOT NULL
            `;
          }
          if (colNames.has('desc')) {
            await sql`ALTER TABLE global_achievements ALTER COLUMN "desc" DROP NOT NULL`;
            await sql`
              UPDATE global_achievements
              SET desc_text = "desc"
              WHERE (desc_text = '' OR desc_text IS NULL) AND "desc" IS NOT NULL
            `;
          }
        }

        for (const col of cols) {
          if (!/^[a-zA-Z0-9_]+$/.test(col.column_name)) continue;

          if (spec.epochCols.has(col.column_name)) {
            if (
              col.data_type === 'timestamp without time zone' ||
              col.data_type === 'timestamp with time zone' ||
              col.data_type === 'date'
            ) {
              await sql.query(`ALTER TABLE "${spec.table}" ALTER COLUMN "${col.column_name}" DROP DEFAULT`);
              await sql.query(
                `ALTER TABLE "${spec.table}" ALTER COLUMN "${col.column_name}" TYPE BIGINT USING COALESCE(FLOOR(EXTRACT(EPOCH FROM "${col.column_name}") * 1000)::BIGINT, 0)`,
              );
              await sql.query(`ALTER TABLE "${spec.table}" ALTER COLUMN "${col.column_name}" SET DEFAULT 0`);
            } else if (col.data_type === 'integer' || col.data_type === 'smallint') {
              await sql.query(
                `ALTER TABLE "${spec.table}" ALTER COLUMN "${col.column_name}" TYPE BIGINT USING COALESCE("${col.column_name}"::BIGINT, 0)`,
              );
            }
          }

          if (!spec.expected.has(col.column_name) && col.is_nullable === 'NO' && !col.column_default) {
            try {
              await sql.query(`ALTER TABLE "${spec.table}" ALTER COLUMN "${col.column_name}" DROP NOT NULL`);
            } catch {
              try {
                if (col.data_type === 'uuid') {
                  await sql.query(`ALTER TABLE "${spec.table}" ALTER COLUMN "${col.column_name}" SET DEFAULT gen_random_uuid()`);
                } else if (col.data_type === 'text' || col.data_type === 'character varying') {
                  await sql.query(
                    `ALTER TABLE "${spec.table}" ALTER COLUMN "${col.column_name}" SET DEFAULT md5(random()::text || clock_timestamp()::text)`,
                  );
                }
              } catch {
                // Ignore if column cannot take a generated default
              }
            }
          }
        }
      }
      await sql`
        CREATE TABLE IF NOT EXISTS app_meta (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL
        )
      `;

      const seededRow = (await sql`SELECT value FROM app_meta WHERE key = 'starter_content_v1'`) as Array<{ value: string }>;
      if (seededRow.length === 0) {
        const [{ count: missionCount }] = (await sql`SELECT COUNT(*)::int AS count FROM missions`) as Array<{ count: number }>;
        const [{ count: exerciseCount }] = (await sql`SELECT COUNT(*)::int AS count FROM practical_exercises`) as Array<{ count: number }>;
        const now = Date.now();

        if (Number(missionCount || 0) === 0) {
          const starterMissions = [
            {
              id: 'starter-mission-1',
              title: 'Três Bênçãos do Dia',
              description: 'Escreva no seu diário três coisas simples pelas quais você é grato hoje.',
              points: 15,
              category: 'Diário',
            },
            {
              id: 'starter-mission-2',
              title: 'Mensagem de Apreciação',
              description: 'Envie uma mensagem curta agradecendo alguém que fez diferença na sua semana.',
              points: 20,
              category: 'Social',
            },
            {
              id: 'starter-mission-3',
              title: 'Pausa Consciente',
              description: 'Reserve 3 minutos sem telas para respirar fundo e notar algo bom ao seu redor.',
              points: 10,
              category: 'Mental',
            },
          ];
          for (const m of starterMissions) {
            await sql`
              INSERT INTO missions (id, title, description, points, category, active, timestamp)
              VALUES (${m.id}, ${m.title}, ${m.description}, ${m.points}, ${m.category}, true, ${now})
              ON CONFLICT (id) DO NOTHING
            `;
          }
        }

        if (Number(exerciseCount || 0) === 0) {
          const starterExercises = [
            {
              id: 'starter-exercise-1',
              title: 'Diário das 3 Bênçãos',
              description: 'Hoje eu sou especialmente grato por 3 momentos que trouxeram paz ao meu dia:\n1. \n2. \n3. ',
              time: '5 min',
              difficulty: 'Iniciante',
            },
            {
              id: 'starter-exercise-2',
              title: 'Carta de Gratidão Silenciosa',
              description: 'Quero agradecer em pensamento a alguém importante na minha vida pelo apoio que me deu recentemente: ',
              time: '7 min',
              difficulty: 'Iniciante',
            },
            {
              id: 'starter-exercise-3',
              title: 'Resignificando um Desafio',
              description: 'Um desafio recente que enfrento e o aprendizado positivo que posso tirar dele hoje é: ',
              time: '10 min',
              difficulty: 'Intermediário',
            },
            {
              id: 'starter-exercise-4',
              title: 'Pequenos Prazeres Cotidianos',
              description: 'Um detalhe simples de hoje (um sabor, um som ou uma conversa) que merece ser celebrado: ',
              time: '3 min',
              difficulty: 'Iniciante',
            },
          ];
          for (const ex of starterExercises) {
            await sql`
              INSERT INTO practical_exercises (id, title, description, time, difficulty, active, timestamp)
              VALUES (${ex.id}, ${ex.title}, ${ex.description}, ${ex.time}, ${ex.difficulty}, true, ${now})
              ON CONFLICT (id) DO NOTHING
            `;
          }
        }

        await sql`
          INSERT INTO app_meta (key, value)
          VALUES ('starter_content_v1', 'done')
          ON CONFLICT (key) DO NOTHING
        `;
      }
    })().catch((err) => {
      globalStore.__neonSchemaReadyPromise = undefined;
      throw err;
    });
  }

  await globalStore.__neonSchemaReadyPromise;
  return sql;
}

export interface DbUserRow {
  id: string;
  email: string;
  password_hash?: string | null;
  display_name: string;
  avatar_url: string | null;
  streak: number | string;
  points: number | string;
  last_entry_date: string | null;
  role: string;
  notifications_enabled: boolean;
  notification_time: string | null;
}

export function mapUserProfile(row: DbUserRow) {
  return {
    uid: row.id,
    email: row.email,
    displayName: row.display_name,
    avatarUrl: row.avatar_url || undefined,
    streak: Number(row.streak || 0),
    points: Number(row.points || 0),
    lastEntryDate: row.last_entry_date || null,
    role: row.role,
    notificationsEnabled: Boolean(row.notifications_enabled),
    notificationTime: row.notification_time || '20:00',
  };
}
