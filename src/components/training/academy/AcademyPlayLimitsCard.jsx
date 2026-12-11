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
