import React, { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import ReactMarkdown from 'react-markdown';
import DOMPurify from 'dompurify';
import { Check, CheckCircle2, ArrowRight, X, Link as LinkIcon, Share2 } from 'lucide-react';
import { format } from 'date-fns';
import { cn } from '../lib/utils';
import {
  UserProfile,
  Mission,
  PracticalExercise,
  Post,
  PostComment,
  STATIC_POSTS,
  apiFetch,
  resolvePostImage,
} from '../types';
import { Button, Card, EditorialImage, useToast } from './ui';

// --- Exercises & Missions Page ---
export const ExercisesPage = ({
  user,
  onUserUpdate,
}: {
  user: UserProfile | null;
  onUserUpdate?: (user: UserProfile) => void;
}) => {
  const { showToast } = useToast();
  const [missions, setMissions] = useState<Mission[]>([]);
  const [practicalExercises, setPracticalExercises] = useState<PracticalExercise[]>([]);
  const [completedMissions, setCompletedMissions] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [completingId, setCompletingId] = useState<string | null>(null);
  const [proofTarget, setProofTarget] = useState<{
    id: string;
    type: 'mission' | 'exercise';
    title: string;
    description: string;
    points: number;
  } | null>(null);
  const [reflectionText, setReflectionText] = useState('');
  const [saveToDiary, setSaveToDiary] = useState(true);
  const [proofError, setProofError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const loadData = async () => {
      try {
        const [mRes, eRes] = await Promise.all([
          apiFetch<{ missions: Mission[] }>('/api/missions'),
          apiFetch<{ exercises: PracticalExercise[] }>('/api/exercises'),
        ]);
        if (!active) return;
        setMissions(mRes.missions || []);
        setPracticalExercises(eRes.exercises || []);

        if (user) {
          const stats = await apiFetch<{ completedIds: string[] }>('/api/user/stats');
          if (active) setCompletedMissions(stats.completedIds || []);
        }
      } catch (err) {
        console.error('Erro ao carregar práticas:', err);
      } finally {
        if (active) setLoading(false);
      }
    };
    loadData();
    return () => {
      active = false;
    };
  }, [user?.uid]);

  const openProofModal = (
    target: { id: string; type: 'mission' | 'exercise'; title: string; description: string; points: number },
  ) => {
    if (!user || completedMissions.includes(target.id)) return;
    setProofTarget(target);
    setReflectionText('');
    setSaveToDiary(true);
    setProofError(null);
  };

  const submitVerifiedCompletion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !proofTarget || completingId) return;

    const clean = reflectionText.trim();
    if (clean.length < 20) {
      setProofError('Escreva pelo menos 20 caracteres contando como você realizou esta prática.');
      return;
    }

    setCompletingId(proofTarget.id);
    setProofError(null);
    try {
      const res = await apiFetch<{
        pointsAwarded: number;
        verificationReason?: string;
        user: UserProfile;
      }>('/api/completions', {
        method: 'POST',
        body: JSON.stringify({
          itemId: proofTarget.id,
          type: proofTarget.type,
          reflectionText: clean,
          saveToDiary,
        }),
      });
      setCompletedMissions((prev) => [...prev, proofTarget.id]);
      if (res.user && onUserUpdate) onUserUpdate(res.user);
      setProofTarget(null);
      setReflectionText('');
      showToast(
        `${res.verificationReason || 'Prática validada'} (+${res.pointsAwarded} pts).`,
        'success',
      );
    } catch (err: any) {
      setProofError(err.message || 'Não foi possível validar sua prática.');
    } finally {
      setCompletingId(null);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-10 sm:py-12 space-y-12">
      {/* Verification Proof Modal */}
      {proofTarget && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/55 backdrop-blur-xs">
          <div className="w-full max-w-lg bg-card border border-border-theme rounded-2xl p-6 shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1">
                <p className="text-xs font-medium text-primary">
                  Validação anti-burla · +{proofTarget.points} pontos
                </p>
                <h3 className="font-serif text-xl font-semibold text-text">{proofTarget.title}</h3>
              </div>
              <button
                type="button"
                onClick={() => setProofTarget(null)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-text-muted hover:text-text hover:bg-surface cursor-pointer"
                aria-label="Fechar janela"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-text-muted leading-relaxed bg-surface border border-border-theme rounded-xl p-3.5">
              {proofTarget.description}
            </p>

            <form onSubmit={submitVerifiedCompletion} className="space-y-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <label className="font-medium text-text">Como você praticou hoje?</label>
                  <span
                    className={cn(
                      'tabular-nums',
                      reflectionText.trim().length >= 20 ? 'text-primary' : 'text-text-muted',
                    )}
                  >
                    {reflectionText.trim().length}/20 mín.
                  </span>
                </div>
                <textarea
                  value={reflectionText}
                  onChange={(e) => {
                    setReflectionText(e.target.value);
                    if (proofError) setProofError(null);
                  }}
                  placeholder="Escreva brevemente o que você percebeu, agradeceu ou realizou nesta prática..."
                  className="w-full bg-bg border border-border-theme rounded-xl px-4 py-3 text-sm text-text focus:border-primary outline-none h-32 resize-none"
                  required
                />
                <p className="text-[11px] text-text-muted leading-relaxed">
                  A IA verifica se a reflexão corresponde à prática antes de liberar pontos e conquistas.
                </p>
              </div>

              <label className="flex items-center gap-2.5 text-xs text-text cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={saveToDiary}
                  onChange={(e) => setSaveToDiary(e.target.checked)}
                  className="w-4 h-4 accent-primary rounded"
                />
                <span>Salvar este relato também no meu diário</span>
              </label>

              {proofError && (
                <div className="p-3 rounded-xl bg-accent/10 border border-accent/25 text-xs text-accent leading-relaxed">
                  {proofError}
                </div>
              )}

              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-1">
                <Button type="button" variant="secondary" onClick={() => setProofTarget(null)}>
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  disabled={completingId === proofTarget.id || reflectionText.trim().length < 20}
                >
                  {completingId === proofTarget.id ? 'Verificando com IA...' : 'Validar e concluir'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      <header className="space-y-3 border-b border-border-theme pb-6">
        <p className="text-xs font-medium text-primary">Práticas diárias</p>
        <h1 className="font-serif text-3xl md:text-4xl font-semibold text-text">
          Exercícios e missões guiadas
        </h1>
        <p className="text-sm text-text-muted max-w-2xl">
          Pequenos desafios e roteiros curados pela IA. Para concluir e pontuar, registre um breve relato verdadeiro da sua experiência.
        </p>
      </header>

      {!user && (
        <div className="p-5 rounded-2xl bg-surface border border-border-theme flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-sm font-semibold text-text">Entre para registrar seu progresso</p>
            <p className="text-xs text-text-muted">
              Você pode ler todos os roteiros livremente ou entrar gratuitamente para acompanhar suas conquistas.
            </p>
          </div>
          <Link to="/app" className="shrink-0">
            <Button variant="secondary" className="text-xs w-full sm:w-auto">
              Entrar ou criar conta
            </Button>
          </Link>
        </div>
      )}

      {/* Daily Missions */}
      <section className="space-y-5">
        <div className="flex items-baseline justify-between">
          <h2 className="font-serif text-2xl font-semibold text-text">Missões do dia</h2>
          <span className="text-xs text-text-muted tabular-nums">{missions.length} ativas</span>
        </div>

        {loading ? (
          <p className="text-sm text-text-muted py-6">Carregando missões...</p>
        ) : missions.length === 0 ? (
          <Card className="p-8 text-center text-sm text-text-muted">
            Nenhuma missão ativa no momento.
          </Card>
        ) : (
          <Card className="p-0 divide-y divide-border-theme overflow-hidden">
            {missions.map((mission) => {
              const isCompleted = completedMissions.includes(mission.id);
              return (
                <div
                  key={mission.id}
                  className={cn(
                    'p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-colors',
                    isCompleted ? 'bg-surface/50' : '',
                  )}
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex items-center gap-2 text-xs text-text-muted tabular-nums">
                      <span>{mission.category}</span>
                      <span aria-hidden="true">·</span>
                      <span>+{mission.points} pontos</span>
                    </div>
                    <h3 className="text-base font-semibold text-text flex items-center gap-2">
                      <span>{mission.title}</span>
                      {isCompleted && <CheckCircle2 className="w-4 h-4 text-primary shrink-0" />}
                    </h3>
                    <p className="text-sm text-text-muted leading-relaxed max-w-2xl">{mission.description}</p>
                  </div>

                  <Button
                    onClick={() =>
                      openProofModal({
                        id: mission.id,
                        type: 'mission',
                        title: mission.title,
                        description: mission.description,
                        points: mission.points,
                      })
                    }
                    disabled={!user || completingId === mission.id || isCompleted}
                    variant={isCompleted ? 'ghost' : 'secondary'}
                    className={cn('shrink-0 text-xs w-full sm:w-auto', isCompleted && 'text-primary')}
                  >
                    {isCompleted ? 'Concluída' : user ? 'Registrar conclusão' : 'Entre para concluir'}
                  </Button>
                </div>
              );
            })}
          </Card>
        )}
      </section>

      {/* Practical Exercises */}
      <section className="space-y-6 pt-2">
        <div className="flex items-baseline justify-between">
          <h2 className="font-serif text-2xl font-semibold text-text">Exercícios guiados</h2>
          <span className="text-xs text-text-muted tabular-nums">{practicalExercises.length} roteiros</span>
        </div>

        {practicalExercises.length > 0 ? (
          <div className="grid md:grid-cols-2 gap-6">
            {practicalExercises.map((ex) => {
              const isCompleted = completedMissions.includes(ex.id);
              return (
                <Card key={ex.id} className="flex flex-col justify-between space-y-6">
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2 text-xs text-text-muted tabular-nums">
                      <span>
                        {ex.time} · {ex.difficulty}
                      </span>
                      {isCompleted && (
                        <span className="inline-flex items-center gap-1 text-primary font-medium">
                          <Check className="w-3.5 h-3.5" /> Concluído
                        </span>
                      )}
                    </div>
                    <h3 className="font-serif text-xl font-semibold text-text">{ex.title}</h3>
                    <p className="text-sm text-text-muted leading-relaxed whitespace-pre-line">{ex.description}</p>
                  </div>

                  <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3 pt-4 border-t border-border-theme">
                    {!isCompleted && (
                      <Link to={`/app?prompt=${encodeURIComponent(ex.description)}`} className="flex-1">
                        <Button className="w-full text-xs">
                          <span>Escrever no diário</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </Button>
                      </Link>
                    )}
                    <Button
                      onClick={() =>
                        openProofModal({
                          id: ex.id,
                          type: 'exercise',
                          title: ex.title,
                          description: ex.description,
                          points: 15,
                        })
                      }
                      disabled={!user || completingId === ex.id || isCompleted}
                      variant="secondary"
                      className={cn(isCompleted ? 'w-full text-primary' : 'text-xs w-full sm:w-auto')}
                    >
                      {isCompleted
                        ? 'Prática concluída'
                        : user
                          ? 'Validar (+15 pts)'
                          : 'Entre para concluir'}
                    </Button>
                  </div>
                </Card>
              );
            })}
          </div>
        ) : (
          <Card className="p-8 text-center text-sm text-text-muted">
            Nenhum exercício prático disponível no momento.
          </Card>
        )}
      </section>
    </div>
  );
};

// --- Comments Section ---
const CommentSection = ({ postId, user }: { postId: string; user: UserProfile | null }) => {
  const { showToast } = useToast();
  const [comments, setComments] = useState<PostComment[]>([]);
  const [newComment, setNewComment] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;
    apiFetch<{ comments: PostComment[] }>(`/api/posts/${encodeURIComponent(postId)}/comments`)
      .then((data) => {
        if (active) setComments(data.comments || []);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [postId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !newComment.trim() || loading) return;
    setLoading(true);
    try {
      const data = await apiFetch<{ comment: PostComment }>(`/api/posts/${encodeURIComponent(postId)}/comments`, {
        method: 'POST',
        body: JSON.stringify({ content: newComment.trim() }),
      });
      setComments((prev) => [data.comment, ...prev]);
      setNewComment('');
    } catch (err: any) {
      showToast(err.message || 'Não foi possível enviar comentário.', 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-baseline justify-between">
        <h3 className="font-serif text-xl font-semibold text-text">Comentários</h3>
        <span className="text-xs text-text-muted tabular-nums">{comments.length}</span>
      </div>

      {user ? (
        <form onSubmit={handleSubmit} className="space-y-3">
          <textarea
            value={newComment}
            onChange={(e) => setNewComment(e.target.value)}
            placeholder="Compartilhe uma reflexão sobre este texto..."
            className="w-full bg-bg border border-border-theme rounded-xl px-4 py-3 text-sm text-text focus:border-primary outline-none transition-colors h-24 resize-none"
          />
          <div className="flex justify-end">
            <Button type="submit" disabled={loading || !newComment.trim()}>
              {loading ? 'Enviando...' : 'Publicar comentário'}
            </Button>
          </div>
        </form>
      ) : (
        <div className="p-5 rounded-xl bg-surface border border-border-theme flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs text-text-muted">Entre na sua conta para participar da conversa.</p>
          <Link to="/app" className="shrink-0">
            <Button variant="secondary" className="text-xs min-h-[36px] py-1.5">
              Entrar
            </Button>
          </Link>
        </div>
      )}

      {comments.length === 0 ? (
        <p className="text-xs text-text-muted py-4">Nenhum comentário ainda.</p>
      ) : (
        <div className="divide-y divide-border-theme">
          {comments.map((comment) => (
            <div key={comment.id} className="py-4 space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-text">{comment.userName}</span>
                <time className="text-text-muted tabular-nums">
                  {format(new Date(comment.timestamp), 'dd/MM/yyyy · HH:mm')}
                </time>
              </div>
              <p className="text-sm text-text-muted leading-relaxed whitespace-pre-wrap">{comment.content}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

// --- Article Reader Modal ---
const PostModal = ({ post, onClose, user }: { post: Post; onClose: () => void; user: UserProfile | null }) => {
  const { showToast } = useToast();
  const sanitizedContent = useMemo(() => DOMPurify.sanitize(post.content), [post.content]);

  const handleCopyLink = () => {
    navigator.clipboard.writeText(window.location.href);
    showToast('Link copiado.', 'success');
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-0 md:p-6 bg-black/60 backdrop-blur-xs">
      <div className="w-full max-w-3xl h-full md:max-h-[90vh] bg-card border border-border-theme md:rounded-2xl shadow-2xl overflow-hidden flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-border-theme bg-card shrink-0">
          <div className="text-xs text-text-muted flex items-center gap-2">
            <span>{post.category}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{post.date}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopyLink}
              className="p-2 rounded-lg text-text-muted hover:text-text hover:bg-surface transition-colors cursor-pointer"
              title="Copiar link"
              aria-label="Copiar link"
            >
              <LinkIcon className="w-4 h-4" />
            </button>
            <a
              href={`https://wa.me/?text=${encodeURIComponent(post.title + ' ' + window.location.href)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="p-2 rounded-lg text-text-muted hover:text-text hover:bg-surface transition-colors"
              title="Compartilhar"
              aria-label="Compartilhar"
            >
              <Share2 className="w-4 h-4" />
            </a>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg text-text-muted hover:text-text hover:bg-surface transition-colors cursor-pointer"
              aria-label="Fechar artigo"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="overflow-y-auto p-6 md:p-10 space-y-8">
          <div className="space-y-4">
            <h2 className="font-serif text-3xl md:text-4xl font-semibold text-text leading-tight">{post.title}</h2>
            <p className="text-base text-text-muted leading-relaxed">{post.excerpt}</p>
          </div>

          <div className="aspect-[16/9] rounded-xl overflow-hidden border border-border-theme bg-surface">
            <EditorialImage src={resolvePostImage(post)} alt={post.title} />
          </div>

          <div className="prose dark:prose-invert max-w-none text-text leading-relaxed space-y-5">
            <ReactMarkdown>{sanitizedContent}</ReactMarkdown>
          </div>

          <div className="border-t border-border-theme pt-8">
            <CommentSection postId={post.id} user={user} />
          </div>
        </div>
      </div>
    </div>
  );
};

// --- Articles Page ---
export const ArticlesPage = ({ user }: { user: UserProfile | null }) => {
  const [posts, setPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [selectedPost, setSelectedPost] = useState<Post | null>(null);
  const [filter, setFilter] = useState('Tudo');
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(true);

  const PAGE_SIZE = 6;

  const fetchPosts = async (isInitial = false) => {
    if (isInitial) setLoading(true);
    else setLoadingMore(true);

    try {
      const currentOffset = isInitial ? 0 : offset;
      const params = new URLSearchParams({
        category: filter,
        limit: String(PAGE_SIZE),
        offset: String(currentOffset),
      });
      const data = await apiFetch<{ posts: Post[] }>(`/api/posts?${params.toString()}`);
      const newPosts = data.posts || [];

      let allPosts = isInitial ? [...STATIC_POSTS, ...newPosts] : newPosts;
      if (filter !== 'Tudo') {
        allPosts = allPosts.filter((p) => p.category === filter);
      }

      if (isInitial) {
        setPosts(allPosts);
      } else {
        setPosts((prev) => [...prev, ...allPosts]);
      }

      setOffset(currentOffset + newPosts.length);
      setHasMore(newPosts.length === PAGE_SIZE);
    } catch {
      if (isInitial) {
        setPosts(filter === 'Tudo' ? STATIC_POSTS : STATIC_POSTS.filter((p) => p.category === filter));
      }
      setHasMore(false);
    } finally {
      if (isInitial) setLoading(false);
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    fetchPosts(true);
  }, [filter]);

  const categories = useMemo(() => {
    const fixed = ['Ciência', 'Guia', 'Inspiração', 'Carreira'];
    const fromPosts = posts.map((p) => p.category);
    return ['Tudo', ...Array.from(new Set([...fixed, ...fromPosts]))];
  }, [posts]);

  return (
    <div className="max-w-6xl mx-auto px-6 py-12 space-y-10">
      {selectedPost && <PostModal post={selectedPost} user={user} onClose={() => setSelectedPost(null)} />}

      <header className="flex flex-col md:flex-row md:items-end justify-between gap-6 border-b border-border-theme pb-6">
        <div className="space-y-2">
          <p className="text-xs font-medium text-primary">Leitura</p>
          <h1 className="font-serif text-3xl md:text-4xl font-semibold text-text">Artigos & Guias</h1>
          <p className="text-sm text-text-muted max-w-xl">
            Textos práticos sobre neurociência, atenção plena e escrita reflexiva no dia a dia.
          </p>
        </div>

        <div className="inline-flex flex-wrap gap-1 p-1 rounded-lg bg-surface border border-border-theme self-start">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setFilter(cat)}
              className={cn(
                'px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap',
                filter === cat ? 'bg-card text-text shadow-xs' : 'text-text-muted hover:text-text',
              )}
            >
              {cat}
            </button>
          ))}
        </div>
      </header>

      {loading ? (
        <p className="text-sm text-text-muted py-16 text-center">Carregando artigos...</p>
      ) : posts.length === 0 ? (
        <p className="text-sm text-text-muted py-16 text-center">Nenhum artigo encontrado nesta categoria.</p>
      ) : (
        <div className="space-y-10">
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-8">
            {posts.map((post) => (
              <article
                key={post.id}
                onClick={() => setSelectedPost(post)}
                className="group cursor-pointer flex flex-col space-y-4"
              >
                <div className="aspect-[4/3] rounded-xl overflow-hidden border border-border-theme bg-surface">
                  <EditorialImage
                    src={resolvePostImage(post)}
                    alt={post.title}
                    className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
                  />
                </div>
                <div className="space-y-2 flex-1">
                  <div className="text-xs text-text-muted flex items-center gap-2">
                    <span>{post.category}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{post.date}</span>
                  </div>
                  <h2 className="font-serif text-xl font-semibold text-text group-hover:text-primary transition-colors leading-snug">
                    {post.title}
                  </h2>
                  <p className="text-sm text-text-muted line-clamp-2 leading-relaxed">{post.excerpt}</p>
                </div>
                <div className="inline-flex items-center gap-1.5 text-xs font-medium text-primary">
                  <span>Ler artigo</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </div>
              </article>
            ))}
          </div>

          {hasMore && (
            <div className="flex justify-center pt-4">
              <Button onClick={() => fetchPosts(false)} disabled={loadingMore} variant="secondary">
                {loadingMore ? 'Carregando...' : 'Carregar mais artigos'}
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

// --- Contact Page ---
export const ContactPage = () => {
  const { showToast } = useToast();
  const [formData, setFormData] = useState({ name: '', email: '', message: '' });
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name || !formData.email || !formData.message) return;

    setLoading(true);
    try {
      await apiFetch('/api/contacts', {
        method: 'POST',
        body: JSON.stringify(formData),
      });
      setSubmitted(true);
      setFormData({ name: '', email: '', message: '' });
    } catch (err: any) {
      showToast(err.message || 'Erro ao enviar mensagem.', 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-xl mx-auto px-6 py-14 space-y-8">
      <header className="space-y-2">
        <h1 className="font-serif text-3xl font-semibold text-text">Contato</h1>
        <p className="text-sm text-text-muted">
          Dúvidas, sugestões de melhoria ou comentários sobre sua experiência com o aplicativo.
        </p>
      </header>

      <Card className="p-8">
        {submitted ? (
          <div className="text-center py-8 space-y-4">
            <CheckCircle2 className="w-8 h-8 text-primary mx-auto" />
            <h2 className="font-serif text-2xl font-semibold text-text">Mensagem enviada</h2>
            <p className="text-sm text-text-muted">Obrigado por escrever. Responderemos assim que possível.</p>
            <Button onClick={() => setSubmitted(false)} variant="secondary">
              Enviar outra mensagem
            </Button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-text-muted">Nome</label>
              <input
                type="text"
                required
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-lg border border-border-theme bg-bg text-sm text-text focus:border-primary outline-none transition-colors"
                placeholder="Seu nome"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-text-muted">E-mail</label>
              <input
                type="email"
                required
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-lg border border-border-theme bg-bg text-sm text-text focus:border-primary outline-none transition-colors"
                placeholder="seu@email.com"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-text-muted">Mensagem</label>
              <textarea
                required
                value={formData.message}
                onChange={(e) => setFormData({ ...formData, message: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-lg border border-border-theme bg-bg text-sm text-text focus:border-primary outline-none transition-colors min-h-[140px]"
                placeholder="Escreva sua mensagem..."
              />
            </div>
            <Button type="submit" disabled={loading} className="w-full">
              {loading ? 'Enviando...' : 'Enviar mensagem'}
            </Button>
          </form>
        )}
      </Card>
    </div>
  );
};

// --- Legal Prose Page ---
export const LegalPage = ({ title, content }: { title: string; content: React.ReactNode }) => (
  <div className="max-w-3xl mx-auto px-6 py-14 space-y-6">
    <h1 className="font-serif text-3xl font-semibold text-text border-b border-border-theme pb-5">{title}</h1>
    <div className="prose dark:prose-invert max-w-none text-text-muted text-sm leading-relaxed space-y-4">
      {content}
    </div>
  </div>
);
