/**
 * "First Match Free" badge on the World Hub's Trivia card (2026-12-22).
 *
 * Dan asked for the Trivia entry card on the World Hub to tell a player when
 * their first PvP match is free. The rules, pinned by tests:
 *
 * - The server decides. The badge shows only when the authoritative PvP quote
 *   for this signed-in account says firstMatchFree.eligible with a rules
 *   stake (readFirstMatchFree, the same reader the lobby uses). Nothing is
 *   guessed on the client.
 * - Signed out: no request and no badge.
 * - Not eligible, phone still required, PvP not released, quote refused or
 *   unreadable: no badge. A failure is never shown as an error on the hub.
 * - The copy is exactly "First Match Free". It never names who or what the
 *   opponent is.
 */
import { readFirstMatchFree } from './pvpEntryPointModel.mjs';
import { readPvpQuote } from './pvpQuoteClient.mjs';

export const HUB_FIRST_MATCH_FREE_LABEL = 'First Match Free';

/**
 * Pure view: what the hub badge shows for one quote.
 * @returns {{label: string, stake: number}|null}
 */
export function hubFirstMatchFreeBadgeView({ signedIn = false, quote = null } = {}) {
    if (signedIn !== true) return null;
    const free = readFirstMatchFree(quote);
    if (!free.eligible) return null;
    return { label: HUB_FIRST_MATCH_FREE_LABEL, stake: free.stake };
}

/**
 * Reads the shared quote for this account and returns the badge view, or null.
 * Never throws: any failure means no badge.
 */
export async function loadHubFirstMatchFreeBadge({ accountKey = null, fetchImpl } = {}) {
    if (typeof accountKey !== 'string' || accountKey.length === 0) return null;
    try {
        const quote = await readPvpQuote(accountKey, { fetchImpl });
        return hubFirstMatchFreeBadgeView({ signedIn: true, quote });
    } catch (_error) {
        return null;
    }
}
