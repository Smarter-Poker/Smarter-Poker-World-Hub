import React from 'react';

/**
 * Reusable accessible Print / Save PDF button for poker tournament schedules
 * (Series, Tours, Daily Tournaments). Injects clean @media print styles so
 * navigation chrome, modals, and filter drawers stay hidden on paper / PDF.
 */
export default function PrintScheduleButton({
  label = 'Print / Save PDF',
  className = '',
  style = {},
}) {
  const handlePrint = () => {
    if (typeof window !== 'undefined' && typeof window.print === 'function') {
      window.print();
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handlePrint}
        className={`pnm-print-schedule-btn ${className}`.trim()}
        aria-label={label}
        style={{
          minHeight: '44px',
          minWidth: '44px',
          display: 'inline-flex',
          alignItems: 'center',
          gap: '6px',
          padding: '10px 14px',
          borderRadius: '8px',
          border: '1px solid rgba(148, 163, 184, 0.35)',
          background: 'rgba(15, 23, 42, 0.72)',
          color: '#e2e8f0',
          fontSize: '12px',
          fontWeight: 600,
          cursor: 'pointer',
          whiteSpace: 'nowrap',
          ...style,
        }}
      >
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <polyline points="6 9 6 2 18 2 18 9" />
          <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
          <rect x="6" y="14" width="12" height="8" />
        </svg>
        <span>{label}</span>
      </button>
      <style jsx global>{`
        .pnm-print-schedule-btn:focus-visible {
          outline: 2px solid #38bdf8;
          outline-offset: 2px;
        }
        @media print {
          body > div > header,
          .sp-header,
          .universal-header,
          nav,
          footer,
          .pnm-print-schedule-btn,
          .pnm-mobile-action-bar,
          [data-testid="pnm-mobile-action-bar"],
          .no-print,
          .pnm-family-nav,
          .pnm-console-family-nav,
          .pnm-sd-top,
          .ec-map-view-controls,
          .ec-filter-bar,
          .ec-day-selector,
          .ec-location-strip,
          .pnm-top-filters {
            display: none !important;
          }
          body {
            background: #ffffff !important;
            color: #0f172a !important;
          }
          main,
          section,
          article,
          table,
          tr,
          td,
          th {
            background: #ffffff !important;
            color: #0f172a !important;
            border-color: #cbd5e1 !important;
            box-shadow: none !important;
          }
          a {
            color: #0f172a !important;
            text-decoration: none !important;
          }
        }
      `}</style>
    </>
  );
}
