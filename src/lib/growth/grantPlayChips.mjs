/**
 * Idempotent play-chip grant state machine.
 *
 * The production door is fn_growth_apply_play_grant, which writes
 * growth_play_chip_grants and then calls fn_promo_disburse. This module is
 * the same sequence with the storage injected, so the once-only rule can be
 * tested without a database.
 *
 * A posted key never disburses again. A key that stopped before the player
 * had a club wallet retries the disburse and does not insert a second row.
 */

export async function settleGrant(store, claim) {
    const key = String(claim?.idempotencyKey || '');
    if (!key || !claim?.userId || !(Number(claim.amount) > 0) || !claim.source) {
        return { granted: false, reason: 'invalid' };
    }

    const existing = await store.get(key);
    if (existing?.status === 'posted') {
        return {
            granted: false,
            duplicate: true,
            amount: existing.amount,
            source: existing.source,
            status: 'posted',
        };
    }

    let row = existing;
    if (!row) {
        const inserted = await store.insert({
            userId: claim.userId,
            amount: claim.amount,
            source: claim.source,
            idempotencyKey: key,
            counterpartyUserId: claim.counterpartyUserId || null,
            note: claim.note || '',
            status: 'pending',
        });
        if (inserted?.duplicate) {
            row = await store.get(key);
            if (row?.status === 'posted') {
                return {
                    granted: false,
                    duplicate: true,
                    amount: row.amount,
                    source: row.source,
                    status: 'posted',
                };
            }
        } else {
            row = inserted?.row || null;
        }
    }

    if (!row) return { granted: false, reason: 'not_recorded' };

    const disburse = await store.disburse({
        userId: claim.userId,
        amount: claim.amount,
        source: claim.source,
        idempotencyKey: key,
        note: claim.note || '',
    });

    if (!disburse?.success) {
        await store.mark(key, { status: 'pending_club', error: disburse?.error || 'not_in_club' });
        return {
            granted: false,
            pending: true,
            duplicate: false,
            reason: disburse?.error || 'not_in_club',
            status: 'pending_club',
            amount: claim.amount,
            source: claim.source,
        };
    }

    await store.mark(key, { status: 'posted', error: null });
    return {
        granted: true,
        duplicate: false,
        amount: claim.amount,
        source: claim.source,
        status: 'posted',
    };
}
