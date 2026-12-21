import { createHmac, timingSafeEqual } from 'node:crypto';
import { getSupabaseAdmin } from '../../lib/supabaseAdmin';
import {
    CLUB_INVITE_TTL_MS, CLUB_INVITE_COOKIE, inviteFigureLines, parseInviteCookieValue, isInviteFresh, normalizeInviteCode, readCookie, resolveInviteServer, safeClubArenaPath,
} from './clubInvite.js';
import { normalizeArenaInviteCode } from './growth/arenaReferral.mjs';
import { isReferralInput } from './pendingSignupCodes.mjs';
const normalizeAdOffer = (raw) => {
    const v = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
    return v === 'chips25' || v === 'ticket35' ? v : null;
};

const COOKIE = 'sp_signup_referral';
const VERSION = 'sp-signup-referral-v1';
const playerNumber = value => /^[0-9]{1,9}$/.test(String(value)) && Number(value) > 0 ? String(Number(value)) : null;

function signature(payload) {
    const secret = process.env.SIGNUP_REFERRAL_SIGNING_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!secret) throw new Error('Signup referral signing is unavailable');
    return createHmac('sha256', secret).update(VERSION + '.' + payload).digest('base64url');
}

function appendCookie(res, value, seconds) {
    const previous = res.getHeader('Set-Cookie');
    const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
    const cookie = COOKIE + '=' + value + '; Path=/; Max-Age=' + seconds + '; HttpOnly; SameSite=Lax' + secure;
    res.setHeader('Set-Cookie', [...(Array.isArray(previous) ? previous : previous ? [previous] : []), cookie]);
}

/** Only pass the result returned by the server's club-invite resolver. */
export function referralFromResolvedClub(raw) {
    const code = normalizeInviteCode(raw?.code);
    const number = playerNumber(raw?.inviter?.player_number);
    const resolvedPath = safeClubArenaPath(raw?.join_path);
    if (!raw?.found || !code || !number || !resolvedPath) return null;
    // The club supplies the destination. The resolved invite owner supplies agency.
    // Replace all attribution parameters so alternate/duplicate fields cannot disagree.
    const path = new URL(resolvedPath, 'https://smarter.poker').pathname;
    const joinPath = path + '?' + new URLSearchParams({ ref: number, i: code });
    const figureLines = typeof inviteFigureLines === 'function' ? inviteFigureLines(raw.club) : [];
    return { code, kind: 'club', playerNumber: number, joinPath,
        alias: raw.inviter.alias || null, clubNumber: raw.club?.club_id == null ? null : String(raw.club.club_id),
        clubName: raw.club?.name || null, clubLogoUrl: raw.club?.logo_url || null,
        figureLines };
}

/** Accept only HTTPS or safe root-relative asset paths (reject javascript:, data:, //, http:). */
export function safePublicAssetUrl(raw) {
    if (typeof raw !== 'string') return null;
    const trimmed = raw.trim();
    if (!trimmed || trimmed.length > 500) return null;
    if (trimmed.startsWith('/') && !trimmed.startsWith('//') && !/[\u0000-\u0020\u007f\\]/.test(trimmed)) return trimmed;
    try {
        const parsed = new URL(trimmed);
        if (parsed.protocol === 'https:') return parsed.toString();
    } catch {
        /* invalid URL rejected */
    }
    return null;
}

/** Attach inviter display name, avatar, and club figureLines (best-effort, never blocks signup). */
export async function enrichClubReferralHost(referral) {
    if (!referral || referral.kind !== 'club' || !referral.playerNumber) return referral;
    let enriched = {
        ...referral,
        clubLogoUrl: safePublicAssetUrl(referral.clubLogoUrl),
        ...(referral.inviterAvatarUrl !== undefined
            ? { inviterAvatarUrl: safePublicAssetUrl(referral.inviterAvatarUrl) }
            : {}),
    };
    const needsProfile = enriched.inviterName === undefined || enriched.inviterAvatarUrl === undefined;
    const needsFigures = enriched.figureLines === undefined
        && Boolean(normalizeInviteCode(enriched.code));
    if (!needsProfile && !needsFigures) return enriched;

    if (needsProfile) {
        try {
            const db = getSupabaseAdmin();
            if (db && typeof db.from === 'function') {
                const { data } = await db.from('profiles')
                    .select('full_name,avatar_url,alias,username')
                    .eq('player_number', enriched.playerNumber)
                    .maybeSingle();
                if (data) {
                    const inviterName = typeof data.full_name === 'string' && data.full_name.trim() ? data.full_name.trim() : null;
                    const inviterAvatarUrl = safePublicAssetUrl(data.avatar_url);
                    enriched = {
                        ...enriched,
                        ...(inviterName ? { inviterName } : {}),
                        ...(inviterAvatarUrl ? { inviterAvatarUrl } : {}),
                    };
                }
            }
        } catch {
            /* best-effort profile enrichment */
        }
    }

    if (needsFigures) {
        try {
            const resolved = await resolveInviteServer(enriched.code, { countClick: false });
            const figureLines = typeof inviteFigureLines === 'function' ? inviteFigureLines(resolved?.club) : [];
            enriched = { ...enriched, figureLines };
        } catch {
            /* best-effort club figureLines backfill for legacy 30-day cookies */
        }
    }

    return enriched;
}

/** The source of the code disambiguates an all-digit club or Arena token from a player number. */
export async function resolveSignupReferralCode(value, kind) {
    if (typeof value !== 'string' || !value.trim() || value.length > 40) return null;
    const raw = value.trim().toUpperCase();
    // Club Arena's fn_redeem_club_invite_code accepts this historical name
    // for player #1. Resolve the actual profile before attributing a signup.
    const legacyKingFish = raw === 'KINGFISH' && (!kind || kind === 'player');
    const code = legacyKingFish ? '1' : raw;
    const number = playerNumber(code);
    const candidate = kind || (isReferralInput(code) ? (number ? 'player' : 'crew') :
        normalizeInviteCode(code) ? 'club' : normalizeArenaInviteCode(code) ? 'arena' : null);

    if (candidate === 'club' && normalizeInviteCode(code)) {
        const resolved = referralFromResolvedClub(await resolveInviteServer(code, { countClick: false }));
        return resolved ? enrichClubReferralHost(resolved) : null;
    }
    if (candidate === 'arena' && normalizeArenaInviteCode(code)) {
        const arenaCode = normalizeArenaInviteCode(code);
        const db = getSupabaseAdmin();
        const { data, error } = await db.from('arena_invite_codes')
            .select('user_id').eq('code', arenaCode).maybeSingle();
        if (error) throw new Error('Arena referral lookup unavailable');
        if (!data?.user_id) return null;
        const { data: owner, error: ownerError } = await db.from('profiles')
            .select('alias,username,player_number').eq('id', data.user_id).maybeSingle();
        if (ownerError) throw new Error('Arena referral owner unavailable');
        const ownerNumber = playerNumber(owner?.player_number);
        return ownerNumber ? { code: arenaCode, kind: 'arena', playerNumber: ownerNumber, alias: owner.alias?.trim() || owner.username || null } : null;
    }
    if (candidate !== 'player' && candidate !== 'crew') return null;
    if (!isReferralInput(code) || (candidate === 'player') !== Boolean(number)) return null;
    const { data, error } = await getSupabaseAdmin().from('profiles')
        .select('alias,username,player_number').eq(number ? 'player_number' : 'referral_code', number || code).maybeSingle();
    if (error) throw new Error('Player referral lookup unavailable');
    const canonicalNumber = playerNumber(data?.player_number);
    return data && canonicalNumber ? {
        code: number || code, kind: candidate, playerNumber: canonicalNumber, alias: data.alias?.trim() || data.username || null,
    } : null;
}

export function signupHrefForBinding(referral) {
    if (!referral) return null;
    const query = new URLSearchParams();
    if (['club', 'arena'].includes(referral.kind)) {
        query.set('invite', referral.code);
        if (referral.kind === 'club') query.set('ref', referral.playerNumber);
    } else query.set('ref', referral.code);
    if (referral.joinPath) query.set('redirect', referral.joinPath);
    const offer = normalizeAdOffer(referral.adOffer);
    if (offer) query.set('offer', offer);
    return `/auth/signup?${query.toString()}`;
}

/** Only a signature from this application and an unexpired first click establish a lock. */
export function readSignupReferralBinding(req) {
    const raw = readCookie(req.headers?.cookie, COOKIE);
    if (!raw || raw.length > 4000) return null;
    const parts = raw.split('.');
    if (parts.length !== 2) return null;
    const [payload, mac] = parts;
    const expected = Buffer.from(signature(payload));
    const supplied = Buffer.from(mac);
    if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return null;
    try {
        const binding = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
        return binding?.code && Number.isFinite(binding.firstSeen) && isInviteFresh(binding) ? binding : null;
    } catch { return null; }
}

/** The /i route already resolved its code to account for a click; reuse that authoritative row. */
export function bindResolvedSignupReferral(req, res, canonical, firstSeen = Date.now()) {
    const previous = readSignupReferralBinding(req);
    if (previous || !canonical || !isInviteFresh({ firstSeen })) return previous;
    const referral = { ...canonical, firstSeen };
    const payload = Buffer.from(JSON.stringify(referral)).toString('base64url');
    const remaining = Math.max(1, Math.ceil((firstSeen + CLUB_INVITE_TTL_MS - Date.now()) / 1000));
    appendCookie(res, payload + '.' + signature(payload), remaining);
    return referral;
}

/** Re-resolve a still-live pre-upgrade token. Nothing from the old cookie identifies the inviter. */
export async function readOrPromoteSignupReferral(req, res) {
    const existing = readSignupReferralBinding(req);
    if (existing) return existing;
    const legacy = parseInviteCookieValue(readCookie(req.headers?.cookie, CLUB_INVITE_COOKIE));
    if (!isInviteFresh(legacy) || legacy.firstSeen > Date.now()) return null;
    const verified = await resolveSignupReferralCode(legacy.code, 'club');
    return verified ? bindResolvedSignupReferral(req, res, verified, legacy.firstSeen) : null;
}

export async function bindSignupReferral(req, res, code, kind) {
    const previous = readSignupReferralBinding(req);
    if (previous) return previous;
    return bindResolvedSignupReferral(req, res, await resolveSignupReferralCode(code, kind));
}

/**
 * Attach a first-touch ad offer (`chips25` | `ticket35`) to an existing signed
 * club referral binding without replacing the inviter or overwriting an already
 * bound offer (first offer wins).
 */
export function upgradeSignupReferralOffer(req, res, { adOffer = null, adId = null, formId = null } = {}) {
    const cleanOffer = normalizeAdOffer(adOffer);
    const cleanAdId = typeof adId === 'string' && adId.trim() ? adId.trim().slice(0, 64) : null;
    const cleanFormId = typeof formId === 'string' && formId.trim() ? formId.trim().slice(0, 64) : null;
    const existing = readSignupReferralBinding(req);
    if (!existing || existing.kind !== 'club') return existing;
    const existingOffer = normalizeAdOffer(existing.adOffer);
    const nextOffer = !existingOffer && cleanOffer ? cleanOffer : null;
    const nextAdId = !existing.adId && cleanAdId ? cleanAdId : null;
    const nextFormId = !existing.formId && cleanFormId ? cleanFormId : null;
    if (!nextOffer && !nextAdId && !nextFormId) return existing;
    const updated = {
        ...existing,
        ...(nextOffer ? { adOffer: nextOffer } : {}),
        ...(nextAdId ? { adId: nextAdId } : {}),
        ...(nextFormId ? { formId: nextFormId } : {}),
    };
    const payload = Buffer.from(JSON.stringify(updated)).toString('base64url');
    const remaining = Math.max(1, Math.ceil(((updated.firstSeen || Date.now()) + CLUB_INVITE_TTL_MS - Date.now()) / 1000));
    appendCookie(res, payload + '.' + signature(payload), remaining);
    return updated;
}

export function clearSignupReferralBinding(res) {
    appendCookie(res, '', 0);
    const existing = res.getHeader('Set-Cookie') || [];
    res.setHeader('Set-Cookie', [...(Array.isArray(existing) ? existing : [existing]), `${CLUB_INVITE_COOKIE}=; Max-Age=0; Path=/; SameSite=Lax${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`]);
}
