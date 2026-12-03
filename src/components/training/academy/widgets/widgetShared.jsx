/**
 * Shared lightweight UI helper for lazy-loaded Academy inline widget phase bundles.
 */

import React from 'react';

export function InlineWidgetFallback({ label = 'Loading Interactive Sandbox...' }) {
  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        padding: '18px 20px',
        borderRadius: 10,
        background: 'rgba(15, 23, 42, 0.72)',
        border: '1px solid rgba(56, 189, 248, 0.25)',
        color: '#94A3B8',
        fontSize: 13,
        fontWeight: 600,
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        minHeight: 84,
      }}
    >
      <span
        aria-hidden="true"
        style={{
          width: 10,
          height: 10,
          borderRadius: '50%',
          background: '#38BDF8',
          boxShadow: '0 0 8px rgba(56, 189, 248, 0.65)',
          flexShrink: 0,
        }}
      />
      <span>{label}</span>
    </div>
  );
}
