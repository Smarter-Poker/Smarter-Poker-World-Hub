/**
 * Spoiler-free Wordle-style Daily Trivia share grid and Friend Ghost
 * challenge link builder.
 *
 * Pure module (zero I/O) so both client share modals and Node regression tests
 * produce identical, deterministic share blocks.
 */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidDailyGhostSessionId(value) {
    return typeof value === 'string' && UUID_RE.test(value.trim());
}

/**
 * Convert an array of answer outcomes or a C/W/S grid string into a compact
 * spoiler-free emoji row (green = correct, red = miss, white = skipped).
 *
 * @param {{ answers?: Array<object|boolean>, grid?: string, correctCount?: number, totalQuestions?: number }} input
 * @returns {{ emojiRow: string, compactCode: string }}
 */
export function buildDailyEmojiGrid({ answers = null, grid = '', correctCount = 0, totalQuestions = 0 } = {}) {
    const codes = [];
    if (Array.isArray(answers) && answers.length > 0) {
        for (const entry of answers.slice(0, 20)) {
            if (typeof entry === 'boolean') {
                codes.push(entry ? 'C' : 'W');
            } else if (entry && typeof entry === 'object') {
                if (entry.skipped === true || entry.isSkipped === true || entry.outcome === 'skipped') {
                    codes.push('S');
                } else if (entry.correct === true || entry.isCorrect === true || entry.outcome === 'correct') {
                    codes.push('C');
                } else {
                    codes.push('W');
                }
            }
        }
    } else if (typeof grid === 'string' && grid.trim().length > 0) {
        const cleaned = grid.trim().toUpperCase().replace(/[^CWS]/g, '').slice(0, 20);
        for (const ch of cleaned) codes.push(ch);
    } else {
        const total = Math.max(0, Math.min(20, Math.round(Number(totalQuestions) || 0)));
        const right = Math.max(0, Math.min(total, Math.round(Number(correctCount) || 0)));
        for (let i = 0; i < right; i += 1) codes.push('C');
        for (let i = right; i < total; i += 1) codes.push('W');
    }

    const emojiRow = codes
        .map((c) => (c === 'C' ? '🟩' : c === 'S' ? '⬜' : '🟥'))
        .join('');
    return {
        emojiRow,
        compactCode: codes.join(''),
    };
}

/**
 * Build a friend-ghost Daily Trivia URL (`/hub/trivia/daily?beat=<sessionId>&ref=trivia_share`)
 * when a verified session UUID is available, or fall back to `/hub/trivia/daily?ref=trivia_share`.
 */
export function buildDailyGhostChallengeUrl({
    sessionId = null,
    origin = 'https://smarter.poker',
    ref = 'trivia_share',
} = {}) {
    const cleanOrigin = String(origin || 'https://smarter.poker').replace(/\/+$/, '');
    const params = new URLSearchParams();
    if (isValidDailyGhostSessionId(sessionId)) {
        params.set('beat', String(sessionId).trim());
    }
    if (ref) params.set('ref', String(ref));
    return `${cleanOrigin}/hub/trivia/daily?${params.toString()}`;
}

/**
 * Format a complete spoiler-free Wordle-style Daily Trivia share block.
 */
export function buildDailyWordleShareBlock({
    modeLabel = 'Smarter.Poker Daily Trivia',
    dayLabel = '',
    correctCount = 0,
    totalQuestions = 10,
    elapsedSeconds = null,
    streak = 0,
    answers = null,
    grid = '',
    sessionId = null,
    origin = 'https://smarter.poker',
} = {}) {
    const safeTotal = Math.max(1, Math.round(Number(totalQuestions) || 10));
    const safeCorrect = Math.max(0, Math.min(safeTotal, Math.round(Number(correctCount) || 0)));
    const { emojiRow, compactCode } = buildDailyEmojiGrid({
        answers,
        grid,
        correctCount: safeCorrect,
        totalQuestions: safeTotal,
    });
    const timingPart = Number.isFinite(Number(elapsedSeconds)) && Number(elapsedSeconds) > 0
        ? ` (${Math.round(Number(elapsedSeconds))}s)`
        : '';
    const streakPart = Number(streak) >= 2 ? ` | ${Math.round(Number(streak))}-Day Streak` : '';
    const header = dayLabel
        ? `${modeLabel} ${dayLabel}: ${safeCorrect}/${safeTotal}${timingPart}${streakPart}`
        : `${modeLabel}: ${safeCorrect}/${safeTotal}${timingPart}${streakPart}`;
    const challengeUrl = buildDailyGhostChallengeUrl({ sessionId, origin });
    const cta = isValidDailyGhostSessionId(sessionId)
        ? `Beat my exact run: ${challengeUrl}`
        : `Play today's set: ${challengeUrl}`;

    return {
        text: [header, emojiRow, cta].filter(Boolean).join('\n'),
        emojiRow,
        compactCode,
        challengeUrl,
    };
}

export default buildDailyWordleShareBlock;
