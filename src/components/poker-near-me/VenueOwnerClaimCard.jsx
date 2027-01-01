import React, { useState } from 'react';
import Link from 'next/link';
import { trackPnmAttribution } from '../../lib/poker-near-me/attribution';

export function buildVenueJaqkDemoHref(venue) {
  if (!venue || typeof venue !== 'object') return '/commander/demo';
  const params = new URLSearchParams();
  const org = String(venue.name || '').trim().slice(0, 140);
  const city = String(venue.city || '').trim().slice(0, 80);
  const state = String(venue.state || '').trim().toUpperCase();
  const venueSlug = String(venue.slug || venue.id || '').trim().slice(0, 120);
  const rawVenueId = Number(venue.id);
  const rawTables = Number(venue.poker_tables ?? venue.tables_count ?? venue.table_count);

  if (org) params.set('org', org);
  if (city) params.set('city', city);
  if (/^[A-Z]{2}$/.test(state)) params.set('state', state);
  if (venueSlug) params.set('venue', venueSlug);
  if (Number.isInteger(rawVenueId) && rawVenueId > 0) {
    params.set('venueId', String(rawVenueId));
  }
  if (Number.isFinite(rawTables) && rawTables >= 1) {
    params.set('tables', String(Math.min(300, Math.round(rawTables))));
  }

  const qs = params.toString();
  return qs ? `/commander/demo?${qs}` : '/commander/demo';
}

export function buildVenueSelfServeTrialHref(venue) {
  if (!venue || typeof venue !== 'object') return '/commander/register?tier=club';
  const params = new URLSearchParams();
  const tier = String(venue.venue_type || '').toLowerCase().includes('charity')
    ? 'charity'
    : 'club';
  const org = String(venue.name || '').trim().slice(0, 140);
  const city = String(venue.city || '').trim().slice(0, 80);
  const state = String(venue.state || '').trim().toUpperCase();
  const rawTables = Number(venue.poker_tables ?? venue.tables_count ?? venue.table_count);

  params.set('tier', tier);
  if (venue.id !== undefined && venue.id !== null && String(venue.id).trim()) {
    params.set('venue_id', String(venue.id).trim());
  }
  if (org) params.set('org', org);
  if (city) params.set('city', city);
  if (/^[A-Z]{2}$/.test(state)) params.set('state', state);
  if (Number.isFinite(rawTables) && rawTables >= 1) {
    params.set('tables', String(Math.min(300, Math.round(rawTables))));
  }
  params.set('from', 'pnm_venue');
  return `/commander/register?${params.toString()}`;
}

/**
 * B2B Room Owner Growth & Live Embed Preview Card shown on unclaimed poker rooms.
 * Lazy-loaded below the fold on /hub/venues/[id] so it adds zero initial JS weight.
 */
export default function VenueOwnerClaimCard({ venue, views = null }) {
  const [showEmbedPreview, setShowEmbedPreview] = useState(false);
  const [embedTheme, setEmbedTheme] = useState('dark');
  const [embedView, setEmbedView] = useState('both');
  const [embedWidth, setEmbedWidth] = useState('100%');
  const [copiedEmbed, setCopiedEmbed] = useState(false);
  const [playerDemandEmail, setPlayerDemandEmail] = useState('');
  const [playerDemandBusy, setPlayerDemandBusy] = useState(false);
  const [playerDemandError, setPlayerDemandError] = useState('');
  const [playerDemandResult, setPlayerDemandResult] = useState(null);

  if (!venue || venue.venue_type === 'home_game') return null;
  const slugOrId = venue.slug || venue.id;
  if (!slugOrId) return null;

  const embedParams = new URLSearchParams();
  if (embedTheme !== 'dark') embedParams.set('theme', embedTheme);
  if (embedView !== 'both') embedParams.set('view', embedView);
  const qs = embedParams.toString();
  const embedPath = `/embed/poker-venue/${encodeURIComponent(String(slugOrId))}${qs ? `?${qs}` : ''}`;
  const fullEmbedUrl = `https://smarter.poker${embedPath}`;
  const safeTitle = String(venue.name || 'Poker Room').replace(/"/g, '&quot;');
  const embedSnippet = `<iframe src="${fullEmbedUrl}" width="${embedWidth}" height="460" style="border:0;border-radius:12px;" loading="lazy" title="${safeTitle} Live Poker Schedule"></iframe>`;

  const handleCopyEmbed = async () => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(embedSnippet);
        setCopiedEmbed(true);
        setTimeout(() => setCopiedEmbed(false), 3000);
        trackPnmAttribution('embed_copy', {
          surface: 'venue_detail',
          venueId: venue.id,
          target: `${embedTheme}_${embedView}`,
        });
      } else {
        setCopiedEmbed(false);
      }
    } catch {
      setCopiedEmbed(false);
    }
  };

  const handleScrollToClaim = () => {
    trackPnmAttribution('claim_click', {
      surface: 'venue_detail',
      venueId: venue.id,
    });
    if (typeof document === 'undefined') return;
    const target = document.getElementById('venue-contributions-section');
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const recommendedCommanderTier = String(venue.venue_type || '').toLowerCase().includes('charity')
    ? 'charity'
    : 'club';
  const commanderRegisterHref = `/commander/register?venue_id=${encodeURIComponent(String(venue.id))}&tier=${recommendedCommanderTier}&from=pnm_venue`;
  const selfServeTrialHref = buildVenueSelfServeTrialHref(venue);
  const claimVenueHref = `/hub/poker-near-me/claim-venue?venue_id=${encodeURIComponent(String(venue.id))}&from=pnm_venue`;
  const jaqkDemoHref = buildVenueJaqkDemoHref(venue);

  const handlePlayerDemandSubmit = async (e) => {
    e.preventDefault();
    const cleanEmail = playerDemandEmail.trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setPlayerDemandError('Enter A Valid Player Email For Live Game Alerts.');
      return;
    }
    setPlayerDemandBusy(true);
    setPlayerDemandError('');
    try {
      const res = await fetch('/api/growth/capture', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'express_venue_player_demand',
          venueId: venue.id,
          venueSlug: venue.slug || undefined,
          venueName: venue.name || undefined,
          city: venue.city || undefined,
          state: venue.state || undefined,
          email: cleanEmail,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setPlayerDemandError(data.error || 'Unable To Save Live Game Alert Request.');
        return;
      }
      setPlayerDemandResult({
        demandCount: Math.max(1, Number(data.demandCount || 1)),
      });
      trackPnmAttribution('player_demand_optin', {
        surface: 'venue_detail',
        venueId: venue.id,
      });
    } catch {
      setPlayerDemandError('Network Error Saving Live Game Alert Request.');
    } finally {
      setPlayerDemandBusy(false);
    }
  };

  return (
    <section
      aria-label="Manage This Poker Room"
      data-testid="venue-owner-claim-card"
      style={{
        margin: '18px 0',
        padding: '18px 20px',
        borderRadius: '12px',
        border: '1px solid rgba(56, 189, 248, 0.35)',
        background: 'linear-gradient(135deg, rgba(15, 23, 42, 0.92), rgba(12, 74, 110, 0.38))',
        color: '#f8fafc',
      }}
    >
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '14px',
        }}
      >
        <div style={{ flex: '1 1 280px', minWidth: 0 }}>
          <div
            style={{
              fontSize: '12px',
              fontWeight: 700,
              letterSpacing: '0.04em',
              color: '#38bdf8',
              marginBottom: '6px',
            }}
          >
            Room Manager Tools
          </div>
          <h3 style={{ margin: '0 0 6px', fontSize: '18px', fontWeight: 700, color: '#ffffff' }}>
            Is This Your Room?
          </h3>
          <p style={{ margin: 0, fontSize: '13px', lineHeight: 1.5, color: '#cbd5e1' }}>
            Claim {venue.name || 'This Poker Room'} Free To Publish Official Hours, Daily Tournament Schedules,
            Promotions, And Live Cash Game Feeds, Plus Embed A Live Room Widget On Your Website.
          </p>
          {views > 0 && <p data-testid="venue-views" style={{ margin: '8px 0 0', fontSize: '15px', fontWeight: 700, color: '#f8fafc' }}>
            This Page Was Opened {views.toLocaleString('en-US')} Times In The Last 30 Days.
          </p>}
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
          <button
            type="button"
            onClick={handleScrollToClaim}
            style={{
              minHeight: '44px',
              padding: '10px 16px',
              borderRadius: '8px',
              border: '1px solid #38bdf8',
              background: '#0369a1',
              color: '#ffffff',
              fontSize: '13px',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Claim Free Listing
          </button>
          <details className="pnm-about venue-more">
            <summary>More For Room Managers</summary>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '8px' }}>
          <button
            type="button"
            onClick={() => setShowEmbedPreview((prev) => !prev)}
            aria-expanded={showEmbedPreview}
            style={{
              minHeight: '44px',
              padding: '10px 16px',
              borderRadius: '8px',
              border: '1px solid rgba(56, 189, 248, 0.4)',
              background: 'rgba(15, 23, 42, 0.72)',
              color: '#7dd3fc',
              fontSize: '13px',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            {showEmbedPreview ? 'Hide Embed Preview' : 'Preview Live Widget'}
          </button>
          <Link
            href={commanderRegisterHref}
            onClick={() => trackPnmAttribution('commander_register_click', { surface: 'venue_detail', venueId: venue.id, tier: recommendedCommanderTier })}
            style={{
              minHeight: '44px',
              display: 'inline-flex',
              alignItems: 'center',
              padding: '10px 16px',
              borderRadius: '8px',
              border: '1px solid #0ea5e9',
              background: 'rgba(14, 165, 233, 0.2)',
              color: '#e0f2fe',
              fontSize: '13px',
              fontWeight: 700,
              textDecoration: 'none',
            }}
          >
            Launch Club Commander
          </Link>
          <a
            href={jaqkDemoHref}
            data-testid="venue-try-jaqk-demo-link"
            onClick={() => trackPnmAttribution('jaqk_demo_click', { surface: 'venue_detail', venueId: venue.id })}
            style={{
              minHeight: '44px',
              display: 'inline-flex',
              alignItems: 'center',
              padding: '10px 16px',
              borderRadius: '8px',
              border: '1px solid rgba(56, 189, 248, 0.55)',
              background: 'rgba(14, 165, 233, 0.14)',
              color: '#7dd3fc',
              fontSize: '13px',
              fontWeight: 700,
              textDecoration: 'none',
            }}
          >
            Test Live 24/7 Sample Floor
          </a>
          <a
            href={selfServeTrialHref}
            data-testid="venue-self-serve-trial-link"
            onClick={() => trackPnmAttribution('self_serve_trial_click', { surface: 'venue_detail', venueId: venue.id, tier: recommendedCommanderTier })}
            style={{
              minHeight: '44px',
              display: 'inline-flex',
              alignItems: 'center',
              padding: '10px 16px',
              borderRadius: '8px',
              border: '1px solid #7dd3fc',
              background: 'rgba(56, 189, 248, 0.18)',
              color: '#7dd3fc',
              fontSize: '13px',
              fontWeight: 800,
              textDecoration: 'none',
            }}
          >
            Start Free 14-Day Self-Serve Trial
          </a>
          <Link
            href={claimVenueHref}
            onClick={() => trackPnmAttribution('claim_click', { surface: 'venue_detail', venueId: venue.id, target: 'commander_claim' })}
            style={{
              minHeight: '44px',
              display: 'inline-flex',
              alignItems: 'center',
              padding: '10px 16px',
              borderRadius: '8px',
              border: '1px solid rgba(148, 163, 184, 0.35)',
              background: 'transparent',
              color: '#e2e8f0',
              fontSize: '13px',
              fontWeight: 600,
              textDecoration: 'none',
            }}
          >
            Already Have Commander? Claim Listing
          </Link>
          <Link
            href="/club-commander/room-audit"
            style={{
              minHeight: '44px',
              display: 'inline-flex',
              alignItems: 'center',
              padding: '10px 16px',
              borderRadius: '8px',
              border: '1px solid rgba(56, 189, 248, 0.45)',
              background: 'rgba(56, 189, 248, 0.14)',
              color: '#7dd3fc',
              fontSize: '13px',
              fontWeight: 700,
              textDecoration: 'none',
            }}
          >
            Free Room Audit Score
          </Link>
          <Link
            href="/club-commander"
            style={{
              minHeight: '44px',
              display: 'inline-flex',
              alignItems: 'center',
              padding: '10px 16px',
              borderRadius: '8px',
              border: '1px solid rgba(56, 189, 248, 0.35)',
              background: 'transparent',
              color: '#38bdf8',
              fontSize: '13px',
              fontWeight: 600,
              textDecoration: 'none',
            }}
          >
            Explore Club Commander
          </Link>
            </div>
          </details>
        </div>
      </div>

      <div
        data-testid="venue-player-demand-bar"
        style={{
          marginTop: '14px',
          paddingTop: '14px',
          borderTop: '1px solid rgba(56, 189, 248, 0.24)',
          display: 'grid',
          gap: '10px',
        }}
      >
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '8px',
          }}
        >
          <div>
            <div style={{ fontSize: '12px', fontWeight: 800, color: '#7dd3fc' }}>
              Player Waitlist &amp; Tournament Alert Bar
            </div>
            <div style={{ fontSize: '13.5px', fontWeight: 700, color: '#e2e8f0', marginTop: '2px' }}>
              {`Want Live Cash Waitlist & Tournament Alerts From ${venue.name || 'This Poker Room'}?`}
            </div>
          </div>
          {playerDemandResult ? (
            <span
              role="status"
              style={{
                padding: '6px 12px',
                borderRadius: '8px',
                border: '1px solid #7dd3fc',
                background: 'rgba(56, 189, 248, 0.16)',
                color: '#7dd3fc',
                fontSize: '12.5px',
                fontWeight: 800,
              }}
            >
              {`Live Game Alerts Requested · ${playerDemandResult.demandCount} Local ${
                playerDemandResult.demandCount === 1 ? 'Player' : 'Players'
              } Waiting`}
            </span>
          ) : null}
        </div>

        {!playerDemandResult ? (
          <form
            onSubmit={handlePlayerDemandSubmit}
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: '8px',
              alignItems: 'center',
            }}
          >
            <input
              type="email"
              required
              value={playerDemandEmail}
              onChange={(e) => setPlayerDemandEmail(e.target.value)}
              placeholder="Enter Player Email For Live Game Alerts"
              aria-label="Player Email For Live Game Alerts"
              style={{
                flex: '1 1 240px',
                minHeight: '44px',
                padding: '0 12px',
                borderRadius: '8px',
                border: '1px solid rgba(148, 163, 184, 0.35)',
                background: '#0b1220',
                color: '#f8fafc',
                fontSize: '14px',
              }}
            />
            <button
              type="submit"
              disabled={playerDemandBusy}
              data-testid="venue-player-demand-submit"
              style={{
                minHeight: '44px',
                padding: '0 16px',
                borderRadius: '8px',
                border: '1px solid #7dd3fc',
                background: '#0369a1',
                color: '#ffffff',
                fontSize: '13px',
                fontWeight: 900,
                cursor: playerDemandBusy ? 'wait' : 'pointer',
              }}
            >
              {playerDemandBusy ? 'Saving Alert...' : 'Notify Me Of Live Games'}
            </button>
          </form>
        ) : null}

        {playerDemandError ? (
          <div role="alert" style={{ fontSize: '12.5px', fontWeight: 700, color: '#fca5a5' }}>
            {playerDemandError}
          </div>
        ) : null}
      </div>

      {showEmbedPreview && (
        <div
          data-testid="venue-embed-configurator"
          style={{ marginTop: '14px', borderTop: '1px solid rgba(148, 163, 184, 0.2)', paddingTop: '14px' }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', alignItems: 'center', marginBottom: '12px' }}>
            <div role="group" aria-label="Embed Theme" style={{ display: 'inline-flex', gap: '6px', alignItems: 'center' }}>
              <span style={{ fontSize: '12px', fontWeight: 700, color: '#cbd5e1' }}>Theme:</span>
              {[['dark', 'Dark'], ['light', 'Light']].map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  aria-pressed={embedTheme === val ? 'true' : 'false'}
                  onClick={() => setEmbedTheme(val)}
                  style={{
                    minHeight: '44px',
                    minWidth: '44px',
                    padding: '0 12px',
                    borderRadius: '8px',
                    border: embedTheme === val ? '1px solid #38bdf8' : '1px solid rgba(148, 163, 184, 0.35)',
                    background: embedTheme === val ? '#0369a1' : 'rgba(15, 23, 42, 0.72)',
                    color: '#ffffff',
                    fontSize: '13px',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
            <div role="group" aria-label="Embed View" style={{ display: 'inline-flex', gap: '6px', alignItems: 'center' }}>
              <span style={{ fontSize: '12px', fontWeight: 700, color: '#cbd5e1' }}>View:</span>
              {[['both', 'Both'], ['cash', 'Cash Games'], ['tournaments', 'Tournaments']].map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  aria-pressed={embedView === val ? 'true' : 'false'}
                  onClick={() => setEmbedView(val)}
                  style={{
                    minHeight: '44px',
                    minWidth: '44px',
                    padding: '0 12px',
                    borderRadius: '8px',
                    border: embedView === val ? '1px solid #38bdf8' : '1px solid rgba(148, 163, 184, 0.35)',
                    background: embedView === val ? '#0369a1' : 'rgba(15, 23, 42, 0.72)',
                    color: '#ffffff',
                    fontSize: '13px',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
            <div role="group" aria-label="Embed Width" style={{ display: 'inline-flex', gap: '6px', alignItems: 'center' }}>
              <span style={{ fontSize: '12px', fontWeight: 700, color: '#cbd5e1' }}>Width:</span>
              {[['100%', '100%'], ['420px', '420px'], ['640px', '640px']].map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  aria-pressed={embedWidth === val ? 'true' : 'false'}
                  onClick={() => setEmbedWidth(val)}
                  style={{
                    minHeight: '44px',
                    minWidth: '44px',
                    padding: '0 12px',
                    borderRadius: '8px',
                    border: embedWidth === val ? '1px solid #38bdf8' : '1px solid rgba(148, 163, 184, 0.35)',
                    background: embedWidth === val ? '#0369a1' : 'rgba(15, 23, 42, 0.72)',
                    color: '#ffffff',
                    fontSize: '13px',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={handleCopyEmbed}
              data-testid="copy-embed-code-btn"
              style={{
                minHeight: '44px',
                padding: '0 16px',
                borderRadius: '8px',
                border: '1px solid #38bdf8',
                background: '#0369a1',
                color: '#ffffff',
                fontSize: '13px',
                fontWeight: 700,
                cursor: 'pointer',
                marginLeft: 'auto',
              }}
            >
              {copiedEmbed ? 'Embed Code Copied' : 'Copy Embed Code'}
            </button>
          </div>
          <div role="status" aria-live="polite" style={{ fontSize: '12px', color: '#cbd5e1', marginBottom: '8px' }}>
            {copiedEmbed ? 'Embed Code Copied To Clipboard.' : `Live Embed Preview (${embedPath})`}
          </div>
          <textarea
            readOnly
            aria-label="Embed HTML Code"
            value={embedSnippet}
            rows={2}
            style={{
              width: '100%',
              marginBottom: '12px',
              padding: '10px 12px',
              borderRadius: '8px',
              border: '1px solid rgba(148, 163, 184, 0.35)',
              background: '#0b1220',
              color: '#e2e8f0',
              fontFamily: 'monospace',
              fontSize: '12px',
              resize: 'none',
            }}
          />
          <iframe
            src={embedPath}
            title={`${venue.name || 'Poker Room'} Live Embed Preview`}
            width="100%"
            height="360"
            loading="lazy"
            style={{
              border: '1px solid rgba(56, 189, 248, 0.25)',
              borderRadius: '10px',
              background: embedTheme === 'light' ? '#ffffff' : '#0b1220',
            }}
          />
        </div>
      )}
    </section>
  );
}
