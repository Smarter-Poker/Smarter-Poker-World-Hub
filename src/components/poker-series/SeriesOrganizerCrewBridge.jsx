import React, { useMemo } from 'react';
import Link from 'next/link';

function sanitizeCampaignToken(raw) {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
}

function buildSeriesBridgeHref(basePath, { campaign, surface, city, state }) {
  const params = new URLSearchParams();
  params.set('utm_source', 'world_hub_internal');
  params.set('utm_medium', 'series_bridge');
  if (campaign) params.set('utm_campaign', campaign);
  if (surface && surface !== 'series_bridge') params.set('utm_content', surface);
  if (city) params.set('city', city);
  if (state) params.set('state', state);
  return `${basePath}?${params.toString()}`;
}

export default function SeriesOrganizerCrewBridge({
  seriesSlug = '',
  seriesName = '',
  city = '',
  state = '',
  surface = 'series_bridge',
} = {}) {
  const cleanCity = String(city || '').trim().slice(0, 60);
  const cleanState = String(state || '').trim().toUpperCase().slice(0, 2);
  const cleanSurface = sanitizeCampaignToken(surface) || 'series_bridge';
  const cleanCampaign =
    sanitizeCampaignToken(seriesSlug) ||
    sanitizeCampaignToken(seriesName) ||
    cleanSurface;

  const homeGameHref = useMemo(
    () =>
      buildSeriesBridgeHref('/start/home-game', {
        campaign: cleanCampaign,
        surface: cleanSurface,
        city: cleanCity,
        state: cleanState,
      }),
    [cleanCampaign, cleanSurface, cleanCity, cleanState]
  );

  const charityHref = useMemo(
    () =>
      buildSeriesBridgeHref('/start/charity-poker', {
        campaign: cleanCampaign,
        surface: cleanSurface,
        city: cleanCity,
        state: cleanState,
      }),
    [cleanCampaign, cleanSurface, cleanCity, cleanState]
  );

  return (
    <section
      aria-label="Poker Series Crew And Side-Event Organizer Kit"
      data-testid="series-organizer-crew-bridge"
      style={{
        background: '#081121',
        border: '1px solid rgba(56, 189, 248, 0.36)',
        borderRadius: 0,
        padding: '18px 20px',
        margin: '18px auto',
        width: '100%',
        maxWidth: '100%',
        boxSizing: 'border-box',
        display: 'grid',
        gap: '12px',
        color: '#f8fafc',
      }}
    >
      <div style={{ display: 'grid', gap: '4px', minWidth: 0 }}>
        <div
          style={{
            fontSize: '12px',
            fontWeight: 800,
            letterSpacing: '0.06em',
            color: '#38bdf8',
          }}
        >
          No-Cost Festival Crew &amp; Side-Event Organizer Kit
        </div>
        <h2
          style={{
            margin: 0,
            fontSize: '18px',
            fontWeight: 800,
            lineHeight: 1.35,
            color: '#f8fafc',
          }}
        >
          Traveling With A Crew Or Running A Charity / Satellite Side-Event?
        </h2>
        <p
          style={{
            margin: 0,
            fontSize: '13.5px',
            lineHeight: 1.55,
            color: '#cbd5e1',
          }}
        >
          Spin Up A Hotel-Suite Home Game TV Blind Clock With Printable QR Table-Tents Or Launch A Verified Charity Gala And Satellite Side-Event Page In Under 60 Seconds.
        </p>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}>
        <Link
          href={homeGameHref}
          prefetch={false}
          data-testid="series-bridge-home-game-cta"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            minHeight: '44px',
            padding: '0 16px',
            background: '#1d4ed8',
            border: '1px solid #38bdf8',
            borderRadius: 0,
            color: '#f8fafc',
            fontSize: '13.5px',
            fontWeight: 800,
            textDecoration: 'none',
          }}
        >
          Launch Crew Home Game Clock &amp; QR Kit
        </Link>
        <Link
          href={charityHref}
          prefetch={false}
          data-testid="series-bridge-charity-cta"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            minHeight: '44px',
            padding: '0 16px',
            background: '#0a1a2b',
            border: '1px solid rgba(56, 189, 248, 0.45)',
            borderRadius: 0,
            color: '#38bdf8',
            fontSize: '13.5px',
            fontWeight: 800,
            textDecoration: 'none',
          }}
        >
          Plan Charity Or Satellite Side-Event
        </Link>
      </div>
    </section>
  );
}
