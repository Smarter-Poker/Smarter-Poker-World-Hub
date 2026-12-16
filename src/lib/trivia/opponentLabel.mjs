/**
 * One place that turns a server opponent object into the name a player sees.
 *
 * Owner rule (Dan, 2026-12-02): no opponent is ever named or labelled "Horse".
 * The PvP database functions (trivia_pvp__dto, trivia_pvp_history_v1) still
 * send `label: 'Smarter Horse'` for a house opponent, and several screens used
 * `displayName || label` as a fallback, so a missing display name printed the
 * server label. Every opponent name in Trivia goes through this helper instead.
 */
const HORSE_WORD = /horse|^house player$/i;

/** True when the opponent object, in any of the server's shapes, is a house player. */
export function isHouseOpponent(opponent) {
    if (!opponent || typeof opponent !== 'object') return false;
    return opponent.isHorse === true
        || opponent.is_horse === true
        || String(opponent.kind || '').toLowerCase() === 'horse'
        || HORSE_WORD.test(String(opponent.label || ''));
}

/** The name to print for an opponent. Never contains the word "Horse". */
export function opponentDisplayName(opponent, fallback = 'Player') {
    const safeFallback = HORSE_WORD.test(String(fallback || '')) ? 'Player' : (fallback || 'Player');
    if (!opponent || typeof opponent !== 'object') return safeFallback;
    if (isHouseOpponent(opponent)) return 'Player';
    for (const candidate of [opponent.displayName, opponent.display_name, opponent.label]) {
        const text = String(candidate ?? '').trim();
        if (text && !HORSE_WORD.test(text)) return text;
    }
    return safeFallback;
}
