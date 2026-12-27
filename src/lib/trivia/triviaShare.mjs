/**
 * The link to one settled trivia result: /share/trivia?session=<id>.
 *
 * The share buttons used to hand out the address of the result picture
 * (/api/trivia/og-result-card), which opens a bare SVG file: no page, no way to
 * play, and no preview, because social sites do not draw SVG. The link now names
 * the record and nothing else; the score is always read from the record.
 */
import { computeTriviaGrade, formatModeTitle, isValidTriviaUuid } from './socialGrowthHelpers.mjs';

/** Link parameter to record id name. */
export const TRIVIA_RECORD_KEYS = Object.freeze({
    session: 'sessionId', match: 'matchId', tournament: 'tournamentId', entry: 'entryId',
});

/** `{ session }`, `{ match }` or `{ tournament, entry }`, or null when the link names no record. */
export function triviaRecordFromQuery(query = {}) {
    const id = (key) => {
        const value = query?.[key];
        return isValidTriviaUuid(value) ? value.trim().toLowerCase() : null;
    };
    if (id('session')) return { session: id('session') };
    if (id('match')) return { match: id('match') };
    if (id('tournament') && id('entry')) return { tournament: id('tournament'), entry: id('entry') };
    return null;
}

export const triviaSharePath = (record) => `/share/trivia?${new URLSearchParams(record)}`;
/** PNG, because no social site previews an SVG. */
export const triviaShareImage = (record) => `/api/og/tool-card?${new URLSearchParams({ tool: 'trivia-result', ...record })}`;

/** The same settled card as words, for the page and the PNG. */
export function describeTriviaCard(card) {
    const score = Math.max(0, Math.trunc(Number(card?.score) || 0));
    const total = Math.max(0, Math.trunc(Number(card?.total) || 0));
    const mode = formatModeTitle(card?.mode);
    return {
        mode,
        player: String(card?.player || 'Smarter.Poker Player').slice(0, 60),
        scoreLine: total ? `${score} / ${total}` : `${score}`,
        percent: total ? Math.round((Math.min(score, total) / total) * 100) : null,
        grade: total ? computeTriviaGrade(score, total) : null,
        diamonds: Math.max(0, Math.trunc(Number(card?.diamonds) || 0)),
        title: `${mode}: ${total ? `${score} Of ${total}` : score}`,
    };
}

/** The settled card in the shape /api/og/tool-card draws. */
export function buildTriviaShareCard(card) {
    if (card?.verified !== true) return null;
    const view = describeTriviaCard(card);
    // The picture's font covers plain Latin text only.
    const player = view.player.replace(/[^\x20-\x7E]/g, '').trim() || 'Smarter.Poker Player';
    return {
        mode: 'trivia',
        badge: 'TRIVIA RESULT',
        pill: 'BEAT THIS SCORE',
        title: view.title,
        subtitle: player,
        metrics: [
            { label: 'SCORE', value: view.scoreLine, accent: '#38BDF8' },
            ...(view.grade ? [{ label: 'GRADE', value: view.grade.letter, accent: '#34D399' }] : []),
            ...(view.diamonds ? [{ label: 'DIAMONDS WON', value: String(view.diamonds), accent: '#F2F7FF' }] : []),
        ],
        domain: 'Smarter.Poker/Hub/Trivia',
        accentColor: '#38BDF8',
        pillColor: '#34D399',
    };
}
