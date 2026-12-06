/**
 * Asks the server to record a Reddit welcome grant and an Arena invite
 * after the account exists. Both routes are idempotent. A failure here
 * never blocks sign-up.
 */
import { readArenaInvite } from './arenaReferral.mjs';

export async function redeemGrowthOffers({
    accessToken,
    skipArena = false,
    fetchImpl = typeof fetch === 'function' ? fetch : null,
    storage = typeof localStorage !== 'undefined' ? localStorage : null,
} = {}) {
    if (!accessToken || typeof fetchImpl !== 'function') return { reddit: 'skipped', referral: 'skipped' };
    const headers = {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
    };
    const code = readArenaInvite(storage);
    const post = (url, body) => fetchImpl(url, {
        method: 'POST',
        headers,
        keepalive: true,
        body: JSON.stringify(body),
    }).then((res) => res.status).catch(() => 'network');

    const [reddit, referral] = await Promise.all([
        post('/api/growth/reddit-welcome', {}),
        skipArena ? Promise.resolve('skipped') : post('/api/growth/arena-referral', { action: 'bind', code }),
    ]);
    return { reddit, referral };
}
