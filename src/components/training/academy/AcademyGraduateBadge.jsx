/**
 * AcademyGraduateBadge.jsx
 * ===========================================================================
 * Reusable #SMARTERDESIGN verified credential pill for Zero-To-Hero Poker
 * Academy graduates. Renders across Training Hub surfaces (Academy Command
 * Center, Training Progress, Training Achievements) and links directly to the
 * public diploma verification route when a certificateCode is present.
 * ===========================================================================
 */

import React from 'react';
import Link from 'next/link';
import { Award, ShieldCheck } from 'lucide-react';

export default function AcademyGraduateBadge({
  graduatedAt,
  capstonePassed,
  certificateCode,
  compact = false,
}) {
  if (!Boolean(graduatedAt) && !Boolean(capstonePassed)) {
    return null;
  }

  const trimmedCode = typeof certificateCode === 'string' ? certificateCode.trim() : '';
  const href = trimmedCode
    ? `/hub/training/academy/verify/${encodeURIComponent(trimmedCode)}`
    : '/hub/training/academy';
  const ariaLabel = trimmedCode
    ? `Zero-To-Hero Graduate - View Verified Diploma ${trimmedCode}`
    : 'Zero-To-Hero Graduate - Open Poker Academy';

  return (
    <Link
      href={href}
      aria-label={ariaLabel}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: compact ? 6 : 8,
        minHeight: compact ? 32 : 38,
        padding: compact ? '4px 10px' : '5px 12px',
        borderRadius: 6,
        background:
          'linear-gradient(135deg, rgba(0, 212, 255, 0.2) 0%, rgba(11, 28, 44, 0.96) 55%, rgba(74, 222, 128, 0.16) 100%)',
        border: '1px solid rgba(0, 212, 255, 0.58)',
        boxShadow: 'inset 0 1px 0 rgba(224, 242, 254, 0.22)',
        color: '#E0F2FE',
        textDecoration: 'none',
        lineHeight: 1.2,
        whiteSpace: 'nowrap',
      }}
    >
      <Award
        size={compact ? 14 : 16}
        color="#00D4FF"
        style={{ flexShrink: 0 }}
        aria-hidden="true"
      />
      <span
        style={{
          display: 'inline-flex',
          flexDirection: compact ? 'row' : 'column',
          alignItems: compact ? 'center' : 'flex-start',
          gap: compact ? 6 : 1,
        }}
      >
        <span
          style={{
            fontSize: compact ? 12 : 12.5,
            fontWeight: 800,
            color: '#F8FAFC',
            letterSpacing: '0.02em',
          }}
        >
          Zero-To-Hero Graduate
        </span>
        {!compact && (
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              fontSize: 12,
              fontWeight: 700,
              color: '#86EFAC',
            }}
          >
            <ShieldCheck size={12} color="#4ADE80" aria-hidden="true" />
            <span>Verified Diploma</span>
          </span>
        )}
      </span>
    </Link>
  );
}
