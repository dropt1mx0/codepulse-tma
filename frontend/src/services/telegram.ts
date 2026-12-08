import WebApp from '@twa-dev/sdk';

export function initTelegramWebApp(): {
  isTelegram: boolean;
  initData: string;
} {
  try {
    const rawInitData =
      typeof window !== 'undefined'
        ? (window as unknown as { Telegram?: { WebApp?: { initData?: string } } }).Telegram
            ?.WebApp?.initData || WebApp.initData || ''
        : '';

    if (rawInitData) {
      WebApp.ready();
      WebApp.expand();
      return { isTelegram: true, initData: rawInitData };
    }
  } catch {
    // Outside Telegram client — safe fallback
  }
  return { isTelegram: false, initData: '' };
}

export function triggerHaptic(type: 'light' | 'success' | 'error' | 'warning'): void {
  try {
    if (!WebApp.initData) return;
    if (type === 'light') {
      WebApp.HapticFeedback.impactOccurred('light');
    } else {
      WebApp.HapticFeedback.notificationOccurred(type);
    }
  } catch {
    // No-op outside Telegram
  }
}

export function syncTelegramBackButton(visible: boolean, onBack?: () => void): () => void {
  try {
    if (!WebApp.initData) return () => {};
    if (visible && onBack) {
      WebApp.BackButton.onClick(onBack);
      WebApp.BackButton.show();
      return () => {
        try {
          WebApp.BackButton.offClick(onBack);
          WebApp.BackButton.hide();
        } catch {
          // ignore
        }
      };
    }
    WebApp.BackButton.hide();
  } catch {
    // No-op outside Telegram
  }
  return () => {};
}

export function detectClientTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}
