import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  buildItineraryIcs,
  buildSeriesItineraryWebcalUrl,
  detectItineraryConflicts,
  getItineraryEventKey,
} from '../../lib/poker-near-me/tournamentValue.mjs';
import {
  formatPokerMoney,
  inferCurrencyForEvent,
} from '../../lib/poker-near-me/currencyFormat.mjs';

function conflictRow({ date, secondDate, a, b }, index) {
  return (
    <div key={index}>
      {date} · {a} Overlaps {secondDate !== date && `${secondDate} · `}{b}
    </div>
  );
}

/**
 * Personal Festival Itinerary Builder shared by Series & Tour schedule pages.
 * Tracks selected events, calculates combined buy-in budget in the stop's
 * currency, checks overnight conflicts, and exports a single ICS.
 */
export default function FestivalItineraryBuilder({
  title = 'Festival Itinerary',
  events = [],
  selectedIds = [],
  seriesId = null,
  currency = null,
  surface = 'series_detail',
  onClear,
}) {
  const selectedEvents = useMemo(() => {
    const idSet = new Set((selectedIds || []).map(String));
    return (events || []).filter((evt, idx) => {
      const key = getItineraryEventKey(evt, idx);
      return idSet.has(key);
    });
  }, [events, selectedIds]);

  const effectiveCurrency = useMemo(() => {
    if (currency) return currency;
    return inferCurrencyForEvent(selectedEvents[0] || events[0] || {});
  }, [currency, selectedEvents, events]);

  const conflicts = useMemo(
    () => detectItineraryConflicts(selectedEvents),
    [selectedEvents],
  );

  const totalBuyin = useMemo(
    () => conflicts.plannedEvents.reduce((sum, evt) => {
      const amount = Number(evt.buy_in);
      return Number.isFinite(amount) && amount > 0 ? sum + amount : sum;
    }, 0),
    [conflicts],
  );

  const [shareCopied, setShareCopied] = useState(false);
  const copyTimerRef = useRef(null);

  useEffect(() => () => {
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
  }, []);

  const handleCopyCrewShareLink = () => {
    if (!selectedEvents.length || typeof window === 'undefined') return;
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('itinerary', selectedIds.map(String).slice(0, 40).join(','));
      const shareText = url.toString();
      const onCopied = () => {
        setShareCopied(true);
        fetch('/api/poker/search-telemetry', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ event_type: 'itinerary_shared', surface, result_count: selectedEvents.length }),
        }).catch(() => {});
        if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
        copyTimerRef.current = setTimeout(() => setShareCopied(false), 2500);
      };
      const fallbackCopy = () => {
        try {
          const ta = document.createElement('textarea');
          ta.value = shareText;
          ta.setAttribute('readonly', '');
          ta.style.position = 'fixed';
          ta.style.opacity = '0';
          document.body.appendChild(ta);
          ta.select();
          const ok = document.execCommand('copy');
          document.body.removeChild(ta);
          if (ok) onCopied();
        } catch { /* non-fatal */ }
      };
      if (navigator?.clipboard?.writeText) {
        navigator.clipboard.writeText(shareText).then(onCopied).catch(fallbackCopy);
      } else {
        fallbackCopy();
      }
    } catch { /* non-fatal */ }
  };

  const handleDownloadIcs = () => {
    if (!conflicts.plannedEvents.length || typeof window === 'undefined') return;
    const ics = buildItineraryIcs(`${title} - My Plan`, conflicts.plannedEvents, effectiveCurrency);
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${String(title || 'festival-itinerary').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-plan.ics`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const liveWebcalUrl = useMemo(
    () => (seriesId ? buildSeriesItineraryWebcalUrl(seriesId, selectedIds) : null),
    [seriesId, selectedIds],
  );

  if (selectedEvents.length === 0) {
    return (
      <div
        data-testid="festival-itinerary-empty"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '8px',
          padding: '10px 14px',
          marginBottom: '12px',
          borderRadius: '10px',
          border: '1px solid rgba(148, 163, 184, 0.2)',
          background: 'rgba(15, 23, 42, 0.65)',
          color: '#cbd5e1',
          fontSize: '13px',
        }}
      >
        <span>
          <strong style={{ color: '#f8fafc' }}>Personal Festival Itinerary:</strong>{' '}
          Select Events Below To Track Buy-In Budget, Spot Conflicts, And Export Your Schedule.
        </span>
        {liveWebcalUrl && (
          <a
            href={liveWebcalUrl}
            data-testid="festival-live-webcal-link"
            style={{
              minHeight: '34px',
              display: 'inline-flex',
              alignItems: 'center',
              padding: '6px 12px',
              borderRadius: '8px',
              border: '1px solid rgba(56, 189, 248, 0.4)',
              background: 'rgba(2, 132, 199, 0.14)',
              color: '#7dd3fc',
              fontSize: '12px',
              fontWeight: 600,
              textDecoration: 'none',
            }}
          >
            Subscribe Full Series (Webcal)
          </a>
        )}
      </div>
    );
  }

  return (
    <section
      aria-label="Personal Festival Itinerary"
      aria-live="polite"
      data-testid="festival-itinerary-bar"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '10px',
        padding: '14px 16px',
        marginBottom: '14px',
        borderRadius: '12px',
        border: '1px solid rgba(56, 189, 248, 0.35)',
        background: 'rgba(15, 23, 42, 0.9)',
        color: '#f8fafc',
      }}
    >
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '10px',
        }}
      >
        <div style={{ fontSize: '14px', fontWeight: 600 }}>
          My Plan: {selectedEvents.length} {selectedEvents.length === 1 ? 'Event' : 'Events'}
          {totalBuyin > 0 && (
            <span style={{ color: '#38bdf8', marginLeft: '10px' }}>
              Budget: {formatPokerMoney(totalBuyin, { currency: effectiveCurrency })}
            </span>
          )}
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
          <button
            type="button"
            onClick={handleCopyCrewShareLink}
            style={{
              minHeight: '36px',
              padding: '6px 12px',
              borderRadius: '8px',
              border: '1px solid rgba(56, 189, 248, 0.45)',
              background: 'rgba(2, 132, 199, 0.18)',
              color: '#7dd3fc',
              fontSize: '12px',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            {shareCopied ? 'Crew Link Copied' : 'Copy Crew Share Link'}
          </button>
          {liveWebcalUrl && (
            <a
              href={liveWebcalUrl}
              data-testid="festival-live-webcal-link"
              style={{
                minHeight: '36px',
                display: 'inline-flex',
                alignItems: 'center',
                padding: '6px 12px',
                borderRadius: '8px',
                border: '1px solid rgba(52, 125, 185, 0.45)',
                background: 'rgba(52, 125, 185, 0.16)',
                color: '#6eb1e7',
                fontSize: '12px',
                fontWeight: 600,
                textDecoration: 'none',
              }}
            >
              Subscribe Live (Webcal)
            </a>
          )}
          <button
            type="button"
            onClick={handleDownloadIcs}
            disabled={!conflicts.plannedEvents.length}
            style={{
              minHeight: '36px',
              padding: '6px 12px',
              borderRadius: '8px',
              border: '1px solid #3b82f6',
              background: '#2563eb',
              color: '#ffffff',
              fontSize: '12px',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Download Itinerary (ICS)
          </button>
          {typeof onClear === 'function' && (
            <button
              type="button"
              onClick={onClear}
              style={{
                minHeight: '36px',
                padding: '6px 12px',
                borderRadius: '8px',
                border: '1px solid rgba(148, 163, 184, 0.35)',
                background: 'transparent',
                color: '#cbd5e1',
                fontSize: '12px',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Clear Plan
            </button>
          )}
        </div>
      </div>

      {conflicts.excludedCount > 0 && (
        <span role="status">{conflicts.excludedCount} Unavailable Or Undated {conflicts.excludedCount === 1 ? 'Pick' : 'Picks'} Excluded From Budget And Download.</span>
      )}
      {conflicts.untimedCount > 0 && (
        <span>Confirm Start Times For {conflicts.untimedCount} Date-Only {conflicts.untimedCount === 1 ? 'Reminder' : 'Reminders'} Excluded From Conflict Checks.</span>
      )}
      {conflicts.floating && (
        <span>Times Without A Zone Stay In Venue Local Time. {conflicts.mixedZones && 'Check Those Against Events With A Known Time Zone Manually.'}</span>
      )}
      {conflicts.estimated && (
        <span>Planning And Download Assume Four Hours When Duration Is Unknown.</span>
      )}
      {conflicts.hasConflicts && (
        <div
          role="alert"
          style={{
            padding: '8px 12px',
            borderRadius: '8px',
            border: '1px solid rgba(248, 113, 113, 0.45)',
            background: 'rgba(127, 29, 29, 0.25)',
            color: '#fca5a5',
            fontSize: '12px',
          }}
        >
          <strong>{conflicts.conflictPairs.length} Possible Schedule {conflicts.conflictPairs.length === 1 ? 'Conflict' : 'Conflicts'}</strong>
          {conflicts.conflictPairs.slice(0, 3).map(conflictRow)}
          {conflicts.conflictPairs.length > 3 && (
            <details>
              <summary>Show {conflicts.conflictPairs.length - 3} More</summary>
              {conflicts.conflictPairs.slice(3).map(conflictRow)}
            </details>
          )}
        </div>
      )}
    </section>
  );
}
