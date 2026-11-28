/**
 * Compact #SMARTERDESIGN segmented progress strip for active Trivia runs.
 * Renders emerald (correct), crimson (wrong), muted (skipped), cobalt (active),
 * and steel (upcoming) segments. Caps rendered pills at 25 for 100-question
 * Endless runs by displaying a centered sliding window.
 * When `streak >= 3`, displays a canonical #SMARTERDESIGN hot-streak badge
 * (`warm` / `hot` / `fire`) and illuminates active progress segments.
 */
export default function TriviaQuestionProgress({
    total = 0,
    currentIndex = 0,
    outcomes = [],
    label = 'Question Progress',
    streak = 0,
}) {
    const safeTotal = Number.isInteger(total) && total > 0 ? total : 0;
    if (safeTotal <= 1) return null;

    const safeStreak = Number.isFinite(Number(streak)) ? Math.max(0, Math.floor(Number(streak))) : 0;
    let streakTier = null;
    let streakLabel = null;
    if (safeStreak >= 10) {
        streakTier = 'fire';
        streakLabel = `${safeStreak} On Fire`;
    } else if (safeStreak >= 5) {
        streakTier = 'hot';
        streakLabel = `${safeStreak} Streak Hot`;
    } else if (safeStreak >= 3) {
        streakTier = 'warm';
        streakLabel = `${safeStreak} In A Row`;
    }

    const maxSegments = 25;
    let start = 0;
    let end = safeTotal;
    if (safeTotal > maxSegments) {
        const half = Math.floor(maxSegments / 2);
        start = Math.max(0, Math.min(currentIndex - half, safeTotal - maxSegments));
        end = start + maxSegments;
    }

    const segments = [];
    for (let i = start; i < end; i += 1) {
        const outcome = outcomes[i];
        let state = 'upcoming';
        if (outcome === 'correct' || outcome === true) state = 'correct';
        else if (outcome === 'wrong' || outcome === false) state = 'wrong';
        else if (outcome === 'skipped') state = 'skipped';
        else if (i === currentIndex) state = 'current';
        else if (i < currentIndex) state = 'answered';
        segments.push({ index: i, state });
    }

    return (
        <div
            className={`trivia-q-progress${streakTier ? ` trivia-q-progress--${streakTier}` : ''}`}
            data-streak-tier={streakTier || undefined}
            role="progressbar"
            aria-label={streakLabel ? `${label} · ${streakLabel}` : label}
            aria-valuemin={1}
            aria-valuemax={safeTotal}
            aria-valuenow={Math.min(safeTotal, Math.max(1, currentIndex + 1))}
        >
            <div className="trivia-q-progress__rail">
                {segments.map((seg) => (
                    <span
                        key={seg.index}
                        className={`trivia-q-progress__seg trivia-q-progress__seg--${seg.state}`}
                        aria-hidden="true"
                    />
                ))}
            </div>
            {streakTier && (
                <span
                    className={`trivia-q-progress__streak trivia-q-progress__streak--${streakTier}`}
                    data-streak-tier={streakTier}
                >
                    {streakLabel}
                </span>
            )}
        </div>
    );
}
