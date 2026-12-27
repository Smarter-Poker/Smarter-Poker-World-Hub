import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { trackSeoFunnelEvent } from '../../lib/seo/seoFunnelTelemetry';
import { US_STATE_REGISTRY, dailyTournamentsStatePath } from '../../lib/seo/usDailyTournamentStates.mjs';

const GEO_SESSION_KEY = 'sp_edge_geo_v1';

const STATE_BY_CODE = new Map(
  US_STATE_REGISTRY.map((entry) => [String(entry.code || '').toUpperCase(), entry])
);

function readCachedGeo() {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(GEO_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && typeof parsed.region === 'string') {
      return parsed;
    }
  } catch (_e) {
    // Storage unavailable
  }
  return null;
}

function writeCachedGeo(geo) {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(GEO_SESSION_KEY, JSON.stringify(geo));
  } catch (_e) {
    // Storage unavailable
  }
}

/**
 * Vercel Edge Geo-Personalized "Near You Tonight" Strip.
 * Fetches visitor region/city from /api/seo/referral-stats?geo=1 (private, no-store)
 * so SSR SEO pages retain full CDN s-maxage caching without cross-user cache poisoning.
 */
export default function SmarterGeoNearYouStrip({ mode = 'daily-tournaments' }) {
  const [geo, setGeo] = useState(null);

  useEffect(() => {
    let cancelled = false;
    const cached = readCachedGeo();
    if (cached) {
      setGeo(cached);
      return undefined;
    }

    fetch('/api/seo/referral-stats?geo=1', {
      method: 'GET',
      credentials: 'omit',
      headers: { Accept: 'application/json' },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data || !data.ok) return;
        const nextGeo = {
          country: String(data.country || '').toUpperCase(),
          region: String(data.region || '').toUpperCase(),
          city: String(data.city || '').trim(),
        };
        writeCachedGeo(nextGeo);
        setGeo(nextGeo);
      })
      .catch(() => {
        // Fail open: render nothing when geo lookup is unavailable
      });

    return () => {
      cancelled = true;
    };
  }, []);

  if (!geo || geo.country !== 'US' || !geo.region) return null;
  const stateEntry = STATE_BY_CODE.get(geo.region);
  if (!stateEntry) return null;

  const stateName = stateEntry.name;
  const stateSlug = stateEntry.slug;
  const locationLabel = geo.city ? `${geo.city}, ${stateName}` : stateName;
  const dailyStateHref = dailyTournamentsStatePath(stateSlug);
  const stateRoomsHref = `/poker-rooms/states/${stateSlug}`;
  const isRoomsMode = mode === 'poker-rooms';
  const redirectPath = isRoomsMode ? stateRoomsHref : dailyStateHref;

  const handleUnlockClick = () => {
    if (typeof window === 'undefined') return;
    const tag = `${mode}-${stateSlug}`;
    trackSeoFunnelEvent('seo_geo_strip_cta_clicked', { mode, state: stateSlug, unlock_key: tag });
    window.dispatchEvent(
      new CustomEvent('sp:open-quick-signup', {
        detail: {
          source: 'geo-near-you-strip',
          unlockKey: tag,
          context: tag,
          redirectPath,
          title: isRoomsMode
            ? `Save ${stateName} Poker Rooms Free`
            : `Unlock Free ${stateName} Tournament Alerts`,
        },
      })
    );
  };

  return (
    <section
      aria-label={`Live Poker Near ${locationLabel}`}
      data-testid="geo-near-you-strip"
      style={{
        background: 'linear-gradient(135deg, rgba(14, 116, 144, 0.22), rgba(15, 23, 42, 0.92))',
        border: '1px solid rgba(56, 189, 248, 0.45)',
        padding: '16px 18px',
        marginBottom: 20,
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 14,
      }}
    >
      <div style={{ minWidth: 220, flex: '1 1 320px' }}>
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
          Live Near You Tonight
        </div>
        <div style={{ fontSize: 17, fontWeight: 800, color: '#f8fafc', marginBottom: 4 }}>
          {isRoomsMode
            ? `Live Poker Rooms Near ${locationLabel}`
            : `Daily & Nightly Poker Tournaments Near ${locationLabel}`}
        </div>
        <div style={{ fontSize: 13, color: '#cbd5e1', lineHeight: 1.45 }}>
          {isRoomsMode
            ? `Jump Straight To ${stateName} Legal Cardrooms, Rake Rules, And Tonight's Live Tournament Schedules.`
            : `Browse Active ${stateName} Buy-Ins, Start Times, And Guaranteed Prize Pools Updated Daily.`}
        </div>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
        <Link
          href={isRoomsMode ? stateRoomsHref : dailyStateHref}
          style={{
            background: '#0ea5e9',
            color: '#04121f',
            fontWeight: 800,
            fontSize: 13,
            padding: '10px 14px',
            textDecoration: 'none',
            display: 'inline-block',
          }}
        >
          {isRoomsMode ? `Open ${stateName} Poker Rooms` : `View ${stateName} Tournaments`}
        </Link>
        <Link
          href={isRoomsMode ? dailyStateHref : '/daily-tournaments/tonight'}
          style={{
            background: 'rgba(15, 23, 42, 0.9)',
            border: '1px solid rgba(56, 189, 248, 0.4)',
            color: '#e2e8f0',
            fontWeight: 700,
            fontSize: 13,
            padding: '9px 14px',
            textDecoration: 'none',
            display: 'inline-block',
          }}
        >
          {isRoomsMode ? `${stateName} Daily Schedules` : 'Tournaments Tonight'}
        </Link>
        <button
          type="button"
          onClick={handleUnlockClick}
          data-testid="geo-near-you-unlock-btn"
          style={{
            background: 'rgba(16, 185, 129, 0.16)',
            border: '1px solid rgba(52, 211, 153, 0.5)',
            color: '#6ee7b7',
            fontWeight: 800,
            fontSize: 13,
            padding: '9px 14px',
            cursor: 'pointer',
          }}
        >
          {isRoomsMode ? `Save ${stateName} Rooms Free` : `Unlock Free ${stateName} Alerts`}
        </button>
      </div>
    </section>
  );
}
