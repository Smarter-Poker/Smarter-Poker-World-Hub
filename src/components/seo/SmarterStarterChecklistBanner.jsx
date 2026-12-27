import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import styles from './SmarterStarterChecklistBanner.module.css';
import { useRouter } from 'next/router';
import { trackSeoFunnelEvent } from '../../lib/seo/seoFunnelTelemetry';

const STORAGE_KEY = 'sp_starter_checklist_v1';
const DISMISS_KEY = 'sp_starter_checklist_dismissed_v1';
const EXCLUDED_PREFIXES = ['/auth', '/admin'];
/* The VIP pages ask for one thing, and this box sat on the button that does it.
   The other floating prompt (SmarterEngagedConversionPrompt) stays off them too. */
const HIDDEN_PREFIXES = ['/hub/vip-membership'];

const STARTER_STEPS = [
  {
    id: 'daily_spot',
    label: 'Solve Today\'s Free Daily GTO Spot',
    href: '/daily-spot',
    matchPrefix: '/daily-spot',
  },
  {
    id: 'local_tournaments',
    label: 'Explore Tonight\'s Local Poker Tournaments',
    href: '/daily-tournaments',
    matchPrefix: '/daily-tournaments',
  },
  {
    id: 'poker_academy',
    label: 'Start Lesson 1 In Free Poker Academy',
    href: '/hub/poker-academy',
    matchPrefix: '/hub/poker-academy',
  },
];

function hasSignedInSession() {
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

export default function SmarterStarterChecklistBanner() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [collapsed, setCollapsed] = useState(true);
  const [dismissed, setDismissed] = useState(false);
  const [completedIds, setCompletedIds] = useState([]);
  const [hasKingsClubBanner, setHasKingsClubBanner] = useState(false);

  const pathname = router?.pathname || '';
  const isExcluded = EXCLUDED_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const syncBanner = () => {
      setHasKingsClubBanner(document.documentElement?.dataset?.kingsClubBanner === '1');
    };
    syncBanner();
    window.addEventListener('smarter-kings-club-banner-change', syncBanner);
    return () => window.removeEventListener('smarter-kings-club-banner-change', syncBanner);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || isExcluded) return;
    const syncChecklist = () => {
      if (!hasSignedInSession()) {
        setReady(false);
        return;
      }
      try {
        if (window.localStorage.getItem(DISMISS_KEY) === '1') {
          setDismissed(true);
          return;
        }
        const raw = window.localStorage.getItem(STORAGE_KEY);
        const saved = raw ? JSON.parse(raw) : [];
        const next = Array.isArray(saved) ? [...saved] : [];

        for (const step of STARTER_STEPS) {
          if (
            (pathname === step.matchPrefix || pathname.startsWith(`${step.matchPrefix}/`)) &&
            !next.includes(step.id)
          ) {
            next.push(step.id);
          }
        }

        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        setCompletedIds(next);
        setReady(true);
      } catch (_) {
        /* non-blocking */
      }
    };
    syncChecklist();
    window.addEventListener('storage', syncChecklist);
    window.addEventListener('smarter-auth-changed', syncChecklist);
    return () => {
      window.removeEventListener('storage', syncChecklist);
      window.removeEventListener('smarter-auth-changed', syncChecklist);
    };
  }, [pathname, isExcluded]);

  const isHidden = HIDDEN_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  if (isExcluded || isHidden || !ready || dismissed) return null;
  if (completedIds.length >= STARTER_STEPS.length) return null;

  const handleDismiss = () => {
    setDismissed(true);
    try {
      window.localStorage.setItem(DISMISS_KEY, '1');
    } catch (_) {
      /* ignore */
    }
  };

  return (
    <aside
      className={styles.checklist}
      aria-label="Smarter.Poker 3-Step Starter Checklist"
      data-testid="smarter-starter-checklist"
      style={{
        fontFamily: 'system-ui, sans-serif',
        position: 'fixed',
        right: 14,
        bottom: hasKingsClubBanner
          ? 'calc(96px + env(safe-area-inset-bottom, 0px))'
          : 'calc(14px + env(safe-area-inset-bottom, 0px))',
        zIndex: 9975,
        width: collapsed ? 'auto' : 310,
        maxWidth: 'calc(100vw - 28px)',
        background: '#081828',
        border: '1px solid rgba(56, 189, 248, 0.45)',
        borderRadius: 0,
        boxShadow: '0 8px 26px rgba(0, 0, 0, 0.5)',
        color: '#f1f5f9',
      }}
    >
      {collapsed ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px' }}>
          <button
            type="button"
            onClick={() => setCollapsed(false)}
            style={{
              background: 'transparent',
              border: 'none',
              color: '#00d4ff',
              fontSize: 12.5,
              fontWeight: 800,
              cursor: 'pointer',
              padding: 0,
            }}
          >
            Starter Checklist ({completedIds.length}/{STARTER_STEPS.length})
          </button>
          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Dismiss Starter Checklist"
            style={{
              background: 'transparent',
              border: 'none',
              color: '#94a3b8',
              fontSize: 12,
              fontWeight: 800,
              cursor: 'pointer',
              padding: '0 4px',
            }}
          >
            X
          </button>
        </div>
      ) : (
        <div style={{ padding: '12px 14px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
            <span style={{ fontSize: 12, fontWeight: 800, color: '#00d4ff', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
              Starter Checklist ({completedIds.length}/{STARTER_STEPS.length})
            </span>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                onClick={() => setCollapsed(true)}
                style={{ background: 'transparent', border: 'none', color: '#94a3b8', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}
              >
                Hide
              </button>
              <button
                type="button"
                onClick={handleDismiss}
                aria-label="Dismiss Starter Checklist"
                style={{ background: 'transparent', border: 'none', color: '#94a3b8', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}
              >
                X
              </button>
            </div>
          </div>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
            {STARTER_STEPS.map((step) => {
              const done = completedIds.includes(step.id);
              return (
                <li key={step.id}>
                  <Link
                    href={step.href}
                    onClick={() => trackSeoFunnelEvent('starter_checklist_step_click', { stepId: step.id })}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      padding: '8px 10px',
                      background: done ? 'rgba(16, 185, 129, 0.14)' : '#050f1a',
                      border: `1px solid ${done ? 'rgba(52, 211, 153, 0.45)' : '#1e293b'}`,
                      color: done ? '#86efac' : '#e2e8f0',
                      fontSize: 12.5,
                      fontWeight: 700,
                      textDecoration: done ? 'line-through' : 'none',
                    }}
                  >
                    <span>{done ? '[Done]' : '[Go]'}</span>
                    <span>{step.label}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </aside>
  );
}
