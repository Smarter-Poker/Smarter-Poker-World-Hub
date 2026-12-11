/**
 * AcademyReviewQueue.jsx: the spaced-review queue on the Academy home.
 * ===========================================================================
 * Every question and practice hand a learner got wrong comes back a day
 * later, then a week later, then further out after each correct review
 * (src/lib/academy/reviewSchedule.mjs). The schedule is stored server-side in
 * public.academy_review_queue and summarised by GET
 * /api/training/academy/progress as `reviewSchedule`. This card only shows
 * it: due now, tomorrow, this week, later, and one line per lesson. Starting
 * the review opens the Mistake Vault warm-up in My Study, which the server
 * grades and reschedules.
 * ===========================================================================
 */

import React from 'react';
import Link from 'next/link';
import { countLabel } from '../../../lib/format/countLabel.mjs';
import { reviewDueLabel, reviewIntervalLabel } from '../../../lib/academy/reviewSchedule.mjs';
import ui from './AcademyLearningFeatures.module.css';

export const REVIEW_START_HREF = '/hub/poker-academy?review=start#mistake-vault';

export default function AcademyReviewQueue({ schedule = null, now = null }) {
  if (!schedule || typeof schedule !== 'object') return null;
  const active = Number(schedule.active) || 0;
  const mastered = Number(schedule.mastered) || 0;
  if (active === 0 && mastered === 0) return null;
  const dueNow = Number(schedule.dueNow) || 0;
  const clock = now instanceof Date ? now : new Date();
  const lessons = Array.isArray(schedule.lessons) ? schedule.lessons : [];
  return (
    <section className={`sd-panel ${ui.panel}`} aria-labelledby="academy-review-queue" data-academy-review-queue="">
      <div className={ui.kicker}>Spaced Review</div>
      <h2 id="academy-review-queue" className={ui.title}>Review</h2>
      <p className={ui.lead}>
        A Spot You Missed Comes Back A Day Later, Then A Week Later, Then Further Out Each Time You Get It Right.
      </p>
      <dl className={ui.tiles}>
        <div className={ui.tile} data-lit={dueNow > 0 ? '' : undefined}><dt>Due Now</dt><dd>{dueNow}</dd></div>
        <div className={ui.tile}><dt>Tomorrow</dt><dd>{Number(schedule.dueTomorrow) || 0}</dd></div>
        <div className={ui.tile}><dt>This Week</dt><dd>{Number(schedule.dueThisWeek) || 0}</dd></div>
        <div className={ui.tile}><dt>Mastered</dt><dd>{mastered}</dd></div>
      </dl>
      {lessons.length > 0 && (
        <ul className={ui.rows} aria-label="Review Cards By Lesson">
          {lessons.map((line) => {
            const due = Number(line.dueNow) > 0;
            const cards = Number(line.dueNow) + Number(line.upcoming);
            return (
              <li key={line.lessonId || 'unlinked'} className={ui.row} data-due={due ? '' : undefined}>
                <div className={ui.rowMain}>
                  <span className={ui.rowTitle}>
                    {line.href ? <Link href={line.href} prefetch={false}>{line.title}</Link> : line.title}
                  </span>
                  <span className={ui.rowMeta}>
                    {countLabel(cards, 'Card')} · Next Gap {reviewIntervalLabel(line.box)}
                  </span>
                </div>
                <span className={ui.badge} data-due={due ? '' : undefined}>
                  {due ? 'Due Now' : reviewDueLabel(line.nextDueAt, clock)}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      <div className={ui.actions}>
        {dueNow > 0
          ? <a className="sd-button sd-primary" href={REVIEW_START_HREF}>Review {countLabel(dueNow, 'Card')} Now</a>
          : <p className={ui.note} role="status">
              {active > 0 ? `Nothing Is Due Right Now. Your Next Review Is ${reviewDueLabel(schedule.nextDueAt, clock)}.` : 'Every Card Is Mastered. New Misses Will Show Up Here.'}
            </p>}
      </div>
    </section>
  );
}
