import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/router';
import { openQuickSignup } from './SmarterQuickSignupSheet';
import { trackSeoFunnelEvent } from '../../lib/seo/seoFunnelTelemetry';
import styles from './SmarterMobileStickyCta.module.css';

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
  '/research',
  '/freerolls',
  '/guides',
  '/club-commander',
  '/hub/venues',
  '/hub/series',
];

function getContextualMobileCtaLabel(pathname) {
  if (pathname.startsWith('/daily-tournaments')) return "Get Tonight's Guarantee Alerts Free";
  if (pathname.startsWith('/poker-series') || pathname.startsWith('/hub/series')) return 'Track 2027 Series Dates Free';
  if (pathname.startsWith('/poker-rooms') || pathname.startsWith('/hub/venues')) return 'Follow Local Rooms & Alerts Free';
  if (pathname.startsWith('/tools')) return 'Save Calculation & Unlock 52 Tools Free';
  if (pathname.startsWith('/club-commander')) return 'Claim Room & Launch Free Demo';
  if (pathname.startsWith('/freerolls')) return 'Join 5 Free Daily Tournaments';
  return 'Save Progress & Claim 500 Free Diamonds';
}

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

  // Presentation: ./SmarterMobileStickyCta.module.css. A fixed
  // steel bar whose bottom edge sits on top of the fixed footer's dock height
  // (never over the footer, never moving it: CLAUDE.md rule 15), with the
  // cobalt primary action and a labelled 44px dismiss.
  return (
    <div
      role="region"
      aria-label="Free Account Signup Bar"
      data-testid="smarter-mobile-sticky-cta"
      className={'smarterdesign sd-panel ' + styles.bar}
    >
      <button
        type="button"
        onClick={handleOpen}
        className={'sd-button sd-primary ' + styles.action}
      >
        {getContextualMobileCtaLabel(pathname)}
      </button>
      <button
        type="button"
        onClick={handleDismiss}
        aria-label="Dismiss Mobile Signup Bar"
        className={'sd-button ' + styles.dismiss}
        style={{
          minWidth: 44,
          minHeight: 44,
        }}
      >
        X
      </button>
    </div>
  );
}
