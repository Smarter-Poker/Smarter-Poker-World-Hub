/**
 * END-OF-PHASE PRACTICE REVIEW
 * ===========================================================================
 * Shown when a learner finishes a 20-hand Phase 1 to 4 practice session at the
 * Felt Lab table. Every decision is graded against what that phase taught and
 * every mistake links to the exact lesson that teaches it (lesson ids come from
 * lessonRegistry.mjs through phasePracticeReview.mjs). Signed-in learners also
 * get their missed lessons filed in the Mistake Vault by the server, which
 * re-grades the session itself; guests see the same review without saving.
 * No Diamonds: practice is client-played.
 * ===========================================================================
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { authedFetch, getAccessToken } from '../../../lib/authUtils';
import { gradePhasePracticeSession } from '../../../lib/academy/phasePracticeReview.mjs';
import { countLabel } from '../../../lib/format/countLabel.mjs';

const ACTION_LABEL = { fold: 'Fold', check: 'Check', call: 'Call', bet: 'Bet', raise: 'Raise' };
const STREET_LABEL = { preflop: 'Before The Flop', flop: 'Flop', turn: 'Turn', river: 'River' };

function listActions(actions) {
  const labels = actions.map((a) => ACTION_LABEL[a] || a);
  return labels.length > 1 ? `${labels.slice(0, -1).join(', ')} Or ${labels[labels.length - 1]}` : labels[0];
}

export default function PhasePracticeReview({ packId, decisions, onPlayAgain }) {
  const grading = useMemo(() => gradePhasePracticeSession(packId, decisions), [packId, decisions]);
  const [vaultStatus, setVaultStatus] = useState(() => (getAccessToken() ? 'saving' : 'guest'));
  const [vaultAdded, setVaultAdded] = useState(0);
  const submittedRef = useRef(false);

  useEffect(() => {
    if (submittedRef.current || vaultStatus !== 'saving') return;
    submittedRef.current = true;
    if (grading.totalCount === 0) {
      setVaultStatus('saved');
      return;
    }
    authedFetch('/api/training/academy/practice-session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        session: packId,
        decisions: grading.results.map(({ handId, street, action }) => ({ handId, street, action })),
      }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data?.success || data.vault?.status !== 'saved') {
          setVaultStatus('failed');
          return;
        }
        setVaultAdded((data.vault.added || []).length + (data.vault.alreadyQueued || []).length);
        setVaultStatus('saved');
      })
      .catch(() => setVaultStatus('failed'));
  }, [grading, packId, vaultStatus]);

  const mistakes = grading.results.filter((r) => !r.isCorrect);
  const phaseLabel = `Phase ${grading.phase}`;
  if (!grading.totalCount) return (
    <section className="sd-panel" aria-label={`${phaseLabel} Practice Review`}>
      <p role="status">No Decisions Were Recorded For This Practice Session.</p>
      <button type="button" className="sd-button" onClick={onPlayAgain}>Play Again</button>
    </section>
  );

  return (
    <section
      className="sd-panel"
      data-phase-practice-review={packId}
      aria-labelledby="phase-practice-review-title"
      style={{ display: 'grid', gap: 14, padding: 16, borderRadius: 8, border: '1px solid rgba(0, 212, 255, 0.45)' }}
    >
      <h3 id="phase-practice-review-title" style={{ margin: 0, fontSize: 'var(--academy-subheading, 1.375rem)' }}>
        {`${phaseLabel} Practice Review`}
      </h3>
      <p style={{ margin: 0, fontSize: 'var(--academy-copy, 1.125rem)' }} data-phase-practice-score="">
        <strong>{`${grading.correctCount} Of ${grading.totalCount}`}</strong>
        {` ${grading.totalCount === 1 ? 'Decision' : 'Decisions'} Matched The Lesson (${grading.scorePct}%) Across ${countLabel(grading.handsPlayed, 'Hand')}.`}
      </p>

      {vaultStatus === 'guest' && mistakes.length > 0 && (
        <p role="status" style={{ margin: 0 }}>
          Sign In To Save These Mistakes To Your Mistake Vault And Leak Radar.
        </p>
      )}
      {vaultStatus === 'saving' && <p role="status" style={{ margin: 0 }}>Saving Your Mistakes To The Mistake Vault…</p>}
      {vaultStatus === 'saved' && mistakes.length > 0 && (
        <p role="status" style={{ margin: 0 }}>
          {`${countLabel(vaultAdded, 'Lesson')} ${vaultAdded === 1 ? 'Is' : 'Are'} In Your Mistake Vault For Your Next Warm-Up.`}
        </p>
      )}
      {vaultStatus === 'failed' && (
        <p role="status" style={{ margin: 0 }}>
          We Could Not Confirm Your Mistakes Were Saved. Your Review Below Is Complete.
        </p>
      )}

      {mistakes.length === 0 ? (
        <p style={{ margin: 0 }}>Every Decision Matched The Lesson. Return To The Academy For Your Next Step.</p>
      ) : (
        <>
          <h4 style={{ margin: 0 }}>Lessons To Review</h4>
          <ul style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 8 }} data-phase-practice-lessons="">
            {grading.mistakesByLesson.map((entry) => (
              <li key={entry.lessonId}>
                <Link href={entry.lessonHref} className="sd-button" style={{ minHeight: 44, display: 'inline-flex', alignItems: 'center' }}>
                  {`${entry.courseNumber ? `Course ${entry.courseNumber}: ` : ''}${entry.lessonTitle}`}
                </Link>
                <span>{` ${countLabel(entry.missCount, 'Mistake')}`}</span>
              </li>
            ))}
          </ul>

          <h4 style={{ margin: 0 }}>Every Mistake</h4>
          <ol style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 12 }}>
            {mistakes.map((r) => (
              <li key={`${r.handId}-${r.street}`} data-phase-practice-mistake={r.handId}>
                <strong>{`${r.handTitle} · ${STREET_LABEL[r.street] || r.street}`}</strong>
                <p style={{ margin: '4px 0' }}>
                  {`You Chose ${ACTION_LABEL[r.action] || r.action}. The Lesson Teaches ${listActions(r.goodActions)}.`}
                </p>
                <p style={{ margin: '4px 0', color: '#CBD5E1' }}>{r.feedback}</p>
                <Link href={r.lessonHref} data-phase-practice-lesson={r.lessonId}>
                  {`Review: ${r.lessonTitle}`}
                </Link>
              </li>
            ))}
          </ol>
        </>
      )}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
        {onPlayAgain && (
          <button type="button" className="sd-button" onClick={onPlayAgain} style={{ minHeight: 44 }}>
            Play 20 Practice Hands Again
          </button>
        )}
        <Link className="sd-button sd-primary" href="/hub/poker-academy" style={{ minHeight: 44, display: 'inline-flex', alignItems: 'center' }}>
          Back To Poker Academy
        </Link>
      </div>
    </section>
  );
}
