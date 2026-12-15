import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { TRAVEL_HUB_PRESETS } from '../../lib/poker-near-me/homeMarket.mjs';
import { findRoomsAlongCorridor, haversineDistanceMi } from '../../lib/poker-near-me/roadTripPlanner.mjs';
import { formatDistance, formatRadiusOption } from '../../lib/poker-near-me/constants.mjs';
import useDistanceUnit from '../../hooks/useDistanceUnit';

const US_HUBS = TRAVEL_HUB_PRESETS.filter((p) => !p.country || p.country === 'US');

/**
 * Multi-Stop Poker Road-Trip Corridor Planner.
 * Pick an origin & destination hub and discover every poker room within X miles of the highway corridor.
 */
export default function RoadTripCorridorPlanner({ venues = [] }) {
  const [originId, setOriginId] = useState('dallas');
  const [destId, setDestId] = useState('austin');
  const [maxDetourMi, setMaxDetourMi] = useState(40);
  const distanceUnit = useDistanceUnit();

  const origin = US_HUBS.find((h) => h.id === originId) || US_HUBS[0];
  const dest = US_HUBS.find((h) => h.id === destId) || US_HUBS[2];

  const routeMiles = useMemo(() => {
    if (!origin || !dest) return 0;
    return Math.round(haversineDistanceMi(origin.lat, origin.lng, dest.lat, dest.lng));
  }, [origin, dest]);

  const stops = useMemo(
    () => findRoomsAlongCorridor(venues, origin, dest, maxDetourMi, 10),
    [venues, origin, dest, maxDetourMi],
  );

  if (!Array.isArray(venues) || venues.length === 0) return null;

  return (
    <section
      aria-label="Poker Road Trip Corridor Planner"
      data-testid="road-trip-corridor-planner"
      style={{
        margin: '18px 0',
        padding: '16px 18px',
        borderRadius: '14px',
        border: '1px solid rgba(56, 189, 248, 0.3)',
        background: 'rgba(15, 23, 42, 0.88)',
        color: '#f8fafc',
      }}
    >
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '10px', marginBottom: '12px' }}>
        <div>
          <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 700, color: '#ffffff' }}>
            Poker Road-Trip Corridor Planner
          </h3>
          <p style={{ margin: '2px 0 0', fontSize: '12px', color: '#cbd5e1' }}>
            Find Every Poker Room Along Your Drive ({formatDistance(routeMiles, distanceUnit) || `${routeMiles} mi`} Direct)
          </p>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
          <label style={{ fontSize: '12px', color: '#cbd5e1' }}>
            From:{' '}
            <select
              aria-label="Road Trip Origin"
              value={originId}
              onChange={(e) => setOriginId(e.target.value)}
              style={{
                minHeight: '44px',
                padding: '0 10px',
                borderRadius: '8px',
                border: '1px solid rgba(148, 163, 184, 0.35)',
                background: '#0f172a',
                color: '#f8fafc',
                fontSize: '13px',
              }}
            >
              {US_HUBS.map((h) => (
                <option key={h.id} value={h.id}>{h.label}</option>
              ))}
            </select>
          </label>
          <label style={{ fontSize: '12px', color: '#cbd5e1' }}>
            To:{' '}
            <select
              aria-label="Road Trip Destination"
              value={destId}
              onChange={(e) => setDestId(e.target.value)}
              style={{
                minHeight: '44px',
                padding: '0 10px',
                borderRadius: '8px',
                border: '1px solid rgba(148, 163, 184, 0.35)',
                background: '#0f172a',
                color: '#f8fafc',
                fontSize: '13px',
              }}
            >
              {US_HUBS.map((h) => (
                <option key={h.id} value={h.id}>{h.label}</option>
              ))}
            </select>
          </label>
          {[25, 40, 80].map((d) => (
            <button
              key={d}
              type="button"
              aria-pressed={maxDetourMi === d ? 'true' : 'false'}
              onClick={() => setMaxDetourMi(d)}
              style={{
                minHeight: '44px',
                padding: '0 12px',
                borderRadius: '8px',
                border: maxDetourMi === d ? '1px solid #38bdf8' : '1px solid rgba(148, 163, 184, 0.3)',
                background: maxDetourMi === d ? '#0369a1' : 'rgba(30, 41, 59, 0.85)',
                color: '#ffffff',
                fontSize: '12px',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              ±{formatRadiusOption(d, distanceUnit)}
            </button>
          ))}
        </div>
      </div>

      {stops.length === 0 ? (
        <p style={{ margin: 0, fontSize: '13px', color: '#94a3b8' }}>
          No Rooms Found Within ±{formatRadiusOption(maxDetourMi, distanceUnit)} Of This Route. Try Widening Detour Radius.
        </p>
      ) : (
        <>
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '10px' }}>
            <Link
              href={`/hub/daily-tournaments?plan=${encodeURIComponent(JSON.stringify(stops.slice(0, 10).map((s) => ({
                venue_id: s.id ?? null,
                venue_name: s.name || '',
                tournament_name: 'Road Trip Session Stop',
                start_time: '',
                event_date: null,
                buy_in: 0,
                guaranteed: 0,
              }))))}`}
              data-testid="corridor-open-session-plan"
              style={{
                minHeight: '44px',
                padding: '0 14px',
                borderRadius: '8px',
                background: '#0369a1',
                color: '#ffffff',
                fontSize: '12px',
                fontWeight: 700,
                display: 'inline-flex',
                alignItems: 'center',
                textDecoration: 'none',
              }}
            >
              Open Corridor In Session Plan ({stops.length})
            </Link>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '8px' }}>
            {stops.map((s) => (
              <div
                key={s.id}
                style={{
                  padding: '10px 12px',
                  borderRadius: '10px',
                  background: 'rgba(30, 41, 59, 0.72)',
                  border: '1px solid rgba(56, 189, 248, 0.2)',
                  fontSize: '12px',
                }}
              >
                <div style={{ fontWeight: 700, color: '#ffffff' }}>{s.name}</div>
                <div style={{ color: '#cbd5e1', margin: '2px 0 6px' }}>
                  {[s.city, s.state].filter(Boolean).join(', ')} · {formatDistance(s._detourMi, distanceUnit) || `${s._detourMi} mi`} Off Route
                </div>
                <Link
                  href={`/hub/venues/${encodeURIComponent(s.slug || s.id)}`}
                  style={{
                    minHeight: '44px',
                    display: 'inline-flex',
                    alignItems: 'center',
                    color: '#7dd3fc',
                    fontWeight: 700,
                    textDecoration: 'none',
                  }}
                >
                  View Room
                </Link>
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
