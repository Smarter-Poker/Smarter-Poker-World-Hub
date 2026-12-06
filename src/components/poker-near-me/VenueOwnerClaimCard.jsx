import React, { useState } from 'react';
import Link from 'next/link';

/**
 * B2B Room Owner Growth & Live Embed Preview Card shown on unclaimed poker rooms.
 * Lazy-loaded below the fold on /hub/venues/[id] so it adds zero initial JS weight.
 */
export default function VenueOwnerClaimCard({ venue }) {
  const [showEmbedPreview, setShowEmbedPreview] = useState(false);

  if (!venue || venue.venue_type === 'home_game') return null;
  const slugOrId = venue.slug || venue.id;
  if (!slugOrId) return null;

  const embedPath = `/embed/poker-venue/${encodeURIComponent(String(slugOrId))}`;

  const handleScrollToClaim = () => {
    if (typeof document === 'undefined') return;
    const target = document.getElementById('venue-contributions-section');
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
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
            Manage {venue.name || 'This Poker Room'}?
          </h3>
          <p style={{ margin: 0, fontSize: '13px', lineHeight: 1.5, color: '#cbd5e1' }}>
            Claim Your Free Room Listing To Publish Official Hours, Daily Tournament Schedules,
            Promotions, And Live Cash Game Feeds, Plus Embed A Live Room Widget On Your Website.
          </p>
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
            href="/features/club-commander"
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
            Explore Club Commander
          </Link>
        </div>
      </div>

      {showEmbedPreview && (
        <div style={{ marginTop: '14px', borderTop: '1px solid rgba(148, 163, 184, 0.2)', paddingTop: '14px' }}>
          <div style={{ fontSize: '12px', color: '#94a3b8', marginBottom: '8px' }}>
            Live Embed Preview ({embedPath})
          </div>
          <iframe
            src={embedPath}
            title={`${venue.name || 'Poker Room'} Live Embed Preview`}
            width="100%"
            height="360"
            loading="lazy"
            style={{
              border: '1px solid rgba(56, 189, 248, 0.25)',
              borderRadius: '10px',
              background: '#0b1220',
            }}
          />
        </div>
      )}
    </section>
  );
}
