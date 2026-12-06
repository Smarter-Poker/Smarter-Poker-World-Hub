import React from 'react';

/**
 * Offline Casino-Mode fallback banner displayed when a room page hydrates
 * from localStorage cache because the network is offline or unreachable.
 */
export default function VenueOfflineBanner({ cachedAt, isExpired = false, onRetry, entityLabel = 'Room Details' }) {
  const formattedTime = cachedAt
    ? new Date(cachedAt).toLocaleString('en-US', {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      })
    : null;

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
      </div>
      {typeof onRetry === 'function' && (
        <button
          type="button"
          onClick={onRetry}
          style={{
            minHeight: '36px',
            padding: '6px 12px',
            borderRadius: '8px',
            border: '1px solid rgba(56, 189, 248, 0.45)',
            background: 'rgba(56, 189, 248, 0.14)',
            color: '#f8fafc',
            fontWeight: 600,
            fontSize: '12px',
            cursor: 'pointer',
          }}
        >
          Retry Live
        </button>
      )}
    </div>
  );
}
