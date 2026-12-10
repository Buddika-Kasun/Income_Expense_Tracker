import { useCallback, useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [isInIframe, setIsInIframe] = useState(false);
  const [hasOfflineCache, setHasOfflineCache] = useState(false);

  const refreshOfflineStatus = useCallback(async () => {
    try {
      let swActive = false;
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        swActive = regs.length > 0;
      }
      let cachePresent = false;
      if ('caches' in window) {
        const keys = await caches.keys();
        cachePresent = keys.length > 0;
      }
      setHasOfflineCache(swActive || cachePresent);
    } catch {
      setHasOfflineCache(false);
    }
  }, []);

  useEffect(() => {
    const media = window.matchMedia('(display-mode: standalone)');
    const checkStandalone = () => {
      const standalone =
        media.matches ||
        (window.navigator as unknown as { standalone?: boolean }).standalone ===
          true;
      setIsInstalled(standalone);
    };
    checkStandalone();

    const ua = window.navigator.userAgent.toLowerCase();
    const iosDevice =
      /iphone|ipad|ipod/.test(ua) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    setIsIOS(iosDevice);
    setIsMobile(iosDevice || /android|mobile/.test(ua));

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
      refreshOfflineStatus();
    };

    media.addEventListener?.('change', checkStandalone);
    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    refreshOfflineStatus();

    return () => {
      media.removeEventListener?.('change', checkStandalone);
      window.removeEventListener(
        'beforeinstallprompt',
        handleBeforeInstallPrompt,
      );
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, [refreshOfflineStatus]);

  const install = useCallback(async (): Promise<
    'accepted' | 'dismissed' | 'unavailable'
  > => {
    if (!deferredPrompt) return 'unavailable';
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return 'accepted';
    }
    return 'dismissed';
  }, [deferredPrompt]);

  const uninstallOfflineApp = useCallback(async (): Promise<{
    unregisteredCount: number;
    clearedCaches: number;
  }> => {
    let unregisteredCount = 0;
    let clearedCaches = 0;

    if ('serviceWorker' in navigator) {
      const registrations = await navigator.serviceWorker.getRegistrations();
      for (const reg of registrations) {
        const ok = await reg.unregister();
        if (ok) unregisteredCount++;
      }
    }

    if ('caches' in window) {
      const keys = await caches.keys();
      for (const key of keys) {
        const deleted = await caches.delete(key);
        if (deleted) clearedCaches++;
      }
    }

    setHasOfflineCache(false);
    return { unregisteredCount, clearedCaches };
  }, []);

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isIOS,
    isMobile,
    isInIframe,
    hasOfflineCache,
    install,
    uninstallOfflineApp,
    refreshOfflineStatus,
  };
}
