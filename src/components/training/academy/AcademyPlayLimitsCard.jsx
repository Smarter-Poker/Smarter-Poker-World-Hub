/**
 * AcademyPlayLimitsCard.jsx: what a Course 1 graduate sees on the Academy
 * home before the First Seat card. "Take Your First Seat" is offered only
 * after Play Within Your Limits is read and a time limit and a stop-loss
 * are saved (progress.playLimits).
 */
import React from 'react';
import Link from 'next/link';
import { PLAY_LIMITS_PAGE_HREF } from '../../../content/academy/playWithinLimits.mjs';
import ui from './AcademyLearningFeatures.module.css';

export default function AcademyPlayLimitsCard() {
  return (
    <section className={`sd-panel ${ui.panel}`} aria-labelledby="academy-play-limits" data-academy-play-limits-card="">
      <div className={ui.kicker}>Course 1 Complete · One Last Page</div>
      <h2 id="academy-play-limits" className={ui.title}>Before Your First Seat: Play Within Your Limits</h2>
      <p className={ui.lead}>
        Three Minutes On Bankroll, A Time Limit, A Loss Limit, Tilt And When To Stop. Save Your Two Limits And Your First Seat Opens.
      </p>
      <div className={ui.actions}>
        <Link className="sd-button sd-primary" href={PLAY_LIMITS_PAGE_HREF}>Set My Limits</Link>
      </div>
    </section>
  );
}

const FIRST_LINK_STYLE = Object.freeze({
  minHeight: 44,
  padding: '0 16px',
  borderRadius: 8,
  border: '1px solid rgba(74, 222, 128, 0.45)',
  background: 'rgba(74, 222, 128, 0.14)',
  color: '#86EFAC',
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
export function PlayLimitsFirstLink() {
  return (
    <Link href={PLAY_LIMITS_PAGE_HREF} style={FIRST_LINK_STYLE} data-play-limits-first="">
      Set Your Limits Before Your First 20 Hands
    </Link>
  );
}
