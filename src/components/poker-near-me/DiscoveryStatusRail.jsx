import React from 'react';

function formatAge(minutes) {
  if (!Number.isFinite(minutes) || minutes < 0) return null;
  if (minutes < 1) return 'Just updated';
  if (minutes < 60) return `${Math.round(minutes)}m old`;
  return `${Math.round(minutes / 60)}h old`;
}

function liveFeedLabel(mode) {
  if (mode === 'live') return { label: 'Live Observations', tone: 'live' };
  if (mode === 'mixed') return { label: 'Observed + Modeled', tone: 'modeled' };
  if (mode === 'estimated') return { label: 'Modeled Coverage', tone: 'modeled' };
  if (mode === 'none') return { label: 'Feed Offline', tone: 'offline' };
  // The catalog mode (games each room lists, no live count) is what the feed
  // reports while observed and modeled history are unavailable. It fell
  // through to "Connecting", so the rail said Connecting forever above a
  // zero table count (measured 2026-11-29, 12s after a 0.7s response).
  if (mode === 'catalog') return { label: 'Games Listed', tone: 'neutral' };
  return { label: 'Connecting', tone: 'pending' };
}

export default function DiscoveryStatusRail({
  venueCount = 0,
  mappedVenueCount = 0,
  liveTableCount = 0,
  liveDataMode = null,
  liveDataAgeMinutes = null,
  tournamentCount = 0,
  tournamentDay = null,
}) {
  const feed = liveFeedLabel(liveDataMode);
  const age = formatAge(liveDataAgeMinutes);

  return (
    <dl className="pnm-status-rail" aria-label="Discovery data status" aria-live="polite">
      <div className="pnm-status-rail__item">
        <dt>Public Directory</dt>
        <dd>{venueCount > 0 ? `${venueCount.toLocaleString()} playable` : 'Loading'}</dd>
      </div>
      <div className="pnm-status-rail__item">
        <dt>Map Coverage</dt>
        <dd>{mappedVenueCount > 0 ? `${mappedVenueCount.toLocaleString()} mapped` : 'Loading'}</dd>
      </div>
      <div className={`pnm-status-rail__item pnm-status-rail__item--${feed.tone}`}>
        <dt>Table Feed</dt>
        <dd><span className="pnm-status-rail__signal" aria-hidden="true" />{feed.label}</dd>
      </div>
      <div className="pnm-status-rail__item">
        <dt>Tables</dt>
        <dd>
          {liveDataMode == null
            ? 'Pending'
            : liveDataMode === 'none'
              ? 'Unavailable'
              : liveDataMode === 'catalog'
                ? 'Not Reported'
                : liveTableCount.toLocaleString()}
        </dd>
      </div>
      <div className="pnm-status-rail__item">
        <dt>Schedule</dt>
        <dd>
          {tournamentCount > 0
            ? `${tournamentCount.toLocaleString()} ${tournamentDay || 'today'}`
            : 'No events reported'}
        </dd>
      </div>
      {age && (
        <div className="pnm-status-rail__item pnm-status-rail__item--age">
          <dt>Freshness</dt>
          <dd>{age}</dd>
        </div>
      )}
    </dl>
  );
}

export { formatAge, liveFeedLabel };
