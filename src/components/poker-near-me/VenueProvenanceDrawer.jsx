import React, { useState } from 'react';
import { roomProof } from '../../lib/poker-near-me/venueScheduleFreshness.mjs';

function fmtTimestamp(raw) {
  if (!raw) return 'Not Published';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return 'Not Published';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}

/**
 * Per-Field Data Sources & Freshness Disclosure for Venue Detail pages.
 * Transparently shows separate freshness timestamps for Live Cash Games,
 * Daily Tournaments, Room Details, and Room-Owner Verification.
 */
export default function VenueProvenanceDrawer({ venue, scheduleFreshness = null, liveUpdatedAt = null }) {
  const [open, setOpen] = useState(false);
  if (!venue) return null;

  const formatScheduleFreshness = () => {
    if (!scheduleFreshness) return fmtTimestamp(venue.updated_at);
    if (scheduleFreshness.label) return scheduleFreshness.label;
    const verified = scheduleFreshness.verified_at ? fmtTimestamp(scheduleFreshness.verified_at) : null;
    if (scheduleFreshness.status === 'current') {
      return verified && verified !== 'Not Published' ? `Current (${verified})` : 'Current Schedule';
    }
    if (scheduleFreshness.status === 'stale' || scheduleFreshness.status === 'not_current') {
      return verified && verified !== 'Not Published' ? `Needs Refresh (${verified})` : 'Needs Floor Verification';
    }
    if (scheduleFreshness.status === 'verified_empty') {
      return verified && verified !== 'Not Published' ? `No Daily Events (${verified})` : 'No Daily Events';
    }
    return verified || fmtTimestamp(venue.updated_at);
  };

  const rows = [
    {
      field: 'Live Cash Tables',
      source: venue.commander_venue_id ? 'Club Commander Live Sync' : 'Bravo / PokerAtlas Live Feed',
      updated: liveUpdatedAt ? fmtTimestamp(liveUpdatedAt) : 'Polled Every 15 Min',
    },
    {
      field: 'Daily Tournaments',
      source: 'Published Room Schedule',
      updated: formatScheduleFreshness(),
    },
    {
      field: 'Hours, Phone & Address',
      source: venue.is_claimed ? 'Claimed Room Profile' : 'Public Directory Record',
      updated: roomProof(venue).label,
    },
  ];

  return (
    <section data-testid="venue-provenance-drawer" style={{ margin: '14px 0' }}>
      <button
        type="button"
        aria-expanded={open ? 'true' : 'false'}
        onClick={() => setOpen((prev) => !prev)}
        style={{
          minHeight: '44px',
          padding: '0 14px',
          borderRadius: '8px',
          border: '1px solid rgba(148, 163, 184, 0.3)',
          background: 'rgba(15, 23, 42, 0.72)',
          color: '#cbd5e1',
          fontSize: '13px',
          fontWeight: 600,
          cursor: 'pointer',
        }}
      >
        {open ? 'Hide Data Sources & Freshness' : 'Data Sources & Freshness'}
      </button>

      {open && (
        <div
          style={{
            marginTop: '8px',
            padding: '12px 14px',
            borderRadius: '10px',
            border: '1px solid rgba(56, 189, 248, 0.25)',
            background: 'rgba(15, 23, 42, 0.9)',
            color: '#e2e8f0',
            fontSize: '13px',
          }}
        >
          {rows.map((r) => (
            <div
              key={r.field}
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                justifyContent: 'space-between',
                gap: '6px',
                padding: '6px 0',
                borderBottom: '1px solid rgba(148, 163, 184, 0.14)',
              }}
            >
              <strong style={{ color: '#f8fafc' }}>{r.field}</strong>
              <span style={{ color: '#94a3b8' }}>{r.source}</span>
              <span style={{ color: '#7dd3fc', fontWeight: 600 }}>{r.updated}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
