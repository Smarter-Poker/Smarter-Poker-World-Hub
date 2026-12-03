import { useEffect, useState } from 'react';
import TriviaCardText from '../TriviaCardText';
import { authedFetch } from '../../../lib/authUtils';
import { toTitleCase } from '../../../lib/trivia/titleCase';
import { buildRoundQuestionRows } from './roundQuestionRecapModel.mjs';
import styles from './RoundQuestionRecap.module.css';

// One successful read per session per page view: the recap dialog and the My
// Run card can both be mounted for the same round.
const reviewCache = new Map();

async function loadReview(sessionId, signal) {
    if (reviewCache.has(sessionId)) return reviewCache.get(sessionId);
    const response = await authedFetch(
        `/api/trivia/session-review?sessionId=${encodeURIComponent(sessionId)}`,
        { method: 'GET', cache: 'no-store', signal },
    );
    const payload = await response.json().catch(() => null);
    // 409 means the server has not released this round's review yet. That is
    // the server's decision; the recap simply shows no question list.
    if (!response.ok || payload?.success !== true || !Array.isArray(payload.items)) return null;
    reviewCache.set(sessionId, payload.items);
    return payload.items;
}

/**
 * Question-by-question round recap: each question with the player's answer
 * and the correct answer, inline. It shows only what /api/trivia/session-review
 * returns, and that route answers only once the server has resolved the
 * round, so nothing is revealed here that the server has not released.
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
        loadReview(sessionId, controller.signal)
            .then((items) => { if (active) setRows(items ? buildRoundQuestionRows(items) : null); })
            .catch(() => { if (active) setRows(null); });
        return () => {
            active = false;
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
