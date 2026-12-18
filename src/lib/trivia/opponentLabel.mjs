/**
 * One place that turns a server opponent object into the name a player sees.
 *
 * Owner rule (Dan, 2026-12-02): no opponent is ever named or labelled "Horse".
 * The PvP database functions (trivia_pvp__dto, trivia_pvp_history_v1) still
 * send `label: 'Smarter Horse'` for a house opponent, and several screens used
 * `displayName || label` as a fallback, so a missing display name printed the
 * server label. Every opponent name in Trivia goes through this helper instead.
 *
 * Owner rule (Dan, 2026-12-17, ledger 190): nothing a browser receives says
 * which player is a horse, and no browser code asks. This helper therefore
 * reads only a name; there is deliberately no "is this opponent a horse"
 * predicate here or anywhere else on the client.
 */
const HORSE_WORD = /horse|^house\s+players?$/i;

/** The name to print for an opponent. Never contains the word "Horse". */
export function opponentDisplayName(opponent, fallback = 'Player') {
    const safeFallback = HORSE_WORD.test(String(fallback || '')) ? 'Player' : (fallback || 'Player');
    if (!opponent || typeof opponent !== 'object') return safeFallback;
    for (const candidate of [opponent.displayName, opponent.display_name]) {
        const text = typeof candidate === 'string' ? candidate.trim() : '';
        if (text && !HORSE_WORD.test(text) && !/^humans?(?: player)?$/i.test(text)) return text;
    }
    return safeFallback;
}
