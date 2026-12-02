/**
 * AcademyPublicEntryBanner.jsx
 * Pure static #SMARTERDESIGN entry banner for public SEO beginner pages.
 * Zero network calls, zero auth fetches, SSR-safe.
 */

import React from 'react';
import Link from 'next/link';
import { GraduationCap, ArrowRight, Play } from 'lucide-react';

const PROOF_STRIP = '100 Interactive Lessons \u00B7 10 Hands-On Labs \u00B7 120+ Lingo Terms \u00B7 Play Credits Only';

export default function AcademyPublicEntryBanner({
  badgeText = 'Free 30-Day Beginner Course',
  title = 'Never Played Poker Before? Go Zero To Hero In 30 Days.',
  subtitle = 'Follow A Structured 5-Phase Beginner Path With Guided Lessons, Interactive Labs, And A Play-Credit Felt Table.',
  ctaHref = '/hub/training/academy',
  ctaLabel = 'Start Day 1 - Free',
  secondaryHref = '/hub/training/academy/felt-lab',
  secondaryLabel = 'Try Felt Lab',
}) {
  return (
    <section
      aria-label={title}
      data-training-authority="authored-curriculum-server-graded"
      style={{
        width: '100%',
        boxSizing: 'border-box',
        margin: '18px 0 22px',
        padding: '18px 20px',
        borderRadius: 8,
        background:
          'linear-gradient(135deg, rgba(0, 212, 255, 0.12) 0%, rgba(11, 18, 32, 0.96) 55%, rgba(59, 130, 246, 0.12) 100%)',
        border: '1px solid rgba(56, 189, 248, 0.34)',
        boxShadow: '0 8px 24px rgba(4, 13, 24, 0.45)',
      }}
    >
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 16,
        }}
      >
        <div style={{ flex: '1 1 280px', minWidth: 0 }}>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '3px 8px',
              marginBottom: 8,
              borderRadius: 4,
              background: 'rgba(0, 212, 255, 0.1)',
              border: '1px solid rgba(0, 212, 255, 0.3)',
              fontSize: 12,
              fontWeight: 700,
              letterSpacing: '0.06em',
              textTransform: 'uppercase',
              color: '#00D4FF',
            }}
          >
            <GraduationCap size={14} aria-hidden="true" />
            <span>{badgeText}</span>
          </div>

          <h2
            style={{
              margin: '0 0 6px',
              fontSize: 'clamp(18px, 2.3vw, 22px)',
              fontWeight: 800,
              lineHeight: 1.25,
              color: '#F8FAFC',
            }}
          >
            {title}
          </h2>

          {subtitle ? (
            <div
              style={{
                margin: '0 0 10px',
                fontSize: 14,
                lineHeight: 1.5,
                color: '#CBD5E1',
                maxWidth: 640,
              }}
            >
              {subtitle}
            </div>
          ) : null}

          <div
            style={{
              fontSize: 12,
              fontWeight: 600,
              lineHeight: 1.5,
              color: '#BAE6FD',
              letterSpacing: '0.01em',
            }}
          >
            {PROOF_STRIP}
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: 10,
          }}
        >
          <Link
            href={ctaHref}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 7,
              minHeight: 44,
              padding: '0 18px',
              borderRadius: 6,
              background: '#00D4FF',
              color: '#06101F',
              fontSize: 14,
              fontWeight: 800,
              textDecoration: 'none',
              whiteSpace: 'nowrap',
            }}
          >
            <Play size={15} aria-hidden="true" />
            <span>{ctaLabel}</span>
          </Link>

          <Link
            href={secondaryHref}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              minHeight: 44,
              padding: '0 14px',
              borderRadius: 6,
              background: 'rgba(11, 18, 32, 0.85)',
              border: '1px solid rgba(148, 163, 184, 0.35)',
              color: '#E2E8F0',
              fontSize: 13,
              fontWeight: 700,
              textDecoration: 'none',
              whiteSpace: 'nowrap',
            }}
          >
            <span>{secondaryLabel}</span>
            <ArrowRight size={14} aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
  );
}
