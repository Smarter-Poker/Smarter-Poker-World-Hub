/**
 * Second Chance (Best Early Exit) read model for the Nightly tournament page.
 *
 * Server truth: public.trivia_tournament_second_chance_v1 through
 * /api/trivia/nightly/second-chance. This only arranges what the server
 * returned; it never ranks, grades or decides the award.
 */

const exact = (value) => {
    const n = Number(value);
    return Number.isFinite(n) ? Math.trunc(n).toLocaleString('en-US') : '0';
};

function chicagoDate(isoDate) {
    if (typeof isoDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return null;
    const [y, m, d] = isoDate.split('-').map(Number);
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return `${months[m - 1]} ${d}, ${y}`;
}

function expiryDate(iso) {
    const ms = Date.parse(iso);
    if (!Number.isFinite(ms)) return null;
    return new Intl.DateTimeFormat('en-US', {
        timeZone: 'America/Chicago', month: 'short', day: 'numeric', year: 'numeric',
    }).format(new Date(ms));
}

/**
 * @returns {null | {
 *   freeEntry: null | { line: string },
 *   headline: string, note: string | null,
 *   rows: Array<{ key: string, rank: string, name: string, detail: string, mine: boolean }>,
 *   viewerLine: string | null, winnerLine: string | null,
 * }}
 */
export function buildSecondChanceModel(dto) {
    if (!dto || dto.success !== true) return null;
    const held = dto.viewer?.freeEntryHeld || null;
    const freeEntry = held
        ? {
            line: [
                'Free Entry Ready: Your Next Nightly Entry Is Free',
                chicagoDate(held.sourceLocalDate) ? `(Second Chance, ${chicagoDate(held.sourceLocalDate)})` : '(Second Chance)',
                expiryDate(held.expiresAt) ? `Use By ${expiryDate(held.expiresAt)}.` : '',
            ].filter(Boolean).join(' '),
        }
        : null;
    if (dto.enabled !== true) {
        return freeEntry ? { freeEntry, headline: 'Second Chance', note: null, rows: [], viewerLine: null, winnerLine: null } : null;
    }

    const state = typeof dto.state === 'string' ? dto.state : '';
    const preStart = ['scheduled', 'registration', 'held'].includes(state);
    const viewer = dto.viewer || null;
    const rows = (Array.isArray(dto.standing) ? dto.standing : []).slice(0, 5).map((row) => ({
        key: `${row.rank}:${row.displayName}`,
        rank: `#${exact(row.rank)}`,
        name: typeof row.displayName === 'string' && row.displayName.trim() ? row.displayName.trim() : 'Player',
        detail: `${exact(row.correct)} Correct, Round ${exact(row.round)}`,
        mine: Boolean(viewer?.inStanding && Number(viewer.rank) === Number(row.rank)),
    }));
    const viewerLine = viewer?.inStanding
        ? `You Are #${exact(viewer.rank)} Of ${exact(dto.candidates)} With ${exact(viewer.correct)} Correct.`
        : null;
    const award = dto.award || null;
    const winnerLine = award?.decided
        ? (award.viewerWon
            ? 'You Won The Second Chance. Your Next Nightly Entry Is Free.'
            : `Second Chance Winner: ${typeof award.winnerName === 'string' && award.winnerName.trim() ? award.winnerName.trim() : 'Player'} (${exact(award.correct)} Correct).`)
        : null;
    return {
        freeEntry,
        headline: 'Second Chance',
        note: preStart
            ? 'Out In Round 1 Or 2? The Best Early Exit Wins A Free Nightly Entry.'
            : (award?.decided ? null : 'Best Early Exit Wins A Free Nightly Entry. Decided When The Event Settles.'),
        rows,
        viewerLine,
        winnerLine,
    };
}
