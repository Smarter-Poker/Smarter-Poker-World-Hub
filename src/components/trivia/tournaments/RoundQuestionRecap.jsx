import { useEffect, useState } from 'react';
import TriviaCardText from '../TriviaCardText';
import { authedFetch } from '../../../lib/authUtils';
import { toTitleCase } from '../../../lib/trivia/titleCase';
import { buildRoundQuestionRows } from './roundQuestionRecapModel.mjs';
import styles from './RoundQuestionRecap.module.css';

// One successful read per session per page view: the recap dialog and the My
// Run card can both be mounted for the same round.
const reviewCache = new Map();
const LOCKED = Symbol('review_locked');
// A round window is five minutes; retry a locked review on this cadence.
export const RECAP_LOCKED_RETRY_MS = 15_000;
const RECAP_LOCKED_MAX_TRIES = 40;

async function loadReview(sessionId, signal) {
    if (reviewCache.has(sessionId)) return reviewCache.get(sessionId);
    const response = await authedFetch(
        `/api/trivia/session-review?sessionId=${encodeURIComponent(sessionId)}`,
        { method: 'GET', cache: 'no-store', signal },
    );
    const payload = await response.json().catch(() => null);
    // 409 means the server has not released this round's review yet (the
    // round is still open for other matchups). The caller retries until it is.
    if (response.status === 409) return LOCKED;
    if (!response.ok || payload?.success !== true || !Array.isArray(payload.items)) return null;
    reviewCache.set(sessionId, payload.items);
    return payload.items;
}

/**
 * Question-by-question round recap: each question with the player's answer
 * and the correct answer, inline. It shows only what /api/trivia/session-review
 * returns. For a Nightly round that route answers only after the round has
 * closed for every matchup, so nothing is revealed here that another player
 * could still use.
 */
export default function RoundQuestionRecap({ sessionId }) {
    const [rows, setRows] = useState(null);

    useEffect(() => {
        if (!sessionId) {
            setRows(null);
            return undefined;
        }
        const controller = new AbortController();
        let active = true;
        let timer = null;
        let tries = 0;
        const attempt = () => {
            tries += 1;
            loadReview(sessionId, controller.signal)
                .then((items) => {
                    if (!active) return;
                    if (items === LOCKED) {
                        setRows(null);
                        if (tries < RECAP_LOCKED_MAX_TRIES) timer = window.setTimeout(attempt, RECAP_LOCKED_RETRY_MS);
                        return;
                    }
                    setRows(items ? buildRoundQuestionRows(items) : null);
                })
                .catch(() => { if (active) setRows(null); });
        };
        attempt();
        return () => {
            active = false;
            if (timer) window.clearTimeout(timer);
            controller.abort();
        };
    }, [sessionId]);

    if (!rows || rows.length === 0) return null;
    return (
        <section className={styles.root} data-round-question-recap="true" aria-label="Question By Question">
            <h3 className={styles.heading}>Question By Question</h3>
            <ol className={styles.list}>
                {rows.map((row) => (
                    <li key={row.key} className={styles.row} data-question-result={row.result}>
                        <span className={`${styles.mark} ${styles[`mark_${row.result}`]}`} aria-hidden="true">{row.mark}</span>
                        <div className={styles.body}>
                            <p className={styles.question}>
                                <span className={styles.number}>{row.position}.</span>{' '}
                                <TriviaCardText text={row.question} formatText={toTitleCase} />
                            </p>
                            <p className={styles.answer}>
                                <span className={styles.answerLabel}>Your Answer</span>
                                <span className={row.result === 'correct' ? styles.inkGreen : row.result === 'missed' ? styles.inkRed : styles.inkMuted}>
                                    {row.yourAnswer ? <TriviaCardText text={row.yourAnswer} formatText={toTitleCase} /> : row.resultLabel}
                                </span>
                            </p>
                            {row.result !== 'correct' && row.correctAnswer ? (
                                <p className={styles.answer}>
                                    <span className={styles.answerLabel}>Correct Answer</span>
                                    <span className={styles.inkGreen}><TriviaCardText text={row.correctAnswer} formatText={toTitleCase} /></span>
                                </p>
                            ) : null}
                        </div>
                    </li>
                ))}
            </ol>
        </section>
    );
}
