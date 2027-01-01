import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { fetchVenueActiveLeagues } from '../../lib/poker-near-me/venueOfferings.mjs';
import { normalizePublicVenueLeague } from '../../lib/commanderPublicReads.js';
import { getScoringLabel, formatPrizePoolSummary } from '../../lib/commanderLeagueDisplay.js';

/**
 * Venue Detail showcase: Active Poker Leagues powered by Club Commander.
 * Reads `venue-offerings` `leagues` when published and falls back to
 * `/api/commander/leagues/active?venue_id=<id>`. Renders nothing when the room
 * has no active or upcoming public leagues.
 */

const SECTION_FRAME = {
  margin: '14px 0',
  padding: '16px',
  borderRadius: '12px',
  border: '1px solid rgba(134, 218, 255, 0.28)',
  background: 'linear-gradient(180deg, #0D192E 0%, #0A1628 100%)',
  boxShadow: '0 8px 24px rgba(4, 13, 24, 0.55), inset 0 1px 0 rgba(242, 247, 255, 0.08)',
  color: '#F2F7FF',
};

const HEADER_ROW = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  flexWrap: 'wrap',
  gap: '8px',
  marginBottom: '12px',
};

const HEADING = {
  margin: 0,
  fontSize: '16px',
  fontWeight: 800,
  letterSpacing: '0.01em',
  color: '#F2F7FF',
};

const BRAND_PILL = {
  display: 'inline-flex',
  alignItems: 'center',
  padding: '3px 10px',
  borderRadius: '999px',
  border: '1px solid rgba(134, 218, 255, 0.38)',
  background: 'rgba(16, 84, 174, 0.28)',
  color: '#86DAFF',
  fontSize: '12px',
  fontWeight: 700,
};

const CARD_STYLE = {
  listStyle: 'none',
  padding: '14px',
  borderRadius: '10px',
  border: '1px solid rgba(68, 94, 119, 0.72)',
  background: 'linear-gradient(180deg, rgba(19, 34, 64, 0.72) 0%, rgba(10, 22, 40, 0.94) 100%)',
  display: 'flex',
  flexDirection: 'column',
  gap: '10px',
};

const SEASON_BADGE = {
  display: 'inline-flex',
  alignItems: 'center',
  padding: '3px 9px',
  borderRadius: '6px',
  border: '1px solid rgba(134, 218, 255, 0.35)',
  background: '#0A1628',
  color: '#86DAFF',
  fontSize: '12px',
  fontWeight: 700,
};

const FORMULA_BADGE = {
  display: 'inline-flex',
  alignItems: 'center',
  padding: '3px 9px',
  borderRadius: '6px',
  border: '1px solid rgba(68, 94, 119, 0.85)',
  background: '#0D192E',
  color: '#BDD0E2',
  fontSize: '12px',
  fontWeight: 700,
};

const STATUS_BADGE_ACTIVE = {
  display: 'inline-flex',
  alignItems: 'center',
  padding: '3px 9px',
  borderRadius: '999px',
  border: '1px solid rgba(77, 144, 198, 0.45)',
  background: 'rgba(77, 144, 198, 0.14)',
  color: '#4d90c6',
  fontSize: '12px',
  fontWeight: 800,
};

const STATUS_BADGE_UPCOMING = {
  display: 'inline-flex',
  alignItems: 'center',
  padding: '3px 9px',
  borderRadius: '999px',
  border: '1px solid rgba(134, 218, 255, 0.45)',
  background: 'rgba(16, 84, 174, 0.32)',
  color: '#86DAFF',
  fontSize: '12px',
  fontWeight: 800,
};

const CTA_LINK = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  minHeight: '44px',
  padding: '0 16px',
  borderRadius: '8px',
  border: '1px solid rgba(134, 218, 255, 0.5)',
  background: 'linear-gradient(180deg, #1981EC 0%, #1054AE 52%, #07377E 100%)',
  color: '#F2F7FF',
  fontSize: '13px',
  fontWeight: 800,
  textDecoration: 'none',
  alignSelf: 'flex-start',
};

function normalizeInitialLeagues(list) {
  if (!Array.isArray(list)) return null;
  return list
    .map((item) => (item && item.href && item.scoringLabel
      ? item
      : normalizePublicVenueLeague(item, { getScoringLabel, formatPrizePoolSummary })))
    .filter(Boolean);
}

export default function VenueActiveLeagues({ venueId, enabled = true, initialLeagues = null }) {
  const seeded = normalizeInitialLeagues(initialLeagues);
  const [receipt, setReceipt] = useState(null);
  const scope = enabled ? String(venueId ?? '') : '';

  useEffect(() => {
    if (seeded !== null) return undefined;
    let alive = true;
    if (!/^[1-9]\d{0,15}$/.test(scope)) return undefined;
    fetchVenueActiveLeagues(scope).then((leagues) => {
      if (alive) setReceipt({ scope, leagues });
    });
    return () => {
      alive = false;
    };
  }, [scope, seeded !== null]);

  const leagues = seeded !== null
    ? seeded
    : (scope && receipt?.scope === scope ? receipt.leagues : null);

  if (!Array.isArray(leagues) || leagues.length === 0) return null;

  return (
    <section
      data-testid="venue-active-leagues"
      aria-labelledby="venue-active-leagues-title"
      style={SECTION_FRAME}
    >
      <div style={HEADER_ROW}>
        <h2 id="venue-active-leagues-title" style={HEADING}>
          Active Poker Leagues
        </h2>
        <span style={BRAND_PILL}>Club Commander</span>
      </div>

      <ul
        style={{
          margin: 0,
          padding: 0,
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))',
          gap: '12px',
        }}
      >
        {leagues.map((league) => (
          <li
            key={league.id}
            data-testid="venue-active-league-card"
            style={CARD_STYLE}
          >
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '8px' }}>
              <Link
                href={league.href}
                style={{
                  fontSize: '15px',
                  fontWeight: 800,
                  color: '#F2F7FF',
                  textDecoration: 'none',
                  lineHeight: 1.3,
                }}
              >
                {league.name}
              </Link>
              <span style={league.status === 'upcoming' ? STATUS_BADGE_UPCOMING : STATUS_BADGE_ACTIVE}>
                {league.statusLabel || 'Active'}
              </span>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' }}>
              {league.season && (
                <span data-testid="venue-league-season-badge" style={SEASON_BADGE}>
                  {league.season}
                </span>
              )}
              <span data-testid="venue-league-formula-badge" style={FORMULA_BADGE}>
                {league.scoringLabel}
              </span>
            </div>

            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: '6px 14px',
                fontSize: '12px',
                fontWeight: 700,
                color: '#BDD0E2',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {league.prizeText && (
                <span data-testid="venue-league-prize" style={{ color: '#4d90c6', fontWeight: 800 }}>
                  {league.prizeText}
                  {league.prizeDetailText ? ` / ${league.prizeDetailText}` : ''}
                </span>
              )}
              <span>{league.playerCount.toLocaleString('en-US')} Players</span>
              <span>{league.eventsCount.toLocaleString('en-US')} Events</span>
            </div>

            <div style={{ marginTop: 'auto', paddingTop: '2px' }}>
              <Link
                href={league.href}
                data-testid="venue-league-standings-link"
                style={CTA_LINK}
              >
                View Standings &amp; Rules
              </Link>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
