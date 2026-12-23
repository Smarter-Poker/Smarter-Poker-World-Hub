import React from 'react';
import Link from 'next/link';

/**
 * AiQuickAnswerBox - Reusable #SMARTERDESIGN AI Search Fan-Out Quick Answer Capsule.
 * Sharp 0px geometry, zero gold/amber hexes, directly quotable by Google AI Overviews,
 * Gemini, ChatGPT Search, and Perplexity.
 */
export default function AiQuickAnswerBox({
  label = 'Quick Answer (2027)',
  summary,
  updatedLabel = 'Updated 2027',
  links = [],
}) {
  if (!summary) return null;
  return (
    <section
      data-testid="ai-quick-answer"
      aria-label="Quick Answer"
      style={{
        margin: '16px 0 22px',
        padding: '16px 18px',
        background: 'rgba(15, 23, 42, 0.92)',
        border: '1px solid rgba(56, 189, 248, 0.45)',
        borderLeft: '4px solid #38bdf8',
        borderRadius: 0,
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          flexWrap: 'wrap',
          marginBottom: 8,
        }}
      >
        <span
          style={{
            fontSize: 11,
            fontWeight: 800,
            letterSpacing: '0.1em',
            textTransform: 'uppercase',
            color: '#38bdf8',
          }}
        >
          {label}
        </span>
        {updatedLabel ? (
          <span
            style={{
              fontSize: 11,
              fontWeight: 700,
              color: '#94a3b8',
              letterSpacing: '0.04em',
            }}
          >
            {updatedLabel}
          </span>
        ) : null}
      </div>
      <p
        style={{
          margin: 0,
          fontSize: 14,
          lineHeight: 1.65,
          color: '#e2e8f0',
        }}
      >
        {summary}
      </p>
      {Array.isArray(links) && links.length > 0 ? (
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 10,
            marginTop: 12,
          }}
        >
          {links.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              style={{
                fontSize: 12,
                fontWeight: 700,
                color: '#38bdf8',
                textDecoration: 'none',
                border: '1px solid rgba(56, 189, 248, 0.35)',
                padding: '5px 10px',
                borderRadius: 0,
              }}
            >
              {item.label} &rarr;
            </Link>
          ))}
        </div>
      ) : null}
    </section>
  );
}
