/**
 * AcademyReaderReviewNudge.jsx: the spaced-review line inside the lesson
 * reader. Shown under a finished lesson when the signed-in learner has review
 * cards due (progress.reviewSchedule, src/lib/academy/reviewSchedule.mjs), so
 * a missed spot is reviewed while the learner is already studying. Loaded
 * after the lesson paints (next/dynamic) so the reader's first script is
 * unchanged.
 */
import React from 'react';
import { countLabel } from '../../../lib/format/countLabel.mjs';
import ui from './AcademyLearningFeatures.module.css';

export default function AcademyReaderReviewNudge({ schedule = null }) {
  const due = Number(schedule?.dueNow) || 0;
  if (due <= 0) return null;
  return (
    <aside className={`sd-panel ${ui.panel}`} aria-label="Review Cards Due" data-academy-reader-review="">
      <div className={ui.kicker}>Spaced Review</div>
      <p className={ui.lead}>
        {countLabel(due, 'Spot')} You Missed Earlier {due === 1 ? 'Is' : 'Are'} Due For Review. A Two-Minute Review Now Keeps {due === 1 ? 'It' : 'Them'} Fresh.
      </p>
      <div className={ui.actions}>
        <a className="sd-button sd-primary" href="/hub/poker-academy?review=start#mistake-vault">Review {countLabel(due, 'Card')} Now</a>
      </div>
    </aside>
  );
}
