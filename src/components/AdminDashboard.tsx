import React, { useState, useEffect, useCallback } from 'react';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import {
  PenTool,
  Target,
  BookOpen,
  MessageSquare,
  Award,
  Plus,
  Trash2,
  Loader2,
  Check,
  Wand2,
  Cpu,
  ShieldCheck,
  Play,
} from 'lucide-react';
import { cn } from '../lib/utils';
import {
  Post,
  Mission,
  PracticalExercise,
  ContactMessage,
  AutopilotConfig,
  AIAuditLog,
  apiFetch,
  getAI,
  Type,
  resolvePostImage,
} from '../types';
import { Button, Card, ConfirmationModal, EditorialImage, useToast } from './ui';

type AdminTab = 'autopilot' | 'posts' | 'missions' | 'exercises' | 'messages' | 'achievements';

export const AdminDashboard = () => {
  const { showToast } = useToast();
  const [activeTab, setActiveTab] = useState<AdminTab>('autopilot');
  const [autopilotConfig, setAutopilotConfig] = useState<AutopilotConfig | null>(null);
  const [auditLogs, setAuditLogs] = useState<AIAuditLog[]>([]);
  const [systemCounts, setSystemCounts] = useState({
    posts: 0,
    activeMissions: 0,
    activeExercises: 0,
    activeAchievements: 0,
  });
  const [runningCycle, setRunningCycle] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [posts, setPosts] = useState<Post[]>([]);
  const [missions, setMissions] = useState<Mission[]>([]);
  const [exercises, setExercises] = useState<PracticalExercise[]>([]);
  const [messages, setMessages] = useState<ContactMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMorePosts, setLoadingMorePosts] = useState(false);
  const [adminOffset, setAdminOffset] = useState(0);
  const [hasMorePosts, setHasMorePosts] = useState(true);
  const [isEditing, setIsEditing] = useState(false);

  const [aiLoading, setAiLoading] = useState(false);
  const [autoGenerating, setAutoGenerating] = useState(false);
  const [aiMissionLoading, setAiMissionLoading] = useState(false);
  const [autoGeneratingMission, setAutoGeneratingMission] = useState(false);
  const [aiExerciseLoading, setAiExerciseLoading] = useState(false);
  const [autoGeneratingExercise, setAutoGeneratingExercise] = useState(false);
  const [aiAchievementLoading, setAiAchievementLoading] = useState(false);
  const [autoGeneratingAchievement, setAutoGeneratingAchievement] = useState(false);

  const [aiPrompt, setAiPrompt] = useState('');
  const [aiMissionPrompt, setAiMissionPrompt] = useState('Desafio de 7 dias de gentileza cotidiana');
  const [aiExercisePrompt, setAiExercisePrompt] = useState('');
  const [aiAchievementPrompt, setAiAchievementPrompt] = useState('');

  const [generatedAchievements, setGeneratedAchievements] = useState<any[]>([]);
  const [globalAchievements, setGlobalAchievements] = useState<any[]>([]);
  const [pendingDelete, setPendingDelete] = useState<{ id: string; kind: 'item' | 'achievement' } | null>(null);

  const [currentPost, setCurrentPost] = useState<Partial<Post>>({
    title: '',
    excerpt: '',
    content: '',
    category: 'Ciência',
    imageUrl: '',
  });

  const [currentMission, setCurrentMission] = useState<Partial<Mission>>({
    title: '',
    description: '',
    points: 10,
    category: 'Diário',
    active: true,
  });

  const [currentExercise, setCurrentExercise] = useState<Partial<PracticalExercise>>({
    title: '',
    description: '',
    time: '5 min',
    difficulty: 'Iniciante',
    active: true,
  });

  const ADMIN_PAGE_SIZE = 10;

  const fetchPostsAdmin = useCallback(
    async (isInitial = false) => {
      if (isInitial) setLoading(true);
      else setLoadingMorePosts(true);

      try {
        const currentOffset = isInitial ? 0 : adminOffset;
        const params = new URLSearchParams({
          limit: String(ADMIN_PAGE_SIZE),
          offset: String(currentOffset),
        });
        const data = await apiFetch<{ posts: Post[] }>(`/api/posts?${params.toString()}`);
        const newPosts = data.posts || [];

        if (isInitial) {
          setPosts(newPosts);
        } else {
          setPosts((prev) => [...prev, ...newPosts]);
        }

        setAdminOffset(currentOffset + newPosts.length);
        setHasMorePosts(newPosts.length === ADMIN_PAGE_SIZE);
      } catch (err) {
        console.error('Erro ao carregar posts admin:', err);
      } finally {
        setLoading(false);
        setLoadingMorePosts(false);
      }
    },
    [adminOffset],
  );

  const fetchAutopilotStatus = useCallback(async () => {
    try {
      const data = await apiFetch<{
        config: AutopilotConfig;
        logs: AIAuditLog[];
        counts: {
          posts: number;
          activeMissions: number;
          activeExercises: number;
          activeAchievements: number;
        };
      }>('/api/ai/autopilot/status');
      setAutopilotConfig(data.config);
      setAuditLogs(data.logs || []);
      if (data.counts) setSystemCounts(data.counts);
    } catch (err) {
      console.error('Erro ao carregar controlador IA:', err);
    }
  }, []);

  const refreshAdminCollections = useCallback(async () => {
    try {
      const [mRes, eRes, cRes, aRes] = await Promise.all([
        apiFetch<{ missions: Mission[] }>('/api/missions?all=1'),
        apiFetch<{ exercises: PracticalExercise[] }>('/api/exercises?all=1'),
        apiFetch<{ messages: ContactMessage[] }>('/api/contacts'),
        apiFetch<{ achievements: any[] }>('/api/achievements'),
      ]);
      setMissions(mRes.missions || []);
      setExercises(eRes.exercises || []);
      setMessages(cRes.messages || []);
      setGlobalAchievements(aRes.achievements || []);
    } catch (err) {
      console.error('Erro ao carregar dados do admin:', err);
    }
  }, []);

  useEffect(() => {
    fetchPostsAdmin(true);
    refreshAdminCollections();
    fetchAutopilotStatus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleAutopilotField = async (field: keyof AutopilotConfig) => {
    if (!autopilotConfig || savingConfig) return;
    const currentVal = autopilotConfig[field];
    if (typeof currentVal !== 'boolean') return;

    setSavingConfig(true);
    try {
      const res = await apiFetch<{ config: AutopilotConfig }>('/api/ai/autopilot/config', {
        method: 'PATCH',
        body: JSON.stringify({ [field]: !currentVal }),
      });
      setAutopilotConfig(res.config);
      await fetchAutopilotStatus();
      showToast('Configuração do controlador IA atualizada.', 'success');
    } catch (err: any) {
      showToast(err.message || 'Erro ao atualizar configuração.', 'error');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleRunAutopilotNow = async () => {
    setRunningCycle(true);
    try {
      const res = await apiFetch<{
        executed: boolean;
        summary: string;
        actions: string[];
        config: AutopilotConfig;
        logs: AIAuditLog[];
      }>('/api/ai/autopilot/run', { method: 'POST' });
      setAutopilotConfig(res.config);
      setAuditLogs(res.logs || []);
      await Promise.all([fetchPostsAdmin(true), refreshAdminCollections(), fetchAutopilotStatus()]);
      showToast(res.summary || 'Ciclo da IA concluído.', 'success');
    } catch (err: any) {
      showToast(err.message || 'Erro ao executar ciclo da IA.', 'error');
    } finally {
      setRunningCycle(false);
    }
  };

  const handleGenerateAI = async () => {
    if (!aiPrompt.trim()) return;
    setAiLoading(true);
    try {
      const ai = getAI();
      const response = await ai.models.generateContent({
        model: 'cloudflare-workers-ai',
        contents: `Gere um artigo completo sobre "${aiPrompt}" para um blog editorial de gratidão e bem-estar.`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              excerpt: { type: Type.STRING },
              content: { type: Type.STRING, description: 'Conteúdo completo em formato Markdown' },
              category: { type: Type.STRING, enum: ['Ciência', 'Guia', 'Inspiração', 'Carreira'] },
            },
            required: ['title', 'excerpt', 'content', 'category'],
          },
        },
      });

      const data = JSON.parse(response.text);
      setCurrentPost((prev) => ({
        ...prev,
        title: data.title,
        excerpt: data.excerpt,
        content: data.content,
        category: data.category,
      }));
      setIsEditing(true);
      setAiPrompt('');
    } catch (err: any) {
      showToast(err?.message || 'Erro ao gerar artigo.', 'error');
    } finally {
      setAiLoading(false);
    }
  };

  const handleAutoGenerate = async () => {
    setAutoGenerating(true);
    try {
      const ai = getAI();
      const response = await ai.models.generateContent({
        model: 'cloudflare-workers-ai',
        contents:
          'Gere um artigo completo e reflexivo para um blog editorial de gratidão e bem-estar. Escolha um tema relevante por conta própria.',
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              excerpt: { type: Type.STRING },
              content: { type: Type.STRING, description: 'Conteúdo completo em formato Markdown' },
              category: { type: Type.STRING, enum: ['Ciência', 'Guia', 'Inspiração', 'Carreira'] },
            },
            required: ['title', 'excerpt', 'content', 'category'],
          },
        },
      });

      const data = JSON.parse(response.text);
      const postData = {
        ...data,
        timestamp: Date.now(),
        date: format(new Date(), "dd 'de' MMMM 'de' yyyy", { locale: ptBR }),
      };

      await apiFetch('/api/posts', {
        method: 'POST',
        body: JSON.stringify(postData),
      });
      await fetchPostsAdmin(true);
      showToast('Artigo criado e publicado.', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Erro ao publicar artigo.', 'error');
    } finally {
      setAutoGenerating(false);
    }
  };

  const handleGenerateMissionAI = async () => {
    if (!aiMissionPrompt.trim()) return;
    setAiMissionLoading(true);
    try {
      const ai = getAI();
      const response = await ai.models.generateContent({
        model: 'cloudflare-workers-ai',
        contents: `Gere uma missão de gratidão ou bem-estar baseada no tema: "${aiMissionPrompt}".`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              description: { type: Type.STRING },
              points: { type: Type.NUMBER },
              category: { type: Type.STRING, enum: ['Diário', 'Social', 'Físico', 'Mental'] },
            },
            required: ['title', 'description', 'points', 'category'],
          },
        },
      });

      const data = JSON.parse(response.text);
      setCurrentMission((prev) => ({
        ...prev,
        title: data.title,
        description: data.description,
        points: data.points,
        category: data.category,
        active: true,
      }));
      setIsEditing(true);
      setAiMissionPrompt('');
    } catch (err: any) {
      showToast(err?.message || 'Erro ao gerar missão.', 'error');
    } finally {
      setAiMissionLoading(false);
    }
  };

  const handleAutoGenerateMission = async () => {
    setAutoGeneratingMission(true);
    try {
      const ai = getAI();
      const response = await ai.models.generateContent({
        model: 'cloudflare-workers-ai',
        contents: 'Crie uma missão prática de gratidão ou atenção plena. Escolha o tema por conta própria.',
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              description: { type: Type.STRING },
              points: { type: Type.NUMBER },
              category: { type: Type.STRING, enum: ['Diário', 'Social', 'Físico', 'Mental'] },
            },
            required: ['title', 'description', 'points', 'category'],
          },
        },
      });

      const data = JSON.parse(response.text);
      await apiFetch('/api/missions', {
        method: 'POST',
        body: JSON.stringify({ ...data, active: true, timestamp: Date.now() }),
      });
      await refreshAdminCollections();
      showToast('Missão criada com sucesso.', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Erro ao criar missão.', 'error');
    } finally {
      setAutoGeneratingMission(false);
    }
  };

  const handleGenerateExerciseAI = async () => {
    if (!aiExercisePrompt.trim()) return;
    setAiExerciseLoading(true);
    try {
      const ai = getAI();
      const response = await ai.models.generateContent({
        model: 'cloudflare-workers-ai',
        contents: `Gere um exercício prático de gratidão baseado no tema: "${aiExercisePrompt}".`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              description: { type: Type.STRING },
              time: { type: Type.STRING },
              difficulty: { type: Type.STRING, enum: ['Iniciante', 'Intermediário', 'Avançado', 'Criativo'] },
            },
            required: ['title', 'description', 'time', 'difficulty'],
          },
        },
      });

      const data = JSON.parse(response.text);
      setCurrentExercise((prev) => ({
        ...prev,
        title: data.title,
        description: data.description,
        time: data.time,
        difficulty: data.difficulty,
        active: true,
      }));
      setIsEditing(true);
      setAiExercisePrompt('');
    } catch (err: any) {
      showToast(err?.message || 'Erro ao gerar exercício.', 'error');
    } finally {
      setAiExerciseLoading(false);
    }
  };

  const handleAutoGenerateExercise = async () => {
    setAutoGeneratingExercise(true);
    try {
      const ai = getAI();
      const response = await ai.models.generateContent({
        model: 'cloudflare-workers-ai',
        contents: 'Crie um exercício prático de gratidão calmo e objetivo. Escolha o tema por conta própria.',
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              description: { type: Type.STRING },
              time: { type: Type.STRING },
              difficulty: { type: Type.STRING, enum: ['Iniciante', 'Intermediário', 'Avançado', 'Criativo'] },
            },
            required: ['title', 'description', 'time', 'difficulty'],
          },
        },
      });

      const data = JSON.parse(response.text);
      await apiFetch('/api/exercises', {
        method: 'POST',
        body: JSON.stringify({ ...data, active: true, timestamp: Date.now() }),
      });
      await refreshAdminCollections();
      showToast('Exercício criado com sucesso.', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Erro ao criar exercício.', 'error');
    } finally {
      setAutoGeneratingExercise(false);
    }
  };

  const handleGenerateAchievementsAI = async () => {
    if (!aiAchievementPrompt.trim()) return;
    setAiAchievementLoading(true);
    try {
      const ai = getAI();
      const response = await ai.models.generateContent({
        model: 'cloudflare-workers-ai',
        contents: `Gere 3 ideias de marcos e conquistas de bem-estar baseadas no tema: "${aiAchievementPrompt}".
Responda em JSON: { "achievements": [ { "name": "Nome", "desc": "Como ganhar", "icon": "Emoji" } ] }`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              achievements: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    name: { type: Type.STRING },
                    desc: { type: Type.STRING },
                    icon: { type: Type.STRING },
                  },
                  required: ['name', 'desc', 'icon'],
                },
              },
            },
            required: ['achievements'],
          },
        },
      });
      const data = JSON.parse(response.text);
      setGeneratedAchievements(data.achievements || []);
      showToast('Sugestões geradas.', 'success');
    } catch {
      showToast('Falha ao gerar sugestões.', 'error');
    } finally {
      setAiAchievementLoading(false);
    }
  };

  const handleAutoGenerateAchievement = async () => {
    setAutoGeneratingAchievement(true);
    try {
      const ai = getAI();
      const themes = [
        'Atenção Plena',
        'Gentileza',
        'Autocuidado',
        'Resiliência',
        'Foco',
        'Conexão Social',
        'Equilíbrio Diário',
      ];
      const randomTheme = themes[Math.floor(Math.random() * themes.length)];

      const response = await ai.models.generateContent({
        model: 'cloudflare-workers-ai',
        contents: `Crie 1 marco de constância sobre o tema "${randomTheme}".
O nome deve ser curto e claro. O ícone deve ser 1 emoji discreto.
Responda APENAS o JSON: { "name": "Nome", "desc": "Critério para ganhar", "icon": "Emoji" }`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              name: { type: Type.STRING },
              desc: { type: Type.STRING },
              icon: { type: Type.STRING },
            },
            required: ['name', 'desc', 'icon'],
          },
        },
      });

      const data = JSON.parse(response.text);
      await apiFetch('/api/achievements', {
        method: 'POST',
        body: JSON.stringify(data),
      });
      await refreshAdminCollections();
      showToast('Novo marco adicionado.', 'success');
    } catch {
      showToast('Erro ao criar marco.', 'error');
    } finally {
      setAutoGeneratingAchievement(false);
    }
  };

  const handleSaveAchievement = async (ach: any) => {
    try {
      await apiFetch('/api/achievements', {
        method: 'POST',
        body: JSON.stringify(ach),
      });
      await refreshAdminCollections();
      showToast('Marco ativado com sucesso.', 'success');
      setGeneratedAchievements((prev) => prev.filter((a) => a.name !== ach.name));
    } catch (err: any) {
      showToast(err.message || 'Erro ao salvar marco.', 'error');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentPost.title || !currentPost.content) return;

    const postData = {
      ...currentPost,
      timestamp: Date.now(),
      date: format(new Date(), "dd 'de' MMMM 'de' yyyy", { locale: ptBR }),
    };

    try {
      await apiFetch('/api/posts', {
        method: 'POST',
        body: JSON.stringify(postData),
      });
      setIsEditing(false);
      setCurrentPost({ title: '', excerpt: '', content: '', category: 'Ciência', imageUrl: '' });
      await fetchPostsAdmin(true);
      showToast('Artigo salvo.', 'success');
    } catch (err: any) {
      showToast(err.message || 'Erro ao salvar artigo.', 'error');
    }
  };

  const handleSaveMission = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentMission.title || !currentMission.description) return;

    try {
      await apiFetch('/api/missions', {
        method: 'POST',
        body: JSON.stringify(currentMission),
      });
      await refreshAdminCollections();
      setIsEditing(false);
      setCurrentMission({ title: '', description: '', points: 10, category: 'Diário', active: true });
      showToast('Missão salva.', 'success');
    } catch (err: any) {
      showToast(err.message || 'Erro ao salvar missão.', 'error');
    }
  };

  const handleSaveExercise = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentExercise.title || !currentExercise.description) return;

    try {
      await apiFetch('/api/exercises', {
        method: 'POST',
        body: JSON.stringify({ ...currentExercise, timestamp: Date.now() }),
      });
      await refreshAdminCollections();
      setIsEditing(false);
      setCurrentExercise({ title: '', description: '', time: '5 min', difficulty: 'Iniciante', active: true });
      showToast('Exercício salvo.', 'success');
    } catch (err: any) {
      showToast(err.message || 'Erro ao salvar exercício.', 'error');
    }
  };

  const confirmPendingDelete = async () => {
    if (!pendingDelete) return;
    try {
      if (pendingDelete.kind === 'achievement') {
        await apiFetch(`/api/achievements/${encodeURIComponent(pendingDelete.id)}`, { method: 'DELETE' });
        await refreshAdminCollections();
        showToast('Marco excluído.', 'success');
      } else {
        let endpoint = `/api/posts/${encodeURIComponent(pendingDelete.id)}`;
        if (activeTab === 'missions') endpoint = `/api/missions/${encodeURIComponent(pendingDelete.id)}`;
        if (activeTab === 'exercises') endpoint = `/api/exercises/${encodeURIComponent(pendingDelete.id)}`;
        if (activeTab === 'messages') endpoint = `/api/contacts/${encodeURIComponent(pendingDelete.id)}`;
        await apiFetch(endpoint, { method: 'DELETE' });
        showToast('Item excluído.', 'success');
        if (activeTab === 'posts') await fetchPostsAdmin(true);
        else await refreshAdminCollections();
      }
    } catch (err: any) {
      showToast(err.message || 'Erro ao excluir item.', 'error');
    } finally {
      setPendingDelete(null);
    }
  };

  const markAsRead = async (id: string) => {
    try {
      await apiFetch(`/api/contacts/${encodeURIComponent(id)}/read`, { method: 'PATCH' });
      setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, read: true } : m)));
    } catch (err) {
      console.error('Erro ao marcar como lida:', err);
    }
  };

  const unreadCount = messages.filter((m) => !m.read).length;

  const tabs: { id: AdminTab; label: string; icon: React.ReactNode; badge?: number }[] = [
    { id: 'autopilot', label: 'Controle IA', icon: <Cpu className="w-4 h-4" /> },
    { id: 'posts', label: 'Artigos', icon: <PenTool className="w-4 h-4" /> },
    { id: 'missions', label: 'Missões', icon: <Target className="w-4 h-4" /> },
    { id: 'exercises', label: 'Exercícios', icon: <BookOpen className="w-4 h-4" /> },
    { id: 'messages', label: 'Mensagens', icon: <MessageSquare className="w-4 h-4" />, badge: unreadCount },
    { id: 'achievements', label: 'Conquistas', icon: <Award className="w-4 h-4" /> },
  ];

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 md:py-14 space-y-8">
      <ConfirmationModal
        isOpen={!!pendingDelete}
        onClose={() => setPendingDelete(null)}
        onConfirm={confirmPendingDelete}
        title="Confirmar exclusão"
        message={
          pendingDelete?.kind === 'achievement'
            ? 'Excluir esta conquista definitivamente?'
            : 'Tem certeza que deseja excluir este item?'
        }
      />

      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 border-b border-border-theme pb-6">
        <div className="space-y-1">
          <p className="text-xs font-medium uppercase tracking-wider text-text-muted">Administração & Automação</p>
          <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-text tracking-tight">
            Central de Controle por IA
          </h1>
        </div>

        {(activeTab === 'posts' || activeTab === 'missions' || activeTab === 'exercises') && (
          <Button
            onClick={() => {
              setIsEditing(true);
              if (activeTab === 'posts') {
                setCurrentPost({ title: '', excerpt: '', content: '', category: 'Ciência', imageUrl: '' });
              } else if (activeTab === 'missions') {
                setCurrentMission({ title: '', description: '', points: 10, category: 'Diário', active: true });
              } else {
                setCurrentExercise({
                  title: '',
                  description: '',
                  time: '5 min',
                  difficulty: 'Iniciante',
                  active: true,
                });
              }
            }}
          >
            <Plus className="w-4 h-4" />
            {activeTab === 'posts' ? 'Novo artigo' : activeTab === 'missions' ? 'Nova missão' : 'Novo exercício'}
          </Button>
        )}
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 overflow-x-auto border-b border-border-theme pb-px">
        {tabs.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => {
                setActiveTab(tab.id);
                setIsEditing(false);
              }}
              className={cn(
                'inline-flex items-center gap-2 px-4 py-3 text-sm font-medium whitespace-nowrap border-b-2 transition-colors min-h-[44px] cursor-pointer',
                active
                  ? 'border-primary text-text'
                  : 'border-transparent text-text-muted hover:text-text',
              )}
            >
              {tab.icon}
              <span>{tab.label}</span>
              {tab.badge && tab.badge > 0 ? (
                <span className="ml-1 text-xs font-mono font-medium px-1.5 py-0.5 rounded bg-surface border border-border-theme text-text">
                  {tab.badge}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {/* TAB: AUTOPILOT CONTROLLER */}
      {activeTab === 'autopilot' && (
        <div className="space-y-8">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <Card className="p-5 space-y-1">
              <div className="text-xs text-text-muted">Artigos publicados</div>
              <div className="font-mono text-2xl font-semibold text-text tabular-nums">{systemCounts.posts}</div>
            </Card>
            <Card className="p-5 space-y-1">
              <div className="text-xs text-text-muted">Missões ativas</div>
              <div className="font-mono text-2xl font-semibold text-text tabular-nums">{systemCounts.activeMissions}</div>
            </Card>
            <Card className="p-5 space-y-1">
              <div className="text-xs text-text-muted">Exercícios guiados</div>
              <div className="font-mono text-2xl font-semibold text-text tabular-nums">{systemCounts.activeExercises}</div>
            </Card>
            <Card className="p-5 space-y-1">
              <div className="text-xs text-text-muted">Conquistas ativas</div>
              <div className="font-mono text-2xl font-semibold text-text tabular-nums">{systemCounts.activeAchievements}</div>
            </Card>
          </div>

          <div className="grid md:grid-cols-2 gap-6">
            <Card className="p-6 space-y-5">
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-primary">
                    <Cpu className="w-3.5 h-3.5" />
                    Piloto Automático (Workers AI)
                  </div>
                  <h2 className="font-serif text-xl font-semibold text-text">
                    Gestão autônoma do conteúdo
                  </h2>
                </div>
                <Button onClick={handleRunAutopilotNow} disabled={runningCycle}>
                  {runningCycle ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
                  <span>{runningCycle ? 'Executando...' : 'Executar ciclo agora'}</span>
                </Button>
              </div>

              {autopilotConfig?.lastSummary && (
                <div className="p-3.5 rounded-xl bg-surface border border-border-theme text-xs text-text-muted space-y-1">
                  <div className="font-medium text-text">Último ciclo</div>
                  <p>{autopilotConfig.lastSummary}</p>
                </div>
              )}

              {autopilotConfig && (
                <div className="divide-y divide-border-theme">
                  {(
                    [
                      ['enabled', 'Ativar controle autônomo periódico (12h)', 'Gera e renova conteúdo sem intervenção manual'],
                      ['autoArticles', 'Criar novos artigos automaticamente', 'Publica textos editoriais inéditos'],
                      ['autoMissions', 'Gerenciar e rotacionar missões', 'Mantém missões frescas com pontuação calibrada'],
                      ['autoExercises', 'Gerenciar exercícios guiados', 'Publica e equilibra novos roteiros práticos'],
                      ['autoAchievements', 'Criar conquistas com metas verificáveis', 'Adiciona marcos ligados a métricas reais no banco'],
                      ['antiCheatStrict', 'Validação anti-burla com IA', 'Exige reflexão real e bloqueia repetições/spam'],
                    ] as Array<[keyof AutopilotConfig, string, string]>
                  ).map(([field, title, desc]) => {
                    const checked = Boolean(autopilotConfig[field]);
                    return (
                      <div key={field} className="py-3.5 flex items-center justify-between gap-4">
                        <div>
                          <div className="text-sm font-medium text-text">{title}</div>
                          <div className="text-xs text-text-muted">{desc}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() => toggleAutopilotField(field)}
                          disabled={savingConfig}
                          className={cn(
                            'w-12 h-7 rounded-full relative transition-colors cursor-pointer shrink-0',
                            checked ? 'bg-primary' : 'bg-stone-300 dark:bg-stone-700',
                          )}
                          aria-label={title}
                        >
                          <span
                            className={cn(
                              'absolute top-1 left-1 w-5 h-5 bg-white rounded-full transition-transform',
                              checked ? 'translate-x-5' : 'translate-x-0',
                            )}
                          />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>

            <Card className="p-6 space-y-4">
              <div className="flex items-center justify-between">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-primary">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    Auditoria & Anti-Burla
                  </div>
                  <h2 className="font-serif text-xl font-semibold text-text">Registro de ações</h2>
                </div>
                <span className="text-xs text-text-muted tabular-nums">{auditLogs.length} eventos</span>
              </div>

              {auditLogs.length === 0 ? (
                <p className="text-sm text-text-muted py-8 text-center">
                  Nenhum evento registrado ainda. Clique em “Executar ciclo agora” para testar a automação.
                </p>
              ) : (
                <div className="divide-y divide-border-theme max-h-[460px] overflow-y-auto pr-1">
                  {auditLogs.map((log) => (
                    <div key={log.id} className="py-3 space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span
                          className={cn(
                            'font-medium',
                            log.status === 'blocked'
                              ? 'text-accent'
                              : log.status === 'approved'
                                ? 'text-primary'
                                : 'text-text-muted',
                          )}
                        >
                          {log.status === 'blocked'
                            ? 'Bloqueado (Anti-burla)'
                            : log.actionType.replace(/_/g, ' ')}
                        </span>
                        <time className="text-text-muted tabular-nums">
                          {format(new Date(log.timestamp), 'dd/MM · HH:mm', { locale: ptBR })}
                        </time>
                      </div>
                      <p className="text-xs text-text leading-relaxed">{log.summary}</p>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        </div>
      )}

      {/* TAB: POSTS */}
      {activeTab === 'posts' && (
        <div className="space-y-8">
          <div className="grid md:grid-cols-2 gap-6">
            <Card className="p-6 flex flex-col justify-between space-y-4">
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-text-muted">
                  <Wand2 className="w-3.5 h-3.5 text-primary" />
                  Rascunho assistido
                </div>
                <p className="text-sm text-text-muted">
                  Informe um tema para gerar um esboço editorial completo e revisá-lo antes de publicar.
                </p>
                <input
                  type="text"
                  value={aiPrompt}
                  onChange={(e) => setAiPrompt(e.target.value)}
                  placeholder="Ex: Atenção plena no trabalho"
                  className="w-full min-h-[44px] bg-bg border border-border-theme rounded-xl px-4 py-2.5 text-sm text-text placeholder:text-text-muted focus:border-primary outline-none transition-colors"
                />
              </div>
              <Button
                variant="secondary"
                onClick={handleGenerateAI}
                disabled={aiLoading || !aiPrompt.trim()}
                className="w-full"
              >
                {aiLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Gerar rascunho'}
              </Button>
            </Card>

            <Card className="p-6 flex flex-col justify-between space-y-4">
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-text-muted">
                  <PenTool className="w-3.5 h-3.5 text-primary" />
                  Publicação rápida
                </div>
                <p className="text-sm text-text-muted">
                  Cria e publica um artigo editorial completo sobre bem-estar e prática diária.
                </p>
                <div className="min-h-[44px] flex items-center px-4 rounded-xl bg-surface border border-border-theme text-xs text-text-muted">
                  Pronto para gerar um novo texto
                </div>
              </div>
              <Button onClick={handleAutoGenerate} disabled={autoGenerating} className="w-full">
                {autoGenerating ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Gerar e publicar artigo'}
              </Button>
            </Card>
          </div>

          {isEditing && (
            <Card className="p-6 sm:p-8 space-y-6">
              <h2 className="font-serif text-2xl font-semibold text-text">
                {currentPost.id ? 'Editar artigo' : 'Novo artigo'}
              </h2>
              <form onSubmit={handleSave} className="space-y-5">
                <div className="grid md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <label className="text-xs font-medium uppercase tracking-wider text-text-muted">Título</label>
                    <input
                      type="text"
                      value={currentPost.title || ''}
                      onChange={(e) => setCurrentPost({ ...currentPost, title: e.target.value })}
                      className="w-full min-h-[44px] bg-bg border border-border-theme rounded-xl px-4 py-2.5 text-sm text-text focus:border-primary outline-none"
                      placeholder="Título do artigo"
                      required
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs font-medium uppercase tracking-wider text-text-muted">Categoria</label>
                    <select
                      value={currentPost.category || 'Ciência'}
                      onChange={(e) => setCurrentPost({ ...currentPost, category: e.target.value })}
                      className="w-full min-h-[44px] bg-bg border border-border-theme rounded-xl px-4 py-2.5 text-sm text-text focus:border-primary outline-none"
                    >
                      <option value="Ciência">Ciência</option>
                      <option value="Guia">Guia</option>
                      <option value="Inspiração">Inspiração</option>
                      <option value="Carreira">Carreira</option>
                    </select>
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-medium uppercase tracking-wider text-text-muted">Resumo</label>
                  <textarea
                    value={currentPost.excerpt || ''}
                    onChange={(e) => setCurrentPost({ ...currentPost, excerpt: e.target.value })}
                    className="w-full bg-bg border border-border-theme rounded-xl px-4 py-3 text-sm text-text focus:border-primary outline-none h-24 resize-none"
                    placeholder="Resumo breve para listagem"
                    required
                  />
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-medium uppercase tracking-wider text-text-muted">
                    Conteúdo (Markdown)
                  </label>
                  <textarea
                    value={currentPost.content || ''}
                    onChange={(e) => setCurrentPost({ ...currentPost, content: e.target.value })}
                    className="w-full bg-bg border border-border-theme rounded-xl px-4 py-3 text-sm font-mono text-text focus:border-primary outline-none h-64"
                    placeholder="Escreva o conteúdo em Markdown..."
                    required
                  />
                </div>

                <div className="flex flex-wrap gap-3">
                  <Button type="submit">Salvar artigo</Button>
                  <Button type="button" variant="secondary" onClick={() => setIsEditing(false)}>
                    Cancelar
                  </Button>
                </div>
              </form>
            </Card>
          )}

          {loading ? (
            <div className="py-12 flex justify-center">
              <Loader2 className="w-6 h-6 animate-spin text-text-muted" />
            </div>
          ) : (
            <div className="divide-y divide-border-theme border-y border-border-theme bg-card rounded-2xl border-x overflow-hidden">
              {posts.map((post) => (
                <div
                  key={post.id}
                  className="p-4 sm:p-5 flex flex-col md:flex-row gap-4 items-start md:items-center"
                >
                  <div className="w-full md:w-28 aspect-[4/3] rounded-lg overflow-hidden bg-surface border border-border-theme shrink-0">
                    <EditorialImage src={resolvePostImage(post)} alt={post.title} />
                  </div>
                  <div className="flex-1 min-w-0 space-y-1">
                    <p className="text-xs text-text-muted">
                      {post.category} <span className="mx-1.5">·</span> {post.date}
                    </p>
                    <h3 className="font-serif text-lg font-semibold text-text truncate">{post.title}</h3>
                    <p className="text-xs text-text-muted line-clamp-2">{post.excerpt}</p>
                  </div>
                  <div className="flex items-center gap-2 w-full md:w-auto shrink-0">
                    <Button
                      variant="secondary"
                      onClick={() => {
                        setCurrentPost(post);
                        setIsEditing(true);
                      }}
                    >
                      Editar
                    </Button>
                    <Button
                      variant="ghost"
                      className="text-accent hover:text-accent"
                      onClick={() => setPendingDelete({ id: post.id, kind: 'item' })}
                    >
                      Excluir
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {hasMorePosts && posts.length > 0 && (
            <div className="flex justify-center">
              <Button
                variant="secondary"
                onClick={() => fetchPostsAdmin(false)}
                disabled={loadingMorePosts}
              >
                {loadingMorePosts ? 'Carregando...' : 'Carregar mais artigos'}
              </Button>
            </div>
          )}
        </div>
      )}

      {/* TAB: MISSIONS */}
      {activeTab === 'missions' && (
        <div className="space-y-8">
          <div className="grid md:grid-cols-2 gap-6">
            <Card className="p-6 flex flex-col justify-between space-y-4">
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-text-muted">
                  <Wand2 className="w-3.5 h-3.5 text-primary" />
                  Missão assistida
                </div>
                <p className="text-sm text-text-muted">Defina um foco para preparar um rascunho de missão.</p>
                <input
                  type="text"
                  value={aiMissionPrompt}
                  onChange={(e) => setAiMissionPrompt(e.target.value)}
                  placeholder="Ex: Gentileza no cotidiano"
                  className="w-full min-h-[44px] bg-bg border border-border-theme rounded-xl px-4 py-2.5 text-sm text-text focus:border-primary outline-none"
                />
              </div>
              <Button
                variant="secondary"
                onClick={handleGenerateMissionAI}
                disabled={aiMissionLoading || !aiMissionPrompt.trim()}
                className="w-full"
              >
                {aiMissionLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Gerar rascunho'}
              </Button>
            </Card>

            <Card className="p-6 flex flex-col justify-between space-y-4">
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-text-muted">
                  <Target className="w-3.5 h-3.5 text-primary" />
                  Criação rápida
                </div>
                <p className="text-sm text-text-muted">Cria e ativa imediatamente uma nova missão diária.</p>
                <div className="min-h-[44px] flex items-center px-4 rounded-xl bg-surface border border-border-theme text-xs text-text-muted">
                  Pronto para publicar
                </div>
              </div>
              <Button onClick={handleAutoGenerateMission} disabled={autoGeneratingMission} className="w-full">
                {autoGeneratingMission ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Criar missão'}
              </Button>
            </Card>
          </div>

          {isEditing && (
            <Card className="p-6 sm:p-8 space-y-6">
              <h2 className="font-serif text-2xl font-semibold text-text">
                {currentMission.id ? 'Editar missão' : 'Nova missão'}
              </h2>
              <form onSubmit={handleSaveMission} className="space-y-4">
                <div className="grid md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <label className="text-xs font-medium uppercase tracking-wider text-text-muted">Título</label>
                    <input
                      type="text"
                      value={currentMission.title || ''}
                      onChange={(e) => setCurrentMission({ ...currentMission, title: e.target.value })}
                      className="w-full min-h-[44px] bg-bg border border-border-theme rounded-xl px-4 py-2.5 text-sm text-text focus:border-primary outline-none"
                      required
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs font-medium uppercase tracking-wider text-text-muted">Pontos</label>
                    <input
                      type="number"
                      value={currentMission.points ?? 10}
                      onChange={(e) =>
                        setCurrentMission({ ...currentMission, points: parseInt(e.target.value, 10) || 0 })
                      }
                      className="w-full min-h-[44px] bg-bg border border-border-theme rounded-xl px-4 py-2.5 text-sm text-text focus:border-primary outline-none"
                      required
                    />
                  </div>
                </div>
                <div className="space-y-2">
                  <label className="text-xs font-medium uppercase tracking-wider text-text-muted">Descrição</label>
                  <textarea
                    value={currentMission.description || ''}
                    onChange={(e) => setCurrentMission({ ...currentMission, description: e.target.value })}
                    className="w-full bg-bg border border-border-theme rounded-xl px-4 py-3 text-sm text-text focus:border-primary outline-none h-28 resize-none"
                    required
                  />
                </div>
                <div className="flex gap-3">
                  <Button type="submit">Salvar missão</Button>
                  <Button type="button" variant="secondary" onClick={() => setIsEditing(false)}>
                    Cancelar
                  </Button>
                </div>
              </form>
            </Card>
          )}

          <div className="divide-y divide-border-theme border border-border-theme bg-card rounded-2xl overflow-hidden">
            {missions.map((mission) => (
              <div
                key={mission.id}
                className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <h3 className="font-serif text-lg font-semibold text-text">{mission.title}</h3>
                  <p className="text-xs text-text-muted tabular-nums">
                    +{mission.points} pts <span className="mx-1.5">·</span> {mission.category}
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setCurrentMission(mission);
                      setIsEditing(true);
                    }}
                  >
                    Editar
                  </Button>
                  <Button
                    variant="ghost"
                    className="text-accent hover:text-accent"
                    onClick={() => setPendingDelete({ id: mission.id, kind: 'item' })}
                  >
                    Excluir
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB: EXERCISES */}
      {activeTab === 'exercises' && (
        <div className="space-y-8">
          <div className="grid md:grid-cols-2 gap-6">
            <Card className="p-6 flex flex-col justify-between space-y-4">
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-text-muted">
                  <Wand2 className="w-3.5 h-3.5 text-primary" />
                  Exercício assistido
                </div>
                <p className="text-sm text-text-muted">Informe um tema para criar uma proposta de exercício.</p>
                <input
                  type="text"
                  value={aiExercisePrompt}
                  onChange={(e) => setAiExercisePrompt(e.target.value)}
                  placeholder="Ex: Pausa vespertina"
                  className="w-full min-h-[44px] bg-bg border border-border-theme rounded-xl px-4 py-2.5 text-sm text-text focus:border-primary outline-none"
                />
              </div>
              <Button
                variant="secondary"
                onClick={handleGenerateExerciseAI}
                disabled={aiExerciseLoading || !aiExercisePrompt.trim()}
                className="w-full"
              >
                {aiExerciseLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Gerar rascunho'}
              </Button>
            </Card>

            <Card className="p-6 flex flex-col justify-between space-y-4">
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-text-muted">
                  <BookOpen className="w-3.5 h-3.5 text-primary" />
                  Criação rápida
                </div>
                <p className="text-sm text-text-muted">Publica diretamente um novo exercício prático.</p>
                <div className="min-h-[44px] flex items-center px-4 rounded-xl bg-surface border border-border-theme text-xs text-text-muted">
                  Pronto para publicar
                </div>
              </div>
              <Button onClick={handleAutoGenerateExercise} disabled={autoGeneratingExercise} className="w-full">
                {autoGeneratingExercise ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Criar exercício'}
              </Button>
            </Card>
          </div>

          {isEditing && (
            <Card className="p-6 sm:p-8 space-y-6">
              <h2 className="font-serif text-2xl font-semibold text-text">
                {currentExercise.id ? 'Editar exercício' : 'Novo exercício'}
              </h2>
              <form onSubmit={handleSaveExercise} className="space-y-4">
                <div className="grid md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <label className="text-xs font-medium uppercase tracking-wider text-text-muted">Título</label>
                    <input
                      type="text"
                      value={currentExercise.title || ''}
                      onChange={(e) => setCurrentExercise({ ...currentExercise, title: e.target.value })}
                      className="w-full min-h-[44px] bg-bg border border-border-theme rounded-xl px-4 py-2.5 text-sm text-text focus:border-primary outline-none"
                      required
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <label className="text-xs font-medium uppercase tracking-wider text-text-muted">Duração</label>
                      <input
                        type="text"
                        value={currentExercise.time || ''}
                        onChange={(e) => setCurrentExercise({ ...currentExercise, time: e.target.value })}
                        className="w-full min-h-[44px] bg-bg border border-border-theme rounded-xl px-4 py-2.5 text-sm text-text focus:border-primary outline-none"
                        required
                      />
                    </div>
                    <div className="space-y-2">
                      <label className="text-xs font-medium uppercase tracking-wider text-text-muted">Nível</label>
                      <select
                        value={currentExercise.difficulty || 'Iniciante'}
                        onChange={(e) => setCurrentExercise({ ...currentExercise, difficulty: e.target.value })}
                        className="w-full min-h-[44px] bg-bg border border-border-theme rounded-xl px-4 py-2.5 text-sm text-text focus:border-primary outline-none"
                      >
                        <option value="Iniciante">Iniciante</option>
                        <option value="Intermediário">Intermediário</option>
                        <option value="Avançado">Avançado</option>
                        <option value="Criativo">Criativo</option>
                      </select>
                    </div>
                  </div>
                </div>
                <div className="space-y-2">
                  <label className="text-xs font-medium uppercase tracking-wider text-text-muted">Descrição</label>
                  <textarea
                    value={currentExercise.description || ''}
                    onChange={(e) => setCurrentExercise({ ...currentExercise, description: e.target.value })}
                    className="w-full bg-bg border border-border-theme rounded-xl px-4 py-3 text-sm text-text focus:border-primary outline-none h-28 resize-none"
                    required
                  />
                </div>
                <div className="flex gap-3">
                  <Button type="submit">Salvar exercício</Button>
                  <Button type="button" variant="secondary" onClick={() => setIsEditing(false)}>
                    Cancelar
                  </Button>
                </div>
              </form>
            </Card>
          )}

          <div className="divide-y divide-border-theme border border-border-theme bg-card rounded-2xl overflow-hidden">
            {exercises.map((ex) => (
              <div key={ex.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <h3 className="font-serif text-lg font-semibold text-text">{ex.title}</h3>
                  <p className="text-xs text-text-muted">
                    {ex.time} <span className="mx-1.5">·</span> {ex.difficulty}
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setCurrentExercise(ex);
                      setIsEditing(true);
                    }}
                  >
                    Editar
                  </Button>
                  <Button
                    variant="ghost"
                    className="text-accent hover:text-accent"
                    onClick={() => setPendingDelete({ id: ex.id, kind: 'item' })}
                  >
                    Excluir
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB: ACHIEVEMENTS */}
      {activeTab === 'achievements' && (
        <div className="space-y-8">
          <div className="grid md:grid-cols-2 gap-6">
            <Card className="p-6 flex flex-col justify-between space-y-4">
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-text-muted">
                  <Wand2 className="w-3.5 h-3.5 text-primary" />
                  Sugerir marcos
                </div>
                <textarea
                  value={aiAchievementPrompt}
                  onChange={(e) => setAiAchievementPrompt(e.target.value)}
                  placeholder="Ex: Constância matinal..."
                  className="w-full bg-bg border border-border-theme rounded-xl px-4 py-3 h-24 text-sm text-text focus:border-primary outline-none resize-none"
                />
              </div>
              <Button
                variant="secondary"
                onClick={handleGenerateAchievementsAI}
                disabled={aiAchievementLoading || !aiAchievementPrompt.trim()}
                className="w-full"
              >
                {aiAchievementLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Sugerir ideias'}
              </Button>
            </Card>

            <Card className="p-6 flex flex-col justify-between space-y-4">
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-text-muted">
                  <Award className="w-3.5 h-3.5 text-primary" />
                  Novo marco automático
                </div>
                <p className="text-sm text-text-muted">
                  Adiciona diretamente um novo marco de constância ao sistema.
                </p>
                <div className="h-24 flex items-center justify-center rounded-xl bg-surface border border-border-theme text-xs text-text-muted">
                  Marcos globais disponíveis
                </div>
              </div>
              <Button
                onClick={handleAutoGenerateAchievement}
                disabled={autoGeneratingAchievement}
                className="w-full"
              >
                {autoGeneratingAchievement ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Criar marco'}
              </Button>
            </Card>
          </div>

          {generatedAchievements.length > 0 && (
            <Card className="p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-serif text-lg font-semibold text-text">Sugestões prontas para ativação</h3>
                <Button variant="ghost" onClick={() => setGeneratedAchievements([])}>
                  Limpar
                </Button>
              </div>
              <div className="space-y-3">
                {generatedAchievements.map((ach, idx) => (
                  <div
                    key={idx}
                    className="p-4 rounded-xl bg-surface border border-border-theme flex items-center gap-4"
                  >
                    <div className="text-2xl">{ach.icon}</div>
                    <div className="flex-1 min-w-0">
                      <div className="font-medium text-sm text-text">{ach.name}</div>
                      <div className="text-xs text-text-muted">{ach.desc}</div>
                    </div>
                    <Button variant="secondary" onClick={() => handleSaveAchievement(ach)}>
                      Ativar
                    </Button>
                  </div>
                ))}
              </div>
            </Card>
          )}

          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-serif text-xl font-semibold text-text">Marcos do sistema</h3>
              <span className="text-xs text-text-muted tabular-nums">{globalAchievements.length} ativos</span>
            </div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {globalAchievements.map((ach) => (
                <Card key={ach.id} className="p-5 flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <span className="text-2xl">{ach.icon}</span>
                    <div className="space-y-1">
                      <div className="font-medium text-sm text-text">{ach.name}</div>
                      <div className="text-xs text-text-muted leading-snug">{ach.desc}</div>
                    </div>
                  </div>
                  <button
                    onClick={() => setPendingDelete({ id: ach.id, kind: 'achievement' })}
                    className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-text-muted hover:text-accent transition-colors cursor-pointer"
                    aria-label="Excluir marco"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </Card>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB: MESSAGES */}
      {activeTab === 'messages' && (
        <div className="space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="font-serif text-2xl font-semibold text-text">Mensagens de contato</h2>
            <span className="text-xs text-text-muted tabular-nums">{messages.length} mensagens</span>
          </div>

          {messages.length === 0 ? (
            <Card className="py-14 text-center text-sm text-text-muted">Nenhuma mensagem recebida ainda.</Card>
          ) : (
            <div className="space-y-4">
              {messages.map((msg) => (
                <Card key={msg.id} className="p-6 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="font-medium text-base text-text">{msg.name}</h3>
                        {!msg.read && (
                          <span className="text-[11px] font-medium text-primary">· Não lida</span>
                        )}
                      </div>
                      <p className="text-xs text-text-muted">{msg.email}</p>
                    </div>
                    <time className="text-xs text-text-muted tabular-nums">
                      {format(new Date(msg.timestamp), "dd 'de' MMM, HH:mm", { locale: ptBR })}
                    </time>
                  </div>

                  <p className="bg-surface border border-border-theme rounded-xl p-4 text-sm text-text leading-relaxed whitespace-pre-wrap">
                    {msg.message}
                  </p>

                  <div className="flex justify-end gap-2">
                    {!msg.read && (
                      <Button variant="secondary" onClick={() => markAsRead(msg.id)}>
                        <Check className="w-4 h-4" />
                        Marcar como lida
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      className="text-accent hover:text-accent"
                      onClick={() => setPendingDelete({ id: msg.id, kind: 'item' })}
                    >
                      Excluir
                    </Button>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
