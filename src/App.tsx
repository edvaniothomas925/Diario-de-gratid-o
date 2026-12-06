import React, { useState, useEffect, memo, useCallback, useMemo, lazy, Suspense } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, Link, useLocation, useSearchParams, useNavigate } from 'react-router-dom';
import { db } from './firebase';
import { authClient, getNeonAuthToken, isNeonAuthConfigured } from './lib/neon-auth';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
const Type = { OBJECT: "OBJECT", STRING: "STRING", NUMBER: "NUMBER", ARRAY: "ARRAY" } as const;

import { doc, getDoc, setDoc, collection, query, orderBy, onSnapshot, addDoc, serverTimestamp, getDocFromServer, deleteDoc, limit, getDocs, startAfter, where } from './lib/firestore-api';
import { motion, AnimatePresence } from 'motion/react';
import ReactMarkdown from 'react-markdown';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import DOMPurify from 'dompurify';
import { 
  Heart, Book, History, LogOut, User, Sparkles, Calendar, ChevronRight, Menu, X, Plus, Trash2, 
  Eye, EyeOff, Mail, Lock, Share2, Facebook, Twitter, Linkedin, Link as LinkIcon, CheckCircle2, 
  Bold, Italic, List, ListOrdered, AlertTriangle, Sun, Moon, Camera, Upload, Bell, Info, 
  CheckCircle, AlertCircle, Wifi, WifiOff, ExternalLink, Trophy, Zap, Download, Palette, 
  Type as TypeIcon, AlignCenter, AlignLeft, AlignRight, Image as ImageIcon
} from 'lucide-react';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { cn } from './lib/utils';
import { toPng } from 'html-to-image';

const GOOGLE_OAUTH_ENABLED = import.meta.env.VITE_GOOGLE_OAUTH_ENABLED === 'true';

const getAI = () => ({
  models: {
    generateContent: async ({ model, contents, config }: {
      model?: string;
      contents: string;
      config?: Record<string, unknown>;
    }) => {
      const token = await getNeonAuthToken(true);
      if (!token) throw new Error("AUTH_REQUIRED");
      const response = await fetch("/api/ai", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        credentials: "same-origin",
        cache: "no-store",
        body: JSON.stringify({ model, contents, config }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(typeof result.error === "string" ? result.error : "Falha ao comunicar com a IA.");
      }
      return { text: result.text || "" };
    },
  },
});

// --- Error Handling ---
enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
  }
}

function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: undefined,
      email: undefined,
      emailVerified: undefined,
      isAnonymous: false,
    },
    operationType,
    path
  };
  console.error('API Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// --- Types ---
interface UserProfile {
  uid: string;
  displayName: string;
  streak: number;
  points: number;
  lastEntryDate: string | null;
  role: string;
  notificationsEnabled?: boolean;
  notificationTime?: string;
  avatarUrl?: string;
}

interface Entry {
  id: string;
  content: string;
  date: any;
  timestamp: number;
}

interface Post {
  id: string;
  title: string;
  excerpt: string;
  content: string;
  category: string;
  date: string;
  timestamp: number;
  imageUrl?: string;
}

interface Mission {
  id: string;
  title: string;
  description: string;
  points: number;
  category: string;
  active: boolean;
}

interface PracticalExercise {
  id: string;
  title: string;
  description: string;
  time: string;
  difficulty: string;
  active: boolean;
}

type ToastType = 'success' | 'error' | 'info' | 'warning';

interface Toast {
  id: string;
  message: string;
  type: ToastType;
}

const ToastContext = React.createContext<{
  showToast: (message: string, type?: ToastType) => void;
}>({
  showToast: () => {},
});

const useToast = () => React.useContext(ToastContext);

const useOnlineStatus = () => {
  const [isOnline, setIsOnline] = useState(navigator.onLine);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return isOnline;
};

const ConnectionStatus = () => {
  const isOnline = useOnlineStatus();
  
  return (
    <AnimatePresence>
      {!isOnline && (
        <motion.div
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: 'auto', opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          className="bg-amber-500 text-white text-[10px] font-bold py-1 px-4 text-center uppercase tracking-widest flex items-center justify-center gap-2"
        >
          <AlertTriangle className="w-3 h-3" /> Estás offline. Reconecta à internet para sincronizar o diário; os registos ainda não foram enviados.
        </motion.div>
      )}
    </AnimatePresence>
  );
};

const ToastContainer = ({ toasts, removeToast }: { toasts: Toast[], removeToast: (id: string) => void }) => {
  return (
    <div className="fixed top-6 right-6 z-[9999] flex flex-col gap-3 pointer-events-none">
      <AnimatePresence mode="popLayout">
        {toasts.map((toast) => (
          <motion.div
            key={toast.id}
            layout
            initial={{ opacity: 0, x: 50, scale: 0.9 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9, transition: { duration: 0.2 } }}
            className="pointer-events-auto"
          >
            <div className={cn(
              "min-w-[300px] p-4 rounded-2xl shadow-2xl flex items-center gap-4 border backdrop-blur-xl transition-all duration-300",
              toast.type === 'success' && "bg-white/90 dark:bg-slate-900/90 border-green-500/20 text-slate-800 dark:text-white",
              toast.type === 'error' && "bg-white/90 dark:bg-slate-900/90 border-red-500/20 text-slate-800 dark:text-white",
              toast.type === 'info' && "bg-white/90 dark:bg-slate-900/90 border-primary/20 text-slate-800 dark:text-white",
              toast.type === 'warning' && "bg-white/90 dark:bg-slate-900/90 border-amber-500/20 text-slate-800 dark:text-white"
            )}>
              <div className={cn(
                "w-10 h-10 rounded-xl flex items-center justify-center shrink-0 shadow-inner",
                toast.type === 'success' && "bg-green-500/10 text-green-500",
                toast.type === 'error' && "bg-red-500/10 text-red-500",
                toast.type === 'info' && "bg-primary/10 text-primary",
                toast.type === 'warning' && "bg-amber-500/10 text-amber-500"
              )}>
                {toast.type === 'success' && <CheckCircle className="w-5 h-5" />}
                {toast.type === 'error' && <AlertCircle className="w-5 h-5" />}
                {toast.type === 'info' && <Info className="w-5 h-5" />}
                {toast.type === 'warning' && <AlertTriangle className="w-5 h-5" />}
              </div>
              
              <div className="flex-1 text-sm font-semibold pr-4">
                {toast.message}
              </div>

              <button 
                onClick={() => removeToast(toast.id)}
                className="text-text-muted hover:text-text transition-colors p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {/* Progress bar for auto-dismiss */}
            <motion.div 
               initial={{ scaleX: 1 }}
               animate={{ scaleX: 0 }}
               transition={{ duration: 5, ease: "linear" }}
               className={cn(
                 "h-1 origin-left rounded-b-2xl mt-[-4px] relative z-10 mx-4",
                 toast.type === 'success' && "bg-green-500",
                 toast.type === 'error' && "bg-red-500",
                 toast.type === 'info' && "bg-primary",
                 toast.type === 'warning' && "bg-amber-500"
               )}
            />
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
};

const ToastProvider = ({ children }: { children: React.ReactNode }) => {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const showToast = useCallback((message: string, type: ToastType = 'info') => {
    const id = Math.random().toString(36).substring(2, 9);
    setToasts((prev) => [...prev, { id, message, type }]);
    
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 5000);
  }, []);

  const removeToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <ToastContainer toasts={toasts} removeToast={removeToast} />
    </ToastContext.Provider>
  );
};

interface PostComment {
  id: string;
  userId: string;
  userName: string;
  content: string;
  timestamp: number;
}

interface ContactMessage {
  id: string;
  name: string;
  email: string;
  message: string;
  timestamp: number;
  read: boolean;
}

const QUOTES = [
  { text: "A gratidão é a memória do coração.", author: "Jean-Baptiste Massieu" },
  { text: "Não é o que temos, mas o que desfrutamos que constitui nossa abundância.", author: "Epicuro" },
  { text: "A gratidão transforma o que temos em suficiente.", author: "Anônimo" },
  { text: "Seja grato pelo que você tem; você acabará tendo mais.", author: "Oprah Winfrey" },
  { text: "A gratidão é a flor mais bela que brota da alma.", author: "Henry Ward Beecher" },
  { text: "O coração agradecido é um ímã para milagres.", author: "Anônimo" },
  { text: "A gratidão é o único tesouro dos humildes.", author: "William Shakespeare" },
  { text: "A gratidão é o vinho da alma. Vá em frente. Fique bêbado.", author: "Rumi" },
  { text: "A raiz de todo bem repousa no solo da gratidão.", author: "Dalai Lama" },
  { text: "A gratidão abre a porta para o poder, a sabedoria e a criatividade do universo.", author: "Deepak Chopra" }
];

// --- Components ---

class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { hasError: boolean }> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error: any, errorInfo: any) {
    console.error('ErrorBoundary caught an error', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-bg">
          <Card className="max-w-md w-full text-center space-y-6">
            <div className="w-20 h-20 bg-accent/10 text-accent rounded-full flex items-center justify-center mx-auto">
              <AlertTriangle className="w-10 h-10" />
            </div>
            <h1 className="text-2xl font-bold">Algo correu mal</h1>
            <p className="text-text-muted">Desculpe pelo transtorno. Ocorreu um erro inesperado na aplicação.</p>
            <Button onClick={() => window.location.reload()} className="w-full">
              Recarregar Página
            </Button>
          </Card>
        </div>
      );
    }

    return this.props.children;
  }
}

const SanitizedHTML = memo(({ html, className }: { html: string; className?: string }) => {
  const clean = useMemo(() => DOMPurify.sanitize(html, {
    ALLOWED_TAGS: ['p', 'b', 'i', 'em', 'strong', 'ul', 'ol', 'li', 'br'],
  }), [html]);
  return <div className={className} dangerouslySetInnerHTML={{ __html: clean }} />;
});

const ScrollToTop = () => {
  const { pathname } = useLocation();
  useEffect(() => {
    try {
      window.scrollTo(0, 0);
      document.documentElement.scrollTo(0, 0);
    } catch (e) {
      window.scrollTo(0, 0);
    }
  }, [pathname]);
  return null;
};

const Button = React.forwardRef<HTMLButtonElement, React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'ghost' }>(
  ({ className, variant = 'primary', ...props }, ref) => {
    const variants = {
      primary: 'bg-primary text-white hover:opacity-90 shadow-md',
      secondary: 'bg-white text-secondary border-2 border-secondary hover:bg-secondary/5',
      ghost: 'bg-transparent text-gray-600 hover:bg-gray-100',
    };
    return (
      <button
        ref={ref}
        className={cn('px-4 py-2 rounded-full font-bold transition-all active:scale-95 disabled:opacity-50', variants[variant], className)}
        {...props}
      />
    );
  }
);

const Card = ({ children, className, ...props }: { children: React.ReactNode; className?: string; [key: string]: any }) => (
  <div className={cn('bg-card rounded-[20px] shadow-card border border-border-theme p-6', className)} {...props}>
    {children}
  </div>
);

const ConfirmationModal = ({ 
  isOpen, 
  onClose, 
  onConfirm, 
  title, 
  message 
}: { 
  isOpen: boolean; 
  onClose: () => void; 
  onConfirm: () => void; 
  title: string; 
  message: string; 
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
      <motion.div
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        className="w-full max-w-sm bg-card border-2 border-border-theme rounded-3xl p-8 shadow-2xl space-y-6"
      >
        <div className="text-center space-y-2">
          <div className="w-16 h-16 bg-accent/10 text-accent rounded-full flex items-center justify-center mx-auto mb-4">
            <Trash2 className="w-8 h-8" />
          </div>
          <h3 className="text-xl font-bold text-text">{title}</h3>
          <p className="text-text-muted text-sm leading-relaxed">{message}</p>
        </div>
        <div className="flex gap-3">
          <Button variant="ghost" onClick={onClose} className="flex-1 py-3 text-text-muted border border-slate-800">
            Cancelar
          </Button>
          <Button onClick={() => { onConfirm(); onClose(); }} className="flex-1 py-3 bg-accent">
            Excluir
          </Button>
        </div>
      </motion.div>
    </div>
  );
};

const ShareButtons = ({ title, url }: { title: string; url: string }) => {
  const shareData = {
    whatsapp: `https://wa.me/?text=${encodeURIComponent(title + ' ' + url)}`,
    facebook: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`,
    twitter: `https://twitter.com/intent/tweet?text=${encodeURIComponent(title)}&url=${encodeURIComponent(url)}`,
    linkedin: `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}`,
  };

  const copyToClipboard = () => {
    navigator.clipboard.writeText(url);
    // Could add a toast here if available
  };

  return (
    <div className="flex items-center gap-2 pt-2" onClick={(e) => e.stopPropagation()}>
      <a href={shareData.whatsapp} target="_blank" rel="noopener noreferrer" className="p-2 bg-green-500/10 text-green-500 rounded-full hover:bg-green-500 hover:text-white transition-all">
        <Share2 className="w-4 h-4" />
      </a>
      <a href={shareData.facebook} target="_blank" rel="noopener noreferrer" className="p-2 bg-blue-600/10 text-blue-600 rounded-full hover:bg-blue-600 hover:text-white transition-all">
        <Facebook className="w-4 h-4" />
      </a>
      <a href={shareData.twitter} target="_blank" rel="noopener noreferrer" className="p-2 bg-sky-500/10 text-sky-500 rounded-full hover:bg-sky-500 hover:text-white transition-all">
        <Twitter className="w-4 h-4" />
      </a>
      <a href={shareData.linkedin} target="_blank" rel="noopener noreferrer" className="p-2 bg-blue-700/10 text-blue-700 rounded-full hover:bg-blue-700 hover:text-white transition-all">
        <Linkedin className="w-4 h-4" />
      </a>
      <button onClick={copyToClipboard} className="p-2 bg-slate-800 text-text-muted rounded-full hover:bg-slate-700 hover:text-text transition-all">
        <LinkIcon className="w-4 h-4" />
      </button>
    </div>
  );
};

const FadeIn = memo(({ children, delay = 0, direction = 'up' }: { children: React.ReactNode, delay?: number, direction?: 'up' | 'down' | 'left' | 'right' | 'none' }) => {
  const directions = {
    up: { y: 20 },
    down: { y: -20 },
    left: { x: 20 },
    right: { x: -20 },
    none: { x: 0, y: 0 }
  };

  return (
    <motion.div
      initial={{ opacity: 0, ...directions[direction] }}
      whileInView={{ opacity: 1, x: 0, y: 0 }}
      viewport={{ once: true, margin: "-50px" }}
      transition={{ duration: 0.6, delay, ease: [0.21, 0.47, 0.32, 0.98] }}
    >
      {children}
    </motion.div>
  );
});

// --- Pages ---

const ShareEntryModal = ({ entry, onClose }: { entry: Entry; onClose: () => void }) => {
  const [bgStyle, setBgStyle] = useState('linear-gradient(135deg, #FF9F1C 0%, #FF4D6D 100%)');
  const [fontFamily, setFontFamily] = useState('font-serif');
  const [fontSize, setFontSize] = useState('text-2xl');
  const [fontColor, setFontColor] = useState('#FFFFFF');
  const [textAlign, setTextAlign] = useState<'left' | 'center' | 'right'>('center');
  const [isExporting, setIsExporting] = useState(false);
  const previewRef = React.useRef<HTMLDivElement>(null);

  const BGS = [
    { name: 'Nascer do Sol', style: 'linear-gradient(135deg, #FF9F1C 0%, #FF4D6D 100%)' },
    { name: 'Oceano', style: 'linear-gradient(135deg, #2EC4B6 0%, #0B1120 100%)' },
    { name: 'Noite Estelar', style: 'linear-gradient(135deg, #0B1120 0%, #1E293B 100%)' },
    { name: 'Suave', style: 'linear-gradient(135deg, #F1F5F9 0%, #94A3B8 100%)' },
    { name: 'Lavanda', style: 'linear-gradient(135deg, #a78bfa 0%, #7c3aed 100%)' },
    { name: 'Esmeralda', style: 'linear-gradient(135deg, #10b981 0%, #059669 100%)' },
    { name: 'Escuro Puro', style: '#0B1120' },
  ];

  const FONTS = [
    { name: 'Serifada', value: 'font-serif' },
    { name: 'Moderna', value: 'font-sans' },
    { name: 'Técnica', value: 'font-tech' },
    { name: 'Manuscrita', value: 'font-handwriting' },
    { name: 'Mono', value: 'font-mono' },
  ];

  const SIZES = [
    { name: 'P', value: 'text-lg' },
    { name: 'M', value: 'text-2xl' },
    { name: 'G', value: 'text-4xl' },
    { name: 'XG', value: 'text-5xl' },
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
    <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        className="w-full max-w-5xl bg-slate-900 border border-slate-700 rounded-[32px] overflow-hidden flex flex-col md:flex-row h-[90vh] md:h-auto max-h-[90vh]"
      >
        {/* Preview Area */}
        <div className="flex-1 bg-slate-950 p-6 md:p-12 flex items-center justify-center overflow-auto border-b md:border-b-0 md:border-r border-slate-800">
          <div 
            ref={previewRef}
            style={{ 
              background: bgStyle,
              color: fontColor,
              width: '500px',
              height: '500px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'center',
              alignItems: textAlign === 'center' ? 'center' : textAlign === 'left' ? 'flex-start' : 'flex-end',
              padding: '60px',
              textAlign: textAlign,
              boxSizing: 'border-box',
              position: 'relative',
              borderRadius: '0' // Important for html-to-image consistency
            }}
            className={cn("shadow-2xl overflow-hidden", fontFamily, fontSize)}
          >
            <div className="opacity-60 mb-8">
              <Sparkles className="w-10 h-10" />
            </div>
            <SanitizedHTML 
              className="leading-tight break-words w-full"
              html={entry.content}
            />
            <div className="absolute bottom-10 flex flex-col items-center opacity-60">
              <div className="text-sm font-bold tracking-[0.2em] uppercase mb-1">Diário da Gratidão</div>
              <div className="text-[10px] uppercase font-bold tracking-widest">
                {format(new Date(entry.timestamp), "dd 'de' MMMM 'de' yyyy", { locale: ptBR })}
              </div>
            </div>
          </div>
        </div>

        {/* Controls Area */}
        <div className="w-full md:w-[380px] p-8 space-y-8 overflow-y-auto bg-slate-900">
          <div className="flex items-center justify-between">
            <h3 className="text-xl font-black">Personalizar</h3>
            <button onClick={onClose} className="p-2 hover:bg-slate-800 rounded-full transition-colors">
              <X className="w-6 h-6" />
            </button>
          </div>

          <div className="space-y-6">
            {/* Backgrounds */}
            <div className="space-y-3">
              <label className="text-[10px] font-bold text-text-muted uppercase tracking-[0.2em] flex items-center gap-2">
                <Palette className="w-3 h-3" /> Fundo
              </label>
              <div className="grid grid-cols-4 gap-2">
                {BGS.map((bg) => (
                  <button
                    key={bg.name}
                    onClick={() => setBgStyle(bg.style)}
                    className={cn(
                      "w-full aspect-square rounded-xl border-2 transition-all",
                      bgStyle === bg.style ? "border-primary scale-110" : "border-transparent opacity-60 hover:opacity-100"
                    )}
                    style={{ background: bg.style }}
                    title={bg.name}
                  />
                ))}
              </div>
            </div>

            {/* Fonts */}
            <div className="space-y-3">
              <label className="text-[10px] font-bold text-text-muted uppercase tracking-[0.2em] flex items-center gap-2">
                <TypeIcon className="w-3 h-3" /> Fonte
              </label>
              <div className="flex flex-wrap gap-2">
                {FONTS.map((font) => (
                  <button
                    key={font.value}
                    onClick={() => setFontFamily(font.value)}
                    className={cn(
                      "px-3 py-1.5 rounded-lg border text-xs font-bold transition-all",
                      fontFamily === font.value ? "bg-primary border-primary text-white" : "border-slate-700 text-text-muted hover:border-slate-500"
                    )}
                  >
                    {font.name}
                  </button>
                ))}
              </div>
            </div>

            {/* Sizes & Color */}
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-3">
                <label className="text-[10px] font-bold text-text-muted uppercase tracking-[0.2em]">Tamanho</label>
                <div className="flex gap-1">
                  {SIZES.map((size) => (
                    <button
                      key={size.value}
                      onClick={() => setFontSize(size.value)}
                      className={cn(
                        "flex-1 py-1.5 rounded-lg border text-[10px] font-bold transition-all",
                        fontSize === size.value ? "bg-slate-700 border-slate-600 text-white" : "border-slate-800 text-text-muted"
                      )}
                    >
                      {size.name}
                    </button>
                  ))}
                </div>
              </div>
              <div className="space-y-3">
                <label className="text-[10px] font-bold text-text-muted uppercase tracking-[0.2em]">Cor Texto</label>
                <div className="flex gap-2">
                  {['#FFFFFF', '#0B1120', '#FF9F1C', '#2EC4B6'].map((color) => (
                    <button
                      key={color}
                      onClick={() => setFontColor(color)}
                      className={cn(
                        "w-6 h-6 rounded-full border-2 transition-all",
                        fontColor === color ? "border-white scale-110 shadow-lg" : "border-transparent opacity-60"
                      )}
                      style={{ backgroundColor: color }}
                    />
                  ))}
                </div>
              </div>
            </div>

            {/* Alignment */}
            <div className="space-y-3">
              <label className="text-[10px] font-bold text-text-muted uppercase tracking-[0.2em]">Alinhamento</label>
              <div className="flex gap-2 text-text-muted">
                <button onClick={() => setTextAlign('left')} className={cn("p-2 rounded-lg border transition-all", textAlign === 'left' ? "bg-slate-700 border-slate-600 text-white" : "border-slate-800")}>
                  <AlignLeft className="w-5 h-5" />
                </button>
                <button onClick={() => setTextAlign('center')} className={cn("p-2 rounded-lg border transition-all", textAlign === 'center' ? "bg-slate-700 border-slate-600 text-white" : "border-slate-800")}>
                  <AlignCenter className="w-5 h-5" />
                </button>
                <button onClick={() => setTextAlign('right')} className={cn("p-2 rounded-lg border transition-all", textAlign === 'right' ? "bg-slate-700 border-slate-600 text-white" : "border-slate-800")}>
                  <AlignRight className="w-5 h-5" />
                </button>
              </div>
            </div>
          </div>

          <div className="pt-4">
            <Button 
              onClick={downloadImage} 
              disabled={isExporting}
              className="w-full py-4 bg-primary flex items-center justify-center gap-2 text-lg shadow-xl"
            >
              <Download className={cn("w-5 h-5", isExporting && "animate-bounce")} />
              {isExporting ? 'Processando...' : 'Baixar Imagem'}
            </Button>
            <p className="text-center text-[10px] text-text-muted mt-4 uppercase font-bold tracking-widest">
              Pronto para partilhar nas redes sociais
            </p>
          </div>
        </div>
      </motion.div>
    </div>
  );
};

const _HistoryPage = ({ user }: { user: UserProfile }) => {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [loading, setLoading] = useState(true);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [shareEntry, setShareEntry] = useState<Entry | null>(null);

  useEffect(() => {
    const q = query(collection(db, `users/${user.uid}/entries`), orderBy('timestamp', 'desc'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const docs = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Entry));
      setEntries(docs);
      setLoading(false);
    });
    return () => unsubscribe();
  }, [user.uid]);

  const handleDelete = async (id: string) => {
    try {
      await deleteDoc(doc(db, `users/${user.uid}/entries`, id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `users/${user.uid}/entries/${id}`);
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 py-12 space-y-8">
      {shareEntry && <ShareEntryModal entry={shareEntry} onClose={() => setShareEntry(null)} />}
      <ConfirmationModal
        isOpen={!!deleteId}
        onClose={() => setDeleteId(null)}
        onConfirm={() => deleteId && handleDelete(deleteId)}
        title="Excluir Entrada?"
        message="Esta ação não pode ser desfeita. Você tem certeza que deseja remover esta memória?"
      />
      <FadeIn direction="none">
        <div className="flex items-center justify-between">
          <h1 className="text-3xl font-extrabold text-text flex items-center gap-3">
            <History className="w-8 h-8 text-secondary" /> Meu Histórico
          </h1>
          <div className="text-sm font-bold text-text-muted uppercase tracking-widest bg-slate-800 px-4 py-2 rounded-full">
            {entries.length} Entradas
          </div>
        </div>
      </FadeIn>

      {loading ? (
        <div className="text-center py-20 text-text-muted">Carregando suas memórias...</div>
      ) : entries.length === 0 ? (
        <FadeIn>
          <Card className="text-center py-20 space-y-4">
            <div className="w-20 h-20 bg-slate-800 rounded-full flex items-center justify-center mx-auto text-text-muted">
              <Book className="w-10 h-10" />
            </div>
            <h2 className="text-xl font-bold">Seu diário está vazio</h2>
            <p className="text-text-muted">Comece a escrever hoje para ver seu histórico crescer!</p>
            <Link to="/app">
              <Button>Escrever Agora</Button>
            </Link>
          </Card>
        </FadeIn>
      ) : (
        <div className="grid gap-6">
          {entries.map((entry, idx) => (
            <FadeIn key={entry.id} delay={idx * 0.05}>
              <Card className="border-l-8 border-l-secondary hover:shadow-lg transition-all group">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="space-y-2 flex-1">
                    <div className="flex items-center gap-2 text-xs text-secondary font-bold uppercase tracking-widest">
                      <Calendar className="w-3 h-3" />
                      {format(new Date(entry.timestamp), "dd 'de' MMMM 'de' yyyy", { locale: ptBR })}
                    </div>
                    <div className="text-text text-xl leading-relaxed prose dark:prose-invert max-w-none">
                      <SanitizedHTML html={entry.content} />
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button 
                      variant="ghost" 
                      className="text-text-muted hover:text-secondary p-2"
                      onClick={() => setShareEntry(entry)}
                      title="Partilhar como imagem"
                    >
                      <Share2 className="w-5 h-5" />
                    </Button>
                    <Button 
                      variant="ghost" 
                      className="text-text-muted hover:text-accent p-2"
                      onClick={() => setDeleteId(entry.id)}
                      title="Excluir"
                    >
                      <Trash2 className="w-5 h-5" />
                    </Button>
                  </div>
                </div>
              </Card>
            </FadeIn>
          ))}
        </div>
      )}
    </div>
  );
};

const _ExercisesPage = ({ user }: { user: UserProfile | null }) => {
  const { showToast } = useToast();
  const [missions, setMissions] = useState<Mission[]>([]);
  const [practicalExercises, setPracticalExercises] = useState<PracticalExercise[]>([]);
  const [completedMissions, setCompletedMissions] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [completingId, setCompletingId] = useState<string | null>(null);

  useEffect(() => {
    const qM = query(collection(db, 'missions'), orderBy('points', 'desc'));
    const unsubscribeM = onSnapshot(qM, (snapshot) => {
      const docs = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Mission));
      setMissions(docs.filter(m => m.active));
    });

    const qE = query(collection(db, 'practical_exercises'), orderBy('timestamp', 'desc'));
    const unsubscribeE = onSnapshot(qE, (snapshot) => {
      const docs = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as PracticalExercise));
      setPracticalExercises(docs.filter(e => e.active));
      setLoading(false);
    });

    let unsubscribeC = () => {};
    if (user) {
      const qC = collection(db, 'users', user.uid, 'completions');
      unsubscribeC = onSnapshot(qC, (snapshot) => {
        setCompletedMissions(snapshot.docs.map(doc => doc.id));
      });
    }

    return () => {
      unsubscribeM();
      unsubscribeE();
      unsubscribeC();
    };
  }, [user]);

  const handleCompleteMission = async (mission: Mission) => {
    if (!user) return;
    if (completedMissions.includes(mission.id)) {
      showToast('Você já concluiu esta missão!', 'warning');
      return;
    }

    setCompletingId(mission.id);
    try {
      // 1. Record completion first
      await setDoc(doc(db, 'users', user.uid, 'completions', mission.id), {
        missionId: mission.id,
        type: 'mission',
        timestamp: Date.now()
      });

      // 2. Update points
      const newPoints = (user.points || 0) + mission.points;
      await setDoc(doc(db, 'users', user.uid), { ...user, points: newPoints }, { merge: true });
      
      showToast(`Parabéns! Você ganhou ${mission.points} pontos!`, 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}/completions/${mission.id}`);
    } finally {
      setCompletingId(null);
    }
  };

  const handleCompleteExercise = async (exercise: PracticalExercise) => {
    if (!user) return;
    if (completedMissions.includes(exercise.id)) {
      showToast('Você já concluiu este exercício!', 'warning');
      return;
    }

    setCompletingId(exercise.id);
    try {
      // 1. Record completion
      await setDoc(doc(db, 'users', user.uid, 'completions', exercise.id), {
        missionId: exercise.id,
        type: 'exercise',
        timestamp: Date.now()
      });

      // 2. Update points (Exercises give 15 points by default)
      const pointsAwarded = 15;
      const newPoints = (user.points || 0) + pointsAwarded;
      await setDoc(doc(db, 'users', user.uid), { ...user, points: newPoints }, { merge: true });
      
      showToast(`Excelente! Você concluiu o exercício e ganhou ${pointsAwarded} pontos!`, 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}/completions/${exercise.id}`);
    } finally {
      setCompletingId(null);
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 py-12 space-y-12">
      <FadeIn direction="none">
        <div className="text-center space-y-4">
          <h1 className="text-4xl font-extrabold text-text">Exercícios e Missões</h1>
          <p className="text-text-muted max-w-xl mx-auto">Práticas guiadas e desafios diários para elevar sua vibração.</p>
        </div>
      </FadeIn>

      {/* Missões Section */}
      <section className="space-y-6">
        <FadeIn direction="left">
          <div className="flex items-center gap-3">
            <Sparkles className="w-6 h-6 text-primary" />
            <h2 className="text-2xl font-bold">Missões Diárias</h2>
          </div>
        </FadeIn>
        
        {loading ? (
          <div className="text-center py-10 text-text-muted">Buscando missões...</div>
        ) : missions.length === 0 ? (
          <FadeIn>
            <Card className="p-8 text-center text-text-muted border-dashed border-2">
              Nenhuma missão ativa no momento. Volte em breve!
            </Card>
          </FadeIn>
        ) : (
          <div className="grid gap-4">
            {missions.map((mission, idx) => {
              const isCompleted = completedMissions.includes(mission.id);
              return (
                <FadeIn key={mission.id} delay={idx * 0.1}>
                  <Card className={cn(
                    "p-6 border-l-4 transition-all",
                    isCompleted ? "border-l-green-500 bg-green-500/5 opacity-80" : "border-l-primary hover:bg-primary/5"
                  )}>
                    <div className="flex justify-between items-start gap-4">
                      <div className="space-y-2">
                        <div className="flex items-center gap-2">
                          <h3 className="text-xl font-bold">{mission.title}</h3>
                          {isCompleted && <CheckCircle2 className="w-5 h-5 text-green-500" />}
                        </div>
                        <p className="text-sm text-text-muted leading-relaxed">{mission.description}</p>
                        <div className="flex items-center gap-4 pt-2">
                          <span className={cn(
                            "text-[10px] font-bold uppercase tracking-widest px-3 py-1 rounded-full",
                            isCompleted ? "bg-green-500/10 text-green-500" : "bg-primary/10 text-primary"
                          )}>
                            +{mission.points} Pontos
                          </span>
                          <span className="text-[10px] font-bold uppercase tracking-widest bg-slate-800 text-text-muted px-3 py-1 rounded-full">
                            {mission.category}
                          </span>
                        </div>
                      </div>
                      <Button 
                        onClick={() => handleCompleteMission(mission)}
                        disabled={!user || completingId === mission.id || isCompleted}
                        variant="ghost" 
                        className={cn(
                          "font-bold text-xs uppercase tracking-widest border",
                          isCompleted 
                            ? "border-green-500/20 text-green-500 cursor-default" 
                            : "border-primary/20 text-primary"
                        )}
                      >
                        {completingId === mission.id ? '...' : isCompleted ? 'Concluído' : 'Concluir'}
                      </Button>
                    </div>
                  </Card>
                </FadeIn>
              );
            })}
          </div>
        )}
      </section>

      <div className="border-t border-slate-800 pt-12">
        <FadeIn direction="left">
          <div className="flex items-center gap-3 mb-8">
            <Book className="w-6 h-6 text-secondary" />
            <h2 className="text-2xl font-bold">Exercícios Práticos</h2>
          </div>
        </FadeIn>
        <div className="grid md:grid-cols-2 gap-6">
        {practicalExercises.length > 0 ? (
          practicalExercises.map((ex, idx) => {
            const isCompleted = completedMissions.includes(ex.id);
            return (
              <FadeIn key={ex.id} delay={idx * 0.1}>
                <Card className={cn(
                  "space-y-4 transition-all group",
                  isCompleted ? "border-green-500/30 bg-green-500/5 opacity-80" : "hover:border-secondary cursor-pointer"
                )}>
                  <div className="flex justify-between items-start">
                    <div className={cn(
                      "w-12 h-12 rounded-xl flex items-center justify-center transition-colors",
                      isCompleted ? "bg-green-500/20 text-green-500" : "bg-secondary/10 text-secondary group-hover:bg-secondary group-hover:text-white"
                    )}>
                      {isCompleted ? <CheckCircle2 className="w-6 h-6" /> : <Sparkles className="w-6 h-6" />}
                    </div>
                    <div className="flex gap-2">
                      <span className="text-[10px] font-bold uppercase tracking-widest bg-slate-800 px-2 py-1 rounded-md text-text-muted">{ex.time}</span>
                      <span className={cn(
                        "text-[10px] font-bold uppercase tracking-widest px-2 py-1 rounded-md",
                        isCompleted ? "bg-green-500/10 text-green-500" : "bg-primary/10 text-primary"
                      )}>{ex.difficulty}</span>
                    </div>
                  </div>
                  <h3 className="text-xl font-bold flex items-center gap-2">
                    {ex.title}
                    {isCompleted && <CheckCircle2 className="w-4 h-4 text-green-500" />}
                  </h3>
                  <p className="text-text-muted text-sm leading-relaxed">{ex.description}</p>
                  
                  <div className="flex flex-col gap-2">
                    {!isCompleted && (
                      <Link to={`/app?prompt=${encodeURIComponent(ex.description)}`} className="block">
                        <Button variant="secondary" className="w-full text-sm">Começar Exercício</Button>
                      </Link>
                    )}
                    <Button 
                      onClick={() => handleCompleteExercise(ex)}
                      disabled={!user || completingId === ex.id || isCompleted}
                      variant={isCompleted ? "ghost" : "primary"}
                      className={cn(
                        "w-full text-xs font-bold uppercase tracking-widest",
                        isCompleted ? "text-green-500 border-green-500/20" : "bg-slate-800 border-slate-700 hover:border-green-500 hover:text-green-500"
                      )}
                    >
                      {completingId === ex.id ? '...' : isCompleted ? 'Exercício Concluído' : 'Marcar como Concluído (+15 pts)'}
                    </Button>
                  </div>
                </Card>
              </FadeIn>
            );
          })
        ) : (
          <div className="col-span-2 text-center py-10 text-text-muted italic">Nenhum exercício prático disponível no momento.</div>
        )}
      </div>
    </div>
  </div>
);
};

const CommentSection = ({ postId, user }: { postId: string; user: UserProfile | null }) => {
  const [comments, setComments] = useState<PostComment[]>([]);
  const [newComment, setNewComment] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const q = query(
      collection(db, 'posts', postId, 'comments'),
      orderBy('timestamp', 'desc')
    );
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const docs = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as PostComment));
      setComments(docs);
    });
    return () => unsubscribe();
  }, [postId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !newComment.trim() || loading) return;

    setLoading(true);
    try {
      await addDoc(collection(db, 'posts', postId, 'comments'), {
        userId: user.uid,
        userName: user.displayName,
        content: newComment.trim(),
        timestamp: Date.now()
      });
      setNewComment('');
    } catch (err) {
      console.error('Erro ao postar comentário:', err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mt-12 space-y-8">
      <div className="flex items-center gap-3">
        <h3 className="text-2xl font-bold">Comentários</h3>
        <span className="bg-slate-800 px-3 py-1 rounded-full text-sm font-bold text-text-muted">
          {comments.length}
        </span>
      </div>

      {user ? (
        <form onSubmit={handleSubmit} className="space-y-4">
          <textarea
            value={newComment}
            onChange={(e) => setNewComment(e.target.value)}
            placeholder="O que você achou deste artigo?"
            className="w-full bg-slate-800 border-2 border-slate-700 rounded-2xl px-6 py-4 focus:border-secondary outline-none transition-all h-24 text-text resize-none"
          />
          <div className="flex justify-end">
            <Button 
              type="submit" 
              disabled={loading || !newComment.trim()}
              className="px-8"
            >
              {loading ? 'Postando...' : 'Comentar'}
            </Button>
          </div>
        </form>
      ) : (
        <div className="bg-slate-800/50 p-6 rounded-2xl text-center border-2 border-dashed border-slate-700">
          <p className="text-text-muted mb-4">Você precisa estar logado para comentar.</p>
          <Link to="/app">
            <Button variant="secondary">Entrar agora</Button>
          </Link>
        </div>
      )}

      <div className="space-y-6">
        {comments.length === 0 ? (
          <p className="text-text-muted italic text-center py-8">Seja o primeiro a comentar!</p>
        ) : (
          comments.map((comment) => (
            <div key={comment.id} className="bg-slate-800/30 p-6 rounded-2xl border border-slate-800 space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-bold text-secondary">{comment.userName}</span>
                <span className="text-[10px] font-bold text-text-muted uppercase tracking-widest">
                  {format(new Date(comment.timestamp), "dd/MM/yyyy HH:mm")}
                </span>
              </div>
              <p className="text-text-muted leading-relaxed whitespace-pre-wrap">{comment.content}</p>
            </div>
          ))
        )}
      </div>
    </div>
  );
};

const PostModal = ({ post, onClose, user }: { post: Post; onClose: () => void; user: UserProfile | null }) => {
  const sanitizedContent = useMemo(() => DOMPurify.sanitize(post.content), [post.content]);
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-2 md:p-4 bg-black/80 backdrop-blur-md">
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        className="w-full max-w-4xl h-full md:max-h-[90vh] bg-card border-2 border-border-theme md:rounded-[40px] shadow-2xl overflow-hidden flex flex-col"
      >
        <div className="relative h-64 md:h-96 shrink-0">
          <img 
            src={post.imageUrl || `https://picsum.photos/seed/${post.id}/1200/800`} 
            alt={post.title} 
            className="w-full h-full object-cover"
            referrerPolicy="no-referrer"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-900 via-slate-900/20 to-transparent" />
          
          {/* Enhanced Mobile Close Button */}
          <button 
            onClick={onClose}
            className="absolute top-4 right-4 md:top-6 md:right-6 p-3 md:p-2 bg-slate-900/90 backdrop-blur-xl rounded-full text-white hover:bg-white hover:text-slate-900 transition-all shadow-xl z-[110] active:scale-90"
            aria-label="Fecar artigo"
          >
            <X className="w-8 h-8 md:w-6 md:h-6" />
          </button>

          <div className="absolute bottom-8 left-8 right-8 space-y-4">
            <div className="bg-secondary px-4 py-1 rounded-full text-xs font-black uppercase tracking-widest inline-block text-white">
              {post.category}
            </div>
            <h2 className="text-3xl md:text-5xl font-extrabold text-white leading-tight">{post.title}</h2>
            <div className="flex items-center gap-4 text-white/70 text-sm font-bold">
              <span>{post.date}</span>
              <span>•</span>
              <div className="flex items-center gap-2">
                <ShareButtons title={post.title} url={window.location.href} />
              </div>
            </div>
          </div>
        </div>
        <div className="p-6 md:p-12 overflow-y-auto">
          <div className="prose dark:prose-invert prose-slate max-w-none">
            <div className="text-text-muted text-lg leading-relaxed space-y-6">
              <ReactMarkdown>{sanitizedContent}</ReactMarkdown>
            </div>
          </div>
          
          <div className="border-t border-slate-800 mt-12 mb-12">
            <CommentSection postId={post.id} user={user} />
          </div>

          {/* Bottom Close Button for Mobile Accessibility */}
          <div className="mt-8 mb-4 md:hidden">
            <Button onClick={onClose} className="w-full py-4 text-lg">
              Concluído
            </Button>
          </div>
        </div>
      </motion.div>
    </div>
  );
};

const STATIC_POSTS: Post[] = [
  {
    id: 'static-1',
    title: 'A Ciência da Gratidão: Como seu cérebro muda com a prática',
    excerpt: 'Descubra como a neurociência explica os benefícios psicológicos e físicos de praticar a gratidão diariamente.',
    category: 'Ciência',
    date: '30 de Abril, 2026',
    timestamp: Date.now(),
    content: `
A gratidão não é apenas um sentimento passageiro; é um estado de espírito que, quando praticado regularmente, pode alterar fisicamente a estrutura do seu cérebro. Estudos realizados por neurocientistas em universidades como a UCLA e a UC Berkeley demonstraram que a prática da gratidão ativa o córtex pré-frontal medial e a amígdala.

**O Ciclo da Dopamina**
Quando expressamos gratidão, nosso cérebro libera dopamina e serotonina, os dois neurotransmissores cruciais responsáveis por nossas emoções. Eles nos fazem sentir bem. Ao praticar a gratidão todos os dias, podemos ajudar esses caminhos neurais a se fortalecerem e, eventualmente, criar um estado de espírito positivo e grato dentro de nós.

**Benefícios a Longo Prazo**
- **Redução do Estresse:** A gratidão reduz a produção de cortisol, o hormônio do estresse.
- **Melhora do Sono:** Praticar gratidão antes de dormir acalma o sistema nervoso.
- **Relacionamentos Melhores:** Ser grato pelas pessoas ao nosso redor fortalece os vínculos sociais.

No Diário da Gratidão, facilitamos esse processo fornecendo uma plataforma simples e envolvente para você registrar esses momentos.`
  },
  {
    id: 'static-2',
    title: '5 Exercícios práticos de gratidão para começar hoje',
    excerpt: 'Dicas simples e eficazes para incorporar a gratidão na sua rotina diária sem gastar muito tempo.',
    category: 'Guia',
    date: '29 de Abril, 2026',
    timestamp: Date.now() - 86400000,
    content: `
Começar um hábito pode ser desafiador. Aqui estão cinco exercícios que você pode começar a fazer agora mesmo, usando nosso aplicativo:

1. **O Diário das Três Bênçãos:** Todas as noites, escreva três coisas que correram bem hoje e por que elas aconteceram.
2. **A Visita de Gratidão:** Pense em alguém que foi gentil com você, mas a quem você nunca agradeceu devidamente. Escreva uma mensagem para essa pessoa.
3. **Potes de Gratidão:** Use nossa Central de Gamificação para ganhar medalhas virtuais ao completar semanas de registros.
4. **Respire com Gratidão:** Durante o dia, pare por um minuto, respire fundo e pense em uma coisa pela qual você é grato naquele momento.
5. **Afirmações Positivas:** Transforme seus pensamentos negativos em positivos através da escrita consciente.

Lembre-se: a consistência é a chave. Não precisa ser um evento grandioso; o café da manhã saboroso ou o sorriso de um estranho já são motivos suficientes.`
  }
];

const _ArticlesPage = ({ user }: { user: UserProfile | null }) => {
  const [posts, setPosts] = useState<Post[]>([]);
  const [dbPosts, setDbPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [selectedPost, setSelectedPost] = useState<Post | null>(null);
  const [filter, setFilter] = useState('Tudo');
  const [lastDoc, setLastDoc] = useState<any>(null);
  const [hasMore, setHasMore] = useState(true);

  const PAGE_SIZE = 6;

  const fetchPosts = async (isInitial = false) => {
    if (isInitial) setLoading(true);
    else setLoadingMore(true);

    try {
      const constraints: any[] = [
        orderBy('timestamp', 'desc'),
        limit(PAGE_SIZE)
      ];

      if (filter !== 'Tudo') {
        constraints.unshift(where('category', '==', filter));
      }

      if (!isInitial && lastDoc) {
        constraints.push(startAfter(lastDoc));
      }

      const q = query(collection(db, 'posts'), ...constraints);
      const snapshot = await getDocs(q);
      
      const newPosts = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Post));
      
      let allPosts = isInitial ? [...STATIC_POSTS, ...newPosts] : newPosts;
      
      // Filtro local simples para posts estáticos
      if (filter !== 'Tudo') {
        allPosts = allPosts.filter(p => p.category === filter || p.category === 'Tudo');
      }

      if (isInitial) {
        setPosts(allPosts);
      } else {
        setPosts(prev => [...prev, ...allPosts]);
      }

      const lastVisible = snapshot.docs[snapshot.docs.length - 1];
      setLastDoc(lastVisible);
      setHasMore(snapshot.docs.length === PAGE_SIZE);
    } catch (err) {
      console.error("Erro ao buscar posts:", err);
    } finally {
      if (isInitial) setLoading(false);
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    fetchPosts(true);
  }, [filter]);

  const categories = useMemo(() => {
    // Para simplificar, usamos as categorias fixas definidas no admin + as encontradas nos posts atuais
    const fixedCategories = ["Ciência", "Guia", "Inspiração", "Carreira"];
    const catsFromPosts = Array.from(new Set(posts.map(p => p.category)));
    const allUnique = Array.from(new Set(['Tudo', ...fixedCategories, ...catsFromPosts])).sort();
    return allUnique;
  }, [posts]);

  return (
    <div className="max-w-6xl mx-auto px-4 py-12 space-y-12">
      {selectedPost && <PostModal post={selectedPost} user={user} onClose={() => setSelectedPost(null)} />}
      
      <FadeIn direction="none">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div className="space-y-4">
            <h1 className="text-4xl font-extrabold text-text">Blog & Artigos</h1>
            <p className="text-text-muted">Aprenda mais sobre a ciência e a prática da gratidão.</p>
          </div>
          <div className="flex gap-2 overflow-x-auto pb-2 md:pb-0 scrollbar-hide">
            {categories.map((cat) => (
              <button 
                key={cat} 
                onClick={() => setFilter(cat)}
                className={cn(
                  "px-4 py-2 rounded-full border border-slate-800 text-sm font-bold transition-all whitespace-nowrap",
                  filter === cat ? "bg-secondary border-secondary text-white" : "hover:border-secondary hover:text-secondary"
                )}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>
      </FadeIn>

      {loading ? (
        <div className="text-center py-20 text-text-muted">Carregando artigos...</div>
      ) : posts.length === 0 ? (
        <div className="text-center py-20 text-text-muted">Nenhum artigo encontrado nesta categoria.</div>
      ) : (
        <div className="space-y-12">
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-8">
            {posts.map((post, idx) => (
              <FadeIn key={post.id} delay={idx * 0.1}>
                <div className="group flex flex-col h-full relative cursor-pointer" onClick={() => setSelectedPost(post)}>
                  <Card className="p-0 overflow-hidden flex-1 flex flex-col border-b-4 border-b-secondary hover:shadow-xl transition-all relative">
                    <div className="h-48 bg-slate-800 relative overflow-hidden pointer-events-none">
                      <img 
                        src={post.imageUrl || `https://picsum.photos/seed/${post.id}/600/400`} 
                        alt={post.title} 
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                        referrerPolicy="no-referrer"
                      />
                      <div className="absolute top-4 left-4 bg-slate-900/90 backdrop-blur px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest text-secondary">
                        {post.category}
                      </div>
                    </div>
                    
                    <div className="p-6 space-y-3 flex-1 flex flex-col relative z-10 pointer-events-none">
                      <span className="text-[10px] font-bold text-text-muted uppercase tracking-widest">{post.date}</span>
                      <h3 className="text-xl font-bold group-hover:text-primary transition-colors leading-tight">{post.title}</h3>
                      <p className="text-text-muted text-sm leading-relaxed flex-1 line-clamp-3">{post.excerpt}</p>
                      
                      <div className="pt-4">
                        <div className="flex items-center text-secondary font-bold text-sm gap-1">
                          Ler artigo completo <ChevronRight className="w-4 h-4" />
                        </div>
                      </div>
                    </div>

                    <div className="p-6 pt-0 relative z-20">
                      <div className="border-t border-border-theme pt-4">
                        <p className="text-[10px] font-bold text-text-muted uppercase tracking-widest mb-2">Compartilhar</p>
                        <ShareButtons title={post.title} url={window.location.origin + '/articles'} />
                      </div>
                    </div>
                  </Card>
                </div>
              </FadeIn>
            ))}
          </div>

          {hasMore && (
            <div className="flex justify-center pt-8">
              <Button 
                onClick={() => fetchPosts(false)} 
                disabled={loadingMore}
                variant="secondary"
                className="px-12 py-4 h-auto text-sm font-bold uppercase tracking-widest shadow-xl hover:scale-105 transition-transform"
              >
                {loadingMore ? 'Carregando...' : 'Carregar Mais Artigos'}
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

// --- Notification Handler ---
const NOTIFICATION_MESSAGES = [
  "É hora de registrar sua gratidão hoje! ✨",
  "O que fez seu coração vibrar hoje? 💖",
  "Um pequeno registro de gratidão muda o seu dia. Vamos lá? 📓",
  "O segredo da felicidade é a gratidão. O que você agradece agora? 🙏",
  "Sua mente agradecida é um imã para milagres. Registre um! ✨",
  "Não deixe o dia acabar sem notar algo bom. ☀️",
  "Pelo que você é mais grato nesta jornada? 🚀"
];

const NotificationHandler = ({ user }: { user: UserProfile }) => {
  useEffect(() => {
    if (!user.notificationsEnabled || !user.notificationTime) return;

    const checkNotifications = () => {
      const now = new Date();
      const currentHours = now.getHours().toString().padStart(2, '0');
      const currentMinutes = now.getMinutes().toString().padStart(2, '0');
      const currentTimeString = `${currentHours}:${currentMinutes}`;

      if (currentTimeString === user.notificationTime) {
        const lastNotified = localStorage.getItem('lastNotificationDate');
        const today = new Date().toDateString();
        
        if (lastNotified !== today) {
          const randomIndex = Math.floor(Math.random() * NOTIFICATION_MESSAGES.length);
          showDiaryNotification(NOTIFICATION_MESSAGES[randomIndex]);
          localStorage.setItem('lastNotificationDate', today);
        }
      }
    };

    const interval = setInterval(checkNotifications, 30000);
    return () => clearInterval(interval);
  }, [user.notificationsEnabled, user.notificationTime]);

  return null;
};

const showDiaryNotification = async (message: string) => {
  if (!("Notification" in window)) return;
  if (Notification.permission === "granted") {
    const options = {
      body: message,
      icon: '/favicon.svg',
      badge: '/favicon.svg',
      tag: 'diary-reminder',
      renotify: true
    };

    try {
      if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
        const registration = await navigator.serviceWorker.ready;
        await registration.showNotification('Diário da Gratidão', options);
      } else {
        new Notification('Diário da Gratidão', options);
      }
    } catch (err) {
      console.error('Erro ao mostrar notificação:', err);
      // Fallback for some browsers
      new Notification('Diário da Gratidão', options);
    }
  }
};

const AIAchievementSuggester = ({ user, entriesCount, completionsCount }: { user: UserProfile, entriesCount: number, completionsCount: number }) => {
  const [suggestion, setSuggestion] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const { showToast } = useToast();

  const handleSuggest = async () => {
    setLoading(true);
    try {
      const ai = getAI();
      if (!ai) throw new Error("AI not configured");
      const response = await ai.models.generateContent({
        model: "cloudflare-workers-ai",
        contents: `Analise as estatísticas deste usuário do Diário da Gratidão e sugira uma "Próxima Conquista Personalizada" desafiadora mas alcançável. 
        Dados: ${entriesCount} registros, ${user.streak} dias de sequência, ${user.points} pontos, ${completionsCount} missões.
        Responda em JSON: { "name": "Nome Curto", "desc": "Descrição do desafio", "icon": "Emoji" }`,
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              name: { type: Type.STRING },
              desc: { type: Type.STRING },
              icon: { type: Type.STRING }
            },
            required: ["name", "desc", "icon"]
          }
        }
      });
      setSuggestion(JSON.parse(response.text));
    } catch (err) {
      console.error(err);
      showToast('Erro ao gerar meta.', 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mt-8 pt-8 border-t border-slate-800">
      <div className="flex items-center justify-between mb-4">
        <h4 className="text-sm font-bold text-text-muted uppercase tracking-widest flex items-center gap-2">
           <Zap className="w-4 h-4 text-yellow-500" /> Meta Personalizada (IA)
        </h4>
        <Button onClick={handleSuggest} disabled={loading} variant="ghost" className="text-xs h-8">
           {loading ? 'Pensando...' : suggestion ? 'Outra Sugestão' : 'Gerar Minha Próxima Meta'}
        </Button>
      </div>
      
      {suggestion && (
        <motion.div 
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          className="bg-yellow-500/10 border border-yellow-500/20 p-6 rounded-[32px] flex items-center gap-6"
        >
          <div className="w-16 h-16 bg-yellow-500/10 rounded-2xl flex items-center justify-center text-4xl shadow-inner">
            {suggestion.icon}
          </div>
          <div className="flex-1">
            <h5 className="font-bold text-lg text-yellow-500">{suggestion.name}</h5>
            <p className="text-text-muted text-sm">{suggestion.desc}</p>
          </div>
        </motion.div>
      )}
    </div>
  );
};

const SettingsPage = ({ user, onLogout, installPrompt, onInstall }: { 
  user: UserProfile, 
  onLogout: () => void,
  installPrompt: any,
  onInstall: () => void
}) => {
  const { showToast } = useToast();
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches;
  const [isEditing, setIsEditing] = useState(false);
  const [newName, setNewName] = useState(user.displayName);
  const [loading, setLoading] = useState(false);
  const [notificationsLoading, setNotificationsLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [completionsCount, setCompletionsCount] = useState(0);
  const [entriesCount, setEntriesCount] = useState(0);

  useEffect(() => {
    const fetchStats = async () => {
      try {
        const completionsSnap = await getDocs(collection(db, 'users', user.uid, 'completions'));
        setCompletionsCount(completionsSnap.size);
        const entriesSnap = await getDocs(collection(db, 'users', user.uid, 'entries'));
        setEntriesCount(entriesSnap.size);
      } catch (err) {
        console.error('Erro ao buscar estatísticas para conquistas:', err);
      }
    };
    fetchStats();
  }, [user.uid]);

  const badges = useMemo(() => [
    { id: '1', name: 'Semente', desc: 'Primeiro registro', icon: '🌱', earned: entriesCount >= 1 },
    { id: '2', name: 'Constante', desc: '7 dias seguidos', icon: '🔥', earned: user.streak >= 7 },
    { id: '3', name: 'Mestre', desc: '500+ pontos', icon: '✨', earned: (user.points || 0) >= 500 },
    { id: '4', name: 'Explorador', desc: '5+ missões', icon: '🏆', earned: completionsCount >= 5 },
    { id: '5', name: 'Veterano', desc: '30+ registros', icon: '💎', earned: entriesCount >= 30 },
    { id: '6', name: 'Fiel', desc: '30 dias seguidos', icon: '👑', earned: user.streak >= 30 }
  ], [entriesCount, user.streak, user.points, completionsCount]);

  const handleUpdateName = async () => {
    if (!newName.trim() || newName === user.displayName) {
      setIsEditing(false);
      return;
    }

    setLoading(true);
    try {
      const userRef = doc(db, 'users', user.uid);
      await setDoc(userRef, { displayName: newName }, { merge: true });
      // Display name is maintained in the application profile table.
      showToast('Nome atualizado com sucesso!', 'success');
      setIsEditing(false);
    } catch (err) {
      console.error('Erro ao atualizar nome:', err);
      handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`);
    } finally {
      setLoading(false);
    }
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Limit at 200KB for Base64 storage in Firestore (best practice for this type of applet)
    if (file.size > 200 * 1024) {
      showToast('A imagem é muito grande. Por favor, escolha uma imagem menor que 200KB.', 'error');
      return;
    }

    setUploading(true);
    const reader = new FileReader();
    reader.onloadend = async () => {
      const base64String = reader.result as string;
      try {
        const token = await getNeonAuthToken(true);
        if (!token) throw new Error('AUTH_REQUIRED');

        const response = await fetch('/api/avatar', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          credentials: 'same-origin',
          cache: 'no-store',
          body: JSON.stringify({ image: base64String }),
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok || typeof result.url !== 'string') {
          throw new Error(result.error || 'Não foi possível guardar a imagem.');
        }

        const userRef = doc(db, 'users', user.uid);
        await setDoc(userRef, { avatarUrl: result.url }, { merge: true });
        // Avatar URL is maintained in the application profile table.
        showToast('Fotografia atualizada!', 'success');
      } catch (err) {
        console.error('Erro ao carregar avatar:', err);
        handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`);
      } finally {
        setUploading(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const toggleNotifications = async () => {
    setNotificationsLoading(true);
    const newValue = !user.notificationsEnabled;
    
    try {
      if (newValue && "Notification" in window) {
        const permission = await Notification.requestPermission();
        if (permission !== 'granted') {
          showToast('Para receber lembretes, você precisa permitir notificações nas configurações do seu navegador.', 'warning');
          setNotificationsLoading(false);
          return;
        }
      }

      const userRef = doc(db, 'users', user.uid);
      await setDoc(userRef, { 
        notificationsEnabled: newValue,
        notificationTime: user.notificationTime || '20:00'
      }, { merge: true });
    } catch (err) {
      console.error('Erro ao atualizar notificações:', err);
    } finally {
      setNotificationsLoading(false);
    }
  };

  const updateNotificationTime = async (time: string) => {
    try {
      const userRef = doc(db, 'users', user.uid);
      await setDoc(userRef, { notificationTime: time }, { merge: true });
    } catch (err) {
      console.error('Erro ao atualizar horário:', err);
    }
  };

  return (
    <div className="max-w-2xl mx-auto px-4 py-12 space-y-8">
      <h1 className="text-3xl font-extrabold text-text">Configurações</h1>
      
      <div className="space-y-6">
        <Card className="space-y-6">
          <div className="flex flex-col md:flex-row items-center gap-6 border-b border-slate-800 pb-8">
            <div className="relative group">
              <div className="w-24 h-24 bg-slate-800 rounded-2xl flex items-center justify-center text-text-muted overflow-hidden ring-4 ring-bg shadow-2xl transition-transform group-hover:scale-105">
                {user.avatarUrl ? (
                  <img src={user.avatarUrl} alt={user.displayName} className="w-full h-full object-cover" />
                ) : (
                  <User className="w-10 h-10" />
                )}
                {uploading && (
                  <div className="absolute inset-0 bg-bg/80 flex items-center justify-center">
                    <motion.div animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 1 }}>
                      <Sparkles className="w-6 h-6 text-primary" />
                    </motion.div>
                  </div>
                )}
              </div>
              <label className="absolute -bottom-2 -right-2 w-10 h-10 bg-secondary text-white rounded-xl shadow-lg border-2 border-bg flex items-center justify-center cursor-pointer hover:bg-secondary/90 transition-colors">
                <Camera className="w-5 h-5" />
                <input type="file" className="hidden" accept="image/png,image/jpeg,image/webp" onChange={handleAvatarUpload} />
              </label>
            </div>
            <div className="text-center md:text-left">
              <h3 className="font-bold text-2xl mb-1">{user.displayName}</h3>
              <p className="text-text-muted text-sm flex items-center justify-center md:justify-start gap-2 uppercase tracking-widest font-bold">
                <Sparkles className="w-3 h-3 text-secondary" /> {user.points || 0} Pontos Acumulados
              </p>
            </div>
          </div>

          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <div className="flex-1 mr-4">
                <div className="font-bold text-sm">Nome de Exibição</div>
                <div className="text-text-muted text-xs mb-2">Como você aparece no app</div>
                {isEditing ? (
                  <div className="flex gap-2">
                    <input
                      type="text"
                      className="flex-1 px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-800 text-sm text-text focus:ring-2 focus:ring-secondary outline-none"
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      autoFocus
                    />
                    <Button 
                      onClick={handleUpdateName} 
                      disabled={loading}
                      className="px-3 py-1 text-xs"
                    >
                      {loading ? '...' : 'Salvar'}
                    </Button>
                    <Button 
                      variant="ghost" 
                      onClick={() => { setIsEditing(false); setNewName(user.displayName); }}
                      className="px-3 py-1 text-xs"
                    >
                      Cancelar
                    </Button>
                  </div>
                ) : (
                  <div className="text-text font-medium">{user.displayName}</div>
                )}
              </div>
              {!isEditing && (
                <Button variant="secondary" className="text-xs" onClick={() => setIsEditing(true)}>Editar</Button>
              )}
            </div>

            <div className="border-t border-slate-800 pt-6">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <div className="font-bold text-sm">Notificações Diárias</div>
                  <div className="text-text-muted text-xs">Lembretes personalizados para escrever</div>
                </div>
                <button 
                  onClick={toggleNotifications}
                  disabled={notificationsLoading}
                  className={cn(
                    "w-12 h-6 rounded-full relative transition-colors duration-200 outline-none",
                    user.notificationsEnabled ? "bg-secondary" : "bg-slate-700"
                  )}
                >
                  <motion.div 
                    animate={{ x: user.notificationsEnabled ? 24 : 4 }}
                    className="absolute top-1 w-4 h-4 bg-white rounded-full shadow-sm"
                  />
                </button>
              </div>

              {user.notificationsEnabled && (
                <motion.div 
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  className="bg-slate-800/50 p-4 rounded-2xl flex items-center justify-between"
                >
                  <span className="text-sm font-bold text-text-muted uppercase tracking-widest">Horário do Lembrete</span>
                  <input 
                    type="time" 
                    value={user.notificationTime || '20:00'}
                    onChange={(e) => updateNotificationTime(e.target.value)}
                    className="bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-sm text-text outline-none focus:border-secondary transition-all"
                  />
                </motion.div>
              )}
            </div>
          </div>
        </Card>

        {!isStandalone && (
          <Card className="space-y-4 border-2 border-secondary/20 bg-secondary/5">
            <h3 className="font-bold flex items-center gap-2 text-secondary">
              <Download className="w-5 h-5" /> Experiência App
            </h3>
            
            {installPrompt ? (
              <>
                <p className="text-sm text-text-muted leading-relaxed">
                  Instale o Diário da Gratidão na sua tela inicial para acesso rápido e notificações offline.
                </p>
                <Button onClick={onInstall} className="w-full bg-secondary shadow-lg">Instalar Aplicativo Agora</Button>
              </>
            ) : (
              <div className="space-y-4">
                <p className="text-sm text-text-muted leading-relaxed">
                  Para instalar no seu dispositivo e usar offline:
                </p>
                <div className="space-y-3">
                  <div className="flex items-start gap-3 bg-card p-3 rounded-xl border border-border-theme">
                    <div className="w-6 h-6 rounded-full bg-secondary/10 flex items-center justify-center text-[10px] font-bold text-secondary shrink-0">iOS</div>
                    <p className="text-[10px] text-text-muted">No Safari, toque no ícone de <span className="font-bold text-text">Compartilhar</span> (quadrado com seta) e selecione <span className="font-bold text-text">"Adicionar à Tela de Início"</span>.</p>
                  </div>
                  <div className="flex items-start gap-3 bg-card p-3 rounded-xl border border-border-theme">
                    <div className="w-6 h-6 rounded-full bg-primary/10 flex items-center justify-center text-[10px] font-bold text-primary shrink-0">And</div>
                    <p className="text-[10px] text-text-muted">Toque nos <span className="font-bold text-text">três pontos</span> no canto superior e selecione <span className="font-bold text-text">"Instalar Aplicativo"</span>.</p>
                  </div>
                </div>
              </div>
            )}
          </Card>
        )}

          <div className="border-t border-border-theme pt-6 space-y-4">
            <h4 className="text-xs font-black uppercase tracking-widest text-text-muted">Sistema</h4>
            <div className="flex items-center justify-between p-4 bg-card rounded-2xl border border-border-theme">
              <div>
                <div className="text-sm font-bold">Versão do App</div>
                <div className="text-[10px] text-text-muted uppercase tracking-widest">1.2.0 (Stable)</div>
              </div>
              <Button 
                variant="ghost" 
                onClick={() => {
                  if ('serviceWorker' in navigator) {
                    navigator.serviceWorker.getRegistrations().then((registrations) => {
                      for (const registration of registrations) {
                        registration.unregister();
                      }
                      window.location.reload();
                    });
                  } else {
                    window.location.reload();
                  }
                }}
                className="text-xs text-secondary hover:bg-secondary/10"
              >
                Forçar Atualização
              </Button>
            </div>
          </div>
        </div>
      </div>
  );
};

// --- Content Components ---
const LandingPage = (props: any) => <_LandingPage {...props} />;
const DiaryApp = (props: any) => <_DiaryApp {...props} />;
const HistoryPage = (props: any) => <_HistoryPage {...props} />;
const AdminDashboard = (props: any) => <_AdminDashboard {...props} />;
const ExercisesPage = (props: any) => <_ExercisesPage {...props} />;
const ArticlesPage = (props: any) => <_ArticlesPage {...props} />;
const ContactPage = (props: any) => <_ContactPage {...props} />;
const LegalPage = (props: any) => <_LegalPage {...props} />;

const LoadingPage = () => (
  <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-900">
    <div className="flex flex-col items-center gap-4">
      <div className="w-10 h-10 border-4 border-primary border-t-transparent rounded-full animate-spin" />
      <p className="text-sm font-bold text-primary animate-pulse uppercase tracking-widest">Iniciando...</p>
    </div>
  </div>
);

const _ContactPage = () => {
  const [formData, setFormData] = useState({ name: '', email: '', message: '' });
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name || !formData.email || !formData.message) return;

    setLoading(true);
    try {
      await addDoc(collection(db, 'contacts'), {
        ...formData,
        timestamp: Date.now(),
        read: false
      });
      setSubmitted(true);
      setFormData({ name: '', email: '', message: '' });
    } catch (err) {
      console.error('Erro ao enviar mensagem:', err);
      handleFirestoreError(err, OperationType.CREATE, 'contacts');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto px-4 py-20 space-y-8">
      <h1 className="text-4xl font-extrabold text-text">Contato</h1>
      <Card className="space-y-6">
        {submitted ? (
          <div className="text-center py-10 space-y-4">
            <div className="w-20 h-20 bg-primary/10 text-primary rounded-full flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-10 h-10" />
            </div>
            <h2 className="text-2xl font-bold">Mensagem Enviada!</h2>
            <p className="text-text-muted">Obrigado por entrar em contato. Responderemos em breve.</p>
            <Button onClick={() => setSubmitted(false)} variant="secondary">Enviar outra mensagem</Button>
          </div>
        ) : (
          <>
            <p className="text-text-muted leading-relaxed">
              Tem alguma dúvida, sugestão ou apenas quer compartilhar sua história de gratidão conosco? Adoraríamos ouvir você!
            </p>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-sm font-bold mb-2 uppercase tracking-widest text-[10px]">Seu Nome</label>
                <input 
                  type="text" 
                  required
                  value={formData.name}
                  onChange={(e) => setFormData({...formData, name: e.target.value})}
                  className="w-full px-4 py-3 rounded-xl border border-slate-700 bg-slate-800 focus:ring-2 focus:ring-secondary outline-none text-text transition-all" 
                  placeholder="Como podemos te chamar?" 
                />
              </div>
              <div>
                <label className="block text-sm font-bold mb-2 uppercase tracking-widest text-[10px]">E-mail</label>
                <input 
                  type="email" 
                  required
                  value={formData.email}
                  onChange={(e) => setFormData({...formData, email: e.target.value})}
                  className="w-full px-4 py-3 rounded-xl border border-slate-700 bg-slate-800 focus:ring-2 focus:ring-secondary outline-none text-text transition-all" 
                  placeholder="seu@email.com" 
                />
              </div>
              <div>
                <label className="block text-sm font-bold mb-2 uppercase tracking-widest text-[10px]">Mensagem</label>
                <textarea 
                  required
                  value={formData.message}
                  onChange={(e) => setFormData({...formData, message: e.target.value})}
                  className="w-full px-4 py-3 rounded-xl border border-slate-700 bg-slate-800 focus:ring-2 focus:ring-secondary outline-none text-text min-h-[150px] transition-all" 
                  placeholder="Escreva aqui sua mensagem..."
                />
              </div>
              <Button type="submit" disabled={loading} className="w-full py-4 bg-primary text-lg">
                {loading ? 'Enviando...' : 'Enviar Mensagem'}
              </Button>
            </form>
          </>
        )}
      </Card>
    </div>
  );
};

const _LegalPage = ({ title, content }: { title: string, content: React.ReactNode }) => (
  <div className="max-w-3xl mx-auto px-4 py-20 space-y-8">
    <h1 className="text-4xl font-extrabold text-text">{title}</h1>
    <Card className="prose dark:prose-invert max-w-none text-text-muted leading-relaxed space-y-4">
      {content}
    </Card>
  </div>
);

const BottomTab = ({ to, icon: Icon, label, active }: { to: string; icon: any; label: string; active: boolean }) => (
  <Link to={to} className="flex flex-col items-center justify-center flex-1 gap-1 group">
    <div className={cn(
      "p-1.5 rounded-xl transition-all duration-300",
      active ? "bg-primary text-white scale-110 shadow-lg shadow-primary/30" : "text-text-muted hover:text-secondary hover:bg-slate-800"
    )}>
      <Icon className="w-5 h-5" />
    </div>
    <span className={cn(
      "text-[9px] font-bold uppercase tracking-widest transition-colors duration-300",
      active ? "text-primary" : "text-text-muted"
    )}>
      {label}
    </span>
  </Link>
);

const MobileBottomNav = ({ user, theme, onToggleTheme }: { user: UserProfile | null, theme: string, onToggleTheme: () => void }) => {
  const location = useLocation();
  const activeTab = (path: string) => location.pathname === path;

  return (
    <nav className="md:hidden fixed bottom-0 left-0 right-0 z-50 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl border-t border-slate-200 dark:border-white/5 shadow-[0_-10px_30px_-15px_rgba(0,0,0,0.5)] safe-area-bottom">
      <div className="flex items-center justify-around h-20 px-4">
        <BottomTab to="/" icon={Heart} label="Início" active={activeTab('/')} />
        <BottomTab to="/articles" icon={Book} label="Luz" active={activeTab('/articles')} />
        
        {/* Central Emphasized Button for Diary */}
        <Link to="/app" className="relative -top-6 flex flex-col items-center">
          <div className={cn(
            "w-14 h-14 rounded-2xl flex items-center justify-center shadow-2xl transition-all duration-500 hover:rotate-6",
            activeTab('/app') 
              ? "bg-secondary text-white scale-110 rotate-3 shadow-secondary/40 ring-4 ring-bg" 
              : "bg-primary text-white shadow-primary/40"
          )}>
            <Plus className={cn("w-7 h-7 transition-transform", activeTab('/app') ? "rotate-45" : "rotate-0")} />
          </div>
          <span className={cn(
            "text-[9px] font-bold uppercase tracking-widest mt-1",
            activeTab('/app') ? "text-secondary font-black" : "text-primary"
          )}>
            Diário
          </span>
        </Link>
        <BottomTab to="/exercises" icon={Sparkles} label="Treino" active={activeTab('/exercises')} />
        
        {/* Theme Toggle + Me combined or separate? Let's just use Me for setting/user */}
        <Link to={user ? "/app/settings" : "/app"} className="flex flex-col items-center justify-center flex-1 gap-1 group">
          <div className={cn(
            "p-0.5 rounded-xl transition-all duration-300 overflow-hidden border-2",
            activeTab('/app/settings') 
              ? "border-primary scale-110 shadow-lg shadow-primary/30" 
              : "border-transparent text-text-muted hover:text-secondary hover:bg-slate-800"
          )}>
            {user?.avatarUrl ? (
              <img src={user.avatarUrl} alt="" className="w-7 h-7 object-cover rounded-lg" />
            ) : (
              <div className="w-7 h-7 flex items-center justify-center">
                <User className="w-5 h-5" />
              </div>
            )}
          </div>
          <span className={cn(
            "text-[9px] font-bold uppercase tracking-widest transition-colors duration-300",
            activeTab('/app/settings') ? "text-primary" : "text-text-muted"
          )}>
            Eu
          </span>
        </Link>
      </div>
      <div className="h-[env(safe-area-inset-bottom)]" />
    </nav>
  );
};

const MoodChart = ({ entries }: { entries: Entry[] }) => {
  const data = useMemo(() => {
    const last7Days = Array.from({ length: 7 }, (_, i) => {
      const d = new Date();
      d.setDate(d.getDate() - i);
      return format(d, 'dd/MM');
    }).reverse();

    const counts = last7Days.map(day => {
      const dayEntries = entries.filter(e => format(new Date(e.timestamp), 'dd/MM') === day);
      return {
        name: day,
        registros: dayEntries.length
      };
    });
    return counts;
  }, [entries]);

  return (
    <div className="h-48 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data}>
          <CartesianGrid strokeDasharray="3 3" stroke="#334155" vertical={false} />
          <XAxis 
            dataKey="name" 
            stroke="#94A3B8" 
            fontSize={10} 
            tickLine={false} 
            axisLine={false} 
          />
          <YAxis hide />
          <Tooltip 
            contentStyle={{ backgroundColor: '#1E293B', border: 'none', borderRadius: '8px', color: '#F1F5F9' }}
            itemStyle={{ color: '#2EC4B6' }}
          />
          <Line 
            type="monotone" 
            dataKey="registros" 
            stroke="#2EC4B6" 
            strokeWidth={3} 
            dot={{ r: 4, fill: '#2EC4B6' }} 
            activeDot={{ r: 6 }} 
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
      const recentContent = entries.slice(0, 5).map(e => {
        // Strip HTML
        const doc = new DOMParser().parseFromString(e.content, 'text/html');
        return doc.body.textContent || "";
      }).join('\n---\n');

      const ai = getAI();
      if (!ai) throw new Error("AI not configured");
      const response = await ai.models.generateContent({
        model: "cloudflare-workers-ai",
        contents: `Analise as seguintes entradas de diário de gratidão de um usuário e forneça uma reflexão curta (máximo 300 caracteres), inspiradora e positiva sobre o estado emocional e os temas recorrentes. Seja como um mentor atencioso.\n\nEntradas:\n${recentContent}`,
      });

      setReflection(response.text || "Continue espalhando luz e gratidão!");
    } catch (err) {
      console.error('Erro AI:', err);
      setReflection("Sua jornada de gratidão é única. Continue escrevendo para descobrir novos insights.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Card className="border-primary/20 bg-primary/5 space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="font-bold flex items-center gap-2 text-primary">
          <Sparkles className="w-5 h-5" /> Reflexão AI
        </h3>
        {!reflection && !loading && (
          <Button onClick={generateReflection} variant="secondary" className="px-3 py-1 text-[10px] h-auto">
            Gerar Insights
          </Button>
        )}
      </div>
      
      {loading ? (
        <div className="py-4 space-y-2">
          <div className="h-4 bg-primary/10 rounded animate-pulse w-3/4" />
          <div className="h-4 bg-primary/10 rounded animate-pulse w-1/2" />
        </div>
      ) : reflection ? (
        <p className="text-sm italic text-text leading-relaxed">
          "{reflection}"
        </p>
      ) : (
        <p className="text-xs text-text-muted">
          Clique para analisar seus registros recentes e ter uma visão inspiradora da sua semana.
        </p>
      )}
    </Card>
  );
};

const _LandingPage = () => {
  const [posts, setPosts] = useState<Post[]>([]);

  useEffect(() => {
    const q = query(collection(db, 'posts'), orderBy('timestamp', 'desc'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const docs = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Post));
      setPosts([...STATIC_POSTS, ...docs]);
    });
    return () => unsubscribe();
  }, []);

  return (
    <div className="space-y-16 pb-20">
      {/* Hero Section */}
      <section className="text-center space-y-6 pt-10 px-4">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-primary/10 text-primary text-sm font-bold"
        >
          <Sparkles className="w-4 h-4" />
          <span>Transforme sua vida com gratidão</span>
        </motion.div>
        <h1 className="text-4xl md:text-6xl font-extrabold tracking-tight text-text">
          Seu Diário Digital de <span className="text-secondary">Gratidão</span>
        </h1>
        <p className="text-lg text-text-muted max-w-2xl mx-auto">
          Cultive a felicidade diária registrando os pequenos momentos. Simples, privado e sempre com você.
        </p>
        <div className="flex flex-wrap justify-center gap-4">
          <Link to="/app">
            <Button className="px-8 py-4 text-lg">Começar Agora - Grátis</Button>
          </Link>
          <Link to="/articles">
            <Button variant="secondary" className="px-8 py-4 text-lg">Saiba Mais</Button>
          </Link>
        </div>
      </section>

      {/* Features */}
      <section className="grid md:grid-cols-3 gap-8 px-4 max-w-6xl mx-auto">
        {[
          { icon: <Book className="w-6 h-6" />, title: 'Hábito Diário', desc: 'Lembretes e streaks para manter você focado.', link: '/app' },
          { icon: <History className="w-6 h-6" />, title: 'Histórico Completo', desc: 'Reviva seus momentos de gratidão a qualquer hora.', link: '/history' },
          { icon: <Sparkles className="w-6 h-6" />, title: 'Offline-First', desc: 'Funciona mesmo sem internet. Seus dados sincronizam depois.', link: '/app' },
        ].map((f, i) => (
          <FadeIn key={i} delay={i * 0.1}>
            <Link to={f.link}>
              <Card className="text-center space-y-4 hover:shadow-lg transition-all border-t-4 border-t-secondary h-full hover:-translate-y-1">
                <div className="w-12 h-12 bg-secondary/10 text-secondary rounded-xl flex items-center justify-center mx-auto">
                  {f.icon}
                </div>
                <h3 className="text-xl font-bold">{f.title}</h3>
                <p className="text-text-muted">{f.desc}</p>
              </Card>
            </Link>
          </FadeIn>
        ))}
      </section>

      {/* Blog Section (SEO) */}
      <section id="blog" className="max-w-4xl mx-auto px-4 space-y-12">
        <FadeIn direction="none">
          <h2 className="text-3xl font-extrabold text-center">Artigos e Dicas</h2>
        </FadeIn>
        <div className="grid gap-8">
          {posts.slice(0, 3).map((post, i) => (
            <FadeIn key={i} delay={i * 0.1} direction="left">
              <article className="group relative">
                <Card className="flex flex-col md:flex-row gap-6 items-start border-l-4 border-l-primary relative overflow-hidden">
                  <Link 
                    to="/articles" 
                    className="absolute inset-0 z-0" 
                    aria-label={`Ler artigo: ${post.title}`}
                  />
                  
                  <div className="flex-1 space-y-2 relative z-10 pointer-events-none">
                    <span className="text-sm text-secondary font-bold">{post.date}</span>
                    <h3 className="text-2xl font-bold group-hover:text-primary transition-colors">{post.title}</h3>
                    <p className="text-text-muted leading-relaxed">{post.excerpt}</p>
                    <div className="pt-2">
                      <div className="flex items-center text-secondary font-bold gap-1">
                        Ler mais <ChevronRight className="w-4 h-4" />
                      </div>
                    </div>
                  </div>

                  <div className="relative z-20 w-full md:w-auto">
                    <div className="flex items-center gap-3">
                      <span className="text-[10px] font-bold text-text-muted uppercase tracking-widest">Compartilhar:</span>
                      <ShareButtons title={post.title} url={window.location.origin + '/articles'} />
                    </div>
                  </div>
                </Card>
              </article>
            </FadeIn>
          ))}
        </div>
        <FadeIn direction="none">
          <div className="text-center">
            <Link to="/articles">
              <Button variant="secondary" className="px-12">Ver Todos os Artigos</Button>
            </Link>
          </div>
        </FadeIn>
      </section>

      {/* Benefits Section */}
      <section className="max-w-6xl mx-auto px-4 py-16 space-y-12">
        <div className="text-center space-y-4">
          <h2 className="text-3xl md:text-5xl font-extrabold">A Ciência por trás da Gratidão</h2>
          <p className="text-text-muted max-w-3xl mx-auto">
            Não é apenas uma sensação; é neurociência. Estudos mostram que a prática regular da gratidão pode reprogramar seu cérebro para a felicidade.
          </p>
        </div>

        <div className="grid md:grid-cols-2 gap-12 items-center">
          <div className="space-y-6">
            <div className="flex gap-4 p-6 bg-primary/5 rounded-2xl border border-primary/10">
              <div className="w-12 h-12 bg-primary rounded-xl flex items-center justify-center text-white shrink-0">
                <Zap className="w-6 h-6" />
              </div>
              <div className="space-y-2">
                <h4 className="font-bold text-lg">Aumento da Dopamina e Serotonina</h4>
                <p className="text-sm text-text-muted">Quando você sente gratidão, seu cérebro libera esses neurotransmissores essenciais, melhorando seu humor naturalmente.</p>
              </div>
            </div>

            <div className="flex gap-4 p-6 bg-secondary/5 rounded-2xl border border-secondary/10">
              <div className="w-12 h-12 bg-secondary rounded-xl flex items-center justify-center text-white shrink-0">
                <Heart className="w-6 h-6" />
              </div>
              <div className="space-y-2">
                <h4 className="font-bold text-lg">Redução do Cortisol (Estresse)</h4>
                <p className="text-sm text-text-muted">Pesquisadores da UC Davis descobriram que pessoas que praticam gratidão regularmente apresentam níveis de cortisol significativamente menores.</p>
              </div>
            </div>

            <div className="flex gap-4 p-6 bg-accent/5 rounded-2xl border border-accent/10">
              <div className="w-12 h-12 bg-accent rounded-xl flex items-center justify-center text-white shrink-0">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div className="space-y-2">
                <h4 className="font-bold text-lg">Melhora na Qualidade do Sono</h4>
                <p className="text-sm text-text-muted">Escrever em um diário de gratidão antes de dormir ajuda a diminuir pensamentos negativos e melhora a duração e profundidade do sono.</p>
              </div>
            </div>
          </div>
          
          <div className="bg-slate-900/50 p-8 rounded-[40px] border border-slate-800 space-y-6 relative overflow-hidden">
            <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-primary via-secondary to-accent" />
            <h3 className="text-2xl font-bold italic font-serif">"A gratidão é o multiplicador da vida."</h3>
            <p className="text-text-muted leading-relaxed">
              O Diário da Gratidão foi construído com base nesses pilares científicos. Nossa missão é fornecer as ferramentas para que você possa implementar essa prática transformadora de forma consistente e duradoura.
            </p>
            <div className="pt-4 flex items-center gap-4">
              <div className="w-10 h-10 rounded-full bg-slate-800 border border-slate-700" />
              <div>
                <div className="font-bold text-sm">Equipe Diário da Gratidão</div>
                <div className="text-[10px] uppercase text-text-muted tracking-widest">Especialistas em Bem-Estar</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* FAQ Section */}
      <section className="max-w-4xl mx-auto px-4 py-20 divide-y divide-slate-800">
        <h2 className="text-3xl font-extrabold mb-12 text-center">Perguntas Frequentes</h2>
        {[
          { q: 'Como o diário de gratidão me ajuda?', a: 'O diário ajuda a focar nas experiências positivas que já temos, diminuindo a ansiedade e aumentando a resiliência emocional através da repetição de pensamentos positivos.' },
          { q: 'Quanto tempo devo dedicar por dia?', a: 'Apenas 5 minutos são suficientes. A consistência é mais importante do que a quantidade de tempo. Recomendamos registrar 3 coisas pelas quais você é grato todos os dias.' },
          { q: 'O site é realmente gratuito?', a: 'Sim! Nosso objetivo é democratizar o acesso a ferramentas de saúde mental. Mantemos o site através de anúncios discretos e doações.' },
          { q: 'Meus dados estão seguros?', a: 'Sim, seguimos as melhores práticas de privacidade (LGPD). Seus registros pessoais são criptografados e você tem total controle sobre eles.' }
        ].map((item, i) => (
          <div key={i} className="py-6 space-y-2">
            <h4 className="text-lg font-bold text-primary flex items-center gap-2">
              <Plus className="w-4 h-4" /> {item.q}
            </h4>
            <p className="text-text-muted pl-6">{item.a}</p>
          </div>
        ))}
      </section>

      {/* Final CTA */}
      <FadeIn>
        <section className="px-4 max-w-4xl mx-auto text-center py-20 bg-secondary/5 rounded-[40px] border-2 border-secondary/10">
          <h2 className="text-3xl md:text-4xl font-extrabold mb-6">Pronto para mudar sua perspectiva?</h2>
          <p className="text-lg text-text-muted mb-10 max-w-xl mx-auto">
            Junte-se a milhares de pessoas que já estão transformando suas vidas através da gratidão diária.
          </p>
          <Link to="/app">
            <Button className="px-12 py-5 text-xl bg-primary">Começar Meu Diário Agora</Button>
          </Link>
          <p className="mt-6 text-sm text-text-muted font-bold uppercase tracking-widest">
            100% Gratuito • Privado • Offline-First
          </p>
        </section>
      </FadeIn>
    </div>
  );
};

const LoginPage = ({ onLogin, onGoogleLogin, googleEnabled }: {
  onLogin: (email: string, password: string, isSignUp: boolean, name?: string) => Promise<void>;
  onGoogleLogin: () => Promise<void>;
  googleEnabled: boolean;
}) => {
  const [isSignUp, setIsSignUp] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleGoogleAttempt = async () => {
    setError(null);
    setLoading(true);
    try {
      await onGoogleLogin();
    } catch (err: any) {
      console.error('Google sign-in failed:', err);
      setError(err.message || 'Não foi possível entrar com Google. Tenta novamente.');
      setLoading(false);
    }
  };

  const handleLoginAttempt = async () => {
    if (!email.trim() || !password.trim() || (isSignUp && !name.trim())) {
      setError('Por favor, preencha todos os campos.');
      return;
    }
    setError(null);
    setLoading(true);
    try {
      await onLogin(email, password, isSignUp, name);
    } catch (err: any) {
      console.error('Auth error:', err);
      if (err.code === 'USER_ALREADY_EXISTS' || err.code === 'user_already_exists') {
        setError('Este e-mail já está em uso.');
      } else if (err.code === 'INVALID_CREDENTIALS' || err.code === 'invalid_credentials') {
        setError('E-mail ou senha incorretos.');
      } else if (err.code === 'PASSWORD_TOO_SHORT' || err.code === 'password_too_short') {
        setError('A senha deve ter pelo menos 8 caracteres.');
      } else if (err.code === 'INVALID_EMAIL' || err.code === 'invalid_email') {
        setError('E-mail inválido.');
      } else {
        setError(err.message || 'Ocorreu um erro na autenticação.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[80vh] flex items-center justify-center px-4 py-12">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-md"
      >
        <Card className="space-y-6 border-2 border-secondary shadow-xl">
          <div className="text-center space-y-2">
            <div className="w-16 h-16 bg-secondary/10 text-secondary rounded-2xl flex items-center justify-center mx-auto mb-4">
              <Heart className="w-8 h-8 fill-current" />
            </div>
            <h2 className="text-2xl font-bold">{isSignUp ? 'Criar Nova Conta' : 'Bem-vindo de Volta'}</h2>
            <p className="text-text-muted">
              {isSignUp ? 'Comece sua jornada de gratidão hoje e mude sua perspectiva.' : 'Continue registrando seus momentos e fortalecendo sua mente.'}
            </p>
          </div>

          {!isSignUp && (
            <div className="bg-primary/5 p-4 rounded-xl border border-primary/10 text-[10px] text-primary font-bold uppercase tracking-widest text-center">
              Dica: Praticar gratidão por 21 dias seguidos cria um hábito transformador.
            </div>
          )}

          <div className="space-y-4">
            {isSignUp && (
              <div className="space-y-1">
                <label className="text-xs font-bold text-text-muted uppercase tracking-widest ml-1">Nome</label>
                <div className="relative">
                  <User className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-text-muted" />
                  <input
                    type="text"
                    placeholder="Seu nome"
                    className="w-full pl-12 pr-4 py-3 rounded-xl border-2 border-slate-700 bg-slate-800 text-text focus:ring-2 focus:ring-secondary focus:border-transparent outline-none transition-all"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </div>
              </div>
            )}

            <div className="space-y-1">
              <label className="text-xs font-bold text-text-muted uppercase tracking-widest ml-1">E-mail</label>
              <div className="relative">
                <Mail className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-text-muted" />
                <input
                  type="email"
                  placeholder="seu@email.com"
                  className="w-full pl-12 pr-4 py-3 rounded-xl border-2 border-slate-700 bg-slate-800 text-text focus:ring-2 focus:ring-secondary focus:border-transparent outline-none transition-all"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-text-muted uppercase tracking-widest ml-1">Senha</label>
              <div className="relative">
                <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-text-muted" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  placeholder="••••••••"
                  className="w-full pl-12 pr-12 py-3 rounded-xl border-2 border-slate-700 bg-slate-800 text-text focus:ring-2 focus:ring-secondary focus:border-transparent outline-none transition-all"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleLoginAttempt()}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-4 top-1/2 -translate-y-1/2 text-text-muted hover:text-text transition-colors"
                >
                  {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                </button>
              </div>
            </div>

            {error && (
              <motion.div 
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                className="p-3 bg-accent/10 text-accent text-xs font-bold rounded-xl border border-accent/20"
              >
                {error}
              </motion.div>
            )}

            {googleEnabled && (
              <>
                <Button
                  variant="secondary"
                  className="w-full py-3 text-base mt-2 border-2 border-slate-300"
                  disabled={loading}
                  onClick={handleGoogleAttempt}
                >
                  <span className="inline-flex items-center justify-center gap-3">
                    <span className="font-black text-xl">G</span>
                    Continuar com Google
                  </span>
                </Button>

                <div className="flex items-center gap-3 text-[10px] text-text-muted font-bold uppercase tracking-widest">
                  <span className="h-px flex-1 bg-border-theme" />
                  ou usa o teu e-mail
                  <span className="h-px flex-1 bg-border-theme" />
                </div>
              </>
            )}

            <Button
              className="w-full py-4 text-lg bg-primary mt-2"
              disabled={loading}
              onClick={handleLoginAttempt}
            >
              {loading ? 'Processando...' : (isSignUp ? 'Criar Conta' : 'Entrar')}
            </Button>

            <div className="text-center pt-2">
              <button
                type="button"
                onClick={() => { setIsSignUp(!isSignUp); setError(null); }}
                className="text-sm font-bold text-secondary hover:underline"
              >
                {isSignUp ? 'Já tem uma conta? Entre aqui' : 'Não tem uma conta? Crie uma agora'}
              </button>
            </div>
          </div>
        </Card>

        <div className="mt-12 grid grid-cols-2 gap-4 text-center pb-20">
          <div className="p-4 space-y-2 bg-slate-800/20 rounded-2xl border border-slate-700/50">
            <CheckCircle2 className="w-5 h-5 mx-auto text-secondary" />
            <h4 className="text-xs font-bold uppercase tracking-widest text-text">Prática Simples</h4>
            <p className="text-[10px] text-text-muted">Interface limpa para focar no que importa todos os dias.</p>
          </div>
          <div className="p-4 space-y-2 bg-slate-800/20 rounded-2xl border border-slate-700/50">
            <Lock className="w-5 h-5 mx-auto text-secondary" />
            <h4 className="text-xs font-bold uppercase tracking-widest text-text">Privacidade Total</h4>
            <p className="text-[10px] text-text-muted">Seus registros são pessoais, criptografados e só seus.</p>
          </div>
          <div className="p-4 space-y-2 bg-slate-800/20 rounded-2xl border border-slate-700/50 col-span-2">
            <Sparkles className="w-5 h-5 mx-auto text-primary" />
            <h4 className="text-xs font-bold uppercase tracking-widest text-text">Bem-Estar Comprovado</h4>
            <p className="text-[10px] text-text-muted">A gratidão reduz o estresse e aumenta a satisfação com a vida.</p>
          </div>
        </div>
      </motion.div>
    </div>
  );
};

const RichTextEditor = ({ value, onChange, placeholder }: { value: string, onChange: (val: string) => void, placeholder: string }) => {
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
        class: 'prose dark:prose-invert max-w-none min-h-[200px] p-6 text-xl outline-none bg-transparent text-text focus:outline-none',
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
      <div className="flex items-center gap-1 p-2 bg-slate-800/80 border-b border-slate-700">
        <button
          type="button"
          onClick={() => editor.chain().focus().toggleBold().run()}
          className={cn(
            "p-2 rounded hover:bg-slate-700 transition-colors",
            editor.isActive('bold') ? "text-secondary bg-slate-700" : "text-text-muted"
          )}
        >
          <Bold className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => editor.chain().focus().toggleItalic().run()}
          className={cn(
            "p-2 rounded hover:bg-slate-700 transition-colors",
            editor.isActive('italic') ? "text-secondary bg-slate-700" : "text-text-muted"
          )}
        >
          <Italic className="w-4 h-4" />
        </button>
        <div className="w-px h-4 bg-slate-700 mx-1" />
        <button
          type="button"
          onClick={() => editor.chain().focus().toggleBulletList().run()}
          className={cn(
            "p-2 rounded hover:bg-slate-700 transition-colors",
            editor.isActive('bulletList') ? "text-secondary bg-slate-700" : "text-text-muted"
          )}
        >
          <List className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
          className={cn(
            "p-2 rounded hover:bg-slate-700 transition-colors",
            editor.isActive('orderedList') ? "text-secondary bg-slate-700" : "text-text-muted"
          )}
        >
          <ListOrdered className="w-4 h-4" />
        </button>
      </div>
      <EditorContent editor={editor} />
    </div>
  );
};

const _DiaryApp = ({ user, installPrompt, onInstall }: { 
  user: UserProfile, 
  installPrompt: any, 
  onInstall: () => void 
}) => {
  const { showToast } = useToast();
  const navigate = useNavigate();
  const isOnline = useOnlineStatus();
  const [entries, setEntries] = useState<Entry[]>([]);
  const [newEntry, setNewEntry] = useState('');
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<'diary' | 'insights'>('diary');
  const [latestPosts, setLatestPosts] = useState<Post[]>([]);
  const [searchParams, setSearchParams] = useSearchParams();
  const [shareEntry, setShareEntry] = useState<Entry | null>(null);

  const dayIndex = Math.floor(Date.now() / (1000 * 60 * 60 * 24));
  const dailyQuote = QUOTES[dayIndex % QUOTES.length];

  useEffect(() => {
    const q = query(collection(db, 'posts'), orderBy('timestamp', 'desc'), limit(4));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const docs = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Post));
      setLatestPosts(docs);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    const prompt = searchParams.get('prompt');
    if (prompt) {
      setNewEntry(prompt);
      // Limpa o parâmetro da URL para não preencher novamente se a página for recarregada
      searchParams.delete('prompt');
      setSearchParams(searchParams, { replace: true });
    }
  }, [searchParams, setSearchParams]);
  useEffect(() => {
    const path = `users/${user.uid}/entries`;
    const q = query(collection(db, path), orderBy('timestamp', 'desc'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const docs = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Entry));
      setEntries(docs);
      setLoading(false);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    });
    return () => unsubscribe();
  }, [user.uid]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newEntry.trim()) return;

    const path = `users/${user.uid}/entries`;
    try {
      await addDoc(collection(db, path), {
        uid: user.uid,
        content: newEntry,
        date: format(new Date(), "yyyy-MM-dd'T'HH:mm:ss'Z'"),
        timestamp: Date.now()
      });
      

      showToast('Momento de gratidão salvo com sucesso! ✨', 'success');
      setNewEntry('');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 py-8 space-y-8">
      {shareEntry && <ShareEntryModal entry={shareEntry} onClose={() => setShareEntry(null)} />}
      <motion.div 
        initial={{ opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: 0 }}
        className="flex flex-col md:flex-row md:items-center justify-between gap-6 bg-secondary/5 dark:bg-slate-800/30 p-8 rounded-[40px] border border-border-theme"
      >
        <div className="space-y-2">
          <h1 className="text-4xl font-extrabold text-text flex items-center gap-3">
            Olá, {user.displayName}! <Sparkles className="text-primary w-8 h-8" />
          </h1>
          <p className="text-text-muted text-lg">Como está seu coração hoje?</p>
        </div>
        
        <div className="flex flex-wrap gap-4">
          {!window.matchMedia('(display-mode: standalone)').matches && (
            <Button 
              onClick={() => {
                if (installPrompt) {
                  onInstall();
                } else {
                  // Redirect to settings or show guide
                  navigate('/app/settings');
                  showToast('Siga as instruções nas configurações para instalar!', 'info');
                }
              }} 
              variant="secondary" 
              className="bg-secondary/10 border-secondary/20 text-secondary hover:bg-secondary/20 flex items-center gap-2"
            >
              <Download className="w-5 h-5" /> {installPrompt ? 'Instalar App' : 'Como Instalar'}
            </Button>
          )}
          <div className="bg-card backdrop-blur-sm p-4 rounded-3xl border border-border-theme flex items-center gap-4">
            <div className="w-12 h-12 bg-primary/10 rounded-2xl flex items-center justify-center text-primary">
              <Sparkles className="w-6 h-6" />
            </div>
            <div>
              <div className="text-2xl font-black text-text">{user.points || 0}</div>
              <div className="text-[10px] font-bold text-text-muted uppercase tracking-widest">Pontos</div>
            </div>
          </div>

          <div className="bg-card backdrop-blur-sm p-4 rounded-3xl border border-border-theme flex items-center gap-4">
            <div className="w-12 h-12 bg-secondary/10 rounded-2xl flex items-center justify-center text-secondary">
              <Calendar className="w-6 h-6" />
            </div>
            <div>
              <div className="text-2xl font-black text-text">{user.streak}</div>
              <div className="text-[10px] font-bold text-text-muted uppercase tracking-widest">Dias</div>
            </div>
          </div>
        </div>
      </motion.div>

      <div className="grid lg:grid-cols-[1fr_300px] gap-8">
      <div className="space-y-8">
        
        <div className="flex bg-card p-1 rounded-2xl border border-border-theme">
          <button 
            onClick={() => setView('diary')}
            className={cn("flex-1 py-2 text-xs font-bold rounded-xl transition-all", view === 'diary' ? "bg-primary text-white shadow-lg" : "text-text-muted hover:text-text")}
          >
            Escrever & Memórias
          </button>
          <button 
            onClick={() => setView('insights')}
            className={cn("flex-1 py-2 text-xs font-bold rounded-xl transition-all", view === 'insights' ? "bg-primary text-white shadow-lg" : "text-text-muted hover:text-text")}
          >
            Insights & Stats
          </button>
        </div>

        {view === 'insights' ? (
          <div className="space-y-8">
            <AIInsights entries={entries} />
            <Card className="space-y-6">
              <h3 className="font-bold flex items-center gap-2 text-secondary">
                <History className="w-5 h-5" /> Frequência Semanal
              </h3>
              <MoodChart entries={entries} />
              <div className="grid grid-cols-2 gap-4 pt-4 border-t border-border-theme">
                <div className="text-center p-4 bg-secondary/5 rounded-2xl">
                  <div className="text-2xl font-black text-secondary">{entries.length}</div>
                  <div className="text-[9px] font-bold text-text-muted uppercase tracking-widest">Registros Totais</div>
                </div>
                <div className="text-center p-4 bg-primary/5 rounded-2xl">
                  <div className="text-2xl font-black text-primary">{user.points}</div>
                  <div className="text-[9px] font-bold text-text-muted uppercase tracking-widest">Nível de Gratidão</div>
                </div>
              </div>
            </Card>
          </div>
        ) : (
          <>
        <h1 className="text-3xl font-extrabold text-text">Pelo que você é grato hoje?</h1>

      {/* Entry Form */}
      <FadeIn delay={0.2}>
        <Card className="p-0 border-2 border-secondary overflow-hidden">
          <form onSubmit={handleSubmit} className="flex flex-col">
            <RichTextEditor 
              value={newEntry} 
              onChange={setNewEntry} 
              placeholder="Escreva aqui o seu momento de gratidão... (Ex: Café da manhã com minha família)"
            />
            <div className="p-4 bg-card border-t border-border-theme flex items-center justify-between">
              <span className="text-xs text-text-muted font-medium">
                {newEntry.length > 7 ? `Salvando automaticamente...` : `Pronto para escrever`}
              </span>
              <Button type="submit" className="px-8 py-3 bg-primary" disabled={!newEntry.trim() || newEntry === '<p></p>'}>
                Salvar Entrada
              </Button>
            </div>
          </form>
        </Card>
      </FadeIn>

        {/* History */}
        <div className="space-y-4">
          <FadeIn direction="left">
            <h3 className="text-xl font-bold flex items-center gap-2">
              <History className="w-5 h-5 text-secondary" /> Suas Memórias
            </h3>
          </FadeIn>
          {loading ? (
            <div className="text-center py-10 text-text-muted">Carregando...</div>
          ) : entries.length === 0 ? (
            <FadeIn>
              <div className="text-center py-10 bg-card rounded-2xl border-2 border-dashed border-border-theme text-text-muted">
                Nenhuma anotação ainda. Comece agora!
              </div>
            </FadeIn>
          ) : (
            <div className="grid gap-4">
              <AnimatePresence>
                {entries.map((entry, idx) => (
                  <motion.div
                    key={entry.id}
                    initial={{ opacity: 0, y: 10 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true }}
                    exit={{ opacity: 0, scale: 0.95 }}
                    transition={{ delay: idx * 0.05 }}
                  >
                    <Card className="p-5 space-y-2 border-l-4 border-l-secondary relative group">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2 text-xs text-secondary font-bold uppercase tracking-widest">
                          <Calendar className="w-3 h-3" />
                          {format(new Date(entry.timestamp), "dd 'de' MMMM", { locale: ptBR })}
                        </div>
                        <button 
                          onClick={() => setShareEntry(entry)}
                          className="lg:opacity-0 group-hover:opacity-100 p-1.5 hover:bg-border-theme/20 rounded-lg transition-all text-text-muted hover:text-secondary"
                          title="Partilhar"
                        >
                          <Share2 className="w-4 h-4" />
                        </button>
                      </div>
                      <div className="text-text text-lg leading-relaxed prose dark:prose-invert max-w-none">
                        <SanitizedHTML html={entry.content} />
                      </div>
                    </Card>
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>
          )}
        </div>
      </>
    )}
  </div>

      {/* Sidebar Widgets */}
      <aside className="space-y-6">
        {/* Connectivity Status Widget */}
        <Card className={cn(
          "p-4 flex items-center gap-4 transition-all duration-500 border",
          isOnline ? "bg-green-500/5 border-green-500/20" : "bg-amber-500/5 border-amber-500/20"
        )}>
          <div className={cn(
            "w-10 h-10 rounded-xl flex items-center justify-center transition-colors",
            isOnline ? "bg-green-500/20 text-green-500" : "bg-amber-500/20 text-amber-500"
          )}>
            {isOnline ? <Wifi className="w-5 h-5" /> : <WifiOff className="w-5 h-5" />}
          </div>
          <div>
            <div className="font-bold text-xs uppercase tracking-widest leading-none mb-1">Status</div>
            <div className="text-[10px] font-bold text-text-muted flex items-center gap-1">
              {isOnline ? (
                <>Sincronizado <CheckCircle2 className="w-2 h-2 text-green-500" /></>
              ) : (
                <>Offline (Persistência Ativa) <AlertTriangle className="w-2 h-2 text-amber-500" /></>
              )}
            </div>
          </div>
        </Card>

        {/* User Stats Widget */}
        <Card className="p-6 space-y-4">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 bg-primary/10 rounded-full flex items-center justify-center overflow-hidden">
               {user.avatarUrl ? (
                 <img src={user.avatarUrl} alt="" className="w-full h-full object-cover" />
               ) : (
                 <User className="w-6 h-6 text-primary" />
               )}
            </div>
            <div>
              <div className="font-bold text-text">Olá, {user.displayName}!</div>
              <div className="text-xs text-text-muted font-bold uppercase">Entusiasta</div>
            </div>
          </div>
          <div className="bg-primary/10 text-primary p-3 rounded-2xl flex items-center justify-center gap-2 font-bold text-sm">
            🔥 {user.streak} DIAS SEGUIDOS
          </div>
        </Card>

        {/* Quote Widget */}
        <Card className="p-6 space-y-3">
          <div className="text-[11px] font-bold text-text-muted uppercase tracking-widest">Frase do Dia</div>
          <p className="italic text-text-muted leading-relaxed">"{dailyQuote.text}"</p>
          <p className="text-[10px] text-text-muted">— {dailyQuote.author}</p>
        </Card>

        {/* Content Widget */}
        <Card className="p-6 space-y-4">
          <div className="text-[11px] font-bold text-text-muted uppercase tracking-widest">Conteúdo Educativo</div>
          <div className="space-y-2">
            {latestPosts.length > 0 ? (
              latestPosts.map((post) => (
                <Link 
                  key={post.id} 
                  to="/articles" 
                  className="block text-sm font-bold text-secondary hover:underline line-clamp-1"
                >
                  {post.title}
                </Link>
              ))
            ) : (
              <p className="text-xs text-text-muted italic">Nenhum artigo disponível no momento.</p>
            )}
          </div>
        </Card>

        {/* Offline Widget */}
        <Card className="bg-secondary text-white p-6 space-y-2">
          <div className="text-[11px] font-bold text-white/70 uppercase tracking-widest">Dica Offline</div>
          <p className="text-sm leading-relaxed">Você pode escrever mesmo sem internet! Seus textos serão sincronizados assim que você conectar.</p>
        </Card>
      </aside>
    </div>
    </div>
  );
};

// --- Admin Dashboard ---

const _AdminDashboard = () => {
  const { showToast } = useToast();
  const [activeTab, setActiveTab] = useState<'posts' | 'missions' | 'exercises' | 'messages' | 'achievements'>('posts');
  const [posts, setPosts] = useState<Post[]>([]);
  const [missions, setMissions] = useState<Mission[]>([]);
  const [exercises, setExercises] = useState<PracticalExercise[]>([]);
  const [messages, setMessages] = useState<ContactMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMorePosts, setLoadingMorePosts] = useState(false);
  const [lastPostDoc, setLastPostDoc] = useState<any>(null);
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
  const [aiMissionPrompt, setAiMissionPrompt] = useState('Desafio de 7 dias de atos aleatórios de gentileza');
  const [aiExercisePrompt, setAiExercisePrompt] = useState('');
  const [aiAchievementPrompt, setAiAchievementPrompt] = useState(''); // ANCHOR-ADMIN-DASH
  const [generatedAchievements, setGeneratedAchievements] = useState<any[]>([]);
  const [globalAchievements, setGlobalAchievements] = useState<any[]>([]);
  
  const [currentPost, setCurrentPost] = useState<Partial<Post>>({
    title: '',
    excerpt: '',
    content: '',
    category: 'Ciência',
    imageUrl: ''
  });

  const [currentMission, setCurrentMission] = useState<Partial<Mission>>({
    title: '',
    description: '',
    points: 10,
    category: 'Diário',
    active: true
  });

  const [currentExercise, setCurrentExercise] = useState<Partial<PracticalExercise>>({
    title: '',
    description: '',
    time: '5 min',
    difficulty: 'Iniciante',
    active: true
  });

  const ADMIN_PAGE_SIZE = 10;

  const fetchPostsAdmin = async (isInitial = false) => {
    if (isInitial) setLoading(true);
    else setLoadingMorePosts(true);

    try {
      const constraints: any[] = [
        orderBy('timestamp', 'desc'),
        limit(ADMIN_PAGE_SIZE)
      ];

      if (!isInitial && lastPostDoc) {
        constraints.push(startAfter(lastPostDoc));
      }

      const q = query(collection(db, 'posts'), ...constraints);
      const snapshot = await getDocs(q);
      const newPosts = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Post));

      if (isInitial) {
        setPosts(newPosts);
      } else {
        setPosts(prev => [...prev, ...newPosts]);
      }

      setLastPostDoc(snapshot.docs[snapshot.docs.length - 1]);
      setHasMorePosts(snapshot.docs.length === ADMIN_PAGE_SIZE);
    } catch (err) {
      console.error("Erro ao carregar posts admin:", err);
    } finally {
      setLoading(false);
      setLoadingMorePosts(false);
    }
  };

  useEffect(() => {
    fetchPostsAdmin(true);

    const qMissions = query(collection(db, 'missions'));
    const unsubscribeMissions = onSnapshot(qMissions, (snapshot) => {
      const docs = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Mission));
      setMissions(docs);
    });

    const qExercises = query(collection(db, 'practical_exercises'));
    const unsubscribeExercises = onSnapshot(qExercises, (snapshot) => {
      const docs = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as PracticalExercise));
      setExercises(docs);
    });

    const qMessages = query(collection(db, 'contacts'), orderBy('timestamp', 'desc'));
    const unsubscribeMessages = onSnapshot(qMessages, (snapshot) => {
      const docs = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as ContactMessage));
      setMessages(docs);
      setLoading(false);
    });

    const qGlobalAchievements = query(collection(db, 'global_achievements'), orderBy('timestamp', 'desc'));
    const unsubscribeGlobalAchievements = onSnapshot(qGlobalAchievements, (snapshot) => {
      const docs = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as any));
      setGlobalAchievements(docs);
    });

    return () => {
      unsubscribeMissions();
      unsubscribeExercises();
      unsubscribeMessages();
      unsubscribeGlobalAchievements();
    };
  }, []);

  const handleGenerateAI = async () => {
    if (!aiPrompt.trim()) return;
    setAiLoading(true);
    try {
      const ai = getAI();
      if (!ai) return;
      const response = await ai.models.generateContent({
        model: "cloudflare-workers-ai",
        contents: `Gere um artigo completo sobre "${aiPrompt}" para um blog de gratidão e bem-estar.`,
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              excerpt: { type: Type.STRING },
              content: { type: Type.STRING, description: "Conteúdo completo em formato Markdown" },
              category: { type: Type.STRING, enum: ["Ciência", "Guia", "Inspiração", "Carreira"] }
            },
            required: ["title", "excerpt", "content", "category"]
          }
        }
      });

      const data = JSON.parse(response.text);
      setCurrentPost({
        ...currentPost,
        title: data.title,
        excerpt: data.excerpt,
        content: data.content,
        category: data.category
      });
      setIsEditing(true);
      setAiPrompt('');
    } catch (err) {
      console.error('Erro ao gerar com IA:', err);
    } finally {
      setAiLoading(false);
    }
  };

  const handleAutoGenerate = async () => {
    setAutoGenerating(true);
    try {
      const ai = getAI();
      if (!ai) return;
      const response = await ai.models.generateContent({
        model: "cloudflare-workers-ai",
        contents: `Gere um artigo completo e criativo para um blog de gratidão e bem-estar. Escolha um tema relevante e inspirador por conta própria.`,
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              excerpt: { type: Type.STRING },
              content: { type: Type.STRING, description: "Conteúdo completo em formato Markdown" },
              category: { type: Type.STRING, enum: ["Ciência", "Guia", "Inspiração", "Carreira"] }
            },
            required: ["title", "excerpt", "content", "category"]
          }
        }
      });

      const data = JSON.parse(response.text);
      const postData = {
        ...data,
        timestamp: Date.now(),
        date: format(new Date(), "dd 'de' MMMM 'de' yyyy", { locale: ptBR }),
        imageUrl: `https://picsum.photos/seed/${Math.random()}/1200/800`
      };

      await addDoc(collection(db, 'posts'), postData);
      fetchPostsAdmin(true);
    } catch (err) {
      console.error('Erro no gerador automático:', err);
    } finally {
      setAutoGenerating(false);
    }
  };

  const handleGenerateMissionAI = async () => {
    if (!aiMissionPrompt.trim()) return;
    setAiMissionLoading(true);
    try {
      const ai = getAI();
      if (!ai) return;
      const response = await ai.models.generateContent({
        model: "cloudflare-workers-ai",
        contents: `Gere uma missão de gratidão ou bem-estar baseada no tema: "${aiMissionPrompt}".`,
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              description: { type: Type.STRING },
              points: { type: Type.NUMBER },
              category: { type: Type.STRING, enum: ["Diário", "Social", "Físico", "Mental"] }
            },
            required: ["title", "description", "points", "category"]
          }
        }
      });

      const data = JSON.parse(response.text);
      setCurrentMission({
        ...currentMission,
        title: data.title,
        description: data.description,
        points: data.points,
        category: data.category,
        active: true
      });
      setIsEditing(true);
      setAiMissionPrompt('');
    } catch (err) {
      console.error('Erro ao gerar missão com IA:', err);
    } finally {
      setAiMissionLoading(false);
    }
  };

  const handleSeedSpecificMission = async () => {
    setAutoGeneratingMission(true);
    try {
      const prompt = "Desafio de 7 dias de atos aleatórios de gentileza";
      const ai = getAI();
      if (!ai) return;
      const response = await ai.models.generateContent({
        model: "cloudflare-workers-ai",
        contents: `Gere uma missão inspiradora baseada no tema: "${prompt}".`,
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              description: { type: Type.STRING },
              points: { type: Type.NUMBER },
              category: { type: Type.STRING, enum: ["Diário", "Social", "Físico", "Mental"] }
            },
            required: ["title", "description", "points", "category"]
          }
        }
      });

      const data = JSON.parse(response.text);
      await addDoc(collection(db, 'missions'), {
        ...data,
        active: true,
        timestamp: Date.now()
      });
      showToast('Missão semeada com sucesso!', 'success');
    } catch (err) {
      console.error('Erro ao semear missão:', err);
    } finally {
      setAutoGeneratingMission(false);
    }
  };

  const handleAutoGenerateMission = async () => {
    setAutoGeneratingMission(true);
    try {
      const ai = getAI();
      if (!ai) return;
      const response = await ai.models.generateContent({
        model: "cloudflare-workers-ai",
        contents: `Crie uma missão criativa e impactante de gratidão ou bem-estar. Escolha o tema por conta própria.`,
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              description: { type: Type.STRING },
              points: { type: Type.NUMBER },
              category: { type: Type.STRING, enum: ["Diário", "Social", "Físico", "Mental"] }
            },
            required: ["title", "description", "points", "category"]
          }
        }
      });

      const data = JSON.parse(response.text);
      await addDoc(collection(db, 'missions'), {
        ...data,
        active: true,
        timestamp: Date.now()
      });
    } catch (err) {
      console.error('Erro no gerador automático de missões:', err);
    } finally {
      setAutoGeneratingMission(false);
    }
  };

  const handleGenerateExerciseAI = async () => {
    if (!aiExercisePrompt.trim()) return;
    setAiExerciseLoading(true);
    try {
      const ai = getAI();
      if (!ai) return;
      const response = await ai.models.generateContent({
        model: "cloudflare-workers-ai",
        contents: `Gere um exercício prático de gratidão baseado no tema: "${aiExercisePrompt}".`,
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              description: { type: Type.STRING },
              time: { type: Type.STRING },
              difficulty: { type: Type.STRING, enum: ["Iniciante", "Intermediário", "Avançado", "Criativo"] }
            },
            required: ["title", "description", "time", "difficulty"]
          }
        }
      });

      const data = JSON.parse(response.text);
      setCurrentExercise({
        ...currentExercise,
        title: data.title,
        description: data.description,
        time: data.time,
        difficulty: data.difficulty,
        active: true
      });
      setIsEditing(true);
      setAiExercisePrompt('');
    } catch (err) {
      console.error('Erro ao gerar exercício com IA:', err);
    } finally {
      setAiExerciseLoading(false);
    }
  };

  const handleAutoGenerateExercise = async () => {
    setAutoGeneratingExercise(true);
    try {
      const ai = getAI();
      if (!ai) return;
      const response = await ai.models.generateContent({
        model: "cloudflare-workers-ai",
        contents: `Crie um exercício prático de gratidão criativo e profundo. Escolha o tema por conta própria.`,
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              description: { type: Type.STRING },
              time: { type: Type.STRING },
              difficulty: { type: Type.STRING, enum: ["Iniciante", "Intermediário", "Avançado", "Criativo"] }
            },
            required: ["title", "description", "time", "difficulty"]
          }
        }
      });

      const data = JSON.parse(response.text);
      await addDoc(collection(db, 'practical_exercises'), {
        ...data,
        active: true,
        timestamp: Date.now()
      });
    } catch (err) {
      console.error('Erro no gerador automático de exercícios:', err);
    } finally {
      setAutoGeneratingExercise(false);
    }
  };

  const handleGenerateAchievementsAI = async () => {
    if (!aiAchievementPrompt.trim()) return;
    setAiAchievementLoading(true);
    try {
      const ai = getAI();
      if (!ai) return;
      const response = await ai.models.generateContent({
        model: "cloudflare-workers-ai",
        contents: `Como especialista em gamificação e bem-estar, gere 3 novas ideias de "Conquistas" (badges) baseadas no tema: "${aiAchievementPrompt}".
        Cada conquista deve ser criativa e motivadora.
        Responda em JSON: { "achievements": [ { "name": "Nome", "desc": "Como ganhar", "icon": "Emoji" } ] }`,
        config: {
          responseMimeType: "application/json",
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
                    icon: { type: Type.STRING }
                  },
                  required: ["name", "desc", "icon"]
                }
              }
            },
            required: ["achievements"]
          }
        }
      });
      const data = JSON.parse(response.text);
      setGeneratedAchievements(data.achievements);
      showToast('Sugestões geradas!', 'success');
    } catch (err) {
      console.error('Erro ao sugerir conquistas:', err);
      showToast('Falha ao gerar sugestões.', 'error');
    } finally {
      setAiAchievementLoading(false);
    }
  };

  const handleAutoGenerateAchievement = async () => { // ANCHOR-AUTO-GEN
    setAutoGeneratingAchievement(true);
    try {
      const ai = getAI();
      if (!ai) return;
      const themes = ["Mindfulness", "Produtividade Consciente", "Gentileza", "Auto-cuidado", "Resiliência", "Foco", "Conexão Social", "Aprendizado Contínuo", "Equilíbrio Vida-Trabalho"];
      const randomTheme = themes[Math.floor(Math.random() * themes.length)];
      
      const response = await ai.models.generateContent({
        model: "cloudflare-workers-ai",
        contents: `Como mestre de gamificação, crie 1 conquista sensacional sobre o tema "${randomTheme}".
        O nome deve ser curto e impactante. O ícone deve ser um Emoji condizente.
        Responda APENAS o JSON: { "name": "Nome", "desc": "Critério para ganhar", "icon": "Emoji" }`,
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              name: { type: Type.STRING },
              desc: { type: Type.STRING },
              icon: { type: Type.STRING }
            },
            required: ["name", "desc", "icon"]
          }
        }
      });
      
      const data = JSON.parse(response.text);
      await addDoc(collection(db, 'global_achievements'), {
        ...data,
        timestamp: Date.now(),
        active: true
      });
      
      showToast('Nova medalha global criada com sucesso!', 'success');
    } catch (err) {
      console.error('Erro no gerador automático de conquistas:', err);
      showToast('Erro ao criar medalha autônoma.', 'error');
    } finally {
      setAutoGeneratingAchievement(false);
    }
  };

  const handleSaveAchievement = async (ach: any) => {
    try {
      await addDoc(collection(db, 'global_achievements'), {
        ...ach,
        timestamp: Date.now(),
        active: true
      });
      showToast('Medalha ativada com sucesso!', 'success');
      setGeneratedAchievements(prev => prev.filter(a => a.name !== ach.name));
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'global_achievements');
    }
  };

  const handleDeleteAchievement = async (id: string) => {
    if (!window.confirm('Excluir esta medalha definitivamente?')) return;
    try {
      await deleteDoc(doc(db, 'global_achievements', id));
      showToast('Medalha excluída!', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `global_achievements/${id}`);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentPost.title || !currentPost.content) return;

    const postData = {
      ...currentPost,
      timestamp: Date.now(),
      date: format(new Date(), "dd 'de' MMMM 'de' yyyy", { locale: ptBR })
    };

    try {
      if (currentPost.id) {
        await setDoc(doc(db, 'posts', currentPost.id), postData);
      } else {
        await addDoc(collection(db, 'posts'), postData);
      }
      setIsEditing(false);
      setCurrentPost({ title: '', excerpt: '', content: '', category: 'Ciência', imageUrl: '' });
      fetchPostsAdmin(true);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'posts');
    }
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm('Tem certeza que deseja excluir?')) return;
    try {
      let coll = 'posts';
      if (activeTab === 'missions') coll = 'missions';
      if (activeTab === 'exercises') coll = 'practical_exercises';
      if (activeTab === 'messages') coll = 'contacts';
      await deleteDoc(doc(db, coll, id));
      showToast('Item excluído com sucesso!', 'success');
      if (activeTab === 'posts') fetchPostsAdmin(true);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `${activeTab}/${id}`);
    }
  };

  const markAsRead = async (id: string) => {
    try {
      await setDoc(doc(db, 'contacts', id), { read: true }, { merge: true });
    } catch (err) {
      console.error('Erro ao marcar como lida:', err);
    }
  };

  const handleSaveMission = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentMission.title || !currentMission.description) return;

    try {
      if (currentMission.id) {
        await setDoc(doc(db, 'missions', currentMission.id), currentMission);
      } else {
        await addDoc(collection(db, 'missions'), currentMission);
      }
      setIsEditing(false);
      setCurrentMission({ title: '', description: '', points: 10, category: 'Diário', active: true });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'missions');
    }
  };

  const handleSaveExercise = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentExercise.title || !currentExercise.description) return;

    try {
      if (currentExercise.id) {
        await setDoc(doc(db, 'practical_exercises', currentExercise.id), currentExercise);
      } else {
        await addDoc(collection(db, 'practical_exercises'), { ...currentExercise, timestamp: Date.now() });
      }
      setIsEditing(false);
      setCurrentExercise({ title: '', description: '', time: '5 min', difficulty: 'Iniciante', active: true });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'practical_exercises');
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 py-12 space-y-8">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
        <h1 className="text-3xl font-extrabold text-text flex items-center gap-3">
          <Sparkles className="w-8 h-8 text-secondary" /> Painel Admin
        </h1>
        
        <div className="flex bg-slate-800/50 p-1 rounded-xl border border-slate-800">
          <button 
            onClick={() => { setActiveTab('posts'); setIsEditing(false); }}
            className={cn(
              "px-6 py-2 rounded-lg text-sm font-bold transition-all",
              activeTab === 'posts' ? "bg-secondary text-white shadow-lg" : "text-text-muted hover:text-text"
            )}
          >
            Artigos
          </button>
          <button 
            onClick={() => { setActiveTab('missions'); setIsEditing(false); }}
            className={cn(
              "px-6 py-2 rounded-lg text-sm font-bold transition-all",
              activeTab === 'missions' ? "bg-secondary text-white shadow-lg" : "text-text-muted hover:text-text"
            )}
          >
            Missões
          </button>
          <button 
            onClick={() => { setActiveTab('exercises'); setIsEditing(false); }}
            className={cn(
              "px-6 py-2 rounded-lg text-sm font-bold transition-all",
              activeTab === 'exercises' ? "bg-secondary text-white shadow-lg" : "text-text-muted hover:text-text"
            )}
          >
            Exercícios
          </button>
          <button 
            onClick={() => { setActiveTab('messages'); setIsEditing(false); }}
            className={cn(
              "px-6 py-2 rounded-lg text-sm font-bold transition-all",
              activeTab === 'messages' ? "bg-secondary text-white shadow-lg" : "text-text-muted hover:text-text"
            )}
          >
            Mensagens
            {messages.filter(m => !m.read).length > 0 && (
              <span className="ml-2 bg-accent text-white text-[10px] px-1.5 py-0.5 rounded-full">
                {messages.filter(m => !m.read).length}
              </span>
            )}
          </button>
          <button 
            onClick={() => { setActiveTab('achievements'); setIsEditing(false); }}
            className={cn(
              "px-6 py-2 rounded-lg text-sm font-bold transition-all",
              activeTab === 'achievements' ? "bg-secondary text-white shadow-lg" : "text-text-muted hover:text-text"
            )}
          >
            Conquistas (IA)
          </button>
        </div>

        {activeTab !== 'messages' && (
          <Button onClick={() => { 
            setIsEditing(true); 
            if (activeTab === 'posts') {
              setCurrentPost({ title: '', excerpt: '', content: '', category: 'Ciência', imageUrl: '' });
            } else if (activeTab === 'missions') {
              setCurrentMission({ title: '', description: '', points: 10, category: 'Diário', active: true });
            } else {
              setCurrentExercise({ title: '', description: '', time: '5 min', difficulty: 'Iniciante', active: true });
            }
          }}>
            {activeTab === 'posts' ? 'Novo Artigo' : activeTab === 'missions' ? 'Nova Missão' : 'Novo Exercício'}
          </Button>
        )}
      </div>

      {activeTab === 'posts' ? (
        <>
          <div className="grid md:grid-cols-2 gap-6">
            <Card className="p-6 bg-secondary/5 border-secondary/20 flex flex-col justify-between">
              <div className="space-y-4">
                <div className="flex items-center gap-3 text-secondary">
                  <Sparkles className="w-6 h-6" />
                  <h3 className="font-bold uppercase tracking-widest text-sm">Gerador Assistido (Artigo)</h3>
                </div>
                <p className="text-xs text-text-muted">Você escolhe o tema e eu escrevo o conteúdo para você revisar.</p>
                <div className="relative">
                  <input 
                    type="text" 
                    value={aiPrompt}
                    onChange={(e) => setAiPrompt(e.target.value)}
                    placeholder="Ex: Gratidão no trabalho"
                    className="w-full bg-slate-900 border-2 border-slate-800 rounded-xl pl-4 pr-4 py-3 focus:border-secondary outline-none transition-all text-sm"
                  />
                </div>
              </div>
              <Button 
                onClick={handleGenerateAI} 
                disabled={aiLoading || !aiPrompt.trim()}
                className="mt-4 w-full h-12 flex items-center justify-center gap-2"
              >
                {aiLoading ? <motion.div animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 1 }}><Sparkles className="w-4 h-4" /></motion.div> : <><Sparkles className="w-4 h-4" /> Gerar Rascunho</>}
              </Button>
            </Card>

            <Card className="p-6 bg-primary/5 border-primary/20 flex flex-col justify-between">
              <div className="space-y-4">
                <div className="flex items-center gap-3 text-primary">
                  <Sparkles className="w-6 h-6" />
                  <h3 className="font-bold uppercase tracking-widest text-sm">Gerador 1-Clique (Artigo)</h3>
                </div>
                <p className="text-xs text-text-muted">Eu escolho o tema, escrevo tudo e publico instantaneamente para você.</p>
                <div className="h-[46px] flex items-center justify-center border-2 border-dashed border-slate-800 rounded-xl text-[10px] text-text-muted font-bold uppercase tracking-widest">
                  Modo Automático Ativado
                </div>
              </div>
              <Button 
                onClick={handleAutoGenerate} 
                disabled={autoGenerating}
                className="mt-4 w-full h-12 bg-primary flex items-center justify-center gap-2"
              >
                {autoGenerating ? <motion.div animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 1 }}><Sparkles className="w-4 h-4" /></motion.div> : <><Sparkles className="w-4 h-4" /> Criar e Publicar Agora</>}
              </Button>
            </Card>
          </div>

          {isEditing && (
            <Card className="p-8 space-y-6">
              <h2 className="text-2xl font-bold">{currentPost.id ? 'Editar Artigo' : 'Criar Novo Artigo'}</h2>
              <form onSubmit={handleSave} className="space-y-4">
                <div className="grid md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <label className="text-sm font-bold text-text-muted uppercase tracking-widest">Título</label>
                    <input 
                      type="text" 
                      value={currentPost.title} 
                      onChange={(e) => setCurrentPost({ ...currentPost, title: e.target.value })}
                      className="w-full bg-slate-900 border-2 border-slate-800 rounded-2xl px-6 py-4 focus:border-secondary outline-none transition-all"
                      placeholder="Título do artigo"
                      required
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-sm font-bold text-text-muted uppercase tracking-widest">Categoria</label>
                    <select 
                      value={currentPost.category} 
                      onChange={(e) => setCurrentPost({ ...currentPost, category: e.target.value })}
                      className="w-full bg-slate-900 border-2 border-slate-800 rounded-2xl px-6 py-4 focus:border-secondary outline-none transition-all"
                    >
                      <option value="Ciência">Ciência</option>
                      <option value="Guia">Guia</option>
                      <option value="Inspiração">Inspiração</option>
                      <option value="Carreira">Carreira</option>
                    </select>
                  </div>
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-bold text-text-muted uppercase tracking-widest">Resumo (Excerpt)</label>
                  <textarea 
                    value={currentPost.excerpt} 
                    onChange={(e) => setCurrentPost({ ...currentPost, excerpt: e.target.value })}
                    className="w-full bg-slate-900 border-2 border-slate-800 rounded-2xl px-6 py-4 focus:border-secondary outline-none transition-all h-24"
                    placeholder="Breve resumo para o card"
                    required
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-bold text-text-muted uppercase tracking-widest">Conteúdo (Markdown)</label>
                  <textarea 
                    value={currentPost.content} 
                    onChange={(e) => setCurrentPost({ ...currentPost, content: e.target.value })}
                    className="w-full bg-slate-900 border-2 border-slate-800 rounded-2xl px-6 py-4 focus:border-secondary outline-none transition-all h-64 font-mono"
                    placeholder="Escreva seu artigo aqui..."
                    required
                  />
                </div>
                <div className="flex gap-4">
                  <Button type="submit" className="flex-1">Salvar Artigo</Button>
                  <Button type="button" variant="ghost" onClick={() => setIsEditing(false)} className="flex-1 border border-slate-800">Cancelar</Button>
                </div>
              </form>
            </Card>
          )}

          <div className="grid gap-4">
            {posts.map((post) => (
              <Card key={post.id} className="p-4 border-l-4 border-l-secondary hover:bg-slate-800/10 transition-colors">
                <div className="flex flex-col md:flex-row gap-4 items-start md:items-center">
                  {post.imageUrl && (
                    <div className="w-full md:w-32 aspect-video md:aspect-square bg-slate-800 rounded-xl overflow-hidden shrink-0 shadow-inner">
                      <img src={post.imageUrl} alt="" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                    </div>
                  )}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1.5">
                      <span className="text-[10px] font-black uppercase tracking-tighter px-2 py-0.5 bg-secondary/10 text-secondary rounded-full border border-secondary/20">
                        {post.category}
                      </span>
                      <span className="text-[10px] text-text-muted font-bold tracking-wide">{post.date}</span>
                    </div>
                    <h3 className="text-lg font-bold text-text truncate mb-1">{post.title}</h3>
                    <p className="text-xs text-text-muted line-clamp-2 leading-relaxed italic">{post.excerpt}</p>
                  </div>
                  <div className="flex gap-2 w-full md:w-auto shrink-0 md:border-l border-slate-800 md:pl-6">
                    <Button variant="ghost" onClick={() => { setCurrentPost(post); setIsEditing(true); }} className="flex-1 md:flex-none text-secondary hover:bg-secondary/10 text-xs font-bold uppercase tracking-widest">
                      Editar
                    </Button>
                    <Button variant="ghost" onClick={() => handleDelete(post.id)} className="flex-1 md:flex-none text-accent hover:bg-accent/10 text-xs font-bold uppercase tracking-widest">
                      Excluir
                    </Button>
                  </div>
                </div>
              </Card>
            ))}
          </div>

          {hasMorePosts && posts.length > 0 && (
            <div className="flex justify-center pt-8">
              <Button 
                onClick={() => fetchPostsAdmin(false)} 
                disabled={loadingMorePosts}
                variant="ghost"
                className="px-8 py-3 text-xs font-bold uppercase tracking-widest text-secondary hover:bg-secondary/5 border border-secondary/20"
              >
                {loadingMorePosts ? 'Carregando...' : 'Carregar Mais Artigos'}
              </Button>
            </div>
          )}
        </>
      ) : activeTab === 'missions' ? (
        <>
          <div className="grid md:grid-cols-2 gap-6">
            <Card className="p-6 bg-primary/5 border-primary/20 flex flex-col justify-between">
              <div className="space-y-4">
                <div className="flex items-center gap-3 text-primary">
                  <Sparkles className="w-6 h-6" />
                  <h3 className="font-bold uppercase tracking-widest text-sm">Gerador Assistido (Missão)</h3>
                </div>
                <p className="text-xs text-text-muted">Defina um tema e eu crio os detalhes da missão para você.</p>
                <div className="relative">
                  <input 
                    type="text" 
                    value={aiMissionPrompt}
                    onChange={(e) => setAiMissionPrompt(e.target.value)}
                    placeholder="Ex: Gentileza urbana"
                    className="w-full bg-slate-900 border-2 border-slate-800 rounded-xl pl-4 pr-4 py-3 focus:border-primary outline-none transition-all text-sm"
                  />
                </div>
              </div>
              <Button 
                onClick={handleSeedSpecificMission} 
                disabled={aiMissionLoading}
                className="mt-4 w-full h-12 bg-primary flex items-center justify-center gap-2"
              >
                {aiMissionLoading ? <motion.div animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 1 }}><Sparkles className="w-4 h-4" /></motion.div> : <><Sparkles className="w-4 h-4" /> Semear Desafio VIP</>}
              </Button>
            </Card>

            <Card className="p-6 bg-secondary/5 border-secondary/20 flex flex-col justify-between">
              <div className="space-y-4">
                <div className="flex items-center gap-3 text-secondary">
                  <Sparkles className="w-6 h-6" />
                  <h3 className="font-bold uppercase tracking-widest text-sm">Gerador 1-Clique (Missão)</h3>
                </div>
                <p className="text-xs text-text-muted">Eu crio e ativo uma missão surpresa agora mesmo.</p>
                <div className="h-[46px] flex items-center justify-center border-2 border-dashed border-slate-800 rounded-xl text-[10px] text-text-muted font-bold uppercase tracking-widest">
                  Bot de Missões Ativo
                </div>
              </div>
              <Button 
                onClick={handleAutoGenerateMission} 
                disabled={autoGeneratingMission}
                className="mt-4 w-full h-12 bg-secondary flex items-center justify-center gap-2"
              >
                {autoGeneratingMission ? <motion.div animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 1 }}><Sparkles className="w-4 h-4" /></motion.div> : <><Sparkles className="w-4 h-4" /> Criar Missão Agora</>}
              </Button>
            </Card>
          </div>

          {isEditing && (
            <Card className="p-8 space-y-6">
              <h2 className="text-2xl font-bold">{currentMission.id ? 'Editar Missão' : 'Criar Nova Missão'}</h2>
              <form onSubmit={handleSaveMission} className="space-y-4">
                <div className="grid md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <label className="text-sm font-bold text-text-muted uppercase tracking-widest">Título</label>
                    <input 
                      type="text" 
                      value={currentMission.title} 
                      onChange={(e) => setCurrentMission({ ...currentMission, title: e.target.value })}
                      className="w-full bg-slate-900 border-2 border-slate-800 rounded-2xl px-6 py-4 focus:border-secondary outline-none transition-all"
                      placeholder="Ex: 3 Coisas Boas"
                      required
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-sm font-bold text-text-muted uppercase tracking-widest">Pontos</label>
                    <input 
                      type="number" 
                      value={currentMission.points} 
                      onChange={(e) => setCurrentMission({ ...currentMission, points: parseInt(e.target.value) })}
                      className="w-full bg-slate-900 border-2 border-slate-800 rounded-2xl px-6 py-4 focus:border-secondary outline-none transition-all"
                      required
                    />
                  </div>
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-bold text-text-muted uppercase tracking-widest">Descrição</label>
                  <textarea 
                    value={currentMission.description} 
                    onChange={(e) => setCurrentMission({ ...currentMission, description: e.target.value })}
                    className="w-full bg-slate-900 border-2 border-slate-800 rounded-2xl px-6 py-4 focus:border-secondary outline-none transition-all h-32"
                    placeholder="O que o usuário deve fazer?"
                    required
                  />
                </div>
                <div className="flex gap-4">
                  <Button type="submit" className="flex-1">Salvar Missão</Button>
                  <Button type="button" variant="ghost" onClick={() => setIsEditing(false)} className="flex-1 border border-slate-800">Cancelar</Button>
                </div>
              </form>
            </Card>
          )}

          <div className="grid gap-4">
            {missions.map((mission) => (
              <Card key={mission.id} className="flex items-center justify-between p-6 border-l-4 border-l-primary">
                <div>
                  <h3 className="text-xl font-bold">{mission.title}</h3>
                  <p className="text-sm text-text-muted">{mission.points} Pontos • {mission.category}</p>
                </div>
                <div className="flex gap-2">
                  <Button variant="ghost" onClick={() => { setCurrentMission(mission); setIsEditing(true); }} className="text-primary hover:bg-primary/10">
                    Editar
                  </Button>
                  <Button variant="ghost" onClick={() => handleDelete(mission.id)} className="text-accent hover:bg-accent/10">
                    Excluir
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        </>
      ) : activeTab === 'exercises' ? (
        <>
          <div className="grid md:grid-cols-2 gap-6">
            <Card className="p-6 bg-primary/5 border-primary/20 flex flex-col justify-between">
              <div className="space-y-4">
                <div className="flex items-center gap-3 text-primary">
                  <Sparkles className="w-6 h-6" />
                  <h3 className="font-bold uppercase tracking-widest text-sm">Gerador Assistido (Exercício)</h3>
                </div>
                <p className="text-xs text-text-muted">Defina um tema e eu crio os detalhes do exercício prático.</p>
                <div className="relative">
                  <input 
                    type="text" 
                    value={aiExercisePrompt}
                    onChange={(e) => setAiExercisePrompt(e.target.value)}
                    placeholder="Ex: Meditação matinal"
                    className="w-full bg-slate-900 border-2 border-slate-800 rounded-xl pl-4 pr-4 py-3 focus:border-primary outline-none transition-all text-sm"
                  />
                </div>
              </div>
              <Button 
                onClick={handleGenerateExerciseAI} 
                disabled={aiExerciseLoading || !aiExercisePrompt.trim()}
                className="mt-4 w-full h-12 bg-primary flex items-center justify-center gap-2"
              >
                {aiExerciseLoading ? <motion.div animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 1 }}><Sparkles className="w-4 h-4" /></motion.div> : <><Sparkles className="w-4 h-4" /> Gerar Exercício</>}
              </Button>
            </Card>

            <Card className="p-6 bg-secondary/5 border-secondary/20 flex flex-col justify-between">
              <div className="space-y-4">
                <div className="flex items-center gap-3 text-secondary">
                  <Sparkles className="w-6 h-6" />
                  <h3 className="font-bold uppercase tracking-widest text-sm">Gerador 1-Clique (Exercício)</h3>
                </div>
                <p className="text-xs text-text-muted">Eu crio e publico um exercício prático surpresa agora mesmo.</p>
                <div className="h-[46px] flex items-center justify-center border-2 border-dashed border-slate-800 rounded-xl text-[10px] text-text-muted font-bold uppercase tracking-widest">
                  Bot de Exercícios Ativo
                </div>
              </div>
              <Button 
                onClick={handleAutoGenerateExercise} 
                disabled={autoGeneratingExercise}
                className="mt-4 w-full h-12 bg-secondary flex items-center justify-center gap-2"
              >
                {autoGeneratingExercise ? <motion.div animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 1 }}><Sparkles className="w-4 h-4" /></motion.div> : <><Sparkles className="w-4 h-4" /> Criar Exercício Agora</>}
              </Button>
            </Card>
          </div>

          {isEditing && (
            <Card className="p-8 space-y-6">
              <h2 className="text-2xl font-bold">{currentExercise.id ? 'Editar Exercício' : 'Criar Novo Exercício'}</h2>
              <form onSubmit={handleSaveExercise} className="space-y-4">
                <div className="grid md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <label className="text-sm font-bold text-text-muted uppercase tracking-widest">Título</label>
                    <input 
                      type="text" 
                      value={currentExercise.title} 
                      onChange={(e) => setCurrentExercise({ ...currentExercise, title: e.target.value })}
                      className="w-full bg-slate-900 border-2 border-slate-800 rounded-2xl px-6 py-4 focus:border-secondary outline-none transition-all"
                      placeholder="Ex: Respiração 4-7-8"
                      required
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <label className="text-sm font-bold text-text-muted uppercase tracking-widest">Tempo</label>
                      <input 
                        type="text" 
                        value={currentExercise.time} 
                        onChange={(e) => setCurrentExercise({ ...currentExercise, time: e.target.value })}
                        className="w-full bg-slate-900 border-2 border-slate-800 rounded-2xl px-6 py-4 focus:border-secondary outline-none transition-all"
                        placeholder="Ex: 5 min"
                        required
                      />
                    </div>
                    <div className="space-y-2">
                      <label className="text-sm font-bold text-text-muted uppercase tracking-widest">Dificuldade</label>
                      <select 
                        value={currentExercise.difficulty} 
                        onChange={(e) => setCurrentExercise({ ...currentExercise, difficulty: e.target.value })}
                        className="w-full bg-slate-900 border-2 border-slate-800 rounded-2xl px-6 py-4 focus:border-secondary outline-none transition-all"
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
                  <label className="text-sm font-bold text-text-muted uppercase tracking-widest">Descrição</label>
                  <textarea 
                    value={currentExercise.description} 
                    onChange={(e) => setCurrentExercise({ ...currentExercise, description: e.target.value })}
                    className="w-full bg-slate-900 border-2 border-slate-800 rounded-2xl px-6 py-4 focus:border-secondary outline-none transition-all h-32"
                    placeholder="Instruções do exercício..."
                    required
                  />
                </div>
                <div className="flex gap-4">
                  <Button type="submit" className="flex-1">Salvar Exercício</Button>
                  <Button type="button" variant="ghost" onClick={() => setIsEditing(false)} className="flex-1 border border-slate-800">Cancelar</Button>
                </div>
              </form>
            </Card>
          )}

          <div className="grid gap-4">
            {exercises.map((ex) => (
              <Card key={ex.id} className="flex items-center justify-between p-6 border-l-4 border-l-secondary">
                <div>
                  <h3 className="text-xl font-bold">{ex.title}</h3>
                  <p className="text-sm text-text-muted">{ex.time} • {ex.difficulty}</p>
                </div>
                <div className="flex gap-2">
                  <Button variant="ghost" onClick={() => { setCurrentExercise(ex); setIsEditing(true); }} className="text-secondary hover:bg-secondary/10">
                    Editar
                  </Button>
                  <Button variant="ghost" onClick={() => handleDelete(ex.id)} className="text-accent hover:bg-accent/10">
                    Excluir
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        </>
      ) : activeTab === 'achievements' ? (
        <div className="space-y-8">
           <Card className="p-8 border-2 border-primary/20 bg-primary/5">
             <div className="flex items-center gap-4 mb-6">
               <div className="w-16 h-16 bg-primary/10 rounded-2xl flex items-center justify-center">
                 <Trophy className="w-8 h-8 text-primary" />
               </div>
               <div>
                 <h2 className="text-2xl font-black text-text">Central de Gamificação IA</h2>
                 <p className="text-text-muted text-sm">Crie novos marcos e medalhas globais para o sistema.</p>
               </div>
             </div>
             
              <div className="grid md:grid-cols-2 gap-8">
                <Card className="p-6 bg-secondary/5 border-secondary/20 flex flex-col justify-between">
                  <div className="space-y-4">
                    <div className="flex items-center gap-3 text-secondary">
                      <Sparkles className="w-6 h-6" />
                      <h3 className="font-bold uppercase tracking-widest text-sm">Gerador Assistido</h3>
                    </div>
                    <p className="text-xs text-text-muted">Descreva um tema e a IA sugere novas medalhas.</p>
                    <textarea 
                      value={aiAchievementPrompt}
                      onChange={(e) => setAiAchievementPrompt(e.target.value)}
                      placeholder="Ex: Práticas de meditação..."
                      className="w-full bg-slate-900 border-2 border-slate-800 rounded-xl px-4 py-3 h-24 mb-4 text-sm focus:border-secondary outline-none transition-all"
                    />
                  </div>
                  <Button 
                    onClick={handleGenerateAchievementsAI} 
                    disabled={aiAchievementLoading || !aiAchievementPrompt.trim()}
                    className="w-full h-12 gap-2"
                  >
                    {aiAchievementLoading ? (
                      <motion.div animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 1 }}>
                        <Sparkles className="w-4 h-4" />
                      </motion.div>
                    ) : (
                      <><Sparkles className="w-4 h-4" /> Gerar Sugestões</>
                    )}
                  </Button>
                </Card>

                <Card className="p-6 bg-primary/5 border-primary/20 flex flex-col justify-between">
                  <div className="space-y-4">
                    <div className="flex items-center gap-3 text-primary">
                      <Zap className="w-6 h-6" />
                      <h3 className="font-bold uppercase tracking-widest text-sm">Gerador 1-Clique</h3>
                    </div>
                    <p className="text-xs text-text-muted">A IA cria tudo instantaneamente (Modo Turbo).</p>
                    <div className="h-24 flex items-center justify-center border-2 border-dashed border-slate-800 rounded-xl text-[10px] uppercase font-bold text-text-muted mb-4">
                      IA Autônoma Ativa
                    </div>
                  </div>
                  <Button onClick={handleAutoGenerateAchievement} disabled={autoGeneratingAchievement} className="w-full h-12 bg-primary font-bold">
                    {autoGeneratingAchievement ? "Gerando..." : "Criar Agora"}
                  </Button>
                </Card>
              </div>

               <div className={cn(
                  "rounded-2xl border-2 border-dashed transition-all overflow-hidden mt-8",
                  generatedAchievements.length > 0 ? "border-primary/20 bg-primary/5" : "border-slate-800 bg-slate-900/30 flex items-center justify-center min-h-[160px]"
                )}>
                  {generatedAchievements.length > 0 ? (
                    <div className="p-6 space-y-4 max-h-[400px] overflow-y-auto w-full">
                      <div className="flex items-center justify-between mb-4">
                        <h4 className="text-xs font-black uppercase tracking-widest text-primary">Sugestões (Conquistas)</h4>
                        <Button variant="ghost" className="text-[10px] h-auto py-1 opacity-50 hover:opacity-100" onClick={() => setGeneratedAchievements([])}>Limpar</Button>
                      </div>
                      {generatedAchievements.map((ach, idx) => (
                        <motion.div 
                          key={idx}
                          initial={{ opacity: 0, x: 20 }}
                          animate={{ opacity: 1, x: 0 }}
                          transition={{ delay: idx * 0.1 }}
                          className="bg-slate-900 p-4 rounded-xl border border-slate-800 flex items-center gap-4 group w-full text-left"
                        >
                          <div className="text-3xl grayscale group-hover:grayscale-0 transition-all">{ach.icon}</div>
                          <div className="flex-1">
                            <div className="font-bold text-sm text-text">{ach.name}</div>
                            <div className="text-[10px] text-text-muted leading-tight">{ach.desc}</div>
                          </div>
                          <Button 
                            variant="secondary" 
                            className="bg-primary/10 border-primary/20 hover:bg-primary hover:text-white"
                            onClick={() => handleSaveAchievement(ach)}
                          >
                            <Plus className="w-4 h-4 mr-2" /> Ativar
                          </Button>
                        </motion.div>
                      ))}
                    </div>
                  ) : (
                    <div className="p-12 text-center text-text-muted">
                       <Zap className="w-12 h-12 mx-auto mb-4 opacity-20" />
                       <p className="font-medium text-sm text-text/40">Sugestões de IA aparecerão aqui.</p>
                    </div>
                  )}
                </div>

                {globalAchievements.length > 0 && (
                  <div className="mt-12 space-y-6">
                    <div className="flex items-center justify-between">
                      <h3 className="text-lg font-bold flex items-center gap-2">
                        <Trophy className="w-5 h-5 text-accent" /> Medalhas do Sistema
                      </h3>
                      <div className="text-xs font-bold text-text-muted uppercase tracking-widest">
                        Total: {globalAchievements.length}
                      </div>
                    </div>
                    
                    <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                      {globalAchievements.map((ach) => (
                        <motion.div 
                          key={ach.id}
                          layout
                          initial={{ opacity: 0, scale: 0.9 }}
                          animate={{ opacity: 1, scale: 1 }}
                          className="bg-slate-800/40 border border-slate-700/50 p-5 rounded-2xl relative group overflow-hidden"
                        >
                          <div className="absolute top-0 right-0 p-2 opacity-0 group-hover:opacity-100 transition-opacity">
                            <Button 
                              variant="ghost" 
                              className="text-red-400 hover:bg-red-400/10 h-8 w-8 !p-0 flex items-center justify-center"
                              onClick={() => handleDeleteAchievement(ach.id)}
                            >
                              <Trash2 className="w-4 h-4" />
                            </Button>
                          </div>
                          
                          <div className="flex items-center gap-4">
                            <div className="text-4xl">{ach.icon}</div>
                            <div>
                              <div className="font-bold text-sm text-text">{ach.name}</div>
                              <div className="text-[10px] text-text-muted leading-tight mt-1">{ach.desc}</div>
                            </div>
                          </div>
                        </motion.div>
                      ))}
                    </div>
                  </div>
                )}
           </Card>
        </div>
      ) : (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <h2 className="text-2xl font-bold">Mensagens de Contato</h2>
            <div className="text-sm text-text-muted font-bold uppercase tracking-widest">
              Total: {messages.length}
            </div>
          </div>

          <div className="grid gap-4">
            {messages.length === 0 ? (
              <div className="text-center py-20 bg-slate-800/30 rounded-3xl border-2 border-dashed border-slate-700 text-text-muted font-bold uppercase tracking-widest text-xs">
                Nenhuma mensagem recebida ainda.
              </div>
            ) : (
              messages.map((msg) => (
                <Card key={msg.id} className={cn("p-6 space-y-4 border-l-4 transition-all", msg.read ? "border-l-slate-800" : "border-l-accent shadow-lg bg-accent/5")}>
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="font-extrabold text-lg text-text">{msg.name}</h3>
                        {!msg.read && <span className="bg-accent text-white text-[10px] px-2 py-0.5 rounded-full font-black uppercase tracking-widest">Nova</span>}
                      </div>
                      <div className="text-sm text-secondary font-bold">{msg.email}</div>
                    </div>
                    <div className="text-[10px] font-bold text-text-muted uppercase tracking-widest">
                      {format(new Date(msg.timestamp), "dd 'de' MMMM, HH:mm", { locale: ptBR })}
                    </div>
                  </div>
                  <div className="bg-slate-900/50 p-4 rounded-xl border border-slate-800 text-text leading-relaxed text-sm whitespace-pre-wrap">
                    {msg.message}
                  </div>
                  <div className="flex justify-end gap-3">
                    {!msg.read && (
                      <Button onClick={() => markAsRead(msg.id)} className="bg-slate-700 hover:bg-slate-600 text-xs py-2 px-4 shadow-none">
                        Marcar como lida
                      </Button>
                    )}
                    <Button variant="ghost" onClick={() => handleDelete(msg.id)} className="text-accent hover:bg-accent/10 text-xs py-2 px-4">
                      Excluir
                    </Button>
                  </div>
                </Card>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};

// --- Main App ---

export default function App() {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [theme, setTheme] = useState(localStorage.getItem('theme') || 'dark');

  const toggleTheme = () => {
    const newTheme = theme === 'dark' ? 'light' : 'dark';
    setTheme(newTheme);
    localStorage.setItem('theme', newTheme);
  };

  useEffect(() => {
    if (theme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [theme]);

  const handleInstallClick = async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setDeferredPrompt(null);
    }
  };

  useEffect(() => {
    const handleBeforeInstallPrompt = (e: any) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);

    const testConnection = async () => {
      try {
        await getDocFromServer(doc(db, 'test', 'connection'));
      } catch (error) {
        if (error instanceof Error && error.message.includes('the client is offline')) {
          console.error("Não foi possível contactar o backend Neon da aplicação.");
        }
      }
    };
    testConnection();

    let unsubscribeUser: (() => void) | null = null;
    let observedAuthUserId: string | null = null;
    let stopped = false;

    const syncAuthSession = async () => {
      if (!isNeonAuthConfigured) {
        if (!stopped) {
          setUser(null);
          setLoading(false);
        }
        return;
      }
      try {
        const result = await authClient.getSession();
        const authUser = result.data?.user as {
          id: string;
          name?: string | null;
          email?: string | null;
          image?: string | null;
        } | undefined;

        if (!result.data?.session || !authUser?.id) {
          if (observedAuthUserId !== null) {
            unsubscribeUser?.();
            unsubscribeUser = null;
            observedAuthUserId = null;
          }
          if (!stopped) setUser(null);
          if (!stopped) setLoading(false);
          return;
        }

        if (observedAuthUserId === authUser.id) return;
        unsubscribeUser?.();
        observedAuthUserId = authUser.id;

        const userRef = doc(db, 'users', authUser.id);
        unsubscribeUser = onSnapshot(userRef, async (docSnap) => {
          try {
            if (docSnap.exists()) {
              setUser(docSnap.data() as UserProfile);
            } else {
              const newUser = {
                uid: authUser.id,
                displayName: authUser.name || authUser.email?.split('@')[0] || 'Utilizador',
                avatarUrl: authUser.image || null,
                streak: 0,
                points: 0,
                lastEntryDate: null,
                role: 'user'
              };
              await setDoc(userRef, newUser);
              const createdProfile = await getDoc(userRef);
              if (!stopped) setUser(createdProfile.exists() ? createdProfile.data() as UserProfile : newUser);
            }
          } catch (err) {
            console.error('Neon API profile sync error:', err);
          } finally {
            if (!stopped) setLoading(false);
          }
        }, (err) => {
          console.error('Neon API profile sync error:', err);
          if (!stopped) setLoading(false);
        });
      } catch (err) {
        console.error('Neon Auth session check failed:', err);
        if (!stopped) setLoading(false);
      }
    };

    void syncAuthSession();
    const sessionRefresh = window.setInterval(() => void syncAuthSession(), 15000);
    window.addEventListener('focus', syncAuthSession);

    return () => {
      stopped = true;
      window.clearInterval(sessionRefresh);
      window.removeEventListener('focus', syncAuthSession);
      unsubscribeUser?.();
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    };
  }, []);

  const handleLogin = async (email: string, password: string, isSignUp: boolean, name?: string) => {
    try {
      if (isSignUp) {
        await authClient.signUp.email({
          name: name?.trim() || email.split('@')[0],
          email: email.trim(),
          password,
        });
      } else {
        await authClient.signIn.email({ email: email.trim(), password });
      }
      // The Neon session watcher loads the profile and preserves imported records.
    } catch (err) {
      console.error('Neon Auth login failed:', err);
      throw err;
    }
  };

  const handleGoogleLogin = async () => {
    await authClient.signIn.social({
      provider: 'google',
      callbackURL: `${window.location.origin}/app`,
      errorCallbackURL: `${window.location.origin}/app`,
    });
  };

  const handleLogout = async () => {
    await authClient.signOut();
    setUser(null);
  };

  if (loading) {
    return <LoadingPage />;
  }

  return (
    <Router>
      <ToastProvider>
        <ErrorBoundary>
          <ScrollToTop />
          <div className={cn(
            "min-h-screen bg-bg text-text font-sans selection:bg-primary/20 selection:text-primary transition-colors duration-300",
            "pb-24 md:pb-0" // Space for bottom nav on mobile
          )}>
            <ConnectionStatus />
            {user && <NotificationHandler user={user} />}
            <MobileBottomNav user={user} theme={theme} onToggleTheme={toggleTheme} />
            {/* Navigation */}
          <nav className="sticky top-0 z-50 bg-bg/90 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 shadow-sm">
          <div className="max-w-6xl mx-auto px-4 h-20 flex items-center justify-between">
            <Link to="/" className="flex items-center gap-3 font-extrabold text-2xl text-secondary tracking-tighter">
              <div className="w-10 h-10 bg-primary rounded-xl flex items-center justify-center text-white shadow-lg">
                <Heart className="w-6 h-6 fill-current" />
              </div>
              <span>Gratidão</span>
            </Link>

            <div className="hidden md:flex items-center gap-8">
              <Link to="/" className="text-sm font-bold text-text-muted hover:text-secondary transition-colors">Início</Link>
              <Link to="/articles" className="text-sm font-bold text-text-muted hover:text-secondary transition-colors">Artigos</Link>
              <Link to="/exercises" className="text-sm font-bold text-text-muted hover:text-secondary transition-colors">Exercícios</Link>
              
              <div className="h-6 w-px bg-slate-200 dark:bg-slate-800" />
              
              <button 
                onClick={toggleTheme}
                className="p-2 text-text-muted hover:text-primary transition-all rounded-xl hover:bg-slate-800/50"
                title={theme === 'dark' ? 'Ativar Modo Claro' : 'Ativar Modo Escuro'}
              >
                {theme === 'dark' ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
              </button>

              {user && user.role === 'admin' && (
                <Link to="/admin" className="text-sm font-bold text-accent hover:text-accent/80 transition-colors">Admin</Link>
              )}
              {user && (
                <div className="flex items-center gap-2 px-4 py-2 bg-primary/10 text-primary rounded-full border border-primary/20">
                  <Sparkles className="w-4 h-4" />
                  <span className="text-sm font-bold">{user.points || 0} Pontos</span>
                </div>
              )}
              {user ? (
                <div className="flex items-center gap-4">
                  <Link to="/history" className="text-sm font-bold text-text-muted hover:text-secondary transition-colors">Histórico</Link>
                  <Link to="/app">
                    <Button variant="secondary" className="text-sm px-6">Meu Diário</Button>
                  </Link>
                  <Link to="/app/settings" className="p-0.5 text-text-muted hover:text-secondary transition-all rounded-full border-2 border-transparent hover:border-secondary overflow-hidden">
                    {user.avatarUrl ? (
                      <img src={user.avatarUrl} alt="" className="w-8 h-8 object-cover rounded-full" />
                    ) : (
                      <div className="w-8 h-8 flex items-center justify-center">
                        <User className="w-5 h-5" />
                      </div>
                    )}
                  </Link>
                </div>
              ) : (
                <Link to="/app">
                  <Button className="text-sm px-8">Entrar</Button>
                </Link>
              )}
            </div>

            <div className="flex items-center gap-4">
              <button 
                onClick={toggleTheme}
                className="md:hidden p-2 text-text-muted"
                aria-label="Toggle Theme"
              >
                {theme === 'dark' ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
              </button>
              {user && (
                <div className="md:hidden flex items-center gap-2 px-3 py-1 bg-primary/10 text-primary rounded-full border border-primary/20">
                  <Sparkles className="w-3 h-3" />
                  <span className="text-[10px] font-bold">{user.points || 0}</span>
                </div>
              )}
              <button className="md:hidden p-2 text-text-muted" onClick={() => setIsMenuOpen(!isMenuOpen)}>
                {isMenuOpen ? <X /> : <List className="w-6 h-6" />}
              </button>
            </div>
          </div>

          {/* Mobile Menu - Simplified to only extra links */}
          <AnimatePresence>
            {isMenuOpen && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="md:hidden bg-card border-t border-slate-800 overflow-hidden"
              >
                <div className="p-4 flex flex-col gap-4">
                  <Link to="/history" onClick={() => setIsMenuOpen(false)} className="p-2 font-bold text-text-muted flex items-center gap-3">
                    <History className="w-5 h-5 text-secondary" /> Ver Histórico
                  </Link>
                  {user && user.role === 'admin' && (
                    <Link to="/admin" onClick={() => setIsMenuOpen(false)} className="p-2 font-bold text-accent flex items-center gap-3">
                      <Lock className="w-5 h-5" /> Admin Panel
                    </Link>
                  )}
                  {user ? (
                    <>
                      <Link to="/app/settings" onClick={() => setIsMenuOpen(false)} className="p-2 font-bold text-text-muted flex items-center gap-3">
                        <User className="w-5 h-5 text-secondary" /> Configurações
                      </Link>
                      <button onClick={() => { handleLogout(); setIsMenuOpen(false); }} className="p-2 font-bold text-left text-accent flex items-center gap-3">
                        <LogOut className="w-5 h-5" /> Sair da Conta
                      </button>
                    </>
                  ) : (
                    <Link to="/app" onClick={() => setIsMenuOpen(false)} className="p-2 font-bold text-text-muted">Entrar</Link>
                  )}
                  <div className="border-t border-slate-800 pt-4 flex gap-4">
                    <Link to="/privacy" onClick={() => setIsMenuOpen(false)} className="text-[10px] text-text-muted uppercase tracking-widest">Privacidade</Link>
                    <Link to="/terms" onClick={() => setIsMenuOpen(false)} className="text-[10px] text-text-muted uppercase tracking-widest">Termos</Link>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </nav>

        <main className="max-w-6xl mx-auto">
          <Routes>
              <Route path="/" element={<LandingPage />} />
              <Route 
                path="/app" 
                element={
                  user ? <DiaryApp user={user} installPrompt={deferredPrompt} onInstall={handleInstallClick} /> : <LoginPage onLogin={handleLogin} onGoogleLogin={handleGoogleLogin} googleEnabled={GOOGLE_OAUTH_ENABLED} />
                } 
              />
              <Route 
                path="/history" 
                element={
                  user ? <HistoryPage user={user} /> : <Navigate to="/app" />
                } 
              />
              <Route path="/admin" element={user && user.role === 'admin' ? <AdminDashboard /> : <Navigate to="/" />} />
              <Route path="/exercises" element={<ExercisesPage user={user} />} />
              <Route path="/articles" element={<ArticlesPage user={user} />} />
              <Route path="/contact" element={<ContactPage />} />
              <Route 
                path="/terms" 
                element={
                  <LegalPage 
                    title="Termos de Uso" 
                    content={
                      <div className="space-y-6">
                        <section>
                          <h3 className="font-bold text-text text-lg">1. Aceitação dos Termos</h3>
                          <p>Ao acessar e instalar o aplicativo Diário da Gratidão (doravante denominado "Serviço"), você concorda em cumprir estes Termos de Uso, todas as leis e regulamentos aplicáveis e concorda que é responsável pelo cumprimento de todas as leis locais aplicáveis. Se você não concordar com algum destes termos, está proibido de usar ou acessar este Serviço.</p>
                        </section>
                        <section>
                          <h3 className="font-bold text-text text-lg">2. Licença de Uso</h3>
                          <p>É concedida permissão para baixar temporariamente uma cópia dos materiais (informações ou software) no site Diário da Gratidão, apenas para visualização transitória pessoal e não comercial. Esta é a concessão de uma licença, não uma transferência de título e, sob esta licença, você não pode:</p>
                          <ul className="list-disc pl-6 mt-2 space-y-1">
                            <li>Modificar ou copiar os materiais;</li>
                            <li>Usar os materiais para qualquer finalidade comercial ou para exibição pública (comercial ou não comercial);</li>
                            <li>Tentar descompilar ou fazer engenharia reversa de qualquer software contido no site Diário da Gratidão;</li>
                            <li>Remover quaisquer direitos autorais ou outras notações de propriedade dos materiais.</li>
                          </ul>
                        </section>
                        <section>
                          <h3 className="font-bold text-text text-lg">3. Isenção de Responsabilidade</h3>
                          <p>Os materiais no site do Diário da Gratidão são fornecidos 'como estão'. O Diário da Gratidão não oferece garantias, expressas ou implícitas, e, por este meio, isenta e nega todas as outras garantias, incluindo, sem limitação, garantias implícitas ou condições de comercialização, adequação a um fim específico ou não violação de propriedade intelectual ou outra violação de direitos.</p>
                        </section>
                        <section>
                          <h3 className="font-bold text-text text-lg">4. Limitações</h3>
                          <p>Em nenhum caso o Diário da Gratidão ou seus fornecedores serão responsáveis por quaisquer danos (incluindo, sem limitação, danos por perda de dados ou lucro ou devido a interrupção dos negócios) decorrentes do uso ou da incapacidade de usar os materiais no Diário da Gratidão.</p>
                        </section>
                      </div>
                    } 
                  />
                } 
              />
              <Route 
                path="/privacy" 
                element={
                  <LegalPage 
                    title="Política de Privacidade" 
                    content={
                      <div className="space-y-6">
                        <section>
                          <h3 className="font-bold text-text text-lg">Privacidade e Transparência</h3>
                          <p>A sua privacidade é fundamental para nós. É política do Diário da Gratidão respeitar a sua privacidade em relação a qualquer informação sua que possamos coletar no nosso site e aplicativo. Esta política foi atualizada em conformidade com a LGPD (Lei Geral de Proteção de Dados) e o GDPR.</p>
                        </section>
                        <section>
                          <h3 className="font-bold text-text text-lg">1. Coleta e Uso de Informações</h3>
                          <p>Solicitamos informações pessoais (como nome e e-mail) apenas quando realmente precisamos delas para fornecer o serviço de diário digital e gamificação. Fazemo-lo por meios justos e legais, com o seu conhecimento e consentimento. Também informamos por que estamos coletando e como será usado.</p>
                        </section>
                        <section>
                          <h3 className="font-bold text-text text-lg">2. Retenção de Dados</h3>
                          <p>Apenas retemos as informações coletadas pelo tempo necessário para fornecer o serviço solicitado. Quando armazenamos dados, protegemos dentro de meios comercialmente aceitáveis para evitar perdas e roubos, bem como acesso, divulgação, cópia, uso ou modificação não autorizados.</p>
                        </section>
                        
                        <section>
                          <h3 className="font-bold text-text text-lg">3. Cookies</h3>
                          <p>Consulte nossa Política de Cookies para entender como utilizamos essas ferramentas para melhorar sua experiência de navegação.</p>
                        </section>
                      </div>
                    } 
                  />
                } 
              />
              <Route 
                path="/cookies" 
                element={
                  <LegalPage 
                    title="Política de Cookies" 
                    content={
                      <div className="space-y-6">
                        <section>
                          <p>Esta é a Política de Cookies do Diário da Gratidão, acessível a partir do site e aplicativos oficiais.</p>
                        </section>
                        <section>
                          <h3 className="font-bold text-text text-lg">O que são Cookies?</h3>
                          <p>Como é prática comum em quase todos os sites profissionais, este site usa cookies, que são pequenos arquivos baixados no seu computador, para melhorar sua experiência. Esta página descreve quais informações eles coletam, como as usamos e por que às vezes precisamos armazenar esses cookies.</p>
                        </section>
                        <section>
                          <h3 className="font-bold text-text text-lg">Como usamos os Cookies?</h3>
                          <p>Utilizamos cookies por vários motivos, detalhados abaixo. Infelizmente, na maioria dos casos, não existem opções padrão do setor para desativar os cookies sem desativar completamente a funcionalidade e os recursos que eles adicionam a este site. É recomendável que você deixe todos os cookies se não tiver certeza se precisa deles ou não.</p>
                        </section>
                        <section>
                          <h3 className="font-bold text-text text-lg">Cookies de Terceiros</h3>
                          <p>Em alguns casos especiais, também usamos cookies fornecidos por terceiros confiáveis. A seção a seguir detalha quais cookies de terceiros você pode encontrar através deste site:</p>
                          <ul className="list-disc pl-6 mt-2 space-y-1">
                            <li><strong>Google Analytics:</strong> Uma das soluções de análise mais difundidas e confiáveis da Web, para nos ajudar a entender como você usa o site e como podemos melhorar sua experiência.</li>
                          </ul>
                        </section>
                      </div>
                    } 
                  />
                } 
              />
              <Route 
                path="/app/settings" 
                element={
                  user ? <SettingsPage user={user} onLogout={handleLogout} installPrompt={deferredPrompt} onInstall={handleInstallClick} /> : <Navigate to="/app" />
                } 
              />
              <Route path="*" element={<Navigate to="/" />} />
            </Routes>
        </main>

        {/* Footer */}
        <footer className="bg-card border-t border-border-theme py-16 px-4 mt-20">
          <div className="max-w-6xl mx-auto grid md:grid-cols-3 gap-12 text-center md:text-left">
            <div className="space-y-6">
              <Link to="/" className="flex items-center justify-center md:justify-start gap-3 font-extrabold text-2xl text-secondary tracking-tighter">
                <div className="w-10 h-10 bg-primary rounded-xl flex items-center justify-center text-white shadow-lg">
                  <Heart className="w-6 h-6 fill-current" />
                </div>
                <span>Gratidão</span>
              </Link>
              <p className="text-text-muted text-sm leading-relaxed">
                Nossa missão é ajudar você a cultivar uma mente mais positiva e resiliente através da prática diária da gratidão.
              </p>
            </div>
            
            <div>
              <h4 className="font-bold text-text mb-6 uppercase text-xs tracking-widest">Plataforma</h4>
              <ul className="space-y-4 text-sm text-text-muted">
                <li><Link to="/app" className="hover:text-secondary transition-colors">Meu Diário</Link></li>
                <li><Link to="/articles" className="hover:text-secondary transition-colors">Blog & Dicas</Link></li>
                <li><Link to="/exercises" className="hover:text-secondary transition-colors">Exercícios Práticos</Link></li>
                <li><Link to="/history" className="hover:text-secondary transition-colors">Meu Histórico</Link></li>
              </ul>
            </div>

            <div>
              <h4 className="font-bold text-text mb-6 uppercase text-xs tracking-widest">Legal</h4>
              <ul className="space-y-4 text-sm text-text-muted">
                <li><Link to="/terms" className="hover:text-secondary transition-colors">Termos de Uso</Link></li>
                <li><Link to="/privacy" className="hover:text-secondary transition-colors">Política de Privacidade</Link></li>
                <li><Link to="/cookies" className="hover:text-secondary transition-colors">Cookies</Link></li>
                <li><Link to="/contact" className="hover:text-secondary transition-colors">Contato</Link></li>
              </ul>
            </div>
          </div>
          <div className="max-w-6xl mx-auto mt-16 pt-8 border-t border-border-theme flex flex-col md:flex-row justify-between items-center gap-4 text-text-muted text-[11px] font-bold uppercase tracking-widest">
            <span>© 2026 Diário da Gratidão. Feito com ❤️ para você.</span>
          </div>
        </footer>
      </div>
     </ErrorBoundary>
      </ToastProvider>
    </Router>
  );
}
