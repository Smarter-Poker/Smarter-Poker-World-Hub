import React from 'react';

/**
 * Keyboard-accessible Skip-to-Main-Content landmark link.
 * Visually hidden until focused via Tab so keyboard/screen-reader users can
 * bypass repeated header and family-nav chrome in one keypress.
 */
export default function SkipToMainLink({ targetId = 'main-content', label = 'Skip To Main Content' }) {
  return (
    <>
      <a href={`#${targetId}`} className="pnm-skip-link" data-testid="pnm-skip-link">
        {label}
      </a>
      <style jsx>{`
        .pnm-skip-link {
          position: absolute;
          left: -9999px;
          top: 8px;
          z-index: 9999;
          min-height: 44px;
          display: inline-flex;
          align-items: center;
          padding: 0 16px;
          border-radius: 8px;
          background: #0369a1;
          color: #ffffff;
          font-size: 14px;
          font-weight: 700;
          text-decoration: none;
          border: 2px solid #7dd3fc;
        }
        .pnm-skip-link:focus,
        .pnm-skip-link:focus-visible {
          left: 12px;
        }
      `}</style>
    </>
  );
}
