/**
 * Server door for the Reddit welcome grant and the Arena invite loop.
 *
 * Writes go through security-definer functions installed by
 * 20261203070000_growth_reddit_welcome_and_arena_referral.sql. Play chips
 * move only through fn_promo_disburse, from the union promo wallet into the
 * player's club wallet. This module never updates a wallet column itself.
 */
import { createClient } from '../supabaseServerClient.js';
import { deterministicUuid, KINGS_CLUB_CODE } from '../promoCampaigns/welcomeBackOffer.mjs';
import {
    inviteCodeForUser,
    normalizeArenaInviteCode,
    shareUrlFor,
    REFERRAL_BONUS_CHIPS,
    REFERRER_DAILY_CAP,
} from './arenaReferral.mjs';

function storageMissing(error) {
    const code = String(error?.code || '');
    const message = String(error?.message || '');
    return code === '42P01'
        || code === '42883'
        || code === 'PGRST202'
        || /does not exist|schema cache|could not find the function/i.test(message);
}

export function userScopedClient(accessToken) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || '';
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
    if (!url || !anonKey || !accessToken) return null;
    return createClient(url, anonKey, {
        auth: { persistSession: false, autoRefreshToken: false },
        global: { headers: { Authorization: `Bearer ${accessToken}` } },
    });
}

/**
 * Promotional chips need a club wallet. Join Kings Club with the player's
 * own session when they are not in one yet. A refusal leaves the grant
 * pending instead of inventing a balance.
 */
export async function ensurePromotionalClub(accessToken, userId) {
    const client = userScopedClient(accessToken);
    if (!client || !userId) return { joined: false };
    try {
        const { data, error } = await client.rpc('fn_join_club_atomic', {
            p_identifier: KINGS_CLUB_CODE,
            p_request_id: deterministicUuid(`growth-join-kings:${userId}`),
        });
        if (error) return { joined: false, error: error.message };
        return { joined: data?.success === true };
    } catch (err) {
        return { joined: false, error: err?.message || 'join_failed' };
    }
}

function unavailable(error) {
    return { ok: false, status: 503, reason: 'storage_unavailable', error: error?.message || 'storage_unavailable' };
}

export async function grantRedditWelcome(supabase, userId, accessToken) {
    await ensurePromotionalClub(accessToken, userId);
    const { data, error } = await supabase.rpc('fn_growth_grant_reddit_welcome', { p_user: userId });
    if (error) {
        if (storageMissing(error)) return unavailable(error);
        return { ok: false, status: 500, reason: 'grant_failed', error: error.message };
    }
    return { ok: true, status: 200, result: data || { granted: false } };
}

export async function bindArenaInvite(supabase, { userId, code, metadata, accessToken }) {
    const normalized = normalizeArenaInviteCode(code) || normalizeArenaInviteCode(metadata?.arena_invite_code);
    if (!normalized) return { ok: true, status: 200, result: { ok: false, reason: 'no_code' } };
    await ensurePromotionalClub(accessToken, userId);
    const { data, error } = await supabase.rpc('fn_growth_bind_arena_invite', {
        p_referee: userId,
        p_code: normalized,
        p_daily_cap: REFERRER_DAILY_CAP,
    });
    if (error) {
        if (storageMissing(error)) return unavailable(error);
        return { ok: false, status: 500, reason: 'bind_failed', error: error.message };
    }
    return { ok: true, status: 200, result: data || { ok: false } };
}

export async function settleArenaReferrals(supabase, userId, accessToken) {
    await ensurePromotionalClub(accessToken, userId);
    const { data, error } = await supabase.rpc('fn_growth_settle_referrer_pending', { p_user: userId });
    if (error) {
        if (storageMissing(error)) return unavailable(error);
        return { ok: false, status: 500, reason: 'settle_failed', error: error.message };
    }
    return { ok: true, status: 200, result: data || { ok: true } };
}

export async function referralCard(supabase, userId, origin) {
    const code = inviteCodeForUser(userId);
    if (!code) return { ok: false, status: 400, reason: 'invalid_account' };
    const { data, error } = await supabase.rpc('fn_growth_referral_card', {
        p_user: userId,
        p_code: code,
    });
    if (error) {
        if (storageMissing(error)) {
            return {
                ok: true,
                status: 200,
                storage: 'unavailable',
                card: {
                    code,
                    shareUrl: shareUrlFor(code, origin),
                    signupPath: `/auth/signup?invite=${encodeURIComponent(code)}`,
                    successfulInvites: 0,
                    pendingInvites: 0,
                    bonusChips: REFERRAL_BONUS_CHIPS,
                    dailyCap: REFERRER_DAILY_CAP,
                },
            };
        }
        return { ok: false, status: 500, reason: 'card_failed', error: error.message };
    }
    const row = data || {};
    const liveCode = normalizeArenaInviteCode(row.code) || code;
    return {
        ok: true,
        status: 200,
        storage: 'ready',
        card: {
            code: liveCode,
            shareUrl: shareUrlFor(liveCode, origin),
            signupPath: `/auth/signup?invite=${encodeURIComponent(liveCode)}`,
            successfulInvites: Number(row.successful_invites) || 0,
            pendingInvites: Number(row.pending_invites) || 0,
            bonusChips: REFERRAL_BONUS_CHIPS,
            dailyCap: REFERRER_DAILY_CAP,
        },
    };
}

export function requestOrigin(req) {
    const host = String(req?.headers?.['x-forwarded-host'] || req?.headers?.host || '').split(',')[0].trim();
    if (!host || /[\s/]/.test(host)) return 'https://smarter.poker';
    return `https://${host}`;
}
