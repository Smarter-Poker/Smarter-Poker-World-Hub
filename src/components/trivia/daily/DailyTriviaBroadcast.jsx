import { useEffect, useState } from 'react';
import ResponsiveModeArt from '../console/ResponsiveModeArt';
import StreakFreezeWidget from '../StreakFreezeWidget';
import TriviaResultSummaryCard from '../TriviaResultSummaryCard';
import { printPlayerName } from '../LeaderboardDisplay';
import { formatTriviaDisplayNumber } from '../../../lib/trivia/formatTriviaDisplayNumber';
import { DAILY_SEAT_TICKET_EARN_NOTE } from '../../../lib/trivia/quizProgressStore.mjs';
import { formatDailyResetCountdown, normalizeDailyLeaderboard, projectDailyAttempt } from './dailyTriviaModel.mjs';
import styles from './DailyTriviaBroadcast.module.css';

function inkClass(ink) {
    if (ink === 'green') return 'tc-ink--green';
    if (ink === 'cyan') return 'tc-ink--cyan';
    if (ink === 'red') return 'tc-ink--red';
    return 'tc-ink--blue';
}

function DailyLeaderboard({ state, entries, currentUserId, error, onRetry }) {
    const rows = normalizeDailyLeaderboard(entries);
    return (
        <section className={styles.leaderboard} aria-labelledby="daily-streak-standings">
            <div className={styles.sectionHead}>
                <h2 id="daily-streak-standings">Daily Streak Standings</h2>
                <span className="tc-label">Live Ledger</span>
            </div>
            {state === 'loading' ? (
                <p className="trivia-console-copy tc-ink--blue" role="status">Loading Verified Standings</p>
            ) : state === 'error' ? (
                <div className={styles.state} role="alert">
                    <p>{error || 'The standings could not be loaded.'}</p>
                    <button type="button" className="tc-word" onClick={onRetry}>Retry Standings</button>
                </div>
            ) : rows.length === 0 ? (
                <p className="trivia-console-copy tc-ink--muted">No Verified Daily Finishes Are Posted Yet.</p>
            ) : (
                <ol className={styles.rankings} aria-label="Daily Trivia Streaks">
                    {rows.map((entry, index) => {
                        const isCurrent = entry.userId === currentUserId;
                        return (
                            <li key={entry.userId} className={styles.ranking} aria-current={isCurrent ? 'true' : undefined}>
                                <span className={styles.rank}>{String(index + 1).padStart(2, '0')}</span>
                                <span className={styles.player}>
                                    <strong>{printPlayerName(entry.username, 'Player')}</strong>
                                    {isCurrent ? <span className="tc-label">You</span> : null}
                                </span>
                                <span className={styles.record}>
                                    <strong>{formatTriviaDisplayNumber(entry.streak)} Day Streak</strong>
                                    <span>{entry.accuracy}% Accuracy · {formatTriviaDisplayNumber(entry.gamesPlayed)} {entry.gamesPlayed === 1 ? 'Run' : 'Runs'}</span>
                                </span>
                            </li>
                        );
                    })}
                </ol>
            )}
        </section>
    );
}

export default function DailyTriviaBroadcast({
    art,
    signedIn,
    online = true,
    status = 'loading',
    statusError = null,
    completed = false,
    recoverable = false,
    tagline = null,
    questionsCount = 10,
    dailyCap = 10,
    userDiamonds = 0,
    userStreak = 0,
    bestStreak = 0,
    personalBest = null,
    leaderboardState = 'loading',
    leaderboard = [],
    leaderboardError = null,
    currentUserId = null,
    onRetryStatus,
    onRetryLeaderboard,
    onBalanceChange,
}) {
    // Keep server and first client render identical; the browser replaces this
    // neutral label immediately with its Chicago-anchored countdown.
    const [resetIn, setResetIn] = useState('Checking');
    useEffect(() => {
        const update = () => setResetIn(formatDailyResetCountdown());
        update();
        const interval = window.setInterval(update, 30000);
        return () => window.clearInterval(interval);
    }, []);

    const attempt = projectDailyAttempt({ signedIn, online, status, completed, recoverable });
    return (
        <div className={styles.broadcast} data-daily-attempt={attempt.key}>
            <div className={styles.artStage}>
                <ResponsiveModeArt art={art} priority sizes="(min-width: 1024px) 600px, 100vw" />
                <span className={styles.frequency} aria-hidden="true">SP · DAILY · CHI</span>
            </div>

            <section className={styles.statusDeck} aria-labelledby="daily-attempt-state">
                {tagline ? <p className={styles.tagline}>{tagline}</p> : null}
                <div className={styles.attempt} aria-live="polite">
                    <span className="tc-label">Today’s Attempt</span>
                    <h2 id="daily-attempt-state" className={inkClass(attempt.ink)}>{attempt.label}</h2>
                    <p>{attempt.key === 'error' && statusError ? statusError : attempt.detail}</p>
                </div>

                <dl className={styles.telemetry}>
                    <div><dt>Questions</dt><dd>{formatTriviaDisplayNumber(questionsCount)}</dd></div>
                    <div><dt>Clock</dt><dd>Untimed</dd></div>
                    <div><dt>Entry</dt><dd className="tc-ink--green">Free</dd></div>
                    <div><dt>Completion Bonus</dt><dd className="tc-ink--cyan">10 Diamonds</dd></div>
                    <div><dt>Daily Earning Cap</dt><dd>{formatTriviaDisplayNumber(dailyCap)} Diamonds</dd></div>
                    <div><dt>Current Streak</dt><dd>{signedIn ? `${formatTriviaDisplayNumber(userStreak)} Days` : 'Sign In'}</dd></div>
                    <div><dt>Best Streak</dt><dd>{signedIn ? `${formatTriviaDisplayNumber(bestStreak)} Days` : 'Sign In'}</dd></div>
                    {signedIn ? <div><dt>Your Diamonds</dt><dd className="tc-ink--cyan">{formatTriviaDisplayNumber(userDiamonds)}</dd></div> : null}
                    {personalBest != null ? <div><dt>Best Score</dt><dd>{formatTriviaDisplayNumber(personalBest)}</dd></div> : null}
                    <div><dt>Daily Reset</dt><dd>{resetIn} · Chicago</dd></div>
                </dl>

                <p
                    data-daily-seat-ticket-rule="true"
                    className="trivia-console-copy tc-ink--green"
                    style={{ margin: '10px 0 0', fontSize: '13px', fontWeight: 700 }}
                >
                    {DAILY_SEAT_TICKET_EARN_NOTE}
                </p>

                {status === 'error' && signedIn ? (
                    <button type="button" className="tc-word" onClick={onRetryStatus}>Retry Attempt Status</button>
                ) : null}
            </section>

            <div className={styles.streakVault}>
                <StreakFreezeWidget
                    signedIn={Boolean(signedIn)}
                    online={online}
                    userId={currentUserId}
                    currentStreak={userStreak}
                    bestStreak={bestStreak}
                    initialBalance={userDiamonds}
                    onBalanceChange={onBalanceChange}
                />
            </div>

            <DailyLeaderboard
                state={leaderboardState}
                entries={leaderboard}
                currentUserId={currentUserId}
                error={leaderboardError}
                onRetry={onRetryLeaderboard}
            />
        </div>
    );
}

export function DailySettlementReceipt({ result }) {
    if (!result?.sessionId) return null;
    const receipt = result?.receipt && typeof result.receipt === 'object' ? result.receipt : null;
    const reward = Math.max(0, Number(result.diamondsEarned) || 0);
    const bonus = Math.max(0, Number(result.dailyBonusDiamonds) || 0);
    const voided = Math.max(0, Number(result.voidedCount) || 0);
    const skipped = Math.max(0, Number(result.skippedCount) || 0);
    return (
        <div className={styles.receipt}>
            {!receipt ? (
                <div className={styles.state} role="alert">
                    <p>The Server Grade Was Received, But Its Verified Confirmation Is Currently Unavailable.</p>
                </div>
            ) : null}
            <TriviaResultSummaryCard
                modeTitle="Daily Trivia"
                correct={result.correctCount}
                total={result.totalQuestions}
                diamondsAwarded={reward}
                dailyBonusDiamonds={bonus}
                streak={result.streak > 0 ? result.streak : null}
                timeSpent={result.timeSpent}
                skippedCount={skipped}
                voidedCount={voided}
                verifiedLabel={result.settlementReplayed ? 'Synced' : 'Verified'}
                sessionId={receipt?.sessionId || result.sessionId}
                resultHash={receipt?.resultHash}
            />
        </div>
    );
}

export { DailyLeaderboard };
