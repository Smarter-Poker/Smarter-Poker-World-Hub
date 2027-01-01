import React, { useMemo, useState } from 'react';
import { computePokerPassport } from '../../lib/poker-near-me/passport.mjs';

/**
 * Poker Room Passport & Milestones Card.
 * Tracks unique rooms and states saved/checked into and highlights earned badges.
 */
export default function PokerPassportCard({ venues = [], checkins = null, playerName = '' }) {
  const [sharedStatus, setSharedStatus] = useState(false);
  const passport = useMemo(() => {
    const venueMap = new Map();
    const fallbackEntries = [];
    for (const v of venues || []) {
      if (!v || v.id == null) continue;
      venueMap.set(String(v.id), v);
      fallbackEntries.push({
        venue_id: v.id,
        venue_name: v.name,
        city: v.city,
        state: v.state,
      });
    }
    const sourceRows = Array.isArray(checkins) && checkins.length > 0 ? checkins : fallbackEntries;
    return computePokerPassport(sourceRows, venueMap);
  }, [venues, checkins]);

  if (passport.uniqueRooms === 0) return null;

  const ogParams = new URLSearchParams({
    rooms: String(passport.uniqueRooms),
    states: String(passport.uniqueStates),
    badges: String(passport.earnedCount),
    totalBadges: String(passport.badges.length),
  });
  if (passport.statesList.length > 0) {
    ogParams.set('statesList', passport.statesList.slice(0, 12).join(','));
  }
  if (playerName) ogParams.set('player', String(playerName).slice(0, 36));
  const passportCardUrl = `/api/og/passport-card?${ogParams.toString()}`;

  const handleSharePassport = async () => {
    const absoluteUrl =
      typeof window !== 'undefined'
        ? `${window.location.origin}${passportCardUrl}`
        : `https://smarter.poker${passportCardUrl}`;
    try {
      if (typeof navigator !== 'undefined' && navigator.share) {
        await navigator.share({
          title: 'My Smarter.Poker Room Passport',
          text: `${passport.uniqueRooms} Poker Rooms Across ${passport.uniqueStates} States On Smarter.Poker`,
          url: absoluteUrl,
        });
      } else if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(absoluteUrl);
      }
      setSharedStatus(true);
      setTimeout(() => setSharedStatus(false), 3000);
    } catch {
      // User cancelled share sheet
    }
  };

  return (
    <section
      aria-label="Poker Room Passport"
      data-testid="poker-passport-card"
      style={{
        padding: '14px 16px',
        marginBottom: '16px',
        borderRadius: '12px',
        border: '1px solid rgba(56, 189, 248, 0.25)',
        background: 'rgba(15, 23, 42, 0.78)',
        color: '#f8fafc',
      }}
    >
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
          marginBottom: '10px',
        }}
      >
        <div>
          <h3 style={{ margin: 0, fontSize: '15px', fontWeight: 700 }}>
            Poker Room Passport
          </h3>
          <p style={{ margin: '2px 0 0', fontSize: '12px', color: '#94a3b8' }}>
            {passport.uniqueRooms} {passport.uniqueRooms === 1 ? 'Room' : 'Rooms'} Across{' '}
            {passport.uniqueStates} {passport.uniqueStates === 1 ? 'State' : 'States'}
            {passport.statesList.length > 0 ? ` (${passport.statesList.join(', ')})` : ''}
          </p>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' }}>
          <span
            style={{
              padding: '4px 10px',
              borderRadius: '999px',
              background: 'rgba(37, 99, 235, 0.22)',
              border: '1px solid rgba(59, 130, 246, 0.45)',
              fontSize: '12px',
              fontWeight: 600,
              color: '#93c5fd',
            }}
          >
            {passport.earnedCount}/{passport.badges.length} Badges
          </span>
          <button
            type="button"
            onClick={handleSharePassport}
            data-testid="share-passport-btn"
            style={{
              minHeight: '44px',
              padding: '8px 14px',
              borderRadius: '8px',
              border: '1px solid #38bdf8',
              background: '#0369a1',
              color: '#ffffff',
              fontSize: '13px',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            {sharedStatus ? 'Passport Link Copied' : 'Share Passport'}
          </button>
        </div>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
        {passport.badges.map((badge) => (
          <span
            key={badge.id}
            style={{
              padding: '4px 9px',
              borderRadius: '999px',
              fontSize: '12px',
              fontWeight: 600,
              border: badge.earned
                ? '1px solid rgba(87, 179, 255, 0.45)'
                : '1px solid rgba(148, 163, 184, 0.2)',
              background: badge.earned
                ? 'rgba(61, 148, 219, 0.18)'
                : 'rgba(30, 41, 59, 0.45)',
              color: badge.earned ? '#b8dfff' : '#94a3b8',
            }}
            title={badge.requirement}
          >
            {badge.earned ? '✓ ' : ''}{badge.label}
          </span>
        ))}
      </div>
    </section>
  );
}
