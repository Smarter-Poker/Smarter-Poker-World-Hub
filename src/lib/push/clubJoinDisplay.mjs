// Only the non-sensitive display fields and the scoped device receipt may
// leave the server, even if an upstream caller includes a full notification.
export function clubJoinDisplayPayload(payload) {
    const { confirmedJoin, event, outboxId, receipt, expiresAt, privatePreview, checkDisplay } = payload?.data || {};
    const hidden = privatePreview === true;
    if ((confirmedJoin !== true && !(hidden && payload?.data?.privateJoin === true)) || !['club_invite_joined', 'member_joined'].includes(event)) return payload;
    const id = typeof outboxId === 'string' && /^[0-9a-f-]{36}$/i.test(outboxId) ? outboxId : null;
    return {
        title: hidden ? 'Smarter Poker' : 'New Club Activity',
        body: hidden ? 'New Notification' : 'Open Smarter Poker To View Club Joins',
        url: payload.url === '/hub/club-arena/' ? '/hub/club-arena/' : '/hub/notifications',
        tag: id ? 'club-join:' + id : undefined, renotify: false, silent: payload.silent === true,
        data: {
            event, outboxId: id,
            // v5 workers restore "New Club Activity" for confirmedJoin. The
            // private marker leaves the generic title intact on those workers.
            ...(hidden ? { privatePreview: true, privateJoin: true } : { confirmedJoin: true }),
            ...(checkDisplay === true ? { checkDisplay: true } : {}),
            ...(Number.isSafeInteger(expiresAt) ? { expiresAt } : {}),
            ...(id && receipt?.id === id && /^[0-9a-f]{64}$/i.test(receipt.token)
                ? { receipt: { id, token: receipt.token } } : {}),
        },
    };
}
