import React, { useState, useEffect, useCallback } from 'react';
import {
  BrowserRouter as Router,
  Routes,
  Route,
  Navigate,
  Link,
  useLocation,
} from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import {
  Home,
  BookOpen,
  Compass,
  FileText,
  Menu,
  X,
  History,
  Settings,
  LogOut,
  Shield,
  Sun,
  Moon,
} from 'lucide-react';
import { cn } from './lib/utils';
import { UserProfile, apiFetch } from './types';
import {
  ToastProvider,
  ErrorBoundary,
  ScrollToTop,
  ConnectionStatus,
  Button,
} from './components/ui';
import { LandingPage } from './components/LandingPage';
import {
  LoginPage,
  DiaryApp,
  HistoryPage,
  SettingsPage,
} from './components/DiaryPages';
import {
  ExercisesPage,
  ArticlesPage,
  ContactPage,
  LegalPage,
} from './components/CommunityPages';
import { AdminDashboard } from './components/AdminDashboard';
import { PWAInstallButton } from './components/PWAInstallButton';

const NOTIFICATION_MESSAGES = [
  'Reserve dois minutos para registrar algo bom do seu dia.',
  'O que merece um obrigado hoje?',
  'Uma pausa breve de escrita ajuda a fechar o dia com calma.',
  'Pelo que você é grato nesta jornada?',
];

const showDiaryNotification = async (message: string) => {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const options = {
    body: message,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag: 'diary-reminder',
    renotify: true,
  };
  try {
    if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
      const registration = await navigator.serviceWorker.ready;
      await registration.showNotification('Diário da Gratidão', options);
    } else {
      new Notification('Diário da Gratidão', options);
    }
  } catch {
    new Notification('Diário da Gratidão', options);
  }
};

const NotificationHandler = ({ user }: { user: UserProfile }) => {
  useEffect(() => {
    if (!user.notificationsEnabled || !user.notificationTime) return;
    const checkNotifications = () => {
      const now = new Date();
      const hh = now.getHours().toString().padStart(2, '0');
      const mm = now.getMinutes().toString().padStart(2, '0');
      if (`${hh}:${mm}` === user.notificationTime) {
        const lastNotified = localStorage.getItem('lastNotificationDate');
        const today = new Date().toDateString();
        if (lastNotified !== today) {
          const msg =
            NOTIFICATION_MESSAGES[Math.floor(Math.random() * NOTIFICATION_MESSAGES.length)];
          showDiaryNotification(msg);
          localStorage.setItem('lastNotificationDate', today);
        }
      }
    };
    const interval = setInterval(checkNotifications, 30000);
    return () => clearInterval(interval);
  }, [user.notificationsEnabled, user.notificationTime]);

  return null;
};

const AppHeader = ({
  user,
  theme,
  onToggleTheme,
  onLogout,
}: {
  user: UserProfile | null;
  theme: string;
  onToggleTheme: () => void;
  onLogout: () => void;
}) => {
  const { pathname } = useLocation();
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  const navLinkClass = (active: boolean) =>
    cn(
      'text-sm whitespace-nowrap transition-colors py-1 inline-flex items-center gap-1.5',
      active ? 'text-text font-semibold' : 'text-text-muted hover:text-text font-medium',
    );

  return (
    <header className="sticky top-0 z-40 bg-bg/92 backdrop-blur-md border-b border-border-theme">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 md:h-16 flex items-center justify-between gap-4">
        {/* Zone 1: Brand Wordmark */}
        <Link
          to="/"
          className="font-serif text-lg sm:text-xl font-semibold tracking-tight text-text whitespace-nowrap shrink-0"
        >
          Diário da Gratidão
        </Link>

        {/* Zone 2: Primary Text Links (Desktop - PC) */}
        <nav className="hidden md:flex items-center gap-6" aria-label="Navegação principal">
          <Link to="/" className={navLinkClass(pathname === '/')}>
            Início
          </Link>
          <Link to="/exercises" className={navLinkClass(pathname === '/exercises')}>
            Práticas
          </Link>
          <Link to="/articles" className={navLinkClass(pathname === '/articles')}>
            Artigos
          </Link>
          {user && (
            <Link to="/history" className={navLinkClass(pathname === '/history')}>
              Histórico
            </Link>
          )}
          <Link
            to="/settings"
            className={navLinkClass(pathname === '/settings' || pathname === '/app/settings')}
          >
            <Settings className="w-3.5 h-3.5" />
            <span>Definições</span>
          </Link>
          {user?.role === 'admin' && (
            <Link to="/admin" className={navLinkClass(pathname === '/admin')}>
              Admin
            </Link>
          )}
        </nav>

        {/* Zone 3: Install App + Primary Action (Desktop - PC) */}
        <div className="hidden md:flex items-center gap-2.5 shrink-0">
          <PWAInstallButton variant="header" />
          {user ? (
            <Link to="/app">
              <Button variant={pathname === '/app' ? 'secondary' : 'primary'}>Meu diário</Button>
            </Link>
          ) : (
            <Link to="/app">
              <Button>Entrar</Button>
            </Link>
          )}
        </div>

        {/* Mobile Actions */}
        <div className="flex md:hidden items-center gap-1.5">
          <PWAInstallButton variant="header" className="px-2.5 min-h-[44px]" />
          <button
            onClick={() => setIsMenuOpen((prev) => !prev)}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-text hover:bg-surface transition-colors cursor-pointer"
            aria-label={isMenuOpen ? 'Fechar menu' : 'Abrir menu'}
          >
            {isMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {isMenuOpen && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.16 }}
            className="md:hidden bg-card border-t border-border-theme overflow-hidden"
          >
            <div className="p-4 space-y-1">
              {user && (
                <Link
                  to="/history"
                  onClick={() => setIsMenuOpen(false)}
                  className="min-h-[44px] px-3 rounded-lg flex items-center gap-3 text-sm font-medium text-text hover:bg-surface"
                >
                  <History className="w-4 h-4 text-text-muted" />
                  Histórico completo
                </Link>
              )}
              <Link
                to="/settings"
                onClick={() => setIsMenuOpen(false)}
                className="min-h-[44px] px-3 rounded-lg flex items-center gap-3 text-sm font-medium text-text hover:bg-surface"
              >
                <Settings className="w-4 h-4 text-text-muted" />
                Definições
              </Link>
              {user?.role === 'admin' && (
                <Link
                  to="/admin"
                  onClick={() => setIsMenuOpen(false)}
                  className="min-h-[44px] px-3 rounded-lg flex items-center gap-3 text-sm font-medium text-text hover:bg-surface"
                >
                  <Shield className="w-4 h-4 text-text-muted" />
                  Controle IA & Admin
                </Link>
              )}

              <PWAInstallButton variant="menu" onAction={() => setIsMenuOpen(false)} />

              <button
                onClick={() => {
                  onToggleTheme();
                  setIsMenuOpen(false);
                }}
                className="w-full min-h-[44px] px-3 rounded-lg flex items-center gap-3 text-sm font-medium text-text hover:bg-surface text-left cursor-pointer"
              >
                {theme === 'dark' ? (
                  <Sun className="w-4 h-4 text-text-muted" />
                ) : (
                  <Moon className="w-4 h-4 text-text-muted" />
                )}
                {theme === 'dark' ? 'Mudar para modo claro' : 'Mudar para modo escuro'}
              </button>

              {user ? (
                <button
                  onClick={() => {
                    onLogout();
                    setIsMenuOpen(false);
                  }}
                  className="w-full min-h-[44px] px-3 rounded-lg flex items-center gap-3 text-sm font-medium text-accent hover:bg-surface text-left cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  Sair da conta
                </button>
              ) : (
                <Link
                  to="/app"
                  onClick={() => setIsMenuOpen(false)}
                  className="min-h-[44px] px-3 rounded-lg flex items-center gap-3 text-sm font-medium text-primary hover:bg-surface"
                >
                  Entrar ou criar conta
                </Link>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
};

const MobileBottomNav = () => {
  const { pathname } = useLocation();
  const tabs = [
    { to: '/', label: 'Início', icon: Home, active: pathname === '/' },
    { to: '/app', label: 'Diário', icon: BookOpen, active: pathname === '/app' || pathname === '/history' },
    { to: '/exercises', label: 'Práticas', icon: Compass, active: pathname === '/exercises' },
    { to: '/articles', label: 'Artigos', icon: FileText, active: pathname === '/articles' },
  ];

  return (
    <nav
      className="md:hidden fixed bottom-0 inset-x-0 z-40 h-16 bg-card/95 backdrop-blur-md border-t border-border-theme grid grid-cols-4"
      aria-label="Navegação inferior"
    >
      {tabs.map((tab) => {
        const Icon = tab.icon;
        return (
          <Link
            key={tab.to}
            to={tab.to}
            className={cn(
              'flex flex-col items-center justify-center gap-1 min-h-[44px] transition-colors',
              tab.active ? 'text-primary font-medium' : 'text-text-muted',
            )}
          >
            <Icon className="w-5 h-5" />
            <span className="text-[11px] leading-none">{tab.label}</span>
          </Link>
        );
      })}
    </nav>
  );
};

export default function App() {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [theme, setTheme] = useState(() => localStorage.getItem('theme') || 'light');

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      localStorage.setItem('theme', next);
      return next;
    });
  }, []);

  useEffect(() => {
    if (theme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [theme]);

  useEffect(() => {
    let active = true;
    const loadSession = async () => {
      try {
        const data = await apiFetch<{ user: UserProfile | null }>('/api/auth/me');
        if (active) setUser(data.user || null);
      } catch {
        if (active) setUser(null);
      } finally {
        if (active) setLoading(false);
      }
    };
    loadSession();

    return () => {
      active = false;
    };
  }, []);

  const refreshSession = useCallback(async (): Promise<UserProfile | null> => {
    const data = await apiFetch<{ user: UserProfile | null }>('/api/auth/me');
    const resolvedUser = data.user || null;
    setUser(resolvedUser);
    return resolvedUser;
  }, []);

  const handleLogin = async (
    email: string,
    password: string,
    isSignUp: boolean,
    name?: string,
    rememberMe = true,
  ) => {
    const endpoint = isSignUp ? '/api/auth/signup' : '/api/auth/login';
    const data = await apiFetch<{ user: UserProfile }>(endpoint, {
      method: 'POST',
      body: JSON.stringify(
        isSignUp ? { email, password, name, rememberMe } : { email, password, rememberMe },
      ),
    });
    setUser(data.user);
  };

  const handleLogout = async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // Ignore logout network error
    } finally {
      setUser(null);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-bg text-text flex items-center justify-center px-6">
        <p className="font-serif text-xl text-text-muted">Diário da Gratidão</p>
      </div>
    );
  }

  return (
    <Router>
      <ToastProvider>
        <ErrorBoundary>
          <ScrollToTop />
          <div className="min-h-screen flex flex-col bg-bg text-text font-sans selection:bg-primary/20 selection:text-primary transition-colors duration-200 pb-20 md:pb-0">
            <ConnectionStatus />
            {user && <NotificationHandler user={user} />}

            <AppHeader
              user={user}
              theme={theme}
              onToggleTheme={toggleTheme}
              onLogout={handleLogout}
            />

            <main className="flex-1">
              <Routes>
                <Route path="/" element={<LandingPage isAuthenticated={!!user} />} />
                <Route
                  path="/app"
                  element={
                    user ? (
                      <DiaryApp user={user} onUserUpdate={setUser} />
                    ) : (
                      <LoginPage onLogin={handleLogin} onGoogleSuccess={refreshSession} />
                    )
                  }
                />
                <Route
                  path="/history"
                  element={user ? <HistoryPage user={user} /> : <Navigate to="/app" />}
                />
                <Route
                  path="/admin"
                  element={user && user.role === 'admin' ? <AdminDashboard /> : <Navigate to="/" />}
                />
                <Route
                  path="/exercises"
                  element={<ExercisesPage user={user} onUserUpdate={setUser} />}
                />
                <Route path="/articles" element={<ArticlesPage user={user} />} />
                <Route path="/contact" element={<ContactPage />} />
                <Route
                  path="/settings"
                  element={
                    <SettingsPage
                      user={user}
                      onLogout={handleLogout}
                      onUserUpdate={setUser}
                      theme={theme}
                      onToggleTheme={toggleTheme}
                    />
                  }
                />
                <Route
                  path="/app/settings"
                  element={
                    <SettingsPage
                      user={user}
                      onLogout={handleLogout}
                      onUserUpdate={setUser}
                      theme={theme}
                      onToggleTheme={toggleTheme}
                    />
                  }
                />
                <Route
                  path="/terms"
                  element={
                    <LegalPage
                      title="Termos de Uso"
                      content={
                        <div className="space-y-6">
                          <section className="space-y-2">
                            <h3 className="font-serif font-semibold text-text text-lg">1. Aceitação dos Termos</h3>
                            <p>
                              Ao acessar o Diário da Gratidão, você concorda em cumprir estes Termos de Uso e as
                              leis aplicáveis. Se não concordar com algum termo, recomendamos não utilizar o serviço.
                            </p>
                          </section>
                          <section className="space-y-2">
                            <h3 className="font-serif font-semibold text-text text-lg">2. Uso Pessoal</h3>
                            <p>
                              O serviço destina-se ao registro pessoal e reflexão individual. Seus textos permanecem
                              associados à sua conta, salvo quando você optar por exportá-los ou compartilhá-los.
                            </p>
                          </section>
                          <section className="space-y-2">
                            <h3 className="font-serif font-semibold text-text text-lg">3. Responsabilidade</h3>
                            <p>
                              O conteúdo editorial e as práticas sugeridas têm caráter informativo e de bem-estar,
                              não substituindo acompanhamento médico ou psicológico especializado.
                            </p>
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
                          <section className="space-y-2">
                            <h3 className="font-serif font-semibold text-text text-lg">Privacidade por Padrão</h3>
                            <p>
                              Respeitamos a privacidade dos seus registros em conformidade com a LGPD. Seus textos de
                              diário são privados por padrão e não são expostos publicamente.
                            </p>
                          </section>
                          <section className="space-y-2">
                            <h3 className="font-serif font-semibold text-text text-lg">1. Dados Coletados</h3>
                            <p>
                              Utilizamos apenas seu nome, e-mail e preferências de lembrete para autenticação e
                              sincronização da sua conta entre dispositivos.
                            </p>
                          </section>
                          <section className="space-y-2">
                            <h3 className="font-serif font-semibold text-text text-lg">2. Retenção e Controle</h3>
                            <p>
                              Você pode excluir registros individuais no histórico ou encerrar sua sessão a qualquer
                              momento nas definições.
                            </p>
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
                          <section className="space-y-2">
                            <h3 className="font-serif font-semibold text-text text-lg">Uso de Cookies</h3>
                            <p>
                              Utilizamos cookies essenciais de autenticação para manter sua sessão segura e
                              respeitar a opção “Manter conta ativa” selecionada no login.
                            </p>
                          </section>
                          <section className="space-y-2">
                            <h3 className="font-serif font-semibold text-text text-lg">Preferências Locais</h3>
                            <p>
                              Também armazenamos localmente sua preferência de tema (claro ou escuro) e rascunhos
                              não enviados para evitar perda acidental de texto.
                            </p>
                          </section>
                        </div>
                      }
                    />
                  }
                />
                <Route path="*" element={<Navigate to="/" />} />
              </Routes>
            </main>

            <MobileBottomNav />

            <footer className="border-t border-border-theme bg-card py-14 px-4 sm:px-6 mt-20">
              <div className="max-w-6xl mx-auto grid md:grid-cols-4 gap-10">
                <div className="md:col-span-2 space-y-3">
                  <Link to="/" className="font-serif text-xl font-semibold text-text">
                    Diário da Gratidão
                  </Link>
                  <p className="text-sm text-text-muted max-w-sm leading-relaxed">
                    Um espaço simples e tranquilo para registrar o que importa todos os dias, no seu ritmo.
                  </p>
                </div>

                <div className="space-y-3">
                  <h4 className="text-xs font-medium uppercase tracking-wider text-text-muted">Plataforma</h4>
                  <ul className="space-y-2.5 text-sm text-text-muted">
                    <li>
                      <Link to="/app" className="hover:text-text transition-colors">
                        Meu diário
                      </Link>
                    </li>
                    <li>
                      <Link to="/exercises" className="hover:text-text transition-colors">
                        Práticas guiadas
                      </Link>
                    </li>
                    <li>
                      <Link to="/articles" className="hover:text-text transition-colors">
                        Artigos
                      </Link>
                    </li>
                    <li>
                      <Link to="/settings" className="hover:text-text transition-colors">
                        Definições
                      </Link>
                    </li>
                  </ul>
                </div>

                <div className="space-y-3">
                  <h4 className="text-xs font-medium uppercase tracking-wider text-text-muted">Legal</h4>
                  <ul className="space-y-2.5 text-sm text-text-muted">
                    <li>
                      <Link to="/terms" className="hover:text-text transition-colors">
                        Termos de uso
                      </Link>
                    </li>
                    <li>
                      <Link to="/privacy" className="hover:text-text transition-colors">
                        Privacidade
                      </Link>
                    </li>
                    <li>
                      <Link to="/cookies" className="hover:text-text transition-colors">
                        Cookies
                      </Link>
                    </li>
                    <li>
                      <Link to="/contact" className="hover:text-text transition-colors">
                        Contato
                      </Link>
                    </li>
                  </ul>
                </div>
              </div>

              <div className="max-w-6xl mx-auto mt-12 pt-6 border-t border-border-theme flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-text-muted">
                <span>© 2026 Diário da Gratidão</span>
                <button
                  onClick={toggleTheme}
                  className="inline-flex items-center gap-2 hover:text-text transition-colors cursor-pointer"
                >
                  {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                  <span>{theme === 'dark' ? 'Tema escuro ativo · Mudar para claro' : 'Tema claro ativo · Mudar para escuro'}</span>
                </button>
              </div>
            </footer>
          </div>
        </ErrorBoundary>
      </ToastProvider>
    </Router>
  );
}
