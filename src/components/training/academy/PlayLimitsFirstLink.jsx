/**
 * PlayLimitsFirstLink.jsx: kept in its own small file (no lesson content, no
 * CSS module) because the certificate card that shows it is also on the
 * public verify page, whose bundle has a ceiling.
 */
import React from 'react';
import Link from 'next/link';
import { PLAY_LIMITS_PAGE_HREF } from '../../../content/academy/playLimitsHref.mjs';

const FIRST_LINK_STYLE = Object.freeze({
  minHeight: 44,
  padding: '0 16px',
  borderRadius: 8,
  border: '1px solid rgba(125, 211, 252, 0.45)',
  background: 'rgba(125, 211, 252, 0.14)',
  color: '#BAE6FD',
  fontWeight: 800,
  fontSize: 13,
  textDecoration: 'none',
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
});

/**
 * Stands where a graduate card would link straight to the first twenty hands
 * in Club Arena, until the graduate has saved limits: the seat is offered
 * only after Play Within Your Limits, wherever it is offered.
 */
export default function PlayLimitsFirstLink() {
  return (
    <Link href={PLAY_LIMITS_PAGE_HREF} style={FIRST_LINK_STYLE} data-play-limits-first="">
      Set Your Limits Before Your First 20 Hands
    </Link>
  );
}
