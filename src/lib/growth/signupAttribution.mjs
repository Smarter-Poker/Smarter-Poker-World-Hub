/**
 * Persist first-touch signup attribution onto the player's own row.
 *
 * Auth metadata already carries acquisition_* from firstTouch.mjs. The owner
 * report reads public.signup_page_attributions, written once per account.
 * Values are cleaned with the same alphabet firstTouch uses.
 */

import { cleanTag, cleanClickId } from '../acquisition/firstTouch.mjs';
import { normalizePlayerInviteCode } from './playerInviteLink.mjs';

const LANDING_RE = /^\/[A-Za-z0-9_./-]{0,120}$/;
const REFERRER_RE = /^[a-z0-9][a-z0-9.-]{0,80}$/;

export function cleanLandingPath(value) {
    if (typeof value !== 'string') return null;
    const path = value.trim().split('?')[0].split('#')[0];
    if (!LANDING_RE.test(path) || path.includes('//')) return null;
    return path.slice(0, 120);
}

export function cleanReferrerHost(value) {
    if (typeof value !== 'string') return null;
    let host = value.trim().toLowerCase();
    try {
        if (host.includes('://')) host = new URL(host).hostname.toLowerCase();
    } catch {
        return null;
    }
    host = host.replace(/^www\./, '');
    return REFERRER_RE.test(host) ? host : null;
}

export function attributionRowFromMetadata(meta = {}) {
    const src = meta && typeof meta === 'object' ? meta : {};
    const row = {
        landing_path: cleanLandingPath(src.acquisition_landing_path),
        referrer_host: cleanReferrerHost(src.acquisition_referrer),
        utm_source: cleanTag(src.acquisition_utm_source),
        utm_medium: cleanTag(src.acquisition_utm_medium),
        utm_campaign: cleanTag(src.acquisition_utm_campaign),
        utm_term: cleanTag(src.acquisition_utm_term),
        utm_content: cleanTag(src.acquisition_utm_content),
        fbclid: cleanClickId(src.acquisition_fbclid),
        gclid: cleanClickId(src.acquisition_gclid),
        rdt_cid: cleanClickId(src.acquisition_rdt_cid),
        ref_code: normalizePlayerInviteCode(src.acquisition_ref_code || src.referral_player_number || src.referral_code),
        captured_at: typeof src.acquisition_captured_at === 'string' ? src.acquisition_captured_at : null,
    };
    const hasSignal = Boolean(
        row.landing_path || row.referrer_host || row.utm_source || row.utm_medium
        || row.utm_campaign || row.ref_code || row.fbclid || row.gclid || row.rdt_cid
    );
    return hasSignal ? row : null;
}

export const NEW_ACCOUNT_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * The stored account, when it is under 30 days old; null for an older one. A session token
 * carries no creation date, and reading it from there took every new player for an old one:
 * nothing was recorded from 2026-12-28 to 2027-01-01. Throws when the account cannot be read,
 * so the device asks again instead of being told it is done.
 */
export async function recentAccount(supabase, userId, now = Date.now()) {
    const { data, error } = await supabase.auth.admin.getUserById(userId);
    const created = Date.parse(data?.user?.created_at || '');
    if (error || !Number.isFinite(created)) throw new Error(error?.message || 'account has no creation date');
    return now - created <= NEW_ACCOUNT_MS ? data.user : null;
}
