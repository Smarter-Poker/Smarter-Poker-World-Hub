import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { getAuthUser } from '../../lib/authUtils';

const VISIT_COUNT_KEY = 'sp_seo_visit_count_v1';
const VISIT_COUNTED_SESSION_KEY = 'sp_seo_visit_counted_v1';
const DISMISS_UNTIL_KEY = 'sp_returning_bar_dismissed_until_v1';
const DISMISS_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Returning-Visitor Recognition Bar for logged-out organic visitors.
 * Only renders on a visitor's 2nd+ session so first-time search arrivals stay uncluttered.
 * Enforces a 7-day dismiss cooldown and offers 1-tap signup + KINGS CLUB entry.
 */
export default function SmarterReturningVisitorBar({
  context = 'organic-hub',
  redirectPath = '/hub',
}) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const authUser = getAuthUser();
      if (authUser?.id) return;

      const dismissedUntil = Number(window.localStorage.getItem(DISMISS_UNTIL_KEY) || 0);
      if (dismissedUntil > Date.now()) return;

      let visitCount = Number(window.localStorage.getItem(VISIT_COUNT_KEY) || 0);
      if (window.sessionStorage.getItem(VISIT_COUNTED_SESSION_KEY) !== '1') {
        visitCount += 1;
        window.localStorage.setItem(VISIT_COUNT_KEY, String(visitCount));
        window.sessionStorage.setItem(VISIT_COUNTED_SESSION_KEY, '1');
      }

      if (visitCount >= 2) {
        setVisible(true);
      }
    } catch (_e) {
      // Storage unavailable: fail closed without clutter
    }
  }, []);

  if (!visible) return null;

  const handleDismiss = () => {
    setVisible(false);
    try {
      window.localStorage.setItem(DISMISS_UNTIL_KEY, String(Date.now() + DISMISS_COOLDOWN_MS));
    } catch (_e) {
      // Ignore storage error
    }
  };

  const handleOneTap = () => {
    if (typeof window === 'undefined') return;
    window.dispatchEvent(
      new CustomEvent('sp:open-quick-signup', {
        detail: {
          source: 'returning-visitor-bar',
          context,
          redirectPath,
          title: 'Save Your Poker Rooms, Schedules & 500 Free Diamonds',
        },
      })
    );
  };

  return (
    <aside
      aria-label="Welcome Back To Smarter.Poker"
      data-testid="returning-visitor-bar"
      style={{
        background: 'linear-gradient(135deg, rgba(30, 41, 59, 0.96), rgba(15, 23, 42, 0.98))',
        border: '1px solid rgba(251, 191, 36, 0.45)',
        padding: '14px 16px',
        marginBottom: 18,
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
      }}
    >
      <div style={{ minWidth: 220, flex: '1 1 300px' }}>
        <div
          style={{
            fontSize: 11,
            fontWeight: 800,
            letterSpacing: '0.07em',
            textTransform: 'uppercase',
            color: '#fbbf24',
            marginBottom: 3,
          }}
        >
          Welcome Back To Smarter.Poker
        </div>
        <div style={{ fontSize: 14, fontWeight: 700, color: '#f8fafc', lineHeight: 1.4 }}>
          Save Your Favorite Poker Rooms, Nightly Schedules, 107 GTO Games &amp; 500 Free Diamonds In One Tap.
        </div>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
        <button
          type="button"
          onClick={handleOneTap}
          data-testid="returning-visitor-one-tap-btn"
          style={{
            background: '#fbbf24',
            color: '#0f172a',
            border: 'none',
            fontWeight: 800,
            fontSize: 13,
            padding: '9px 14px',
            cursor: 'pointer',
          }}
        >
          Continue Free In 1 Tap
        </button>
        <Link
          href="/auth/signup?redirect=%2Fhub%2Fclub-arena&src=returning-visitor-kings-club"
          data-testid="returning-visitor-kings-club-link"
          style={{
            background: 'rgba(15, 23, 42, 0.85)',
            border: '1px solid rgba(251, 191, 36, 0.45)',
            color: '#fde68a',
            fontWeight: 700,
            fontSize: 13,
            padding: '8px 13px',
            textDecoration: 'none',
            display: 'inline-block',
          }}
        >
          Join KINGS CLUB
        </Link>
        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Dismiss Returning Visitor Bar"
          style={{
            background: 'transparent',
            border: '1px solid rgba(148, 163, 184, 0.3)',
            color: '#94a3b8',
            fontSize: 12,
            fontWeight: 700,
            padding: '8px 10px',
            cursor: 'pointer',
          }}
        >
          Not Now
        </button>
      </div>
    </aside>
  );
}
