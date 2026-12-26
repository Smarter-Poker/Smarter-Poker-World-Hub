import React, { useEffect, useRef, useState } from 'react';
import { getAuthUser } from '../../lib/authUtils';
import { trackSeoFunnelEvent } from '../../lib/seo/seoFunnelTelemetry';

const QUICK_SIGNUP_STATE_EVENT = 'sp:quick-signup-state';
const DISMISS_UNTIL_KEY = 'sp_mobile_sticky_dismissed_until_v1';
const DISMISS_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;
const SCROLL_THRESHOLD_PX = 260;

/**
 * Mobile-First Dismissible Bottom Sticky CTA for logged-out organic visitors.
 * - Renders only on mobile viewports (< 768px) after scrolling >= 260px.
 * - Respects signed-in state, 7-day dismiss cooldown, and active QuickSignupSheet.
 * - Zero em-dashes, sharp 0px #SMARTERDESIGN geometry, >= 44px tap targets.
 */
export default function SmarterMobileStickyCta({
  context = 'mobile-sticky',
  redirectPath = '/hub',
  label = 'Unlock Free Poker Tools & 500 Diamonds',
  ctaText = 'Start Free',
}) {
  const [visible, setVisible] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const quickSignupOpenRef = useRef(false);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    try {
      const authUser = getAuthUser();
      if (authUser?.id) return undefined;
      const until = Number(window.localStorage.getItem(DISMISS_UNTIL_KEY) || 0);
      if (until > Date.now()) {
        setDismissed(true);
        return undefined;
      }
    } catch (_e) {
      return undefined;
    }

    const evaluate = () => {
      if (quickSignupOpenRef.current) {
        setVisible(false);
        return;
      }
      const isMobile = window.innerWidth < 768;
      const scrolled = window.scrollY >= SCROLL_THRESHOLD_PX;
      setVisible(isMobile && scrolled);
    };

    const onQuickSignupState = (event) => {
      quickSignupOpenRef.current = Boolean(event?.detail?.open);
      evaluate();
    };

    evaluate();
    window.addEventListener('scroll', evaluate, { passive: true });
    window.addEventListener('resize', evaluate, { passive: true });
    window.addEventListener(QUICK_SIGNUP_STATE_EVENT, onQuickSignupState);
    return () => {
      window.removeEventListener('scroll', evaluate);
      window.removeEventListener('resize', evaluate);
      window.removeEventListener(QUICK_SIGNUP_STATE_EVENT, onQuickSignupState);
    };
  }, []);

  if (dismissed || !visible) return null;

  const handleDismiss = () => {
    setDismissed(true);
    setVisible(false);
    trackSeoFunnelEvent('seo_mobile_sticky_dismissed', { context });
    try {
      window.localStorage.setItem(DISMISS_UNTIL_KEY, String(Date.now() + DISMISS_COOLDOWN_MS));
    } catch (_e) {
      // Ignore storage error
    }
  };

  const handleCta = () => {
    trackSeoFunnelEvent('seo_mobile_sticky_cta_clicked', { context, redirect_path: redirectPath });
    if (typeof window === 'undefined') return;
    window.dispatchEvent(
      new CustomEvent('sp:open-quick-signup', {
        detail: {
          source: 'mobile-sticky-cta',
          unlockKey: context,
          context,
          redirectPath,
          title: label,
        },
      })
    );
  };

  return (
    <aside
      aria-label={label}
      data-testid="mobile-sticky-cta"
      style={{
        position: 'fixed',
        left: 0,
        right: 0,
        bottom: 0,
        zIndex: 9920,
        background: 'rgba(6, 16, 31, 0.96)',
        borderTop: '1px solid rgba(56, 189, 248, 0.5)',
        padding: '10px 12px',
        paddingBottom: 'calc(10px + env(safe-area-inset-bottom, 0px))',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 10,
        boxShadow: '0 -8px 28px rgba(0, 0, 0, 0.55)',
      }}
    >
      <div style={{ fontSize: 12.5, fontWeight: 700, color: '#f8fafc', lineHeight: 1.3, flex: 1 }}>
        {label}
      </div>
      <button
        type="button"
        onClick={handleCta}
        data-testid="mobile-sticky-cta-btn"
        style={{
          minHeight: 44,
          padding: '0 14px',
          background: '#00d4ff',
          color: '#04101d',
          border: 'none',
          fontWeight: 800,
          fontSize: 13,
          cursor: 'pointer',
          whiteSpace: 'nowrap',
        }}
      >
        {ctaText}
      </button>
      <button
        type="button"
        onClick={handleDismiss}
        aria-label="Dismiss Bottom Bar"
        data-testid="mobile-sticky-dismiss-btn"
        style={{
          minWidth: 36,
          minHeight: 44,
          background: 'transparent',
          border: '1px solid rgba(148, 163, 184, 0.35)',
          color: '#94a3b8',
          fontWeight: 700,
          fontSize: 14,
          cursor: 'pointer',
        }}
      >
        X
      </button>
    </aside>
  );
}
