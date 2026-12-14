import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Link, useSearchParams, useNavigate } from 'react-router-dom';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import {
  User,
  Calendar,
  Trash2,
  Eye,
  EyeOff,
  Mail,
  Lock,
  Share2,
  Bold,
  Italic,
  List,
  ListOrdered,
  Camera,
  ExternalLink,
  Download,
  AlignCenter,
  AlignLeft,
  AlignRight,
  X,
  LogOut,
  Search,
  Sun,
  Moon,
  ArrowRight,
  Check,
} from 'lucide-react';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { toPng } from 'html-to-image';
import { cn } from '../lib/utils';
import {
  UserProfile,
  Entry,
  Post,
  EvaluatedAchievement,
  QUOTES,
  STATIC_POSTS,
  Type,
  apiFetch,
  getAI,
} from '../types';
import { Button, Card, ConfirmationModal, SanitizedHTML, useToast } from './ui';
import { PWAInstallButton } from './PWAInstallButton';

// --- Share Entry Card Studio ---
export const ShareEntryModal = ({ entry, onClose }: { entry: Entry; onClose: () => void }) => {
  const [bgStyle, setBgStyle] = useState('#FAF9F6');
  const [fontFamily, setFontFamily] = useState('font-serif');
  const [fontSize, setFontSize] = useState('text-2xl');
  const [fontColor, setFontColor] = useState('#16181D');
  const [textAlign, setTextAlign] = useState<'left' | 'center' | 'right'>('left');
  const [isExporting, setIsExporting] = useState(false);
  const previewRef = React.useRef<HTMLDivElement>(null);

  const BGS = [
    { name: 'Papel linho', style: '#FAF9F6', defaultText: '#16181D' },
    { name: 'Verde sálvia', style: '#1E564B', defaultText: '#FAF9F6' },
    { name: 'Areia suave', style: '#EFECE6', defaultText: '#16181D' },
    { name: 'Noite grafite', style: '#16191E', defaultText: '#F2F4F7' },
  ];

  const FONTS = [
    { name: 'Editorial', value: 'font-serif' },
    { name: 'Moderna', value: 'font-sans' },
    { name: 'Mono', value: 'font-mono' },
  ];

  const SIZES = [
    { name: 'P', value: 'text-lg' },
    { name: 'M', value: 'text-2xl' },
    { name: 'G', value: 'text-3xl' },
  ];

  const downloadImage = async () => {
    if (!previewRef.current) return;
    setIsExporting(true);
    try {
      const dataUrl = await toPng(previewRef.current, { cacheBust: true, quality: 1 });
      const link = document.createElement('a');
      link.download = `gratidao-${format(new Date(entry.timestamp), 'dd-MM-yyyy')}.png`;
      link.href = dataUrl;
      link.click();
    } catch (err) {
      console.error('Erro ao exportar imagem:', err);
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
      <div className="w-full max-w-4xl bg-card border border-border-theme rounded-2xl overflow-hidden flex flex-col md:flex-row max-h-[90vh] shadow-2xl">
        <div className="flex-1 bg-surface p-4 sm:p-6 md:p-10 flex items-center justify-center overflow-auto border-b md:border-b-0 md:border-r border-border-theme">
          <div
            ref={previewRef}
            style={{
              background: bgStyle,
              color: fontColor,
              width: 'min(100%, 380px)',
              aspectRatio: '1 / 1',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              padding: '32px',
              textAlign,
              boxSizing: 'border-box',
            }}
            className={cn('shadow-lg overflow-hidden shrink-0', fontFamily, fontSize)}
          >
            <div className="text-[11px] font-sans uppercase tracking-widest opacity-60">
              {format(new Date(entry.timestamp), "dd 'de' MMMM 'de' yyyy", { locale: ptBR })}
            </div>
            <SanitizedHTML className="leading-relaxed break-words w-full my-auto" html={entry.content} />
            <div className="text-xs font-sans font-medium opacity-60">Diário da Gratidão</div>
          </div>
        </div>

        <div className="w-full md:w-[320px] p-6 space-y-6 overflow-y-auto bg-card">
          <div className="flex items-center justify-between">
            <h3 className="font-serif text-lg font-semibold text-text">Exportar cartão</h3>
            <button
              onClick={onClose}
              className="p-2 hover:bg-surface rounded-lg text-text-muted hover:text-text transition-colors"
              aria-label="Fechar"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="space-y-5">
            <div className="space-y-2">
              <label className="text-xs font-medium text-text-muted">Papel de fundo</label>
              <div className="grid grid-cols-4 gap-2">
                {BGS.map((bg) => (
                  <button
                    key={bg.name}
                    type="button"
                    onClick={() => {
                      setBgStyle(bg.style);
                      setFontColor(bg.defaultText);
                    }}
                    className={cn(
                      'w-full aspect-square rounded-lg border transition-all cursor-pointer',
                      bgStyle === bg.style ? 'border-primary ring-2 ring-primary/30' : 'border-border-theme opacity-80 hover:opacity-100',
                    )}
                    style={{ background: bg.style }}
                    title={bg.name}
                  />
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-medium text-text-muted">Tipografia</label>
              <div className="flex gap-1.5">
                {FONTS.map((font) => (
                  <button
                    key={font.value}
                    type="button"
                    onClick={() => setFontFamily(font.value)}
                    className={cn(
                      'flex-1 py-2 px-2 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap',
                      fontFamily === font.value
                        ? 'bg-primary text-white border-primary'
                        : 'border-border-theme text-text-muted hover:text-text',
                    )}
                  >
                    {font.name}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <label className="text-xs font-medium text-text-muted">Tamanho</label>
                <div className="flex gap-1">
                  {SIZES.map((size) => (
                    <button
                      key={size.value}
                      type="button"
                      onClick={() => setFontSize(size.value)}
                      className={cn(
                        'flex-1 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer',
                        fontSize === size.value
                          ? 'bg-surface border-text/30 text-text'
                          : 'border-border-theme text-text-muted',
                      )}
                    >
                      {size.name}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-medium text-text-muted">Alinhamento</label>
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => setTextAlign('left')}
                    className={cn(
                      'flex-1 py-1.5 rounded-lg border flex items-center justify-center cursor-pointer',
                      textAlign === 'left' ? 'bg-surface border-text/30 text-text' : 'border-border-theme text-text-muted',
                    )}
                  >
                    <AlignLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setTextAlign('center')}
                    className={cn(
                      'flex-1 py-1.5 rounded-lg border flex items-center justify-center cursor-pointer',
                      textAlign === 'center' ? 'bg-surface border-text/30 text-text' : 'border-border-theme text-text-muted',
                    )}
                  >
                    <AlignCenter className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setTextAlign('right')}
                    className={cn(
                      'flex-1 py-1.5 rounded-lg border flex items-center justify-center cursor-pointer',
                      textAlign === 'right' ? 'bg-surface border-text/30 text-text' : 'border-border-theme text-text-muted',
                    )}
                  >
                    <AlignRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          </div>

          <Button onClick={downloadImage} disabled={isExporting} className="w-full">
            <Download className="w-4 h-4" />
            <span>{isExporting ? 'Exportando...' : 'Baixar imagem PNG'}</span>
          </Button>
        </div>
      </div>
    </div>
  );
};

// --- Login & Sign-up Page ---
export const LoginPage = ({
  onLogin,
  onGoogleSuccess,
}: {
  onLogin: (email: string, password: string, isSignUp: boolean, name?: string, rememberMe?: boolean) => Promise<void>;
  onGoogleSuccess: () => Promise<UserProfile | null>;
}) => {
  const [isSignUp, setIsSignUp] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cookieBlockedHint, setCookieBlockedHint] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const popupRef = React.useRef<Window | null>(null);
  const pollTimerRef = React.useRef<number | null>(null);

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const completeGoogleSignIn = useCallback(
    async (fromSuccessEvent = false) => {
      stopPolling();
      const activePopup = popupRef.current;
      popupRef.current = null;
      if (activePopup && !activePopup.closed) {
        try {
          activePopup.close();
        } catch {
          // Ignore popup close restriction
        }
      }
      setGoogleLoading(false);
      try {
        const loggedUser = await onGoogleSuccess();
        if (loggedUser) {
          setError(null);
          setCookieBlockedHint(false);
        } else if (fromSuccessEvent) {
          setCookieBlockedHint(true);
          setError('Autenticação concluída no Google, mas seu navegador bloqueou cookies neste preview. Abra o app em uma nova aba.');
        } else {
          setCookieBlockedHint(true);
          setError('O login com Google não foi concluído nesta janela. Se os cookies de terceiros estiverem bloqueados, abra em nova aba.');
        }
      } catch (err: any) {
        setError(err?.message || 'Erro ao verificar sessão após o login.');
      }
    },
    [onGoogleSuccess, stopPolling],
  );

  useEffect(() => {
    const handleMessage = async (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (!popupRef.current || event.source !== popupRef.current) return;

      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        await completeGoogleSignIn(true);
      } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
        stopPolling();
        popupRef.current = null;
        setGoogleLoading(false);
        setError(event.data.error || 'Falha na autenticação com o Google.');
      }
    };

    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel('oauth_auth_channel');
      channel.onmessage = async (event: MessageEvent) => {
        if (!popupRef.current) return;
        if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
          await completeGoogleSignIn(true);
        } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
          stopPolling();
          popupRef.current = null;
          setGoogleLoading(false);
          setError(event.data.error || 'Falha na autenticação com o Google.');
        }
      };
    }

    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      if (channel) channel.close();
      stopPolling();
    };
  }, [completeGoogleSignIn, stopPolling]);

  const handleGoogleAuth = async () => {
    setError(null);
    setCookieBlockedHint(false);

    // Open synchronously during the click; browsers may block popups opened
    // only after an awaited network request.
    const popup = window.open('about:blank', 'oauth_popup', 'width=600,height=700');
    if (!popup) {
      setGoogleLoading(false);
      setError('Permita pop-ups para continuar com o Google.');
      return;
    }

    popupRef.current = popup;
    setGoogleLoading(true);

    try {
      const { url } = await apiFetch<{ url: string }>(
        `/api/auth/google/url?remember=${rememberMe ? '1' : '0'}`,
      );

      if (popup.closed) {
        throw new Error('A janela de autenticação foi fechada antes de iniciar.');
      }

      popup.location.replace(url);
      stopPolling();
      let tick = 0;
      pollTimerRef.current = window.setInterval(async () => {
        tick += 1;
        if (popup.closed) {
          await completeGoogleSignIn(false);
          return;
        }
        if (tick % 3 === 0) {
          try {
            const data = await apiFetch<{ user: UserProfile | null }>('/api/auth/me');
            if (data.user) {
              await completeGoogleSignIn(true);
            }
          } catch {
            // Polling is best-effort; the callback also signals through BroadcastChannel.
          }
        }
      }, 500);
    } catch (err: any) {
      stopPolling();
      popupRef.current = null;
      try {
        if (!popup.closed) popup.close();
      } catch {
        // Ignore popup close restrictions.
      }
      setGoogleLoading(false);
      setError(err?.message || 'Erro ao iniciar login com o Google.');
    }
  };

  const handleLoginAttempt = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!email.trim() || !password.trim() || (isSignUp && !name.trim())) {
      setError('Preencha todos os campos obrigatórios.');
      return;
    }
    setError(null);
    setLoading(true);
    try {
      await onLogin(email, password, isSignUp, name, rememberMe);
    } catch (err: any) {
      setError(err.message || 'Não foi possível concluir o acesso.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[75vh] flex items-center justify-center px-6 py-14">
      <Card className="w-full max-w-[420px] p-8 space-y-6">
        <div className="space-y-1.5">
          <h1 className="font-serif text-2xl font-semibold text-text">
            {isSignUp ? 'Criar sua conta' : 'Entrar no seu diário'}
          </h1>
          <p className="text-sm text-text-muted">
            {isSignUp ? 'Comece seu espaço pessoal de escrita diária.' : 'Acesse suas anotações e seu histórico.'}
          </p>
        </div>

        <button
          type="button"
          onClick={handleGoogleAuth}
          disabled={googleLoading || loading}
          className="w-full min-h-[44px] px-4 py-2.5 rounded-lg border border-border-theme bg-bg hover:bg-surface text-text text-sm font-medium flex items-center justify-center gap-3 transition-colors disabled:opacity-50 cursor-pointer"
        >
          <span className="w-5 h-5 rounded-full bg-white text-slate-900 border border-stone-200 font-bold text-xs flex items-center justify-center">
            G
          </span>
          <span>{googleLoading ? 'Conectando...' : isSignUp ? 'Cadastrar com Google' : 'Continuar com Google'}</span>
        </button>

        <div className="flex items-center gap-3">
          <div className="flex-1 h-px bg-border-theme" />
          <span className="text-xs text-text-muted">ou</span>
          <div className="flex-1 h-px bg-border-theme" />
        </div>

        <form onSubmit={handleLoginAttempt} className="space-y-4">
          {isSignUp && (
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-text-muted">Nome</label>
              <div className="relative">
                <User className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-text-muted" />
                <input
                  type="text"
                  placeholder="Como prefere ser chamado"
                  className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-border-theme bg-bg text-text text-sm focus:border-primary outline-none transition-colors"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-text-muted">E-mail</label>
            <div className="relative">
              <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-text-muted" />
              <input
                type="email"
                placeholder="seu@email.com"
                className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-border-theme bg-bg text-text text-sm focus:border-primary outline-none transition-colors"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-text-muted">Senha</label>
            <div className="relative">
              <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-text-muted" />
              <input
                type={showPassword ? 'text' : 'password'}
                placeholder="••••••••"
                className="w-full pl-10 pr-11 py-2.5 rounded-lg border border-border-theme bg-bg text-text text-sm focus:border-primary outline-none transition-colors"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-text-muted hover:text-text p-1"
                aria-label="Mostrar senha"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <label className="flex items-start gap-3 pt-1 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={(e) => setRememberMe(e.target.checked)}
              className="mt-0.5 w-4 h-4 rounded accent-primary cursor-pointer"
            />
            <span className="space-y-0.5">
              <span className="block text-sm font-medium text-text">Manter conta ativa</span>
              <span className="block text-xs text-text-muted">
                Permanecer conectado neste dispositivo (vale para Google e e-mail)
              </span>
            </span>
          </label>

          {error && (
            <div className="p-3 bg-accent/10 text-accent text-xs font-medium rounded-lg border border-accent/20 space-y-2">
              <p>{error}</p>
              {cookieBlockedHint && (
                <a
                  href={window.location.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Abrir em nova aba</span>
                </a>
              )}
            </div>
          )}

          <Button type="submit" className="w-full" disabled={loading || googleLoading}>
            {loading ? 'Processando...' : isSignUp ? 'Criar conta' : 'Entrar'}
          </Button>
        </form>

        <div className="pt-2 border-t border-border-theme text-center">
          <button
            type="button"
            onClick={() => {
              setIsSignUp(!isSignUp);
              setError(null);
            }}
            className="text-sm font-medium text-primary hover:underline cursor-pointer"
          >
            {isSignUp ? 'Já tem uma conta? Entrar' : 'Não tem conta? Criar gratuitamente'}
          </button>
        </div>
      </Card>
    </div>
  );
};

// --- TipTap Rich Text Editor ---
const RichTextEditor = ({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (val: string) => void;
  placeholder: string;
}) => {
  const editor = useEditor({
    extensions: [
      StarterKit,
      Placeholder.configure({
        placeholder,
      }),
    ],
    content: value,
    onUpdate: ({ editor }) => {
      onChange(editor.getHTML());
    },
    editorProps: {
      attributes: {
        class:
          'prose dark:prose-invert max-w-none min-h-[190px] p-6 text-base leading-relaxed outline-none bg-transparent text-text focus:outline-none',
      },
    },
  });

  useEffect(() => {
    if (editor && value !== editor.getHTML()) {
      editor.commands.setContent(value);
    }
  }, [value, editor]);

  if (!editor) return null;

  return (
    <div className="flex flex-col w-full">
      <div className="flex items-center gap-1 px-4 py-2 bg-surface/60 border-b border-border-theme">
        <button
          type="button"
          onClick={() => editor.chain().focus().toggleBold().run()}
          className={cn(
            'p-2 rounded-md transition-colors cursor-pointer',
            editor.isActive('bold') ? 'text-primary bg-card border border-border-theme' : 'text-text-muted hover:text-text',
          )}
          aria-label="Negrito"
        >
          <Bold className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => editor.chain().focus().toggleItalic().run()}
          className={cn(
            'p-2 rounded-md transition-colors cursor-pointer',
            editor.isActive('italic') ? 'text-primary bg-card border border-border-theme' : 'text-text-muted hover:text-text',
          )}
          aria-label="Itálico"
        >
          <Italic className="w-4 h-4" />
        </button>
        <div className="w-px h-4 bg-border-theme mx-1.5" />
        <button
          type="button"
          onClick={() => editor.chain().focus().toggleBulletList().run()}
          className={cn(
            'p-2 rounded-md transition-colors cursor-pointer',
            editor.isActive('bulletList') ? 'text-primary bg-card border border-border-theme' : 'text-text-muted hover:text-text',
          )}
          aria-label="Lista com marcadores"
        >
          <List className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
          className={cn(
            'p-2 rounded-md transition-colors cursor-pointer',
            editor.isActive('orderedList') ? 'text-primary bg-card border border-border-theme' : 'text-text-muted hover:text-text',
          )}
          aria-label="Lista numerada"
        >
          <ListOrdered className="w-4 h-4" />
        </button>
      </div>
      <EditorContent editor={editor} />
    </div>
  );
};

const STARTER_PROMPTS = [
  'Algo simples que me fez sorrir hoje foi: ',
  'Sou grato(a) por esta pessoa na minha vida: ',
  'Um pequeno avanço de hoje que merece atenção: ',
];

const MoodChart = ({ entries }: { entries: Entry[] }) => {
  const data = useMemo(() => {
    const last7Days = Array.from({ length: 7 }, (_, i) => {
      const d = new Date();
      d.setDate(d.getDate() - i);
      return format(d, 'dd/MM');
    }).reverse();

    return last7Days.map((day) => ({
      name: day,
      registros: entries.filter((e) => format(new Date(e.timestamp), 'dd/MM') === day).length,
    }));
  }, [entries]);

  return (
    <div className="h-52 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
          <XAxis dataKey="name" stroke="var(--text-muted)" fontSize={11} tickLine={false} axisLine={false} />
          <YAxis allowDecimals={false} width={24} stroke="var(--text-muted)" fontSize={11} tickLine={false} axisLine={false} />
          <Tooltip
            contentStyle={{
              backgroundColor: 'var(--card)',
              border: '1px solid var(--border)',
              borderRadius: '10px',
              color: 'var(--text)',
              fontSize: '12px',
            }}
          />
          <Line
            type="monotone"
            dataKey="registros"
            stroke="var(--primary)"
            strokeWidth={2.25}
            dot={{ r: 3.5, fill: 'var(--primary)' }}
            activeDot={{ r: 5 }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
};

const AIInsights = ({ entries }: { entries: Entry[] }) => {
  const [reflection, setReflection] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const generateReflection = async () => {
    if (entries.length === 0) return;
    setLoading(true);
    try {
      const recentContent = entries
        .slice(0, 5)
        .map((e) => {
          const doc = new DOMParser().parseFromString(e.content, 'text/html');
          return doc.body.textContent || '';
        })
        .join('\n---\n');

      const ai = getAI();
      const response = await ai.models.generateContent({
        model: 'cloudflare-workers-ai',
        contents: `Analise as seguintes entradas de diário de gratidão de um usuário e forneça uma reflexão curta (máximo 280 caracteres), calorosa e equilibrada sobre os temas recorrentes.\n\nEntradas:\n${recentContent}`,
      });

      setReflection(response.text || 'Continue registrando seus momentos com calma e constância.');
    } catch {
      setReflection('Seus últimos registros mostram atenção ao presente. Continue mantendo esse ritmo leve.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Card className="p-5 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-text">Reflexão da semana</h3>
        {entries.length > 0 && !loading && (
          <button
            type="button"
            onClick={generateReflection}
            className="text-xs font-medium text-primary hover:underline cursor-pointer whitespace-nowrap"
          >
            {reflection ? 'Atualizar' : 'Gerar leitura'}
          </button>
        )}
      </div>

      {loading ? (
        <p className="text-xs text-text-muted">Analisando registros recentes...</p>
      ) : reflection ? (
        <p className="text-sm text-text leading-relaxed">“{reflection}”</p>
      ) : (
        <p className="text-xs text-text-muted leading-relaxed">
          {entries.length > 0
            ? 'Gere uma síntese breve com os temas mais presentes nos seus últimos registros.'
            : 'Escreva seu primeiro registro para liberar o resumo reflexivo.'}
        </p>
      )}
    </Card>
  );
};

// --- Diary Workspace ---
export const DiaryApp = ({
  user,
  onUserUpdate,
}: {
  user: UserProfile;
  onUserUpdate?: (user: UserProfile) => void;
}) => {
  const { showToast } = useToast();
  const draftKey = `diary_draft_${user.uid}`;
  const [entries, setEntries] = useState<Entry[]>([]);
  const [newEntry, setNewEntry] = useState(() => localStorage.getItem(draftKey) || '');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [view, setView] = useState<'diary' | 'insights'>('diary');
  const [latestPosts, setLatestPosts] = useState<Post[]>([]);
  const [searchParams, setSearchParams] = useSearchParams();
  const [shareEntry, setShareEntry] = useState<Entry | null>(null);

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Bom dia' : hour < 18 ? 'Boa tarde' : 'Boa noite';
  const dayIndex = Math.floor(Date.now() / (1000 * 60 * 60 * 24));
  const dailyQuote = QUOTES[dayIndex % QUOTES.length];

  useEffect(() => {
    let active = true;
    apiFetch<{ posts: Post[] }>('/api/posts?limit=3')
      .then((data) => {
        if (active) setLatestPosts(data.posts || []);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (newEntry && newEntry !== '<p></p>') {
      localStorage.setItem(draftKey, newEntry);
    } else {
      localStorage.removeItem(draftKey);
    }
  }, [newEntry, draftKey]);

  useEffect(() => {
    const prompt = searchParams.get('prompt');
    if (prompt) {
      setNewEntry(prompt);
      searchParams.delete('prompt');
      setSearchParams(searchParams, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    let active = true;
    apiFetch<{ entries: Entry[] }>('/api/entries')
      .then((data) => {
        if (active) setEntries(data.entries || []);
      })
      .catch((err) => {
        console.error('Erro ao carregar entradas:', err);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user.uid]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newEntry.trim() || newEntry === '<p></p>' || saving) return;
    setSaving(true);
    try {
      const data = await apiFetch<{ entry: Entry; user: UserProfile }>('/api/entries', {
        method: 'POST',
        body: JSON.stringify({ content: newEntry }),
      });
      setEntries((prev) => [data.entry, ...prev]);
      if (data.user && onUserUpdate) onUserUpdate(data.user);
      showToast('Registro salvo no diário.', 'success');
      localStorage.removeItem(draftKey);
      setNewEntry('');
    } catch (err: any) {
      showToast(err.message || 'Erro ao salvar entrada.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-8 sm:space-y-10">
      {shareEntry && <ShareEntryModal entry={shareEntry} onClose={() => setShareEntry(null)} />}

      {/* Clean Editorial Header */}
      <header className="flex flex-col md:flex-row md:items-end justify-between gap-6 border-b border-border-theme pb-6">
        <div className="space-y-1.5">
          <p className="text-xs text-text-muted">
            {format(new Date(), "EEEE, dd 'de' MMMM", { locale: ptBR })}
          </p>
          <h1 className="font-serif text-3xl font-semibold text-text">
            {greeting}, {user.displayName}
          </h1>
          <div className="flex flex-wrap items-center gap-2 text-xs text-text-muted tabular-nums pt-1">
            <span>{user.streak || 0} {user.streak === 1 ? 'dia seguido' : 'dias seguidos'}</span>
            <span aria-hidden="true">·</span>
            <span>{user.points || 0} pontos</span>
            <span aria-hidden="true">·</span>
            <span>{entries.length} {entries.length === 1 ? 'registro' : 'registros'}</span>
          </div>
        </div>

        <div className="inline-flex p-1 rounded-lg bg-surface border border-border-theme self-start md:self-auto">
          <button
            type="button"
            onClick={() => setView('diary')}
            className={cn(
              'px-4 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap',
              view === 'diary' ? 'bg-card text-text shadow-xs' : 'text-text-muted hover:text-text',
            )}
          >
            Escrever
          </button>
          <button
            type="button"
            onClick={() => setView('insights')}
            className={cn(
              'px-4 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap',
              view === 'insights' ? 'bg-card text-text shadow-xs' : 'text-text-muted hover:text-text',
            )}
          >
            Resumo semanal
          </button>
        </div>
      </header>

      <div className="grid lg:grid-cols-[1fr_290px] gap-10 items-start">
        {/* Main Column */}
        <div className="space-y-10 min-w-0">
          {view === 'insights' ? (
            <div className="space-y-6">
              <AIInsights entries={entries} />
              <Card className="space-y-5">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-semibold text-text">Frequência nos últimos 7 dias</h2>
                  <span className="text-xs text-text-muted tabular-nums">{entries.length} total</span>
                </div>
                <MoodChart entries={entries} />
              </Card>
            </div>
          ) : (
            <>
              <div className="space-y-4">
                <h2 className="font-serif text-xl font-semibold text-text">
                  Pelo que você é grato hoje?
                </h2>

                {!loading && entries.length === 0 && (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs text-text-muted mr-1">Sugestões:</span>
                    {STARTER_PROMPTS.map((promptText, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setNewEntry(promptText)}
                        className="text-xs px-3 py-1.5 rounded-lg bg-surface hover:bg-card border border-border-theme text-text-muted hover:text-text transition-colors cursor-pointer"
                      >
                        {promptText.replace(': ', '')}
                      </button>
                    ))}
                  </div>
                )}

                <Card className="p-0 overflow-hidden">
                  <form onSubmit={handleSubmit} className="flex flex-col">
                    <RichTextEditor
                      value={newEntry}
                      onChange={setNewEntry}
                      placeholder="Escreva com tranquilidade sobre um momento bom de hoje..."
                    />
                    <div className="px-4 sm:px-5 py-3.5 bg-surface/40 border-t border-border-theme flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <span className="text-xs text-text-muted">
                        {newEntry.length > 7 ? 'Rascunho preservado no navegador' : 'Pronto para escrever'}
                      </span>
                      <Button
                        type="submit"
                        disabled={saving || !newEntry.trim() || newEntry === '<p></p>'}
                        className="w-full sm:w-auto"
                      >
                        {saving ? 'Salvando...' : 'Salvar registro'}
                      </Button>
                    </div>
                  </form>
                </Card>
              </div>

              <div className="space-y-4">
                <div className="flex items-center justify-between border-b border-border-theme pb-3">
                  <h3 className="text-base font-semibold text-text">Registros recentes</h3>
                  {entries.length > 0 && (
                    <Link
                      to="/history"
                      className="text-xs font-medium text-primary hover:underline inline-flex items-center gap-1"
                    >
                      <span>Ver histórico</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  )}
                </div>

                {loading ? (
                  <p className="text-sm text-text-muted py-6">Carregando registros...</p>
                ) : entries.length === 0 ? (
                  <div className="py-10 text-center border border-dashed border-border-theme rounded-2xl text-sm text-text-muted">
                    Seus registros aparecerão aqui assim que você salvar o primeiro.
                  </div>
                ) : (
                  <div className="divide-y divide-border-theme">
                    {entries.slice(0, 6).map((entry) => (
                      <article key={entry.id} className="py-5 space-y-2 group">
                        <div className="flex items-center justify-between gap-4">
                          <time className="text-xs text-text-muted tabular-nums">
                            {format(new Date(entry.timestamp), "dd 'de' MMMM · HH:mm", { locale: ptBR })}
                          </time>
                          <button
                            type="button"
                            onClick={() => setShareEntry(entry)}
                            className="text-xs text-text-muted hover:text-primary inline-flex items-center gap-1.5 opacity-80 group-hover:opacity-100 transition-opacity cursor-pointer"
                          >
                            <Share2 className="w-3.5 h-3.5" />
                            <span>Cartão</span>
                          </button>
                        </div>
                        <div className="text-text text-base leading-relaxed prose dark:prose-invert max-w-none">
                          <SanitizedHTML html={entry.content} />
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {/* Calm Sidebar */}
        <aside className="space-y-5">
          <Card className="p-5 space-y-2.5 bg-surface/40">
            <div className="text-xs font-medium text-text-muted">Inspiração do dia</div>
            <p className="font-serif text-base italic text-text leading-relaxed">“{dailyQuote.text}”</p>
            <p className="text-xs text-text-muted">— {dailyQuote.author}</p>
          </Card>

          <AIInsights entries={entries} />

          <Card className="p-5 space-y-3">
            <div className="text-xs font-medium text-text-muted">Leitura recomendada</div>
            <div className="space-y-2.5">
              {(latestPosts.length > 0 ? latestPosts : STATIC_POSTS).slice(0, 3).map((post) => (
                <Link
                  key={post.id}
                  to="/articles"
                  className="block text-sm font-medium text-text hover:text-primary transition-colors line-clamp-2 leading-snug"
                >
                  {post.title}
                </Link>
              ))}
            </div>
          </Card>
        </aside>
      </div>
    </div>
  );
};

// --- History Archive Page ---
export const HistoryPage = ({ user }: { user: UserProfile }) => {
  const { showToast } = useToast();
  const [entries, setEntries] = useState<Entry[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [shareEntry, setShareEntry] = useState<Entry | null>(null);

  useEffect(() => {
    let active = true;
    apiFetch<{ entries: Entry[] }>('/api/entries')
      .then((data) => {
        if (active) setEntries(data.entries || []);
      })
      .catch((err) => {
        console.error('Erro ao carregar histórico:', err);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user.uid]);

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter((e) => e.content.toLowerCase().includes(q));
  }, [entries, search]);

  const handleDelete = async (id: string) => {
    try {
      await apiFetch(`/api/entries/${encodeURIComponent(id)}`, { method: 'DELETE' });
      setEntries((prev) => prev.filter((e) => e.id !== id));
      showToast('Registro excluído.', 'success');
    } catch {
      showToast('Não foi possível excluir o registro.', 'error');
    }
  };

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-10 sm:py-12 space-y-8">
      {shareEntry && <ShareEntryModal entry={shareEntry} onClose={() => setShareEntry(null)} />}
      <ConfirmationModal
        isOpen={!!deleteId}
        onClose={() => setDeleteId(null)}
        onConfirm={() => deleteId && handleDelete(deleteId)}
        title="Excluir registro?"
        message="Esta ação remove o registro definitivamente do seu histórico."
      />

      <header className="space-y-4 border-b border-border-theme pb-6">
        <div className="flex items-baseline justify-between gap-4">
          <h1 className="font-serif text-3xl font-semibold text-text">Histórico</h1>
          <span className="text-xs text-text-muted tabular-nums">
            {entries.length} {entries.length === 1 ? 'registro' : 'registros'}
          </span>
        </div>

        {entries.length > 0 && (
          <div className="relative">
            <Search className="w-4 h-4 text-text-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar nas suas anotações..."
              className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-border-theme bg-card text-sm text-text outline-none focus:border-primary transition-colors"
            />
          </div>
        )}
      </header>

      {loading ? (
        <p className="text-sm text-text-muted py-12 text-center">Carregando seu histórico...</p>
      ) : entries.length === 0 ? (
        <Card className="text-center py-14 space-y-4">
          <h2 className="font-serif text-xl font-semibold text-text">Seu diário ainda está vazio</h2>
          <p className="text-sm text-text-muted max-w-sm mx-auto">
            Registre seu primeiro momento hoje para começar a construir seu arquivo pessoal.
          </p>
          <Link to="/app" className="inline-block">
            <Button>Escrever primeiro registro</Button>
          </Link>
        </Card>
      ) : filteredEntries.length === 0 ? (
        <p className="text-sm text-text-muted py-12 text-center">Nenhum registro encontrado para “{search}”.</p>
      ) : (
        <div className="divide-y divide-border-theme">
          {filteredEntries.map((entry) => (
            <article key={entry.id} className="py-6 space-y-3 group">
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-2 text-xs text-text-muted tabular-nums">
                  <Calendar className="w-3.5 h-3.5" />
                  <time>{format(new Date(entry.timestamp), "dd 'de' MMMM 'de' yyyy · HH:mm", { locale: ptBR })}</time>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setShareEntry(entry)}
                    className="p-2 rounded-lg text-text-muted hover:text-primary hover:bg-surface transition-colors cursor-pointer"
                    title="Exportar como cartão"
                    aria-label="Exportar como cartão"
                  >
                    <Share2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteId(entry.id)}
                    className="p-2 rounded-lg text-text-muted hover:text-accent hover:bg-surface transition-colors cursor-pointer"
                    title="Excluir registro"
                    aria-label="Excluir registro"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div className="text-text text-base leading-relaxed prose dark:prose-invert max-w-none">
                <SanitizedHTML html={entry.content} />
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
};

// --- AI Achievement Suggester ---
const AIAchievementSuggester = ({
  user,
  entriesCount,
  completionsCount,
}: {
  user: UserProfile;
  entriesCount: number;
  completionsCount: number;
}) => {
  const [suggestion, setSuggestion] = useState<{ name: string; desc: string; icon: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const { showToast } = useToast();

  const handleSuggest = async () => {
    setLoading(true);
    try {
      const ai = getAI();
      const response = await ai.models.generateContent({
        model: 'cloudflare-workers-ai',
        contents: `Analise as estatísticas deste usuário do Diário da Gratidão e sugira uma próxima meta pessoal simples e motivadora.
        Dados: ${entriesCount} registros, ${user.streak} dias de sequência, ${user.points} pontos, ${completionsCount} práticas.
        Responda em JSON: { "name": "Nome Curto", "desc": "Descrição do desafio", "icon": "Emoji" }`,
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
      setSuggestion(JSON.parse(response.text));
    } catch {
      showToast('Não foi possível gerar sugestão agora.', 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="pt-5 border-t border-border-theme space-y-4">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h4 className="text-sm font-semibold text-text">Próxima meta personalizada</h4>
          <p className="text-xs text-text-muted">Sugestão adaptada ao seu ritmo atual.</p>
        </div>
        <Button onClick={handleSuggest} disabled={loading} variant="secondary" className="text-xs px-3 py-1.5 min-h-[36px]">
          {loading ? 'Gerando...' : suggestion ? 'Gerar outra' : 'Sugerir meta'}
        </Button>
      </div>

      {suggestion && (
        <div className="p-4 rounded-xl bg-surface border border-border-theme flex items-center gap-4">
          <div className="w-11 h-11 rounded-lg bg-card border border-border-theme flex items-center justify-center text-2xl shrink-0">
            {suggestion.icon}
          </div>
          <div className="space-y-0.5">
            <div className="text-sm font-semibold text-text">{suggestion.name}</div>
            <div className="text-xs text-text-muted">{suggestion.desc}</div>
          </div>
        </div>
      )}
    </div>
  );
};

// --- Settings Page ---
export const SettingsPage = ({
  user,
  onLogout,
  onUserUpdate,
  theme,
  onToggleTheme,
}: {
  user: UserProfile | null;
  onLogout: () => void;
  onUserUpdate?: (user: UserProfile) => void;
  installPrompt?: any;
  onInstall?: () => void;
  theme: string;
  onToggleTheme: () => void;
}) => {
  const { showToast } = useToast();
  const [isEditing, setIsEditing] = useState(false);
  const [newName, setNewName] = useState(user?.displayName || '');
  const [loading, setLoading] = useState(false);
  const [notificationsLoading, setNotificationsLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [completionsCount, setCompletionsCount] = useState(0);
  const [entriesCount, setEntriesCount] = useState(0);
  const [achievements, setAchievements] = useState<EvaluatedAchievement[]>([]);

  useEffect(() => {
    setNewName(user?.displayName || '');
    if (!user) {
      setAchievements([]);
      setCompletionsCount(0);
      setEntriesCount(0);
      return;
    }
    apiFetch<{
      entriesCount: number;
      completionsCount: number;
      achievements?: EvaluatedAchievement[];
    }>('/api/user/stats')
      .then((stats) => {
        setCompletionsCount(stats.completionsCount || 0);
        setEntriesCount(stats.entriesCount || 0);
        setAchievements(stats.achievements || []);
      })
      .catch(() => {});
  }, [user?.uid, user?.displayName]);

  const handleUpdateName = async () => {
    if (!user) return;
    if (!newName.trim() || newName === user.displayName) {
      setIsEditing(false);
      return;
    }
    setLoading(true);
    try {
      const data = await apiFetch<{ user: UserProfile }>('/api/user/profile', {
        method: 'PATCH',
        body: JSON.stringify({ displayName: newName.trim() }),
      });
      if (data.user && onUserUpdate) onUserUpdate(data.user);
      showToast('Nome atualizado.', 'success');
      setIsEditing(false);
    } catch (err: any) {
      showToast(err.message || 'Erro ao atualizar nome.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!user) return;
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 200 * 1024) {
      showToast('Escolha uma imagem menor que 200KB.', 'error');
      return;
    }
    setUploading(true);
    const reader = new FileReader();
    reader.onloadend = async () => {
      try {
        const data = await apiFetch<{ user: UserProfile }>('/api/user/profile', {
          method: 'PATCH',
          body: JSON.stringify({ avatarUrl: reader.result as string }),
        });
        if (data.user && onUserUpdate) onUserUpdate(data.user);
        showToast('Foto de perfil atualizada.', 'success');
      } catch (err: any) {
        showToast(err.message || 'Erro ao atualizar foto.', 'error');
      } finally {
        setUploading(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const toggleNotifications = async () => {
    if (!user) return;
    setNotificationsLoading(true);
    const newValue = !user.notificationsEnabled;
    try {
      if (newValue && 'Notification' in window) {
        const permission = await Notification.requestPermission();
        if (permission !== 'granted') {
          showToast('Permita notificações nas configurações do navegador.', 'warning');
          setNotificationsLoading(false);
          return;
        }
      }
      const data = await apiFetch<{ user: UserProfile }>('/api/user/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          notificationsEnabled: newValue,
          notificationTime: user.notificationTime || '20:00',
        }),
      });
      if (data.user && onUserUpdate) onUserUpdate(data.user);
    } catch {
      showToast('Erro ao atualizar lembretes.', 'error');
    } finally {
      setNotificationsLoading(false);
    }
  };

  const updateNotificationTime = async (time: string) => {
    if (!user) return;
    try {
      const data = await apiFetch<{ user: UserProfile }>('/api/user/profile', {
        method: 'PATCH',
        body: JSON.stringify({ notificationTime: time }),
      });
      if (data.user && onUserUpdate) onUserUpdate(data.user);
    } catch {
      showToast('Erro ao atualizar horário.', 'error');
    }
  };

  return (
    <div className="max-w-2xl mx-auto px-4 sm:px-6 py-10 sm:py-12 space-y-8">
      <header className="border-b border-border-theme pb-5">
        <p className="text-xs font-medium text-primary mb-1">Preferências e conta</p>
        <h1 className="font-serif text-3xl font-semibold text-text">Definições</h1>
        <p className="text-sm text-text-muted mt-1">
          Configure aparência, instalação no aparelho, lembretes e seu perfil.
        </p>
      </header>

      {/* Appearance & App Installation (Always available on PC & Mobile) */}
      <Card className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="text-sm font-medium text-text">Aparência</div>
            <div className="text-xs text-text-muted">Escolha entre tema claro ou escuro no computador e celular</div>
          </div>
          <div className="inline-flex p-1 rounded-lg bg-surface border border-border-theme self-start sm:self-auto">
            <button
              type="button"
              onClick={() => theme === 'dark' && onToggleTheme()}
              className={cn(
                'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors min-h-[36px]',
                theme === 'light' ? 'bg-card text-text shadow-xs' : 'text-text-muted hover:text-text',
              )}
            >
              <Sun className="w-3.5 h-3.5" />
              <span>Claro</span>
            </button>
            <button
              type="button"
              onClick={() => theme === 'light' && onToggleTheme()}
              className={cn(
                'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors min-h-[36px]',
                theme === 'dark' ? 'bg-card text-text shadow-xs' : 'text-text-muted hover:text-text',
              )}
            >
              <Moon className="w-3.5 h-3.5" />
              <span>Escuro</span>
            </button>
          </div>
        </div>

        <div className="border-t border-border-theme pt-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-0.5">
            <div className="text-sm font-medium text-text">Instalar no aparelho</div>
            <div className="text-xs text-text-muted">
              Adicione ao computador (Windows/Mac) ou celular como aplicativo independente com modo offline.
            </div>
          </div>
          <PWAInstallButton variant="inline" className="self-start sm:self-auto shrink-0" />
        </div>
      </Card>

      {user ? (
        <>
          {/* Profile & Reminders */}
          <Card className="space-y-6">
            <div className="flex items-center gap-4 sm:gap-5 border-b border-border-theme pb-6">
              <div className="relative shrink-0">
                <div className="w-16 h-16 sm:w-18 sm:h-18 rounded-xl bg-surface border border-border-theme flex items-center justify-center text-text-muted overflow-hidden">
                  {user.avatarUrl ? (
                    <img src={user.avatarUrl} alt={user.displayName} className="w-full h-full object-cover" />
                  ) : (
                    <User className="w-7 h-7" />
                  )}
                  {uploading && (
                    <div className="absolute inset-0 bg-bg/80 flex items-center justify-center text-xs">...</div>
                  )}
                </div>
                <label
                  className="absolute -bottom-1.5 -right-1.5 w-7 h-7 bg-primary text-white rounded-lg flex items-center justify-center cursor-pointer shadow-xs"
                  title="Alterar foto"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <input type="file" className="hidden" accept="image/*" onChange={handleAvatarUpload} />
                </label>
              </div>

              <div className="space-y-1 min-w-0">
                <h2 className="text-lg font-semibold text-text truncate">{user.displayName}</h2>
                <p className="text-xs text-text-muted tabular-nums">
                  {user.points || 0} pontos · {user.streak || 0} dias seguidos
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium text-text">Nome de exibição</div>
                {isEditing ? (
                  <div className="flex flex-wrap items-center gap-2 mt-2">
                    <input
                      type="text"
                      className="flex-1 min-w-[180px] min-h-[40px] px-3 py-2 rounded-lg border border-border-theme bg-bg text-sm text-text focus:border-primary outline-none"
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      autoFocus
                    />
                    <Button onClick={handleUpdateName} disabled={loading} className="min-h-[40px] px-3 py-1.5 text-xs">
                      {loading ? '...' : 'Salvar'}
                    </Button>
                    <Button
                      variant="ghost"
                      onClick={() => {
                        setIsEditing(false);
                        setNewName(user.displayName);
                      }}
                      className="min-h-[40px] px-3 py-1.5 text-xs"
                    >
                      Cancelar
                    </Button>
                  </div>
                ) : (
                  <div className="text-xs text-text-muted mt-0.5">{user.displayName}</div>
                )}
              </div>
              {!isEditing && (
                <Button
                  variant="secondary"
                  className="text-xs min-h-[40px] px-3.5 py-1.5 self-start sm:self-auto"
                  onClick={() => setIsEditing(true)}
                >
                  Editar
                </Button>
              )}
            </div>

            <div className="border-t border-border-theme pt-5 space-y-4">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <div className="text-sm font-medium text-text">Lembrete diário</div>
                  <div className="text-xs text-text-muted">Notificação no navegador no horário escolhido</div>
                </div>
                <button
                  type="button"
                  onClick={toggleNotifications}
                  disabled={notificationsLoading}
                  className={cn(
                    'w-12 h-7 rounded-full relative transition-colors cursor-pointer shrink-0',
                    user.notificationsEnabled ? 'bg-primary' : 'bg-stone-300 dark:bg-stone-700',
                  )}
                  aria-label="Alternar lembrete diário"
                >
                  <span
                    className={cn(
                      'absolute top-1 left-1 w-5 h-5 bg-white rounded-full transition-transform',
                      user.notificationsEnabled ? 'translate-x-5' : 'translate-x-0',
                    )}
                  />
                </button>
              </div>

              {user.notificationsEnabled && (
                <div className="flex items-center justify-between p-3.5 rounded-xl bg-surface border border-border-theme">
                  <span className="text-xs font-medium text-text-muted">Horário do lembrete</span>
                  <input
                    type="time"
                    value={user.notificationTime || '20:00'}
                    onChange={(e) => updateNotificationTime(e.target.value)}
                    className="bg-card border border-border-theme rounded-lg px-2.5 py-1.5 text-xs text-text tabular-nums outline-none focus:border-primary"
                  />
                </div>
              )}
            </div>
          </Card>

          {/* Server-Verified Milestones */}
          <Card className="space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-text">Conquistas verificadas pela IA</h3>
                <p className="text-xs text-text-muted">Desbloqueadas apenas com registros e práticas reais</p>
              </div>
              <span className="text-xs text-text-muted tabular-nums">
                {achievements.filter((b) => b.earned).length} de {achievements.length}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
              {achievements.map((badge) => {
                const pct = Math.min(100, Math.round((badge.progress / Math.max(badge.threshold, 1)) * 100));
                return (
                  <div
                    key={badge.id}
                    className={cn(
                      'p-3.5 rounded-xl border space-y-2 transition-colors',
                      badge.earned
                        ? 'bg-card border-primary/40 text-text'
                        : 'bg-surface/50 border-border-theme text-text-muted opacity-80',
                    )}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-lg">{badge.icon}</span>
                      {badge.earned ? (
                        <Check className="w-3.5 h-3.5 text-primary" />
                      ) : (
                        <span className="text-[11px] font-mono tabular-nums">
                          {badge.progress}/{badge.threshold}
                        </span>
                      )}
                    </div>
                    <div className="text-xs font-semibold text-text">{badge.name}</div>
                    <div className="text-[11px] text-text-muted leading-snug">{badge.desc}</div>
                    <div className="h-1 w-full bg-surface rounded-full overflow-hidden">
                      <div
                        className="h-full bg-primary transition-all duration-300"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            <AIAchievementSuggester user={user} entriesCount={entriesCount} completionsCount={completionsCount} />
          </Card>

          {/* Account Sign Out */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
            <span className="text-xs text-text-muted truncate">
              Sessão conectada com {user.email || user.displayName}
            </span>
            <Button
              variant="ghost"
              onClick={onLogout}
              className="text-accent hover:text-accent hover:bg-accent/10 self-start sm:self-auto"
            >
              <LogOut className="w-4 h-4" />
              <span>Sair da conta</span>
            </Button>
          </div>
        </>
      ) : (
        <Card className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-text">Conta e lembretes sincronizados</h2>
            <p className="text-xs text-text-muted">
              Entre para editar seu perfil, ativar lembretes diários e acompanhar conquistas validadas no servidor.
            </p>
          </div>
          <Link to="/app" className="shrink-0">
            <Button className="w-full sm:w-auto">Entrar ou criar conta</Button>
          </Link>
        </Card>
      )}
    </div>
  );
};
