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

export function attributionRowFromMetadata(meta = {}, extras = {}) {
    const src = meta && typeof meta === 'object' ? meta : {};
    const row = {
        landing_path: cleanLandingPath(src.acquisition_landing_path || extras.landing_path),
        referrer_host: cleanReferrerHost(src.acquisition_referrer || extras.referrer_host),
        utm_source: cleanTag(src.acquisition_utm_source),
        utm_medium: cleanTag(src.acquisition_utm_medium),
        utm_campaign: cleanTag(src.acquisition_utm_campaign),
        utm_term: cleanTag(src.acquisition_utm_term),
        utm_content: cleanTag(src.acquisition_utm_content),
        fbclid: cleanClickId(src.acquisition_fbclid),
        gclid: cleanClickId(src.acquisition_gclid),
        rdt_cid: cleanClickId(src.acquisition_rdt_cid),
        ref_code: normalizePlayerInviteCode(src.acquisition_ref_code || src.referral_player_number || src.referral_code || extras.ref_code),
        captured_at: typeof src.acquisition_captured_at === 'string' ? src.acquisition_captured_at : extras.captured_at || null,
    };
    const hasSignal = Boolean(
        row.landing_path || row.referrer_host || row.utm_source || row.utm_medium
        || row.utm_campaign || row.ref_code || row.fbclid || row.gclid || row.rdt_cid
    );
    return hasSignal ? row : null;
}

export function summarizeAttributionRows(rows) {
    const byLanding = new Map();
    const bySource = new Map();
    for (const row of rows || []) {
        const landing = row?.landing_path || '(unknown)';
        const source = row?.utm_source || row?.referrer_host || (row?.ref_code ? 'invite' : '(direct)');
        byLanding.set(landing, (byLanding.get(landing) || 0) + 1);
        bySource.set(source, (bySource.get(source) || 0) + 1);
    }
    const sortCounts = (map) => [...map.entries()]
        .map(([key, count]) => ({ key, count }))
        .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
    return {
        total: (rows || []).length,
        byLanding: sortCounts(byLanding),
        bySource: sortCounts(bySource),
    };
}
