/**
 * Embeddable Zero-Cookie Poker Academy & Felt Lab Mini-Trainer Widget
 * ============================================================================
 * Route: /embed/poker-academy-spot
 *
 * Designed for iframe embedding on college poker club pages, Meetup groups,
 * poker blogs, and strategy newsletters (`next.config.js` permits cross-origin
 * framing via `frame-ancestors 'self' https: http:` on `/embed/:path*`).
 * Zero cookies, zero DB writes, edge-cached, with clean canonical attribution
 * backlinks to https://smarter.poker/hub/poker-academy.
 * ============================================================================
 */

import referenceStyles from '../../src/components/training/academy/AcademyReference.module.css';
import React, { useState } from 'react';
import Head from 'next/head';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';
import { POKER_ACADEMY_SAMPLE_QUIZ_PROBLEMS } from '../../src/lib/seo/pokerAcademySeo.mjs';

export async function getServerSideProps({ res }) {
  setPublicSeoHtmlCache(res, { sMaxAge: 3600, staleWhileRevalidate: 86400 });
  const problems = POKER_ACADEMY_SAMPLE_QUIZ_PROBLEMS.map((prob, pIdx) => {
    const rawOptions = [
      { text: prob.acceptedAnswer, isCorrect: true },
      ...(prob.distractors || []).map((d) => ({ text: d, isCorrect: false })),
    ];
    const shift = (pIdx + 1) % rawOptions.length;
    const rotated = rawOptions.slice(shift).concat(rawOptions.slice(0, shift));
    return {
      id: prob.id,
      phaseLabel: prob.phaseLabel,
      question: prob.question,
      options: rotated,
    };
  });
  return {
    props: {
      problems,
    },
  };
}

const EMBED_SNIPPET =
  '<iframe src="https://smarter.poker/embed/poker-academy-spot" title="Smarter.Poker Free Poker Academy Spot Check" width="100%" height="620" style="border:0;border-radius:8px;overflow:hidden;" loading="lazy"></iframe>';

export default function EmbedPokerAcademySpotWidget({ problems = [] }) {
  const [selected, setSelected] = useState({});
  const [copiedEmbed, setCopiedEmbed] = useState(false);

  const answeredCount = problems.filter((p) => Object.prototype.hasOwnProperty.call(selected, p.id)).length;
  const correctCount = problems.filter((p) => {
    const idx = selected[p.id];
    return idx !== undefined && Boolean(p.options?.[idx]?.isCorrect);
  }).length;

  const handleCopyEmbed = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(EMBED_SNIPPET).then(() => {
        setCopiedEmbed(true);
        window.setTimeout(() => setCopiedEmbed(false), 2400);
      }).catch(() => {});
    }
  };

  return (
    <>
      <Head>
        <title>Free Poker Academy Spot Trainer | Smarter.Poker</title>
        <meta
          name="description"
          content="Interactive 5-Spot Texas Holdem Mini-Trainer Widget From Smarter.Poker Free Zero-To-Hero Poker Academy. Zero Cookies, Free To Embed."
        />
        <meta name="robots" content="noindex, follow" />
        <link rel="canonical" href="https://smarter.poker/hub/poker-academy" />
      </Head>

      <div
        className={referenceStyles.reference}
        style={{
          fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
          background: '#06101F',
          color: '#F8FAFC',
          padding: '16px',
          minHeight: '100vh',
          boxSizing: 'border-box',
          display: 'grid',
          gap: 14,
        }}
      >
        <header
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 8,
            paddingBottom: 10,
            borderBottom: '1px solid rgba(56, 189, 248, 0.28)',
          }}
        >
          <div>
            <div style={{ fontSize: 'var(--academy-detail)', fontWeight: 800, color: '#38BDF8', textTransform: 'uppercase' }}>
              100% Free Interactive Poker Course · Play-Credit Only
            </div>
            <h1 style={{ margin: '2px 0 0', fontSize: 'var(--academy-subheading)', fontWeight: 900, color: '#F8FAFC' }}>
              Zero-To-Hero Poker Academy Spot Check
            </h1>
          </div>
          <a
            href="https://smarter.poker/hub/poker-academy"
            target="_blank"
            rel="noopener"
            style={{
              minHeight: 44,
              padding: '0 14px',
              borderRadius: 6,
              background: '#00D4FF',
              color: '#06101F',
              fontSize: 'var(--academy-copy)',
              fontWeight: 900,
              textDecoration: 'none',
              display: 'inline-flex',
              alignItems: 'center',
            }}
          >
            Open Full 20-Course Academy Free
          </a>
        </header>

        <div style={{ display: 'grid', gap: 12 }}>
          {problems.map((prob, pIdx) => {
            const options = prob.options || [];
            const chosen = selected[prob.id];
            const hasAnswered = chosen !== undefined;
            return (
              <section
                key={prob.id}
                style={{
                  padding: '12px 14px',
                  borderRadius: 8,
                  background: 'rgba(15, 23, 42, 0.85)',
                  border: '1px solid rgba(148, 163, 184, 0.22)',
                  display: 'grid',
                  gap: 8,
                }}
              >
                <div style={{ fontSize: 'var(--academy-detail)', fontWeight: 800, color: '#4ADE80' }}>
                  {`Spot ${pIdx + 1} · ${prob.phaseLabel}`}
                </div>
                <strong style={{ fontSize: 'var(--academy-copy)', lineHeight: 1.45, color: '#F8FAFC' }}>
                  {prob.question}
                </strong>
                <div style={{ display: 'grid', gap: 6 }}>
                  {options.map((opt, idx) => {
                    const isPicked = chosen === idx;
                    const isWinner = Boolean(opt.isCorrect);
                    let border = '1px solid rgba(148, 163, 184, 0.25)';
                    let bg = '#06101F';
                    if (hasAnswered && isWinner) {
                      border = '1px solid #4ADE80';
                      bg = 'rgba(16, 185, 129, 0.16)';
                    } else if (hasAnswered && isPicked && !isWinner) {
                      border = '1px solid #F87171';
                      bg = 'rgba(239, 68, 68, 0.14)';
                    }
                    return (
                      <button
                        key={opt.text}
                        type="button"
                        onClick={() => setSelected((prev) => ({ ...prev, [prob.id]: idx }))}
                        style={{
                          minHeight: 44,
                          padding: '8px 12px',
                          borderRadius: 6,
                          border,
                          background: bg,
                          color: '#E2E8F0',
                          fontSize: 'var(--academy-copy)',
                          fontWeight: 600,
                          textAlign: 'left',
                          cursor: 'pointer',
                          lineHeight: 1.4,
                        }}
                      >
                        {opt.text}
                      </button>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>

        <footer
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 10,
            paddingTop: 10,
            borderTop: '1px solid rgba(148, 163, 184, 0.18)',
            fontSize: 'var(--academy-detail)',
            color: '#CBD5E1',
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
            <span>
              Score: <strong>{correctCount}</strong> / {problems.length} ({answeredCount} Answered)
            </span>
            {answeredCount > 0 && (
              <button
                type="button"
                onClick={() => setSelected({})}
                style={{
                  minHeight: 44,
                  padding: '0 10px',
                  borderRadius: 6,
                  border: '1px solid rgba(148, 163, 184, 0.3)',
                  background: '#06101F',
                  color: '#E2E8F0',
                  fontSize: 'var(--academy-detail)',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Reset Quiz
              </button>
            )}
            <button
              type="button"
              onClick={handleCopyEmbed}
              style={{
                minHeight: 44,
                padding: '0 10px',
                borderRadius: 6,
                border: '1px solid rgba(56, 189, 248, 0.4)',
                background: 'rgba(56, 189, 248, 0.12)',
                color: '#BAE6FD',
                fontSize: 'var(--academy-detail)',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {copiedEmbed ? 'Embed Code Copied' : 'Copy Free Embed Code'}
            </button>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
            <a
              href="https://smarter.poker/hub/training/academy/felt-lab"
              target="_blank"
              rel="noopener"
              style={{ color: '#86EFAC', fontWeight: 800, textDecoration: 'none' }}
            >
              Play Free 6-Max Felt Lab Table
            </a>
            <a
              href="https://smarter.poker/hub/poker-academy"
              target="_blank"
              rel="noopener"
              style={{ color: '#38BDF8', fontWeight: 800, textDecoration: 'none' }}
            >
              Powered By Smarter.Poker Free Poker Academy
            </a>
          </div>
        </footer>
      </div>
    </>
  );
}
