import React from 'react';
import Link from 'next/link';

export default function SeriesOrganizerCrewBridge() {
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
          href="/start/home-game?utm_source=world_hub_internal&utm_medium=series_bridge"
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
          href="/start/charity-poker?utm_source=world_hub_internal&utm_medium=series_bridge"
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
