import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  DEFAULT_PERSONAL_PREFS,
  exportPnmSetup,
  readPnmPersonalPrefs,
  rankTopPicksTonight,
  writePnmPersonalPrefs,
} from '../../lib/poker-near-me/personalRanker.mjs';

/**
 * Zero-Login "Top Picks For You Tonight" Personal Ranker Card.
 * Stores lightweight game & buy-in preferences locally and ranks matching events.
 */
export default function TopPicksTonightCard({ tournaments = [] }) {
  const [prefs, setPrefs] = useState(DEFAULT_PERSONAL_PREFS);
  const [exported, setExported] = useState(false);

  useEffect(() => {
    setPrefs(readPnmPersonalPrefs());
  }, []);

  const updatePref = (patch) => {
    const next = writePnmPersonalPrefs({ ...prefs, ...patch });
    setPrefs(next);
  };

  const picks = useMemo(() => rankTopPicksTonight(tournaments, prefs, 5), [tournaments, prefs]);

  if (!Array.isArray(tournaments) || tournaments.length === 0) return null;

  const handleExportSetup = async () => {
    try {
      const json = exportPnmSetup();
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(json);
      }
      setExported(true);
      setTimeout(() => setExported(false), 3000);
    } catch {
      setExported(false);
    }
  };

  return (
    <section
      aria-label="Top Picks For You Tonight"
      data-testid="top-picks-tonight-card"
      style={{
        margin: '12px 0 16px',
        padding: '14px 16px',
        borderRadius: '12px',
        border: '1px solid rgba(56, 189, 248, 0.3)',
        background: 'rgba(15, 23, 42, 0.88)',
        color: '#f8fafc',
      }}
    >
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '10px', marginBottom: '10px' }}>
        <div>
          <h3 style={{ margin: 0, fontSize: '15px', fontWeight: 700, color: '#ffffff' }}>
            Top Picks For You Tonight
          </h3>
          <p style={{ margin: '2px 0 0', fontSize: '12px', color: '#cbd5e1' }}>
            Ranked Locally By Your Game &amp; Buy-In Comfort Zone (No Login Needed)
          </p>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' }}>
          {['ALL', 'NLH', 'PLO', 'MIXED'].map((g) => (
            <button
              key={g}
              type="button"
              aria-pressed={prefs.preferredGame === g ? 'true' : 'false'}
              onClick={() => updatePref({ preferredGame: g })}
              style={{
                minHeight: '44px',
                minWidth: '44px',
                padding: '0 12px',
                borderRadius: '8px',
                border: prefs.preferredGame === g ? '1px solid #38bdf8' : '1px solid rgba(148, 163, 184, 0.3)',
                background: prefs.preferredGame === g ? '#0369a1' : 'rgba(30, 41, 59, 0.85)',
                color: '#ffffff',
                fontSize: '12px',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {g === 'ALL' ? 'All Games' : g}
            </button>
          ))}
          {[150, 400, 1000].map((cap) => (
            <button
              key={cap}
              type="button"
              aria-pressed={prefs.maxBuyin === cap ? 'true' : 'false'}
              onClick={() => updatePref({ maxBuyin: cap })}
              style={{
                minHeight: '44px',
                padding: '0 12px',
                borderRadius: '8px',
                border: prefs.maxBuyin === cap ? '1px solid #38bdf8' : '1px solid rgba(148, 163, 184, 0.3)',
                background: prefs.maxBuyin === cap ? '#0369a1' : 'rgba(30, 41, 59, 0.85)',
                color: '#ffffff',
                fontSize: '12px',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Up To ${cap}
            </button>
          ))}
          <button
            type="button"
            onClick={handleExportSetup}
            data-testid="export-pnm-setup-btn"
            style={{
              minHeight: '44px',
              padding: '0 12px',
              borderRadius: '8px',
              border: '1px solid rgba(148, 163, 184, 0.35)',
              background: 'transparent',
              color: '#e2e8f0',
              fontSize: '12px',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            {exported ? 'Setup Copied' : 'Backup Setup'}
          </button>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '8px' }}>
        {picks.map((t, idx) => {
          const venueSlugOrId = t.venue_slug || t.venue_id;
          return (
            <div
              key={t.id || idx}
              style={{
                padding: '10px 12px',
                borderRadius: '10px',
                background: 'rgba(30, 41, 59, 0.72)',
                border: '1px solid rgba(56, 189, 248, 0.2)',
                fontSize: '12px',
              }}
            >
              <div style={{ fontWeight: 700, color: '#ffffff', marginBottom: '2px' }}>
                {t.tournament_name || t.event_name || 'Daily Tournament'}
              </div>
              <div style={{ color: '#cbd5e1', marginBottom: '6px' }}>
                {[
                  t.venue_name,
                  t.start_time,
                  t.buy_in ? `$${Number(t.buy_in).toLocaleString()}` : null,
                  t.guaranteed ? `$${Number(t.guaranteed).toLocaleString()} GTD` : null,
                ].filter(Boolean).join(' · ')}
              </div>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                {venueSlugOrId && (
                  <Link
                    href={`/hub/venues/${encodeURIComponent(venueSlugOrId)}`}
                    style={{ color: '#7dd3fc', fontWeight: 600, textDecoration: 'none' }}
                  >
                    View Room
                  </Link>
                )}
                <Link
                  href={`/hub/bankroll-manager?view=log-session&category=tournament&venue_id=${encodeURIComponent(t.venue_id || '')}&venue_name=${encodeURIComponent(t.venue_name || '')}&buy_in=${encodeURIComponent(t.buy_in || '')}&description=${encodeURIComponent(t.tournament_name || '')}`}
                  style={{ color: '#6ee7b7', fontWeight: 600, textDecoration: 'none' }}
                >
                  Log Tournament
                </Link>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
