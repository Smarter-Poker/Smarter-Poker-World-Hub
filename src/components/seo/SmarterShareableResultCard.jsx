import React, { useEffect, useRef, useState } from 'react';
import { trackSeoFunnelEvent } from '../../lib/seo/seoFunnelTelemetry';

/**
 * Shareable Result Card Bar for Poker Tools & Daily GTO Spot.
 * Builds a clean UTM-attributed canonical link for 1-click Copy Link or X/Native Share,
 * plus a 1-tap signup CTA to save streaks and unlock 500 Free Diamonds.
 */
export default function SmarterShareableResultCard({
  path = '/daily-spot',
  campaignSlug = 'daily-gto-spot',
  title = 'Share Today\'s GTO Spot & Challenge Your Study Group',
  shareText = 'Can You Beat Today\'s Live GTO Poker Spot On Smarter.Poker?',
  ctaLabel = 'Save Your Streak & Get 500 Free Diamonds',
}) {
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const buildShareUrl = () => {
    const cleanPath = String(path || '/daily-spot').startsWith('/') ? path : `/${path}`;
    const cleanCampaign = String(campaignSlug || 'daily-gto-spot')
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .slice(0, 48);
    return `https://smarter.poker${cleanPath}?utm_source=share&utm_medium=result_card&utm_campaign=${encodeURIComponent(cleanCampaign)}`;
  };

  const handleCopyLink = async () => {
    const url = buildShareUrl();
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
      } else if (typeof document !== 'undefined') {
        const input = document.createElement('input');
        input.value = url;
        document.body.appendChild(input);
        input.select();
        document.execCommand('copy');
        document.body.removeChild(input);
      }
      setCopied(true);
      trackSeoFunnelEvent('seo_result_card_shared', { method: 'copy', campaign: campaignSlug, path });
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('sp:seo-tool-engaged', { detail: { tool: campaignSlug, action: 'copy-share' } }));
      }
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopied(false), 2500);
    } catch (_e) {
      // Clipboard blocked
    }
  };

  const handleNativeOrXShare = async () => {
    const url = buildShareUrl();
    trackSeoFunnelEvent('seo_result_card_shared', { method: 'share', campaign: campaignSlug, path });
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('sp:seo-tool-engaged', { detail: { tool: campaignSlug, action: 'social-share' } }));
    }
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: shareText, text: shareText, url });
        return;
      } catch (_e) {
        // User cancelled or native share unavailable; fall through to X intent
      }
    }
    if (typeof window !== 'undefined') {
      const intent = `https://x.com/intent/tweet?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(url)}`;
      window.open(intent, '_blank', 'noopener,noreferrer');
    }
  };

  const handleSaveStreak = () => {
    if (typeof window === 'undefined') return;
    trackSeoFunnelEvent('seo_result_card_cta_clicked', { campaign: campaignSlug, path });
    window.dispatchEvent(
      new CustomEvent('sp:open-quick-signup', {
        detail: {
          source: 'shareable-result-card',
          unlockKey: campaignSlug,
          context: campaignSlug,
          redirectPath: path,
          title: ctaLabel,
        },
      })
    );
  };

  return (
    <section
      aria-label={title}
      data-testid="shareable-result-card"
      style={{
        background: 'linear-gradient(135deg, rgba(15, 23, 42, 0.94), rgba(30, 41, 59, 0.92))',
        border: '1px solid rgba(56, 189, 248, 0.35)',
        padding: '16px 18px',
        margin: '20px 0',
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
      }}
    >
      <div style={{ minWidth: 220, flex: '1 1 280px' }}>
        <div
          style={{
            fontSize: 11,
            fontWeight: 800,
            letterSpacing: '0.08em',
            textTransform: 'uppercase',
            color: '#38bdf8',
            marginBottom: 4,
          }}
        >
          Challenge A Friend
        </div>
        <div style={{ fontSize: 15, fontWeight: 800, color: '#f8fafc', lineHeight: 1.35 }}>
          {title}
        </div>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
        <button
          type="button"
          onClick={handleCopyLink}
          data-testid="share-result-copy-btn"
          style={{
            background: '#0ea5e9',
            color: '#04121f',
            border: 'none',
            fontWeight: 800,
            fontSize: 13,
            padding: '9px 14px',
            cursor: 'pointer',
          }}
        >
          {copied ? 'Link Copied!' : 'Copy Challenge Link'}
        </button>
        <button
          type="button"
          onClick={handleNativeOrXShare}
          data-testid="share-result-x-btn"
          style={{
            background: 'rgba(15, 23, 42, 0.9)',
            border: '1px solid rgba(56, 189, 248, 0.45)',
            color: '#e2e8f0',
            fontWeight: 700,
            fontSize: 13,
            padding: '8px 13px',
            cursor: 'pointer',
          }}
        >
          Share Result
        </button>
        <button
          type="button"
          onClick={handleSaveStreak}
          data-testid="share-result-signup-btn"
          style={{
            background: 'rgba(16, 185, 129, 0.16)',
            border: '1px solid rgba(52, 211, 153, 0.5)',
            color: '#6ee7b7',
            fontWeight: 800,
            fontSize: 13,
            padding: '8px 13px',
            cursor: 'pointer',
          }}
        >
          {ctaLabel}
        </button>
      </div>
    </section>
  );
}
