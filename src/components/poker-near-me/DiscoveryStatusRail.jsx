import React from 'react';
import { VENUE_COUNT_LABEL } from '../../lib/venueCount.mjs';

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

/**
 * The Schedule cell. "No events reported" is a claim that the schedule was
 * read and is empty, so it is only said after a read answered with zero.
 * Before that (server render, first paint) the cell is loading; after a
 * failed read it is unavailable (2026-11-30: every tab's server HTML said
 * "No events reported" while the schedule had not been asked for yet).
 */
function scheduleLabel({ tournamentCount, tournamentDay, tournamentsUnavailable }) {
  if (tournamentsUnavailable) return 'Unavailable';
  if (tournamentCount == null || !Number.isFinite(Number(tournamentCount))) return 'Loading';
  const count = Number(tournamentCount);
  return count > 0 ? `${count.toLocaleString()} ${tournamentDay || 'today'}` : 'No events reported';
}

export default function DiscoveryStatusRail({
  venueCount = 0,
  mappedVenueCount = 0,
  liveTableCount = 0,
  liveDataMode = null,
  liveDataAgeMinutes = null,
  tournamentCount = null,
  tournamentDay = null,
  tournamentsUnavailable = false,
}) {
  const feed = liveFeedLabel(liveDataMode);
  const age = formatAge(liveDataAgeMinutes);

  return (
    <dl className="pnm-status-rail" aria-label="Discovery data status" aria-live="polite">
      <div className="pnm-status-rail__item">
        <dt>Public Directory</dt>
        <dd>{venueCount > 0 ? `${VENUE_COUNT_LABEL} Playable` : 'Loading'}</dd>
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
        <dd>{scheduleLabel({ tournamentCount, tournamentDay, tournamentsUnavailable })}</dd>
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

export { formatAge, liveFeedLabel, scheduleLabel };
