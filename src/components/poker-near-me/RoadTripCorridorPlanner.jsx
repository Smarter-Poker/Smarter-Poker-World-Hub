import { mapPoint } from '../../lib/poker-near-me/mapPoint.mjs';
import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { TRAVEL_HUB_PRESETS } from '../../lib/poker-near-me/homeMarket.mjs';
import { findRoomsAlongCorridor, haversineDistanceMi } from '../../lib/poker-near-me/roadTripPlanner.mjs';
import { formatDistance, formatRadiusOption } from '../../lib/poker-near-me/constants.mjs';
import { writePnmOfflineCache, readPnmOfflineCache } from '../../lib/poker-near-me/offlineCache';
import useDistanceUnit from '../../hooks/useDistanceUnit';

const US_HUBS = TRAVEL_HUB_PRESETS.filter((p) => !p.country || p.country === 'US');

function cleanIcsLine(s) {
  return String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, ' ').trim();
}

/**
 * Multi-Stop Poker Road-Trip Corridor Planner.
 * Pick an origin & destination hub and discover every poker room within X miles of the highway corridor.
 */
export default function RoadTripCorridorPlanner({ venues = [] }) {
  const [originId, setOriginId] = useState('');
  const [destId, setDestId] = useState('');
  const [maxDetourMi, setMaxDetourMi] = useState(40);
  const [linkCopied, setLinkCopied] = useState(false);
  const [tripSavedOffline, setTripSavedOffline] = useState(false);
  const [savedRoute, setSavedRoute] = useState(null);
  const distanceUnit = useDistanceUnit();

  useEffect(() => {
    if (typeof window === 'undefined') return;
    let hasQueryRoute = false;
    try {
      const sp = new URLSearchParams(window.location.search);
      const qFrom = sp.get('corridorFrom');
      const qTo = sp.get('corridorTo');
      const qDetour = Number(sp.get('corridorDetour'));
      if (qFrom && US_HUBS.some((h) => h.id === qFrom)) { setOriginId(qFrom); hasQueryRoute = true; }
      if (qTo && US_HUBS.some((h) => h.id === qTo)) { setDestId(qTo); hasQueryRoute = true; }
      if ([25, 40, 80].includes(qDetour)) setMaxDetourMi(qDetour);
    } catch { /* ignore */ }
    const saved = readPnmOfflineCache('corridor_trip_v1', { allowExpiredWhenOffline: true });
    if (Array.isArray(saved?.data?.stops) && saved.data.stops.length > 0) {
      setSavedRoute(saved.data);
      if (!hasQueryRoute) {
        if (saved.data.originId && US_HUBS.some((h) => h.id === saved.data.originId)) setOriginId(saved.data.originId);
        if (saved.data.destId && US_HUBS.some((h) => h.id === saved.data.destId)) setDestId(saved.data.destId);
        if ([25, 40, 80].includes(Number(saved.data.maxDetourMi))) setMaxDetourMi(Number(saved.data.maxDetourMi));
      }
    }
  }, []);

  const origin = US_HUBS.find((h) => h.id === originId);
  const dest = US_HUBS.find((h) => h.id === destId);

  const routeMiles = useMemo(() => {
    if (!origin || !dest) return 0;
    return Math.round(haversineDistanceMi(origin.lat, origin.lng, dest.lat, dest.lng));
  }, [origin, dest]);

  const routeReady = Boolean(origin && dest && originId !== destId);
  const offlineStops = savedRoute?.originId === originId && savedRoute?.destId === destId &&
    Number(savedRoute?.maxDetourMi) === maxDetourMi ? savedRoute.stops : [];
  const computedStops = useMemo(
    () => routeReady ? findRoomsAlongCorridor(venues, origin, dest, maxDetourMi, 10) : [],
    [venues, origin, dest, maxDetourMi, routeReady],
  );
  const stops = computedStops.length > 0 ? computedStops : (routeReady && venues.length === 0 ? offlineStops : []);

  const handleCopyCorridorLink = () => {
    if (typeof window === 'undefined') return;
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('corridorFrom', originId);
      url.searchParams.set('corridorTo', destId);
      url.searchParams.set('corridorDetour', String(maxDetourMi));
      const str = url.toString();
      const markCopied = () => {
        setLinkCopied(true);
        setTimeout(() => setLinkCopied(false), 2500);
      };
      if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(str).then(markCopied).catch(() => {});
      } else {
        const ta = document.createElement('textarea');
        ta.value = str;
        ta.setAttribute('readonly', '');
        ta.style.position = 'absolute';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.select();
        if (document.execCommand('copy')) markCopied();
        document.body.removeChild(ta);
      }
    } catch { /* ignore */ }
  };

  const handleSaveTripOffline = () => {
    if (stops.length === 0) return;
    writePnmOfflineCache('corridor_trip_v1', {
      originId,
      destId,
      maxDetourMi,
      routeMiles,
      stops: stops.slice(0, 10).map((s) => ({
        id: s.id,
        slug: s.slug || null,
        name: s.name || '',
        city: s.city || '',
        state: s.state || '',
        phone: s.phone || null,
        latitude: s.latitude ?? null,
        longitude: s.longitude ?? null,
        _detourMi: s._detourMi ?? 0,
      })),
    });
    setTripSavedOffline(true);
    setTimeout(() => setTripSavedOffline(false), 2500);
  };

  const handleExportCorridorIcs = () => {
    if (typeof window === 'undefined' || stops.length === 0) return;
    const todayIso = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
    const lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Smarter.Poker//Road Trip Corridor//EN',
      'CALSCALE:GREGORIAN',
    ];
    stops.slice(0, 10).forEach((s, idx) => {
      lines.push('BEGIN:VEVENT');
      lines.push(`UID:corridor-${originId}-${destId}-${s.id || idx}@smarter.poker`);
      lines.push(`DTSTAMP:${stamp}`);
      lines.push(`DTSTART;VALUE=DATE:${todayIso}`);
      lines.push(`SUMMARY:${cleanIcsLine(`${s.name || 'Poker Room'} (Corridor Stop ${idx + 1})`)}`);
      lines.push(`LOCATION:${cleanIcsLine([s.name, s.city, s.state].filter(Boolean).join(', '))}`);
      if (mapPoint({ lat: s.latitude, lng: s.longitude })) {
        lines.push(`GEO:${Number(s.latitude).toFixed(4)};${Number(s.longitude).toFixed(4)}`);
      }
      lines.push(`DESCRIPTION:${cleanIcsLine(`Detour ${s._detourMi ?? 0} mi off ${origin?.label || originId} to ${dest?.label || destId} corridor | https://smarter.poker/hub/venues/${s.slug || s.id}`)}`);
      lines.push('END:VEVENT');
    });
    lines.push('END:VCALENDAR');
    const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8;' });
    const dlUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = dlUrl;
    a.download = `poker-corridor-${originId}-to-${destId}.ics`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(dlUrl), 1000);
  };

  if ((!Array.isArray(venues) || venues.length === 0) && !savedRoute) return null;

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
            {routeReady ? `Rooms Along Your Route · ${formatDistance(routeMiles, distanceUnit)} Direct` : 'Choose Two Cities To Find Rooms Along Your Route.'}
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
                fontSize: '16px',
              }}
            >
              <option value="">Select City</option>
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
                fontSize: '16px',
              }}
            >
              <option value="">Select City</option>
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

      {!routeReady ? (
        originId && originId === destId ? <p role="status">Choose A Different Destination.</p> : null
      ) : stops.length === 0 ? (
        <p style={{ margin: 0, fontSize: '13px', color: '#94a3b8' }}>
          No Rooms Found Within ±{formatRadiusOption(maxDetourMi, distanceUnit)} Of This Route. Try Widening Detour Radius.
        </p>
      ) : (
        <>
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: '8px', marginBottom: '10px' }}>
            <button
              type="button"
              data-testid="corridor-export-ics-btn"
              onClick={handleExportCorridorIcs}
              style={{
                minHeight: '44px',
                padding: '0 12px',
                borderRadius: '8px',
                border: '1px solid rgba(56, 189, 248, 0.4)',
                background: 'rgba(15, 23, 42, 0.88)',
                color: '#e0f2fe',
                fontSize: '12px',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Export Corridor ICS
            </button>
            <button
              type="button"
              data-testid="corridor-copy-link-btn"
              onClick={handleCopyCorridorLink}
              style={{
                minHeight: '44px',
                padding: '0 12px',
                borderRadius: '8px',
                border: '1px solid rgba(56, 189, 248, 0.4)',
                background: 'rgba(15, 23, 42, 0.88)',
                color: '#e0f2fe',
                fontSize: '12px',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {linkCopied ? 'Corridor Link Copied' : 'Copy Corridor Link'}
            </button>
            <button
              type="button"
              data-testid="corridor-save-offline-btn"
              onClick={handleSaveTripOffline}
              style={{
                minHeight: '44px',
                padding: '0 12px',
                borderRadius: '8px',
                border: '1px solid rgba(120, 194, 255, 0.4)',
                background: 'rgba(15, 23, 42, 0.88)',
                color: '#cbe8ff',
                fontSize: '12px',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {tripSavedOffline ? 'Trip Saved Offline' : 'Save Trip Offline'}
            </button>
            <Link
              href={`/hub/daily-tournaments?plan=${encodeURIComponent(JSON.stringify(stops.slice(0, 10).map((s) => ({
                venue_id: s.id ?? null,
                venue_name: s.name || '',
                city: s.city || '',
                state: s.state || '',
                latitude: s.latitude ?? null,
                longitude: s.longitude ?? null,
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
