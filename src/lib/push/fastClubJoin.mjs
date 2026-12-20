import { waitUntil } from '@vercel/functions';

// Load the sender before claiming. If the module or transport is unavailable,
// the ordinary dispatcher still owns an untouched, pending row.
export async function dispatchRecentJoins(db, member, club = null, load = async () => {
    const [sender, transport] = await Promise.all([
        import('../../../pages/api/cron/push-dispatch.js'), import('./web-push.js'),
    ]);
    return { send: sender.dispatchClaimedJoins, configured: transport.isPushConfigured() };
}) {
    if (!member || !db) return;
    const { send, configured } = await load();
    if (!configured || typeof send !== 'function') throw new Error('Push unavailable');
    const { data, error } = await db.rpc('claim_recent_club_join_pushes', { p_member: member, p_club: club });
    if (error) throw error;
    if (data?.length) return send(db, data);
}

export function afterJoin(db, member, club = null) {
    // Never roll back an admission, referral, or grant on a transport error.
    waitUntil(dispatchRecentJoins(db, member, club).catch(() => {
        console.warn('[JoinPush] Immediate dispatch unavailable. Check the original delivery receipt.');
    }));
}
