/**
 * Trivia friend challenges: what an accepted challenge tells the challenger,
 * and the readers' duty to act on a challenged horse's answer (ledger 187).
 *
 * Pure ESM, shared by pages/api/trivia/challenges.js and its law tests. The
 * horse's drawn answer lives only in the database
 * (trivia_friend_challenge_horse_answers); nothing here, and nothing returned
 * to a browser, carries it.
 */

/**
 * The realtime signals an accepted challenge sends. A person's acceptance and a
 * challenged horse's acceptance send exactly these, so the challenger's page
 * wakes the same way whoever answered (ledger 187).
 */
export function acceptanceBroadcasts({ challengerId, accepterId, matchId, challengeCode, challengeId, state }) {
    const signalPayload = {
        type: 'state_change',
        entityId: matchId || challengeId || challengeCode,
        state: state || 'accept',
        action: 'accept',
        challengeCode,
        matchId: matchId || null,
    };
    const entries = [];
    if (challengerId) {
        entries.push({ channel: `trivia:pvp:user:${challengerId}`, event: 'match_update', payload: signalPayload });
    }
    if (accepterId && accepterId !== challengerId) {
        entries.push({ channel: `trivia:pvp:user:${accepterId}`, event: 'match_update', payload: signalPayload });
    }
    if (matchId) {
        entries.push({ channel: `trivia:pvp:match:${matchId}`, event: 'match_update', payload: signalPayload });
    }
    return entries;
}

/**
 * A challenged horse answers at an instant drawn when the challenge was created
 * and kept server-side. Nothing runs at that instant; every reader of a
 * challenge acts on a due answer first, so the challenger sees exactly what a
 * person's acceptance would have shown. Then every horse acceptance not yet
 * announced in the scope is claimed (once, in the database) and announced with
 * the same realtime signals and the same accepted notification a person's
 * acceptance sends. Nothing from the database reaches a response body.
 * A failure here must never block the read it precedes.
 */
export async function answerDueHorseInvitations(client, { challengerId = null, challengeCode = null } = {}, deps = {}) {
    if (!challengerId && !challengeCode) return 0;
    try {
        const { error } = await client.rpc('trivia_friend_challenge_horse_answers_due_v1', {
            p_challenger_id: challengerId || null,
            p_challenge_code: challengeCode || null,
            p_limit: 25,
            p_notify: false,
        });
        if (error) throw error;
    } catch (error) {
        try { if (typeof deps.report === 'function') deps.report(error); } catch (_) {}
    }
    return announceHorseAcceptances(client, { challengerId, challengeCode }, deps);
}

/**
 * Announce each horse acceptance exactly once. With no scope (the hourly cron,
 * right after the sweep that may have accepted some) it announces them all.
 */
export async function announceHorseAcceptances(client, { challengerId = null, challengeCode = null } = {}, { emit, report, notifyAccepted } = {}) {
    try {
        const { data, error } = await client.rpc('trivia_friend_challenge_horse_acceptances_announce_v1', {
            p_challenger_id: challengerId || null,
            p_challenge_code: challengeCode || null,
            p_limit: 25,
        });
        if (error) throw error;
        const items = Array.isArray(data?.items) ? data.items : [];
        for (const item of items) {
            // The accepter's name comes from the same reader a person's acceptance uses.
            let accepterName = null;
            try {
                const { data: shown } = await client.rpc('trivia_friend_challenge_get_v1', {
                    p_challenge_code: item.challengeCode,
                    p_viewer_id: item.challengerId,
                });
                accepterName = shown?.challenge?.challengedDisplayName ?? null;
            } catch (_) {}
            const entries = acceptanceBroadcasts({
                challengerId: item.challengerId,
                accepterId: null,
                matchId: item.matchId || null,
                challengeCode: item.challengeCode,
                challengeId: item.challengeId || null,
                state: 'accepted',
            });
            if (entries.length > 0 && typeof emit === 'function') await emit(entries);
            if (typeof notifyAccepted === 'function' && item.challengerId) {
                await notifyAccepted(client, {
                    challengerId: item.challengerId,
                    accepterName,
                    stake: Number(item.stakeAmount),
                    code: item.challengeCode,
                    matchId: item.matchId || null,
                    challengeId: item.challengeId || null,
                });
            }
        }
        return items.length;
    } catch (error) {
        try { if (typeof report === 'function') report(error); } catch (_) {}
        return 0;
    }
}
