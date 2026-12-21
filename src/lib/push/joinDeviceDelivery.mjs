// Only the durable delivery owner can authorize a banner. Membership and
// rewards never depend on this module. No retry after an ambiguous submission.
import { randomBytes } from 'node:crypto';
import { hashReceiptToken, withDeviceReceipt } from './device-receipt.js';

export async function sendJoinAlerts(db, row, subscriptions, payload, route, send) {
    const deadline = Math.min(row.joinDeadline, Date.parse(row.created_at) + 60_000);
    const remaining = () => Math.floor((deadline - Date.now()) / 1000);
    if (!Number.isFinite(deadline) || remaining() < 1) {
        return { attempts: [], status: 'skipped', reason: 'join_expired' };
    }
    const seen = new Set();
    const candidates = new Map();
    for (const sub of [...subscriptions].sort((a,b) => Date.parse(b.created_at) - Date.parse(a.created_at))) {
        if (sub.is_active === false || (sub.user_id && sub.user_id !== row.recipient_user_id)) continue;
        const keys = [sub.endpoint, sub.device_id].filter(Boolean);
        if (keys.some(k => seen.has(k))) continue;
        keys.forEach(k => seen.add(k));
        const token = sub.transport === 'fcm' ? null : randomBytes(32).toString('hex');
        candidates.set(sub.id, { sub, token });
    }
    const request = {
        p_id: row.id, p_user: row.recipient_user_id, p_claim: row.claimed_at, p_route: route,
        p_candidates: [...candidates.values()].map(({ sub, token }) => ({
            id: sub.id, revision: sub.rotation_revision, token_hash: token && hashReceiptToken(token),
            open_hash: token && hashReceiptToken(hashReceiptToken('join-open:' + token)),
        })),
    };
    const attempts = [];
    async function submit(backup) {
        if (remaining() < 1) return 'join_expired';
        const { data, error } = await db.rpc('reserve_join_push', { ...request, p_backup: backup });
        if (error || !data) throw new Error('join_reservation_unknown');
        if (data.reason) return data.reason;
        if (!Array.isArray(data.ids) || !data.ids.length ||
            new Set(data.ids).size !== data.ids.length || !data.ids.every(id => candidates.has(id)) ||
            (data.single !== false && data.ids.length !== 1) || (backup && (!data.backup || data.ids.length !== 1))) throw new Error('invalid_join_reservation');
        const results = await Promise.all(data.ids.map(async id => {
            const { sub, token } = candidates.get(id);
            const privatePreview = data.privacy === true;
            const message = {
                ...payload,
                ...(privatePreview ? { title: 'Smarter Poker', body: 'New Notification' } : {}),
                silent: payload.silent || Boolean(!data.backup && data.primary && sub.device_id !== data.primary),
                data: { ...payload.data, expiresAt: deadline, privatePreview, checkDisplay: Boolean(token) },
            };
            let result;
            const ttl = remaining();
            try {
                result = ttl < 1 ? { ok: false, deadlinePassed: true } :
                    await send(sub, withDeviceReceipt(message, row.id, token), { ttl, joinDeadline: deadline });
            } catch { result = { ok: false }; }
            const outcome = result.ok ? 'accepted' : result.expired === true ? 'expired' :
                result.deadlinePassed || (result.statusCode >= 400 && result.statusCode < 500 && result.statusCode !== 408) ? 'rejected' : 'unknown';
            return { sub, result, outcome };
        }));
        attempts.push(...results);
        const ack = await db.rpc('finish_join_push', {
            p_id: row.id, p_results: results.map(({ sub, outcome }) => ({ id: sub.id, outcome })),
        });
        if (ack.error || ack.data !== true) throw new Error('join_outcome_unknown');
        if (!backup && data.failover === true && data.single && results[0].outcome === 'expired') {
            return submit(true);
        }
    }
    let reason;
    try { reason = await submit(false); }
    catch { reason = 'join_unconfirmed'; }
    // A missing acknowledgement never starts another delivery. The receipt
    // stays unknown if the provider or the durable write lost its response.
    const accepted = attempts.some(a => a.result.ok);
    if (accepted) return { attempts, status: 'sent', reason: null };
    if (attempts.length && attempts.every(a => a.result.deadlinePassed)) {
        return { attempts, status: 'skipped', reason: 'join_expired' };
    }
    const unknown = attempts.some(a => a.outcome === 'unknown') ||
        ['join_attempt_exists','join_unconfirmed','join_claim_changed'].includes(reason);
    return { attempts, status: unknown || attempts.length ? 'failed' : 'skipped',
        reason: unknown ? 'join_unconfirmed' : reason || 'join_delivery_failed' };
}
