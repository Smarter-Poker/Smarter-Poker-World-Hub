/**
 * ReverseDemandClaimBanner
 * ============================================================================
 * SmarterDesign-compliant callout banner (cyan / emerald / slate palette,
 * sharp 0px corners, Title Case copy, zero em-dashes) inviting poker room
 * managers and local players to check live local player demand or claim their
 * listed room at `/start/poker-club`.
 */

import React from 'react';
import Link from 'next/link';
import GrowthConversionBridge from './GrowthConversionBridge';

export default function ReverseDemandClaimBanner({
  venueSlug = '',
  venueName = '',
  city = '',
  compareHref = '',
}) {
  const cleanSlug = String(venueSlug || '').trim();
  const cleanCity = String(city || '').trim();
  const cleanName = String(venueName || '').trim();

  const queryParams = new URLSearchParams();
  if (cleanSlug) queryParams.set('venue', cleanSlug);
  if (cleanCity) queryParams.set('city', cleanCity);
  const dynamicClaimHref = queryParams.toString()
    ? `/start/poker-club?${queryParams.toString()}`
    : '/start/poker-club';

  return (
    <section
      aria-label="Live Local Poker Room Demand And Listing Claim"
      data-testid="reverse-demand-claim-banner"
      style={{
        background: '#0a1829',
        border: '1px solid rgba(0, 212, 255, 0.38)',
        borderRadius: 0,
        padding: '20px 22px',
        marginBottom: 22,
      }}
    >
      <GrowthConversionBridge />
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 16,
        }}
      >
        <div style={{ flex: '1 1 380px', minWidth: 0 }}>
          <div
            style={{
              fontSize: 11.5,
              fontWeight: 800,
              letterSpacing: '0.08em',
              textTransform: 'uppercase',
              color: '#34d399',
              marginBottom: 6,
            }}
          >
            Live Player Demand &amp; Room Claim Hub
          </div>
          <h2
            style={{
              margin: '0 0 6px',
              fontSize: 19,
              fontWeight: 800,
              color: '#f8fafc',
              lineHeight: 1.3,
            }}
          >
            {cleanName
              ? `Check Waiting Player Demand & Claim ${cleanName}`
              : 'See Live Local Player Requests Or Claim Your Listed Poker Room'}
          </h2>
          <p
            style={{
              margin: 0,
              fontSize: 14,
              lineHeight: 1.55,
              color: '#cbd5e1',
            }}
          >
            Players Request Live Waitlists And Tournament Clocks For Local Rooms Every Day. Check Real-Time Local Demand Signals, Request Live Updates As A Player, Or Verify Ownership To Activate Your Room Profile.
          </p>
        </div>

        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: 10,
          }}
        >
          <Link
            href={dynamicClaimHref}
            prefetch={false}
            data-testid="reverse-demand-start-club-cta"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              minHeight: 44,
              padding: '10px 18px',
              background: '#00d4ff',
              color: '#06101f',
              border: '1px solid #38bdf8',
              borderRadius: 0,
              fontSize: 14,
              fontWeight: 900,
              textDecoration: 'none',
            }}
          >
            Check Demand &amp; Claim Room
          </Link>

          {cleanSlug ? (
            <Link
              href={`/preview/${encodeURIComponent(cleanSlug)}`}
              prefetch={false}
              data-testid="reverse-demand-preview-floor-cta"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                minHeight: 44,
                padding: '10px 16px',
                background: '#06101f',
                color: '#34d399',
                border: '1px solid rgba(52, 211, 153, 0.45)',
                borderRadius: 0,
                fontSize: 13.5,
                fontWeight: 800,
                textDecoration: 'none',
              }}
            >
              Preview Live Floor Mirror
            </Link>
          ) : null}

          {dynamicClaimHref !== '/start/poker-club' ? (
            <Link
              href="/start/poker-club"
              prefetch={false}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                minHeight: 44,
                padding: '10px 16px',
                background: '#06101f',
                color: '#38bdf8',
                border: '1px solid rgba(56, 189, 248, 0.45)',
                borderRadius: 0,
                fontSize: 13.5,
                fontWeight: 800,
                textDecoration: 'none',
              }}
            >
              All Club Demand Listings
            </Link>
          ) : null}

          {compareHref ? (
            <Link
              href={compareHref}
              prefetch={false}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                minHeight: 44,
                padding: '10px 16px',
                background: '#06101f',
                color: '#34d399',
                border: '1px solid rgba(52, 211, 153, 0.45)',
                borderRadius: 0,
                fontSize: 13.5,
                fontWeight: 800,
                textDecoration: 'none',
              }}
            >
              Compare With PokerAtlas
            </Link>
          ) : null}
        </div>
      </div>
    </section>
  );
}
