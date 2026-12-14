import heroJournalImg from './assets/images/hero_journal_morning_1797272911633.jpg';
import neuroscienceImg from './assets/images/article_neuroscience_calm_1797272911934.jpg';
import dailyRitualImg from './assets/images/article_daily_ritual_1797272912277.jpg';
import mindfulPauseImg from './assets/images/article_mindful_pause_1797272912658.jpg';

export const EDITORIAL_IMAGES = {
  hero: heroJournalImg,
  science: neuroscienceImg,
  ritual: dailyRitualImg,
  pause: mindfulPauseImg,
};

export const Type = {
  OBJECT: 'OBJECT',
  STRING: 'STRING',
  NUMBER: 'NUMBER',
  INTEGER: 'INTEGER',
  BOOLEAN: 'BOOLEAN',
  ARRAY: 'ARRAY',
} as const;

export async function apiFetch<T = any>(url: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const res = await fetch(url, {
    ...init,
    credentials: 'include',
    headers,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Erro na requisição (${res.status})`);
  }
  return data as T;
}

export const getAI = () => ({
  models: {
    generateContent: async (payload: { model?: string; contents: unknown; config?: unknown }) => {
      return apiFetch<{ text: string }>('/api/ai/generate', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
  },
});

export interface UserProfile {
  uid: string;
  email?: string;
  displayName: string;
  streak: number;
  points: number;
  lastEntryDate: string | null;
  role: string;
  notificationsEnabled?: boolean;
  notificationTime?: string;
  avatarUrl?: string;
}

export interface Entry {
  id: string;
  content: string;
  date: any;
  timestamp: number;
}

export interface Post {
  id: string;
  title: string;
  excerpt: string;
  content: string;
  category: string;
  date: string;
  timestamp: number;
  imageUrl?: string;
}

export interface Mission {
  id: string;
  title: string;
  description: string;
  points: number;
  category: string;
  active: boolean;
}

export interface PracticalExercise {
  id: string;
  title: string;
  description: string;
  time: string;
  difficulty: string;
  active: boolean;
}

export interface PostComment {
  id: string;
  userId: string;
  userName: string;
  content: string;
  timestamp: number;
}

export interface ContactMessage {
  id: string;
  name: string;
  email: string;
  message: string;
  timestamp: number;
  read: boolean;
}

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

export interface AIAuditLog {
  id: string;
  actionType: string;
  targetId: string | null;
  summary: string;
  status: string;
  userId: string | null;
  timestamp: number;
}

export function resolvePostImage(post: Pick<Post, 'id' | 'category' | 'imageUrl'>): string {
  if (post.imageUrl && !post.imageUrl.includes('picsum.photos') && !post.imageUrl.includes('unsplash.com')) {
    return post.imageUrl;
  }
  if (post.id === 'static-1' || post.category === 'Ciência') return neuroscienceImg;
  if (post.id === 'static-2' || post.category === 'Guia') return dailyRitualImg;
  if (post.category === 'Inspiração') return mindfulPauseImg;
  return heroJournalImg;
}

export const QUOTES = [
  { text: 'A gratidão é a memória do coração.', author: 'Jean-Baptiste Massieu' },
  { text: 'Não é o que temos, mas o que desfrutamos que constitui nossa abundância.', author: 'Epicuro' },
  { text: 'A gratidão transforma o que temos em suficiente.', author: 'Anônimo' },
  { text: 'A gratidão é a flor mais bela que brota da alma.', author: 'Henry Ward Beecher' },
  { text: 'A raiz de todo bem repousa no solo da gratidão.', author: 'Dalai Lama' },
  { text: 'Quem é grato pelo pouco encontra tranquilidade no muito.', author: 'Sêneca' },
  { text: 'A atenção plena ao que já existe muda o peso do dia.', author: 'Diário da Gratidão' },
];

export const STATIC_POSTS: Post[] = [
  {
    id: 'static-1',
    title: 'A Ciência da Gratidão: Como seu cérebro muda com a prática',
    excerpt: 'Descubra como a neurociência explica os efeitos psicológicos e físicos de registrar momentos de gratidão.',
    category: 'Ciência',
    date: '30 de Abril, 2026',
    timestamp: Date.now(),
    imageUrl: neuroscienceImg,
    content: `A gratidão não é apenas um sentimento passageiro; é um estado de atenção que, quando praticado regularmente, reorganiza a forma como processamos experiências cotidianas. Pesquisas conduzidas em universidades como UCLA e UC Berkeley mostraram que expressar gratidão ativa regiões ligadas à regulação emocional, como o córtex pré-frontal medial.

**O ciclo de recompensa e calma**
Quando registramos algo positivo com clareza, o cérebro associa atenção consciente a bem-estar, favorecendo a liberação de dopamina e serotonina e reduzindo a ruminação noturna.

**Benefícios observados ao longo das semanas**
- **Menos tensão diária:** Práticas breves auxiliam na redução dos níveis basais de cortisol.
- **Sono mais estável:** Escrever por cinco minutos antes de dormir acalma pensamentos acelerados.
- **Vínculos mais fortes:** Reconhecer gestos simples fortalece a empatia nos relacionamentos.

No Diário da Gratidão, o objetivo é oferecer um espaço calmo, livre de ruído visual, para que essa prática caiba em poucos minutos do seu dia.`,
  },
  {
    id: 'static-2',
    title: '5 Exercícios práticos de gratidão para começar hoje',
    excerpt: 'Práticas diretas e realistas para incorporar a escrita reflexiva na sua rotina sem exigir muito tempo.',
    category: 'Guia',
    date: '29 de Abril, 2026',
    timestamp: Date.now() - 86400000,
    imageUrl: dailyRitualImg,
    content: `Criar um hábito duradouro funciona melhor quando começamos pequeno. Abaixo estão cinco práticas simples que você pode aplicar diretamente no diário:

1. **As três coisas do dia:** Ao final da tarde ou à noite, registre três momentos concretos que correram bem, mesmo que pequenos.
2. **Agradecimento específico:** Pense em alguém que facilitou a sua semana e escreva o motivo exato pelo qual aquele gesto importou.
3. **Constância leve:** Em vez de textos longos, prefira duas linhas honestas todos os dias.
4. **Pausa de observação:** Pare por três minutos longe de telas e note um detalhe agradável ao seu redor.
5. **Releitura semanal:** No fim de semana, volte ao seu histórico para lembrar de conquistas que teriam passado despercebidas.

A consistência nasce da simplicidade: um café tranquilo, uma conversa boa ou um problema resolvido já são registros completos.`,
  },
];
