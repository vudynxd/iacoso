import { useCallback, useEffect, useState } from 'react';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

function detectStandaloneApp(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const isStandaloneDisplay = window.matchMedia('(display-mode: standalone)').matches;
    const isFullscreenDisplay = window.matchMedia('(display-mode: fullscreen)').matches;
    const isIOSStandalone =
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    const isAndroidTWA =
      typeof document !== 'undefined' &&
      document.referrer.startsWith('android-app://');
    const isNativeAndroidWebView =
      typeof navigator !== 'undefined' &&
      navigator.userAgent.includes('CottaAndroidApp');
    return isStandaloneDisplay || isFullscreenDisplay || isIOSStandalone || isAndroidTWA || isNativeAndroidWebView;
  } catch {
    return false;
  }
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState<boolean>(() => detectStandaloneApp());
  const [isIOS, setIsIOS] = useState(false);
  const [isAndroid, setIsAndroid] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [isInIframe, setIsInIframe] = useState(false);

  useEffect(() => {
    setIsInstalled(detectStandaloneApp());

    const ua = window.navigator.userAgent.toLowerCase();
    const isIPadOS =
      window.navigator.platform === 'MacIntel' &&
      (window.navigator.maxTouchPoints || 0) > 1;
    setIsIOS(/iphone|ipad|ipod/.test(ua) || isIPadOS);
    setIsAndroid(/android/.test(ua));

    try {
      setIsInIframe(window.self !== window.top);
    } catch {
      setIsInIframe(true);
    }

    const mobileMq = window.matchMedia('(max-width: 767px)');
    const standaloneMq = window.matchMedia('(display-mode: standalone)');

    const syncDevice = () => {
      const mobileUA = /android|iphone|ipad|ipod|mobile/i.test(ua);
      setIsMobile(mobileMq.matches || mobileUA);
      setIsInstalled(detectStandaloneApp());
    };

    syncDevice();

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
    mobileMq.addEventListener('change', syncDevice);
    standaloneMq.addEventListener('change', syncDevice);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
      mobileMq.removeEventListener('change', syncDevice);
      standaloneMq.removeEventListener('change', syncDevice);
    };
  }, []);

  const install = useCallback(async (): Promise<boolean> => {
    if (!deferredPrompt) return false;
    try {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') {
        setIsInstalled(true);
        setDeferredPrompt(null);
        return true;
      }
    } catch (err) {
      console.error('Error triggering PWA install:', err);
    }
    return false;
  }, [deferredPrompt]);

  return {
    deferredPrompt,
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isIOS,
    isAndroid,
    isMobile,
    isInIframe,
    install,
  };
}
