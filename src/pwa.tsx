import { useEffect, useState } from 'react';

/** Register the service worker (production builds only, so dev reloads stay simple). */
export function registerServiceWorker() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let deferred: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((f) => f());
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault(); // we show our own button
  deferred = e as InstallPromptEvent;
  notify();
});
window.addEventListener('appinstalled', () => {
  deferred = null;
  notify();
});

/** Chrome/Edge's "install this app" prompt, if the browser is offering it right now. */
export function useInstallPrompt() {
  const [, rerender] = useState(0);
  useEffect(() => {
    const f = () => rerender((n) => n + 1);
    listeners.add(f);
    return () => {
      listeners.delete(f);
    };
  }, []);
  const installed = window.matchMedia('(display-mode: standalone)').matches;
  return {
    canInstall: !!deferred && !installed,
    install: async () => {
      if (!deferred) return;
      await deferred.prompt();
      await deferred.userChoice;
      deferred = null;
      notify();
    },
  };
}

export function InstallButton() {
  const { canInstall, install } = useInstallPrompt();
  if (!canInstall) return null;
  return (
    <button className="button install" onClick={install} title="Install Paper Quest as an app on this computer">
      ⬇ Install app
    </button>
  );
}
