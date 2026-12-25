import React, { useEffect, useRef, useState } from 'react';
import { getAuthUser } from '../../lib/authUtils';
import { trackSeoFunnelEvent } from '../../lib/seo/seoFunnelTelemetry';

const QUICK_SIGNUP_STATE_EVENT = 'sp:quick-signup-state';
const SESSION_SHOWN_KEY = 'sp_exit_intent_shown_v1';
const DISMISS_UNTIL_KEY = 'sp_exit_intent_dismissed_until_v1';
const DISMISS_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;
const MIN_ENGAGEMENT_MS = 6000;

/**
 * Respectful 1x/7-Day Exit-Intent Offer Modal for logged-out organic visitors.
 * - Never auto-fires on load (requires >= 6 seconds on page + top-viewport mouseleave).
 * - Enforces once-per-session and 7-day dismiss cooldown in localStorage.
 * - Offers 1-Tap Quick Signup + 500 Free Diamonds + KINGS CLUB entry.
 */
export default function SmarterExitIntentOffer({
  context = 'organic-hub',
  redirectPath = '/hub',
  headline = 'Before You Go: Claim 500 Free Diamonds & Save Your Poker Tools',
  subline = 'Create Your Free Account To Save Favorite Poker Rooms, Nightly Tournament Alerts & Join KINGS CLUB.',
}) {
  const [open, setOpen] = useState(false);
  const readyAtRef = useRef(0);
  const quickSignupOpenRef = useRef(false);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return undefined;
    try {
      const authUser = getAuthUser();
      if (authUser?.id) return undefined;
      if (window.sessionStorage.getItem(SESSION_SHOWN_KEY) === '1') return undefined;
      const dismissedUntil = Number(window.localStorage.getItem(DISMISS_UNTIL_KEY) || 0);
      if (dismissedUntil > Date.now()) return undefined;
    } catch (_e) {
      return undefined;
    }

    readyAtRef.current = Date.now() + MIN_ENGAGEMENT_MS;

    const onQuickSignupState = (event) => {
      quickSignupOpenRef.current = Boolean(event?.detail?.open);
    };

    const onMouseOut = (event) => {
      if (quickSignupOpenRef.current) return;
      if (Date.now() < readyAtRef.current) return;
      if (event.relatedTarget || event.toElement) return;
      if (typeof event.clientY === 'number' && event.clientY > 4) return;
      try {
        if (window.sessionStorage.getItem(SESSION_SHOWN_KEY) === '1') return;
        window.sessionStorage.setItem(SESSION_SHOWN_KEY, '1');
      } catch (_e) {
        // Ignore storage error
      }
      trackSeoFunnelEvent('seo_exit_intent_shown', { context, redirect_path: redirectPath });
      setOpen(true);
    };

    window.addEventListener(QUICK_SIGNUP_STATE_EVENT, onQuickSignupState);
    document.addEventListener('mouseout', onMouseOut);
    return () => {
      window.removeEventListener(QUICK_SIGNUP_STATE_EVENT, onQuickSignupState);
      document.removeEventListener('mouseout', onMouseOut);
    };
  }, [context, redirectPath]);

  useEffect(() => {
    if (!open || typeof window === 'undefined') return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        setOpen(false);
        try {
          window.localStorage.setItem(DISMISS_UNTIL_KEY, String(Date.now() + DISMISS_COOLDOWN_MS));
        } catch (_e) {
          // Ignore storage error
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  if (!open) return null;

  const dismiss = (reason = 'dismissed') => {
    setOpen(false);
    trackSeoFunnelEvent('seo_exit_intent_dismissed', { context, reason });
    try {
      window.localStorage.setItem(DISMISS_UNTIL_KEY, String(Date.now() + DISMISS_COOLDOWN_MS));
    } catch (_e) {
      // Ignore storage error
    }
  };

  const handleOneTap = () => {
    dismiss('primary-cta');
    trackSeoFunnelEvent('seo_exit_intent_cta_clicked', { context, redirect_path: redirectPath });
    if (typeof window === 'undefined') return;
    window.dispatchEvent(
      new CustomEvent('sp:open-quick-signup', {
        detail: {
          source: 'exit-intent-offer',
          unlockKey: context,
          context,
          redirectPath,
          title: headline,
        },
      })
    );
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="sp-exit-intent-heading"
      data-testid="exit-intent-offer-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) dismiss();
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 10050,
        background: 'rgba(2, 6, 23, 0.78)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 460,
          background: 'linear-gradient(150deg, #0b172a, #07101f)',
          border: '1px solid rgba(56, 189, 248, 0.5)',
          padding: '24px 22px',
          boxShadow: '0 24px 64px rgba(0, 0, 0, 0.7)',
          color: '#f8fafc',
        }}
      >
        <div
          style={{
            fontSize: 11,
            fontWeight: 800,
            letterSpacing: '0.08em',
            textTransform: 'uppercase',
            color: '#38bdf8',
            marginBottom: 8,
          }}
        >
          Free Smarter.Poker Account
        </div>
        <h2
          id="sp-exit-intent-heading"
          style={{ margin: '0 0 10px', fontSize: 20, fontWeight: 800, lineHeight: 1.3, color: '#ffffff' }}
        >
          {headline}
        </h2>
        <p style={{ margin: '0 0 18px', fontSize: 14, lineHeight: 1.5, color: '#cbd5e1' }}>
          {subline}
        </p>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <button
            type="button"
            onClick={handleOneTap}
            data-testid="exit-intent-primary-btn"
            style={{
              width: '100%',
              background: '#0ea5e9',
              color: '#04121f',
              border: 'none',
              fontWeight: 800,
              fontSize: 14,
              padding: '12px 16px',
              cursor: 'pointer',
            }}
          >
            Unlock Free In 1 Tap (500 Free Diamonds)
          </button>
          <a
            href="/auth/signup?redirect=%2Fhub%2Fclub-arena&src=exit-intent-kings-club&unlock=kings-club"
            data-testid="exit-intent-kings-club-link"
            onClick={() => dismiss('kings-club-cta')}
            style={{
              width: '100%',
              boxSizing: 'border-box',
              textAlign: 'center',
              background: 'rgba(16, 185, 129, 0.14)',
              border: '1px solid rgba(52, 211, 153, 0.5)',
              color: '#6ee7b7',
              fontWeight: 800,
              fontSize: 13.5,
              padding: '11px 16px',
              textDecoration: 'none',
              display: 'block',
            }}
          >
            Join KINGS CLUB Free In Poker Arena
          </a>
          <button
            type="button"
            onClick={() => dismiss('continue-browsing')}
            data-testid="exit-intent-dismiss-btn"
            style={{
              background: 'transparent',
              border: 'none',
              color: '#94a3b8',
              fontSize: 12.5,
              fontWeight: 600,
              padding: '8px 10px',
              cursor: 'pointer',
            }}
          >
            No Thanks, Continue Browsing
          </button>
        </div>
      </div>
    </div>
  );
}
