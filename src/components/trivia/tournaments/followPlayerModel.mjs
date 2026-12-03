import { extractSpectatorFollowTargets } from './tournamentModel.mjs';

/** Matchups from several public sources, one row per matchup, later data wins. */
export function mergeSpectatorMatchups(...lists) {
    const byKey = new Map();
    for (const list of lists) {
        for (const matchup of Array.isArray(list) ? list : []) {
            if (!matchup || typeof matchup !== 'object') continue;
            const key = String(matchup.matchupId || `${matchup.roundNumber ?? ''}:${matchup.slot ?? ''}`);
            byKey.set(key, matchup);
        }
    }
    return Array.from(byKey.values());
}

/**
 * Players a spectator can follow right now: everyone still in the bracket in
 * the public matchups the page holds, minus the viewer. Public data only; no
 * answer or score data is read to build the list.
 */
export function buildFollowCandidates(spectatorData, { excludeKey = '' } = {}) {
    const exclude = String(excludeKey || '').trim();
    return extractSpectatorFollowTargets(spectatorData)
        .filter(target => target && target.id && target.id !== exclude)
        .filter(target => ['live', 'advanced', 'pending', 'champion'].includes(target.status))
        .map(target => ({ id: target.id, name: target.name, roundLabel: target.roundLabel, status: target.status }))
        .sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));
}

/**
 * Whether to prompt a spectator to watch the final: the event is live, the
 * bracket has reached its last round, and the viewer is not playing in it.
 */
export function shouldPromptWatchFinal({ tournamentState, currentRound, finalRound, totalRounds, viewerActive = false, dismissed = false } = {}) {
    if (dismissed || viewerActive) return false;
    if (tournamentState !== 'live') return false;
    if (!(Number(totalRounds) >= 1)) return false;
    return Number(currentRound) >= Number(finalRound) && Number(finalRound) >= 1;
}
