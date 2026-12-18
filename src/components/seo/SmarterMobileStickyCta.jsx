import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/router';
import { openQuickSignup } from './SmarterQuickSignupSheet';
import { trackSeoFunnelEvent } from '../../lib/seo/seoFunnelTelemetry';

const DISMISS_KEY = 'sp_mobile_sticky_cta_dismissed_v1';
const ELIGIBLE_PREFIXES = [
  '/tools',
  '/learn',
  '/daily-tournaments',
  '/poker-series',
  '/poker-rooms',
  '/compare',
  '/features',
  '/daily-spot',
  '/rules',
  '/glossary',
  '/games',
];

function hasLocalSession() {
  if (typeof window === 'undefined') return false;
  try {
    const raw = window.localStorage.getItem('smarter-poker-auth');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.access_token || parsed?.user) return true;
    }
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (k && /^sb-.*-auth-token$/.test(k)) {
        const val = window.localStorage.getItem(k);
        if (val) {
          const parsed = JSON.parse(val);
          if (parsed?.access_token || parsed?.user) return true;
        }
      }
    }
  } catch (_) {
    return false;
  }
  return false;
}

export default function SmarterMobileStickyCta() {
  const router = useRouter();
  const [visible, setVisible] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  const pathname = router?.pathname || '';
  const isEligible = ELIGIBLE_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));

  useEffect(() => {
    if (typeof window === 'undefined' || !isEligible) return;
    if (hasLocalSession()) return;
    try {
      if (window.sessionStorage.getItem(DISMISS_KEY) === '1') {
        setDismissed(true);
        return;
      }
    } catch (_) {
      /* ignore */
    }

    const onScroll = () => {
      const isMobile = window.innerWidth <= 768;
      if (isMobile && window.scrollY >= 480) {
        setVisible(true);
      } else {
        setVisible(false);
      }
    };

    const syncAuth = () => {
      if (hasLocalSession()) {
        setVisible(false);
        setDismissed(true);
      }
    };

    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    window.addEventListener('storage', syncAuth);
    window.addEventListener('smarter-auth-changed', syncAuth);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      window.removeEventListener('storage', syncAuth);
      window.removeEventListener('smarter-auth-changed', syncAuth);
    };
  }, [isEligible]);

  if (!isEligible || dismissed || !visible) return null;

  const handleOpen = () => {
    trackSeoFunnelEvent('mobile_sticky_cta_click', { path: pathname });
    openQuickSignup({
      source: 'mobile-sticky-cta',
      redirectPath: router?.asPath || pathname || '/hub',
      unlockKey: 'mobile-sticky-vip',
    });
  };

  const handleDismiss = () => {
    setDismissed(true);
    try {
      window.sessionStorage.setItem(DISMISS_KEY, '1');
    } catch (_) {
      /* ignore */
    }
  };

  return (
    <div
      role="region"
      aria-label="Free Account Signup Bar"
      data-testid="smarter-mobile-sticky-cta"
      style={{
        position: 'fixed',
        left: 10,
        right: 10,
        bottom: 'calc(10px + env(safe-area-inset-bottom, 0px))',
        zIndex: 9980,
        background: '#081828',
        border: '1px solid rgba(0, 212, 255, 0.55)',
        borderRadius: 0,
        padding: '10px 12px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 10,
        boxShadow: '0 8px 24px rgba(0, 0, 0, 0.55)',
      }}
    >
      <button
        type="button"
        onClick={handleOpen}
        style={{
          flex: 1,
          minHeight: 44,
          padding: '10px 12px',
          background: '#00d4ff',
          color: '#06101f',
          fontSize: 13,
          fontWeight: 800,
          border: 'none',
          borderRadius: 0,
          cursor: 'pointer',
          textAlign: 'center',
        }}
      >
        Save Progress &amp; Claim 500 Free Diamonds
      </button>
      <button
        type="button"
        onClick={handleDismiss}
        aria-label="Dismiss Mobile Signup Bar"
        style={{
          minWidth: 44,
          minHeight: 44,
          background: 'transparent',
          color: '#94a3b8',
          border: '1px solid rgba(148, 163, 184, 0.35)',
          borderRadius: 0,
          fontSize: 14,
          fontWeight: 800,
          cursor: 'pointer',
        }}
      >
        X
      </button>
    </div>
  );
}
