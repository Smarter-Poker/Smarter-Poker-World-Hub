/**
 * SmarterLocalGeoActionBar (Phase 10A - High-Intent Local Geo Conversion Bar)
 * ===========================================================================
 * Interactive conversion bar for programmatic Poker Near Me state and city
 * directory pages (/hub/poker-near-me/in/[state] and /in/[state]/[city]).
 *
 * House style: #SMARTERDESIGN (0px corners, electric blue/slate chrome,
 * Title Case copy, zero em/en dashes, zero banned gold, zero static analytics).
 */
import { useState } from 'react';
import Link from 'next/link';
import { openQuickSignup } from './SmarterQuickSignupSheet';
import { trackSeoFunnelEvent } from '../../lib/seo/seoFunnelTelemetry';

const SAVED_SPOTS_KEY = 'sp_saved_spots_v1';

function hasStoredAuthSession() {
  if (typeof window === 'undefined') return false;
  try {
    const storage = window.localStorage;
    if (!storage) return false;
    const explicit = storage.getItem('smarter-poker-auth');
    if (explicit) {
      try {
        const parsed = JSON.parse(explicit);
        if (parsed && (parsed.access_token || parsed.user)) return true;
      } catch (_) {
        if (explicit.length > 10) return true;
      }
    }
    for (let i = 0; i < storage.length; i += 1) {
      const key = storage.key(i);
      if (key && /^sb-.*-auth-token$/.test(key)) {
        const raw = storage.getItem(key);
        if (raw && raw !== '{}' && raw !== 'null') return true;
      }
    }
  } catch (_) {
    return false;
  }
  return false;
}

export function persistLocalGeoAlertSpot({ locationLabel, slug, path, venueCount = 0 }) {
  if (typeof window === 'undefined') return null;
  const cleanLabel = String(locationLabel || 'Local Poker Rooms').trim();
  const cleanSlug = String(slug || 'local').trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-');
  const cleanPath = String(path || '/hub/poker-near-me/lobby').trim();
  const countLabel = Number(venueCount) > 0 ? `${venueCount} Listed Poker Rooms` : 'Live Poker Rooms';
  const entry = {
    id: `local-geo-alert-${cleanSlug}`,
    kind: 'local-geo-alert',
    toolSlug: 'local-pnm-geo',
    toolName: `${cleanLabel} Poker Room Alerts`,
    label: `${cleanLabel} Live Poker Alerts`,
    summaryText: `Follow ${countLabel} In ${cleanLabel} For Waitlists, Daily Tournaments, And Peak Cash Action.`,
    venue: cleanLabel,
    path: cleanPath,
    url: cleanPath,
    savedAt: new Date().toISOString(),
  };
  try {
    const raw = window.localStorage.getItem(SAVED_SPOTS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    const list = Array.isArray(parsed) ? parsed : [];
    const next = [entry, ...list.filter((item) => item && item.id !== entry.id)].slice(0, 25);
    window.localStorage.setItem(SAVED_SPOTS_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent('sp:saved-spots-updated', { detail: { count: next.length, entry } }));
  } catch (_) {
    /* ignore storage restrictions */
  }
  return entry;
}

export default function SmarterLocalGeoActionBar({
  locationLabel,
  slug,
  redirectPath,
  venueCount = 0,
  vertical = 'pnm-city',
}) {
  const [savedNotice, setSavedNotice] = useState(false);
  const cleanLabel = String(locationLabel || 'Local').trim();
  const safePath = String(redirectPath || '/hub/poker-near-me/lobby').trim();
  const countPhrase = Number(venueCount) > 0 ? `${venueCount} Listed Rooms` : 'Live Rooms';

  const handleFollowGeoAlerts = () => {
    persistLocalGeoAlertSpot({
      locationLabel: cleanLabel,
      slug,
      path: safePath,
      venueCount,
    });
    trackSeoFunnelEvent('seo_local_action_bar_click', {
      vertical,
      slug: String(slug || 'local'),
      action: 'geo-alert',
    });
    if (typeof window !== 'undefined') {
      try {
        window.dispatchEvent(
          new CustomEvent('sp:peak-utility-pwa', {
            detail: { unlockKey: 'local-pnm-geo', source: vertical },
          })
        );
      } catch (_) {
        /* ignore */
      }
    }

    if (hasStoredAuthSession()) {
      setSavedNotice(true);
      return;
    }

    openQuickSignup({
      unlockKey: 'local-pnm-geo',
      source: vertical,
      redirectPath: safePath,
      eyebrow: `Free ${cleanLabel} Poker Alerts`,
      title: `Follow ${cleanLabel} Poker Rooms Free`,
      subtitle: `Save ${countPhrase} In ${cleanLabel}, Unlock Live Waitlists & Track Your Cash Game Sessions Free.`,
      benefits: [
        `Save Favorite ${cleanLabel} Listed Poker Rooms & Quick Access`,
        'Get Daily Tournament Reminders & Weekend Series Alerts Free',
        'Log Cash & Tournament Sessions In Free Bankroll Manager',
      ],
    });
  };

  return (
    <section
      aria-label={`${cleanLabel} Poker Room Quick Actions`}
      data-testid="pnm-local-geo-action-bar"
      style={{
        background: 'linear-gradient(135deg, #0d1f33 0%, #071324 100%)',
        border: '1px solid #2b4663',
        borderRadius: 0,
        padding: '18px 20px',
        display: 'grid',
        gap: 14,
      }}
    >
      <div style={{ display: 'grid', gap: 4 }}>
        <span
          style={{
            fontSize: 11,
            fontWeight: 800,
            letterSpacing: '0.09em',
            textTransform: 'uppercase',
            color: '#38bdf8',
          }}
        >
          Playing Live In {cleanLabel} Tonight?
        </span>
        <p style={{ margin: 0, fontSize: 14, color: '#cbd5e1', lineHeight: 1.5 }}>
          Save {countPhrase} In {cleanLabel}, Track Weekend Tournament Schedules, And {"Log Tonight's Session"} In Your Free Bankroll Manager.
        </p>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
        <button
          type="button"
          data-testid="pnm-geo-follow-btn"
          onClick={handleFollowGeoAlerts}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            minHeight: 44,
            padding: '10px 16px',
            background: savedNotice ? '#0f2e1f' : '#2563eb',
            border: savedNotice ? '1px solid #22c55e' : '1px solid #38bdf8',
            borderRadius: 0,
            color: savedNotice ? '#4ade80' : '#ffffff',
            fontSize: 13.5,
            fontWeight: 800,
            lineHeight: 1.25,
            textAlign: 'center',
            whiteSpace: 'normal',
            maxWidth: '100%',
            boxSizing: 'border-box',
            cursor: 'pointer',
          }}
        >
          {savedNotice ? `${cleanLabel} Alerts Saved` : `Follow ${cleanLabel} Poker Rooms Free`}
        </button>

        <Link
          href="/hub/bankroll-manager"
          data-testid="pnm-geo-bankroll-cta"
          onClick={() =>
            trackSeoFunnelEvent('seo_local_action_bar_click', {
              vertical,
              slug: String(slug || 'local'),
              action: 'bankroll',
            })
          }
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            minHeight: 44,
            padding: '10px 16px',
            background: '#0b1120',
            border: '1px solid #38bdf8',
            borderRadius: 0,
            color: '#38bdf8',
            fontSize: 13.5,
            fontWeight: 700,
            lineHeight: 1.25,
            textAlign: 'center',
            textDecoration: 'none',
            whiteSpace: 'normal',
            maxWidth: '100%',
            boxSizing: 'border-box',
          }}
        >
          {"Log Tonight's Session Free"}
        </Link>

        <Link
          href="/hub/tournaments/this-weekend"
          data-testid="pnm-geo-weekend-cta"
          onClick={() =>
            trackSeoFunnelEvent('seo_local_action_bar_click', {
              vertical,
              slug: String(slug || 'local'),
              action: 'weekend-tournaments',
            })
          }
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            minHeight: 44,
            padding: '10px 16px',
            background: '#0b1120',
            border: '1px solid rgba(148, 184, 224, 0.35)',
            borderRadius: 0,
            color: '#e2e8f0',
            fontSize: 13.5,
            fontWeight: 700,
            lineHeight: 1.25,
            textAlign: 'center',
            textDecoration: 'none',
            whiteSpace: 'normal',
            maxWidth: '100%',
            boxSizing: 'border-box',
          }}
        >
          Weekend Tournaments Near You
        </Link>
      </div>
    </section>
  );
}
