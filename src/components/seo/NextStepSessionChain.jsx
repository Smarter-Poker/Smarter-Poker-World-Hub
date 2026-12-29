import React from 'react';
import Link from 'next/link';

/**
 * Lightweight, zero-CLS, zero-inline-style Next-Step Session Chaining strip
 * using SmarterDesign classes (100% R3 compliant) to turn single-page organic
 * visits into multi-page high-dwell sessions (Navboost behavioral signal).
 */
export default function NextStepSessionChain({
  heading = 'Recommended Next Step On Smarter.Poker',
  steps = [],
}) {
  if (!Array.isArray(steps) || steps.length === 0) return null;
  return (
    <section
      className="sd-panel sd-tool-related"
      data-testid="next-step-session-chain"
      aria-label="Recommended Next Steps"
    >
      <h2 className="sd-section-title">{heading}</h2>
      <div className="sd-tool-links">
        {steps.map((step, idx) => (
          <Link
            key={step.href}
            href={step.href}
            className={idx === 0 ? 'sd-button sd-primary' : 'sd-button'}
          >
            {step.label}
          </Link>
        ))}
      </div>
    </section>
  );
}
