import Link from 'next/link';
import { useEffect, useState } from 'react';
import { getAuthUser, authedFetch } from '../../../lib/authUtils';
import {
  LEADERBOARD_MIN_QUESTIONS,
  qualificationProgressPercent,
} from '../../../lib/training/leaderboardQualification.mjs';
import styles from './TrainingLobby.module.css';

function formatMoreAnswers(n) {
  const count = Math.max(0, Number(n) || 0);
  const unit = count === 1 ? 'Answer' : 'Answers';
  return `${count.toLocaleString()} More ${unit}`;
}

export default function TrainingLeaderboardProgress({
  pt, initialEntry = undefined }) {
  const [entry, setEntry] = useState(initialEntry ?? null);

  useEffect(() => {
    if (initialEntry !== undefined) {
      setEntry(initialEntry);
      return undefined;
    }
    const user = typeof getAuthUser === 'function' ? getAuthUser() : null;
    if (!user?.id) return undefined;

    let cancelled = false;
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    authedFetch('/api/training/leaderboard?period=alltime&limit=1', {
      method: 'GET',
      signal: ctrl ? ctrl.signal : undefined,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data?.success) return;
        const myEntry = data.myEntry;
        if (!myEntry || myEntry.qualified !== false) {
          setEntry(null);
          return;
        }
        setEntry({
          questionsAnswered: Math.max(0, Number(myEntry.questionsAnswered) || 0),
          minQuestions: Number(myEntry.minQuestions || data.minQuestions || LEADERBOARD_MIN_QUESTIONS.alltime),
          questionsToQualify: Math.max(0, Number(myEntry.questionsToQualify) || 0),
          qualified: false,
        });
      })
      .catch(() => {
        // Non-blocking lobby telemetry: fail quietly without altering the lobby.
      });

    return () => {
      cancelled = true;
      ctrl?.abort();
    };
  }, [initialEntry]);

  if (!entry || entry.qualified !== false) return null;
  const answered = Math.max(0, Number(entry.questionsAnswered) || 0);
  const remaining = Math.max(0, Number(entry.questionsToQualify) || 0);
  if (answered <= 0 || remaining <= 0) return null;
  const minQuestions = Math.max(1, Number(entry.minQuestions) || LEADERBOARD_MIN_QUESTIONS.alltime);
  const pct = qualificationProgressPercent(answered, minQuestions);

  return (
    <section
      className={styles.leaderboardProgress}
      data-lobby-leaderboard-progress="true"
      aria-labelledby="lobby-leaderboard-qual-title"
    >
      <div className={styles.leaderboardProgressHead}>
        <div>
          <h3 id="lobby-leaderboard-qual-title" className={styles.leaderboardProgressTitle}>
            {pt ? 'Como entrar no ranking' : 'Leaderboard Qualification'}
          </h3>
          <p className={styles.leaderboardProgressSub}>
            {pt ? `${answered} / ${minQuestions} verificadas · Restam ${remaining}` : <>{answered.toLocaleString()} / {minQuestions.toLocaleString()} Verified · {formatMoreAnswers(remaining)} To Rank</>}
          </p>
        </div>
        <Link href="/hub/training/leaderboard" className={`${styles.chromeButton} ${styles.leaderboardProgressLink}`}>
          {pt ? 'Ver ranking' : 'View Leaderboard'}
        </Link>
      </div>
      <div
        className={styles.leaderboardProgressTrack}
        role="progressbar"
        aria-label={pt ? 'Progresso para entrar no ranking' : 'Leaderboard Qualification Progress'}
        aria-valuenow={answered}
        aria-valuemin={0}
        aria-valuemax={minQuestions}
      >
        <div className={styles.leaderboardProgressFill} style={{ width: `${pct}%` }} />
      </div>
    </section>
  );
}
