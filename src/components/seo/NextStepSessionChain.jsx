import React from 'react';
import Link from 'next/link';

/**
 * Lightweight, zero-CLS, self-styled Next-Step Session Chaining strip
 * (zero inline style objects, works on both ToolPageShell and standalone pages)
 * to turn single-page organic visits into multi-page high-dwell sessions.
 */
export default function NextStepSessionChain({
  heading = 'Recommended Next Step On Smarter.Poker',
  steps = [],
}) {
  if (!Array.isArray(steps) || steps.length === 0) return null;
  return (
    <section
      className="sp-next-step-chain"
      data-testid="next-step-session-chain"
      aria-label="Recommended Next Steps"
    >
      <h2 className="sp-next-step-title">{heading}</h2>
      <div className="sp-next-step-links">
        {steps.map((step, idx) => (
          <Link
            key={step.href}
            href={step.href}
            className={idx === 0 ? 'sp-next-step-btn sp-next-step-primary' : 'sp-next-step-btn'}
          >
            {step.label}
          </Link>
        ))}
      </div>
      <style jsx>{`
        .sp-next-step-chain {
          margin: 20px 0;
          padding: 18px 20px;
          background: #0a1a2b;
          border: 1px solid rgba(56, 189, 248, 0.3);
        }
        .sp-next-step-title {
          margin: 0 0 12px;
          font-size: 17px;
          font-weight: 800;
          color: #f8fafc;
        }
        .sp-next-step-links {
          display: flex;
          flex-wrap: wrap;
          gap: 10px;
        }
        .sp-next-step-chain :global(.sp-next-step-btn) {
          display: inline-flex;
          align-items: center;
          min-height: 44px;
          padding: 8px 16px;
          background: #06101f;
          border: 1px solid rgba(148, 184, 224, 0.35);
          color: #e2e8f0;
          font-size: 13.5px;
          font-weight: 700;
          text-decoration: none;
        }
        .sp-next-step-chain :global(.sp-next-step-primary) {
          background: #1d4ed8;
          border-color: #38bdf8;
          color: #ffffff;
        }
      `}</style>
    </section>
  );
}
