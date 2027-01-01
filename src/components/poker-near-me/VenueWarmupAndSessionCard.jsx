import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { trackPnmAttribution } from '../../lib/poker-near-me/attribution';

export const PNM_LAST_VISIT_KEY = 'sp_pnm_last_venue_visit_v1';
const THREE_HOURS_MS = 3 * 60 * 60 * 1000;

/**
 * Smarter.Poker Ecosystem Flywheel Card for Venue Detail pages:
 * 1) "Warm Up Before You Sit" -> opens the available training games.
 * 2) "Share My Poker Passport" -> opens the dynamic Edge Passport OG Card.
 * 3) Zero-Friction Post-Session Return Prompt -> if the player visited this room 3+ hours ago,
 *    surfaces a 1-tap Bankroll Manager log prompt.
 */
export default function VenueWarmupAndSessionCard({ venue }) {
  const [returnPrompt, setReturnPrompt] = useState(null);

  useEffect(() => {
    if (!venue?.id || typeof window === 'undefined' || !window.localStorage) return;
    try {
      const raw = window.localStorage.getItem(PNM_LAST_VISIT_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      const now = Date.now();
      if (
        parsed &&
        String(parsed.venueId) === String(venue.id) &&
        Number.isFinite(parsed.visitedAt) &&
        now - parsed.visitedAt >= THREE_HOURS_MS
      ) {
        setReturnPrompt(parsed);
      } else {
        window.localStorage.setItem(
          PNM_LAST_VISIT_KEY,
          JSON.stringify({ venueId: venue.id, venueName: venue.name || '', visitedAt: now }),
        );
      }
    } catch {
      // Ignore privacy mode storage errors
    }
  }, [venue?.id, venue?.name]);

  if (!venue) return null;

  const passportHref = `/api/og/passport-card?player=${encodeURIComponent('Smarter.Poker Player')}&rooms=1&states=1&badges=1&statesList=${encodeURIComponent(String(venue.state || 'NV').toUpperCase().slice(0, 2))}`;
  const bankrollHref = `/hub/bankroll-manager?view=log-session&category=cash&venue_id=${encodeURIComponent(String(venue.id || ''))}&venue_name=${encodeURIComponent(venue.name || '')}`;

  return (
    <section
      aria-label="Warm Up And Session Tools"
      data-testid="venue-warmup-session-card"
      style={{
        margin: '14px 0',
        padding: '14px 16px',
        borderRadius: '12px',
        border: '1px solid rgba(56, 189, 248, 0.28)',
        background: 'rgba(15, 23, 42, 0.86)',
        color: '#f8fafc',
      }}
    >
      {returnPrompt && (
        <div
          data-testid="post-session-return-prompt"
          style={{
            marginBottom: '12px',
            padding: '10px 12px',
            borderRadius: '10px',
            background: 'rgba(36, 87, 128, 0.35)',
            border: '1px solid rgba(120, 194, 255, 0.45)',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '8px',
          }}
        >
          <span style={{ fontSize: '13px', fontWeight: 600, color: '#e4f3ff' }}>
            Wrapping Up At {venue.name}? Log Your Session In 1 Tap.
          </span>
          <Link
            href={bankrollHref}
            onClick={() => trackPnmAttribution('bankroll_prefill', { surface: 'venue_return_prompt', venueId: venue.id, target: 'cash' })}
            style={{
              minHeight: '44px',
              display: 'inline-flex',
              alignItems: 'center',
              padding: '0 14px',
              borderRadius: '8px',
              background: '#2e6ea3',
              color: '#ffffff',
              fontSize: '13px',
              fontWeight: 700,
              textDecoration: 'none',
            }}
          >
            Log Session Now
          </Link>
        </div>
      )}

      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
        <div>
          <strong style={{ display: 'block', fontSize: '14px', color: '#ffffff' }}>
            Warm Up Before You Sit
          </strong>
          <span style={{ fontSize: '12px', color: '#cbd5e1' }}>
            Sharpen Your Game Before Taking A Seat Or Share Your Room Passport
          </span>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
          <Link
            href={bankrollHref}
            data-testid="venue-start-session-link"
            onClick={() => trackPnmAttribution('bankroll_prefill', { surface: 'venue_warmup_card', venueId: venue.id, target: 'cash' })}
            style={{
              minHeight: '44px',
              display: 'inline-flex',
              alignItems: 'center',
              padding: '0 14px',
              borderRadius: '8px',
              border: '1px solid #78c2ff',
              background: '#2e6ea3',
              color: '#ffffff',
              fontSize: '13px',
              fontWeight: 700,
              textDecoration: 'none',
            }}
          >
            Start Cash Session
          </Link>
          <Link
            href="/hub/training"
            data-testid="venue-gto-warmup-link"
            style={{
              minHeight: '44px',
              display: 'inline-flex',
              alignItems: 'center',
              padding: '0 14px',
              borderRadius: '8px',
              border: '1px solid #38bdf8',
              background: '#0369a1',
              color: '#ffffff',
              fontSize: '13px',
              fontWeight: 700,
              textDecoration: 'none',
            }}
          >
            Browse Training Games
          </Link>
          <a
            href={passportHref}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="venue-share-passport-link"
            style={{
              minHeight: '44px',
              display: 'inline-flex',
              alignItems: 'center',
              padding: '0 14px',
              borderRadius: '8px',
              border: '1px solid rgba(148, 163, 184, 0.35)',
              background: 'rgba(30, 41, 59, 0.85)',
              color: '#e0f2fe',
              fontSize: '13px',
              fontWeight: 600,
              textDecoration: 'none',
            }}
          >
            Share My Poker Passport
          </a>
        </div>
      </div>
    </section>
  );
}
