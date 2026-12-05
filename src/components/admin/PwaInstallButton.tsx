'use client';

import { useEffect, useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export default function PwaInstallButton() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [showHelpModal, setShowHelpModal] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (standalone) {
      setIsInstalled(true);
      return;
    }

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {});
    }

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
      setShowHelpModal(false);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleInstalled);
    };
  }, []);

  if (isInstalled) return null;

  const handleInstallClick = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        setIsInstalled(true);
      }
      setDeferredPrompt(null);
    } else {
      setShowHelpModal(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleInstallClick}
        className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-navy/25 bg-blue-50 px-3.5 text-xs font-semibold text-navy hover:bg-blue-100"
      >
        {deferredPrompt ? (
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
        ) : (
          <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
        )}
        Install App
      </button>

      {showHelpModal ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Install Entrehub Leads on your phone"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
        >
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                Install Entrehub Leads on your phone
              </h3>
              <button
                type="button"
                onClick={() => setShowHelpModal(false)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3 text-sm text-slate-700">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                <p className="font-semibold text-slate-900">Android (Chrome)</p>
                <p className="mt-1 text-xs text-slate-600">
                  Tap the <strong>three dots (⋮)</strong> in the top-right corner of Chrome, then tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                <p className="font-semibold text-slate-900">iPhone (Safari)</p>
                <p className="mt-1 text-xs text-slate-600">
                  Tap the <strong>Share</strong> icon at the bottom of Safari, scroll down, and tap <strong>Add to Home Screen</strong>.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowHelpModal(false)}
              className="w-full rounded-xl bg-navy py-2.5 text-xs font-semibold text-white hover:bg-navy-hover"
            >
              Got it
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}
