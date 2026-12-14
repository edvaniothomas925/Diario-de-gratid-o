import React, { useState, useEffect } from 'react';
import { Download, X, ExternalLink, Smartphone, Monitor } from 'lucide-react';
import { Button } from './ui';
import { cn } from '../lib/utils';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [isInIframe, setIsInIframe] = useState(false);

  useEffect(() => {
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(isStandalone);

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));
    try {
      setIsInIframe(window.self !== window.top);
    } catch {
      setIsInIframe(true);
    }

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const install = async (): Promise<'accepted' | 'dismissed' | 'unavailable'> => {
    if (!deferredPrompt) return 'unavailable';
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return 'accepted';
    }
    return 'dismissed';
  };

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isIOS,
    isInIframe,
    install,
  };
}

export const PWAInstallButton: React.FC<{
  variant?: 'header' | 'inline' | 'menu';
  className?: string;
  onAction?: () => void;
}> = ({ variant = 'header', className, onAction }) => {
  const { isInstallable, isInstalled, isIOS, isInIframe, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const outcome = await install();
      onAction?.();
      if (outcome !== 'unavailable') return;
    }
    setShowGuide(true);
  };

  return (
    <>
      {variant === 'menu' ? (
        <button
          type="button"
          onClick={handleClick}
          className={cn(
            'w-full min-h-[44px] px-3 rounded-lg flex items-center gap-3 text-sm font-medium text-text hover:bg-surface text-left cursor-pointer',
            className,
          )}
        >
          <Download className="w-4 h-4 text-primary" />
          <span>Instalar aplicativo</span>
        </button>
      ) : (
        <Button
          type="button"
          variant="secondary"
          onClick={handleClick}
          className={cn(
            variant === 'header' ? 'min-h-[40px] px-3.5 py-2 text-xs' : 'text-sm',
            className,
          )}
          title="Instalar Diário da Gratidão no aparelho"
        >
          <Download className="w-4 h-4 text-primary" />
          <span>Instalar app</span>
        </Button>
      )}

      {showGuide && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/55 backdrop-blur-xs">
          <div className="w-full max-w-md bg-card border border-border-theme rounded-2xl p-6 shadow-2xl space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1">
                <p className="text-xs font-medium text-primary">Aplicativo instalável (PWA)</p>
                <h3 className="font-serif text-xl font-semibold text-text">
                  Instalar no seu dispositivo
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-text-muted hover:text-text hover:bg-surface cursor-pointer"
                aria-label="Fechar instruções"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isInIframe && (
              <div className="p-4 rounded-xl bg-surface border border-border-theme space-y-2.5">
                <p className="text-xs text-text-muted leading-relaxed">
                  Você está visualizando o sistema dentro de uma janela incorporada. Para que o navegador exiba o botão direto de instalação no computador ou celular, abra o endereço em uma guia própria.
                </p>
                <a
                  href={window.location.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 text-xs font-semibold text-primary hover:underline"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Abrir em nova aba para instalar</span>
                </a>
              </div>
            )}

            <div className="space-y-3 text-xs text-text-muted leading-relaxed">
              {isIOS ? (
                <div className="p-4 rounded-xl bg-surface border border-border-theme space-y-1.5">
                  <div className="flex items-center gap-2 font-semibold text-text">
                    <Smartphone className="w-4 h-4 text-primary" />
                    <span>iPhone / iPad (Safari)</span>
                  </div>
                  <p>1. Toque no botão Compartilhar na barra do Safari.</p>
                  <p>2. Escolha “Adicionar à Tela de Início” e confirme.</p>
                </div>
              ) : (
                <>
                  <div className="p-4 rounded-xl bg-surface border border-border-theme space-y-1.5">
                    <div className="flex items-center gap-2 font-semibold text-text">
                      <Monitor className="w-4 h-4 text-primary" />
                      <span>Computador (Chrome / Edge)</span>
                    </div>
                    <p>
                      Clique no ícone de instalação na barra de endereços do navegador ou abra o menu ⋮ → “Salvar e compartilhar” → “Instalar página como app”.
                    </p>
                  </div>
                  <div className="p-4 rounded-xl bg-surface border border-border-theme space-y-1.5">
                    <div className="flex items-center gap-2 font-semibold text-text">
                      <Smartphone className="w-4 h-4 text-primary" />
                      <span>Celular (Android / Chrome)</span>
                    </div>
                    <p>
                      Toque no menu ⋮ do navegador e selecione “Instalar aplicativo” ou “Adicionar à tela inicial”.
                    </p>
                  </div>
                </>
              )}
            </div>

            <div className="flex justify-end">
              <Button variant="secondary" onClick={() => setShowGuide(false)}>
                Entendi
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
