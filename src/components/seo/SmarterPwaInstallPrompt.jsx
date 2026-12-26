import React, { useEffect, useState } from 'react';
import { trackSeoFunnelEvent } from '../../lib/seo/seoFunnelTelemetry';

const VISIT_COUNT_KEY = 'sp_visit_count_v1';
const SESSION_VISIT_BUMPED_KEY = 'sp_pwa_visit_bumped_v1';
const PWA_DISMISS_UNTIL_KEY = 'sp_pwa_prompt_dismissed_until_v1';
const PWA_DISMISS_COOLDOWN_MS = 14 * 24 * 60 * 60 * 1000;

/**
 * Respectful Repeat-Visitor PWA Home-Screen Prompt.
 * Only renders when:
 *   1. The browser natively fires `beforeinstallprompt`, AND
 *   2. The visitor is on their 2nd+ session (`visitCount >= 2`), AND
 *   3. They have not dismissed it within the last 14 days.
 */
export default function SmarterPwaInstallPrompt({ label = 'Add Smarter.Poker To Home Screen' }) {
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    try {
      const dismissedUntil = Number(window.localStorage.getItem(PWA_DISMISS_UNTIL_KEY) || 0);
      if (dismissedUntil > Date.now()) return undefined;
      let visits = Number(window.localStorage.getItem(VISIT_COUNT_KEY) || 0);
      if (!window.sessionStorage.getItem(SESSION_VISIT_BUMPED_KEY) && visits === 0) {
        visits = 1;
        window.localStorage.setItem(VISIT_COUNT_KEY, '1');
        window.sessionStorage.setItem(SESSION_VISIT_BUMPED_KEY, '1');
      }
      if (visits < 2) return undefined;
    } catch (_e) {
      return undefined;
    }

    const onBeforeInstall = (event) => {
      event.preventDefault();
      setDeferredPrompt(event);
      setVisible(true);
      trackSeoFunnelEvent('seo_pwa_prompt_shown', { label });
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    return () => window.removeEventListener('beforeinstallprompt', onBeforeInstall);
  }, []);

  if (!visible || !deferredPrompt) return null;

  const dismiss = (reason = 'dismissed') => {
    setVisible(false);
    setDeferredPrompt(null);
    trackSeoFunnelEvent('seo_pwa_prompt_dismissed', { label, reason });
    try {
      window.localStorage.setItem(PWA_DISMISS_UNTIL_KEY, String(Date.now() + PWA_DISMISS_COOLDOWN_MS));
    } catch (_e) {
      // Ignore storage error
    }
  };

  const handleInstall = async () => {
    if (!deferredPrompt) return;
    try {
      deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      trackSeoFunnelEvent('seo_pwa_prompt_choice', { label, outcome: choice?.outcome || 'unknown' });
    } catch (_e) {
      // Ignore prompt cancellation
    } finally {
      dismiss('installed');
    }
  };

  return (
    <aside
      aria-label={label}
      data-testid="pwa-repeat-install-prompt"
      style={{
        background: 'rgba(15, 23, 42, 0.94)',
        border: '1px solid rgba(56, 189, 248, 0.4)',
        padding: '12px 16px',
        marginBottom: 16,
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 10,
      }}
    >
      <div style={{ fontSize: 13.5, fontWeight: 700, color: '#f8fafc' }}>
        {label} For 1-Tap Access To Live Schedules &amp; Calculators
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <button
          type="button"
          onClick={handleInstall}
          data-testid="pwa-install-accept-btn"
          style={{
            background: '#0ea5e9',
            color: '#04121f',
            border: 'none',
            fontWeight: 800,
            fontSize: 12.5,
            padding: '8px 13px',
            cursor: 'pointer',
          }}
        >
          Install App
        </button>
        <button
          type="button"
          onClick={() => dismiss('not-now')}
          aria-label="Dismiss Install Prompt"
          style={{
            background: 'transparent',
            border: '1px solid rgba(148, 163, 184, 0.35)',
            color: '#94a3b8',
            fontWeight: 700,
            fontSize: 12,
            padding: '7px 10px',
            cursor: 'pointer',
          }}
        >
          Not Now
        </button>
      </div>
    </aside>
  );
}
