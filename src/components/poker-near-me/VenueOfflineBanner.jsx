import React, { useState } from 'react';
import { prewarmStateOffline, normalizeOfflineStateCode } from '../../lib/poker-near-me/offlineCache';

/**
 * Offline Casino-Mode fallback banner displayed when a room page hydrates
 * from localStorage cache because the network is offline or unreachable.
 */
export default function VenueOfflineBanner({
  cachedAt,
  isExpired = false,
  onRetry,
  entityLabel = 'Room Details',
  stateCode = null,
}) {
  const [packStatus, setPackStatus] = useState(null);
  const [savingPack, setSavingPack] = useState(false);
  const cleanState = normalizeOfflineStateCode(stateCode);

  const formattedTime = cachedAt
    ? new Date(cachedAt).toLocaleString('en-US', {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      })
    : null;

  const handleSaveStatePack = async () => {
    if (!cleanState || savingPack) return;
    setSavingPack(true);
    setPackStatus(null);
    const res = await prewarmStateOffline(cleanState);
    setSavingPack(false);
    if (res.ok) {
      setPackStatus(`Saved ${cleanState} Offline (${res.venueCount} Rooms, ${res.tournamentCount} Daily Events)`);
    } else {
      setPackStatus(`Could Not Save ${cleanState} Offline While Disconnected`);
    }
  };

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="venue-offline-banner"
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '10px',
        padding: '12px 16px',
        marginBottom: '16px',
        borderRadius: '12px',
        border: '1px solid rgba(56, 189, 248, 0.35)',
        background: 'rgba(15, 23, 42, 0.92)',
        color: '#e2e8f0',
        fontSize: '13px',
      }}
    >
      <div>
        <strong style={{ color: '#38bdf8' }}>Offline Casino Mode:</strong>{' '}
        Showing Saved {entityLabel}
        {formattedTime ? ` From ${formattedTime}` : ''}
        {isExpired ? ' (Older Snapshot)' : ''}.
        {packStatus && (
          <div style={{ marginTop: '4px', color: '#7dd3fc', fontSize: '12px' }}>
            {packStatus}
          </div>
        )}
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
        {cleanState && (
          <button
            type="button"
            onClick={handleSaveStatePack}
            disabled={savingPack}
            data-testid="save-state-offline-btn"
            style={{
              minHeight: '44px',
              padding: '8px 14px',
              borderRadius: '8px',
              border: '1px solid rgba(56, 189, 248, 0.45)',
              background: '#0369a1',
              color: '#ffffff',
              fontWeight: 700,
              fontSize: '13px',
              cursor: savingPack ? 'wait' : 'pointer',
            }}
          >
            {savingPack ? `Saving ${cleanState}...` : `Save ${cleanState} Offline`}
          </button>
        )}
        {typeof onRetry === 'function' && (
          <button
            type="button"
            onClick={onRetry}
            style={{
              minHeight: '44px',
              padding: '8px 14px',
              borderRadius: '8px',
              border: '1px solid rgba(56, 189, 248, 0.45)',
              background: 'rgba(56, 189, 248, 0.14)',
              color: '#f8fafc',
              fontWeight: 600,
              fontSize: '13px',
              cursor: 'pointer',
            }}
          >
            Retry Live
          </button>
        )}
      </div>
    </div>
  );
}
