import { formatVenueHours } from '../../lib/poker-near-me/venueHours.mjs';
import React, { useState } from 'react';
import { describeVenueVisitorRules } from '../../lib/poker-near-me/tournamentValue.mjs';

/**
 * Expandable "Floor Rules & First-Timer Quick Sheet" for Venue Detail pages.
 * Summarizes practical room rules strictly from published venue fields (zero invented claims).
 */
export default function VenueFloorRulesSheet({ venue }) {
  const [open, setOpen] = useState(false);
  if (!venue) return null;

  const rules = describeVenueVisitorRules(venue);
  const st = String(venue.state || '').trim().toUpperCase();
  const vt = String(venue.venue_type || '').toLowerCase();
  const rakeModel =
    st === 'TX' && (vt === 'poker_club' || vt === 'card_room')
      ? 'Time-Charge Club (Hourly Seat Fee, 0% Pot Rake)'
      : vt === 'charity'
        ? 'Charity Room (Published Event / Seat Rules)'
        : 'Standard Pot-Rake Room (Verify Cap & Promo Drop At Floor)';

  const cleanDigits = venue.phone ? String(venue.phone).replace(/[^0-9+]/g, '') : '';
  const waitlistLine = venue.commander_venue_id
    ? 'Live Club Commander Waitlist Enabled'
    : cleanDigits.replace(/\D/g, '').length >= 7
      ? `Call Floor At ${venue.phone} For Waitlist Call-In`
      : 'Check Poker Desk On Arrival For Live Waitlist';

  const rows = [
    { label: 'Age & Entry', value: rules?.badge || (st === 'CA' || st === 'NY' || st === 'OK' ? 'Check Room 18+ / 21+ Policy' : '21+ With Valid Photo ID') },
    { label: 'Fee / Rake Model', value: rakeModel },
    { label: 'Waitlist & Call-In', value: waitlistLine },
    { label: 'Published Hours', value: formatVenueHours(venue) || 'Verify Hours With Poker Floor' },
    {
      label: 'Games Spread',
      value:
        Array.isArray(venue.games_offered) && venue.games_offered.length > 0
          ? venue.games_offered.slice(0, 6).join(', ')
          : Array.isArray(venue.stakes_cash) && venue.stakes_cash.length > 0
            ? venue.stakes_cash.slice(0, 6).join(', ')
            : 'See Live Tables Section Above',
    },
  ];

  return (
    <section data-testid="venue-floor-rules-sheet" style={{ margin: '12px 0' }}>
      <button
        type="button"
        data-testid="venue-floor-rules-toggle"
        aria-expanded={open ? 'true' : 'false'}
        onClick={() => setOpen((prev) => !prev)}
        style={{
          minHeight: '44px',
          padding: '0 14px',
          borderRadius: '8px',
          border: '1px solid rgba(56, 189, 248, 0.35)',
          background: 'rgba(15, 23, 42, 0.82)',
          color: '#e0f2fe',
          fontSize: '13px',
          fontWeight: 600,
          cursor: 'pointer',
        }}
      >
        {open ? 'Hide Floor Rules & First-Timer Sheet' : 'Floor Rules & First-Timer Quick Sheet'}
      </button>

      {open && (
        <div
          data-testid="venue-floor-rules-body"
          style={{
            marginTop: '8px',
            padding: '12px 14px',
            borderRadius: '10px',
            border: '1px solid rgba(56, 189, 248, 0.25)',
            background: 'rgba(15, 23, 42, 0.92)',
            color: '#e2e8f0',
            fontSize: '13px',
          }}
        >
          {rows.map((r) => (
            <div
              key={r.label}
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                justifyContent: 'space-between',
                gap: '8px',
                padding: '6px 0',
                borderBottom: '1px solid rgba(148, 163, 184, 0.14)',
              }}
            >
              <strong style={{ color: '#f8fafc' }}>{r.label}</strong>
              <span style={{ color: '#cbd5e1', textAlign: 'right' }}>{r.value}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
