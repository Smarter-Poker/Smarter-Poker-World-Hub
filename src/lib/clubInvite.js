/**
 * CLUB INVITE ATTRIBUTION (Dan 2026-10-15)
 * ═══════════════════════════════════════════════════════════════════════════
 * A Share & Invite link is smarter.poker/i/<CODE>. The code belongs to one
 * player in one club (public.club_invite_links), so whoever sends it is the
 * one credited. Between the first click and the club join the player may:
 *   - sign up (this tab),
 *   - confirm their email (often another tab or another device),
 *   - verify their phone (or skip it).
 * The code has to survive all of that, so it is kept in three places:
 *   1. a first-party cookie `sp_club_invite` (set by the /i/ page's server
 *      response, 30 days, first link wins),
 *   2. localStorage `sp-club-invite` (same origin as Club Arena),
 *   3. the new account's user_metadata (`club_invite_code`), written at
 *      signUp(), which is the copy that crosses devices.
 * Whichever copy reaches /auth/callback first calls fn_club_invite_claim,
 * which is first-wins on the server too, so the order does not matter.
 *
 * Nothing here decides credit. The database does (attribution, self-referral
 * checks, phone verification, downline placement). This module only carries
 * the code to it.
 */
import { resolveAnonKey, SUPABASE_URL_FALLBACK } from './supabaseKeys.js';
import { isSafeRedirectPath, safeRedirectPath } from './security/safeRedirect.mjs';

const SUPABASE_URL = (process.env.NEXT_PUBLIC_SUPABASE_URL || SUPABASE_URL_FALLBACK).trim();
const SUPABASE_ANON_KEY = resolveAnonKey(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY).key;

export const CLUB_INVITE_STORAGE_KEY = 'sp-club-invite';
export const CLUB_INVITE_COOKIE = 'sp_club_invite';
export const DEVICE_ID_STORAGE_KEY = 'sp-device-id';
export const CLUB_INVITE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const CLUB_ARENA_PREFIX = '/hub/club-arena/';

const CODE_RE = /^[A-HJ-NP-Z2-9]{7}$/;

/**
 * Simplify and sanitize invite social-proof lines across landing pages, OG cards,
 * and signup banners (owner direction 2026-12-23):
 *   - Never print "Includes Horses" or any horse/AI opponent label.
 *   - Never print "(+0 Configured)" or technical "Display Total (+X Configured)" suffixes.
 *   - Deduplicate redundant club-active lines when union floor activity is present.
 */
export function simplifyInviteFigureLine(raw) {
    if (typeof raw !== 'string') return null;
    let s = raw.trim();
    if (!s) return null;
    // Strip any legacy "· Includes Horses" or horse/AI opponent suffix.
    s = s.replace(/\s*[·•|-]?\s*Includes\s+Horses\.?/gi, '').trim();
    // Never show a "(+0 Configured)" line.
    if (/\(\+0\s+Configured\)/i.test(s)) return null;
    // Simplify "<N> <CLUB> Member Display Total (+X Configured)" -> "<N> Members In <CLUB>"
    const memberDisplay = s.match(/^([\d,]+)\s+(.+?)\s+Member\s+Display\s+Total(?:\s*\(\+[\d,]+\s+Configured\))?$/i);
    if (memberDisplay) {
        const count = memberDisplay[1];
        const clubName = memberDisplay[2].trim();
        const singular = count.replace(/,/g, '') === '1';
        return `${count} ${singular ? 'Member' : 'Members'} In ${clubName}`;
    }
    // Simplify "<N> <CLUB> Active Display Total (+X Configured)" -> "<N> Active In <CLUB>"
    const activeDisplay = s.match(/^([\d,]+)\s+(.+?)\s+Active\s+Display\s+Total(?:\s*\(\+[\d,]+\s+Configured\))?$/i);
    if (activeDisplay) {
        return `${activeDisplay[1]} Active In ${activeDisplay[2].trim()}`;
    }
    // Strip any residual "(+X Configured)" parenthetical if ever present.
    s = s.replace(/\s*\(\+[\d,]+\s+Configured\)/gi, '').trim();
    return s || null;
}

export function simplifyInviteFigureLines(rawLines) {
    if (!Array.isArray(rawLines)) return [];
    const cleaned = [];
    for (const item of rawLines) {
        const line = simplifyInviteFigureLine(item);
        if (line && !cleaned.includes(line)) cleaned.push(line);
    }
    return cleaned;
}

/**
 * The database supplies the club figures for preview text, preview image and
 * landing page. An unavailable line is omitted.
 */
export function inviteFigureLines(club) {
    return simplifyInviteFigureLines([
        club?.members_line,
        club?.club_active_display_line,
        club?.activity_line,
    ]);
}

/** The link-preview description: the Club ID, then those lines. */
export function inviteDescription(lines, clubNumber = null) {
    const tail = 'Create Your Free Smarter.Poker Account And Join The Club.';
    const parts = [];
    if (clubNumber != null && String(clubNumber).trim() !== '') parts.push(`Club ID: ${String(clubNumber).trim()}`);
    for (const line of simplifyInviteFigureLines(lines || [])) parts.push(line);
    return parts.length ? `${parts.join('. ')}. ${tail}` : tail;
}

/** The headline the copied message opens with, used for the preview title. */
export function inviteHeadline(alias, clubName) {
    return `${alias} Invited You To Join ${clubName} On Smarter.Poker!`;
}

/** The 7-character code alphabet the database issues (no I, O, 0 or 1). */
export function isInviteCode(value) {
    return typeof value === 'string' && CODE_RE.test(value.trim().toUpperCase());
}

export function normalizeInviteCode(value) {
    return isInviteCode(value) ? value.trim().toUpperCase() : null;
}

/**
 * A same-origin relative path, safe to navigate to. Browsers strip tab and
 * newline characters while parsing a URL, so "/\t/evil.com" would become
 * "//evil.com" and leave the site: any control character, space or backslash
 * is refused, and the result must resolve on this origin.
 */
export function isSafeRelativePath(path) {
    return isSafeRedirectPath(path);
}

/** Only ever a Club Arena path on this origin: never an open redirect. */
export function safeClubArenaPath(path) {
    if (typeof path !== 'string') return null;
    if (!isSafeRelativePath(path)) return null;
    const isClubArenaRootOrChild =
        path === '/hub/club-arena' || /^\/hub\/club-arena[/?#]/.test(path);
    if (!isClubArenaRootOrChild || path.startsWith('//') || path.includes('\\')) return null;
    // No dot segments, plain or encoded: /hub/club-arena/../x would resolve outside Club Arena.
    if (/(^|\/)(\.|%2e){2}(\/|\?|#|$)/i.test(path)) return null;
    return path;
}

/** `CODE.1739999999999` -> { code, firstSeen } ; anything else -> null. */
export function parseInviteCookieValue(raw) {
    if (!raw || typeof raw !== 'string') return null;
    let decoded;
    try {
        decoded = decodeURIComponent(raw);
    } catch {
        return null; // a malformed cookie is no invite, never a crash
    }
    const [codePart, tsPart] = decoded.split('.');
    const code = normalizeInviteCode(codePart);
    const firstSeen = Number(tsPart);
    if (!code || !Number.isFinite(firstSeen) || firstSeen <= 0) return null;
    return { code, firstSeen };
}

export function inviteCookieValue(code, firstSeen) {
    return `${code}.${Math.floor(firstSeen)}`;
}

/**
 * SERVER ONLY. A shared table, tournament or Lightning link names its sender
 * as ?i=<club code>; the landing page keeps that code in the attribution
 * cookie so signup credits the sender whichever way the friend gets there.
 * First link wins, and a preview crawler carries nothing. One function for
 * /t, /g and /l: /t had no copy of this and lost every sender (2026-12-22).
 */
export function keepSharedInvite(req, res, rawCode) {
    const code = normalizeInviteCode(rawCode);
    if (!code || isLinkPreviewBot(req?.headers?.['user-agent'])) return;
    if (isInviteFresh(parseInviteCookieValue(readCookie(req?.headers?.cookie, CLUB_INVITE_COOKIE)))) return;
    res.setHeader(
        'Set-Cookie',
        `${CLUB_INVITE_COOKIE}=${encodeURIComponent(inviteCookieValue(code, Date.now()))}; Max-Age=${Math.floor(CLUB_INVITE_TTL_MS / 1000)}; Path=/; SameSite=Lax; Secure`
    );
}

export function isInviteFresh(invite, now = Date.now()) {
    return !!invite && now - invite.firstSeen < CLUB_INVITE_TTL_MS && invite.firstSeen <= now + 60_000;
}

/** Read a cookie value from a raw Cookie header (server) or document.cookie (client). */
export function readCookie(header, name) {
    if (!header) return null;
    for (const part of header.split(';')) {
        const idx = part.indexOf('=');
        if (idx === -1) continue;
        if (part.slice(0, idx).trim() === name) return part.slice(idx + 1).trim();
    }
    return null;
}

function readStoredInvite() {
    try {
        const raw = window.localStorage.getItem(CLUB_INVITE_STORAGE_KEY);
        if (!raw) return null;
        const v = JSON.parse(raw);
        const code = normalizeInviteCode(v?.code);
        const firstSeen = Number(v?.firstSeen);
        return code && Number.isFinite(firstSeen) ? { code, firstSeen } : null;
    } catch {
        return null;
    }
}

/** The invite this browser is carrying, if any is still inside its 30 days. */
export function readPendingInvite() {
    if (typeof window === 'undefined') return null;
    const stored = readStoredInvite();
    if (isInviteFresh(stored)) return stored;
    const fromCookie = parseInviteCookieValue(readCookie(document.cookie, CLUB_INVITE_COOKIE));
    return isInviteFresh(fromCookie) ? fromCookie : null;
}

/**
 * Remember an invite in this browser. First link wins: a second link opened
 * inside the first one's 30 days does not replace it.
 */
export function rememberInvite(code, firstSeen = Date.now()) {
    if (typeof window === 'undefined') return null;
    const normalized = normalizeInviteCode(code);
    if (!normalized) return null;
    const current = readPendingInvite();
    if (current) return current;
    const value = { code: normalized, firstSeen };
    try {
        window.localStorage.setItem(CLUB_INVITE_STORAGE_KEY, JSON.stringify(value));
    } catch {
        /* private browsing: the cookie and the account metadata still carry it */
    }
    try {
        const secure = window.location.protocol === 'https:' ? '; Secure' : '';
        document.cookie = `${CLUB_INVITE_COOKIE}=${encodeURIComponent(inviteCookieValue(normalized, firstSeen))}; Max-Age=${Math.floor(CLUB_INVITE_TTL_MS / 1000)}; Path=/; SameSite=Lax${secure}`;
    } catch {
        /* ignore */
    }
    return value;
}

export function clearPendingInvite() {
    if (typeof window === 'undefined') return;
    try { window.localStorage.removeItem(CLUB_INVITE_STORAGE_KEY); } catch { /* ignore */ }
    try { document.cookie = `${CLUB_INVITE_COOKIE}=; Max-Age=0; Path=/; SameSite=Lax`; } catch { /* ignore */ }
}

/** A stable random id for this browser. Same key Club Arena reads (same origin). */
export function getDeviceId() {
    if (typeof window === 'undefined') return null;
    try {
        let id = window.localStorage.getItem(DEVICE_ID_STORAGE_KEY);
        if (!id) {
            id = (window.crypto?.randomUUID && window.crypto.randomUUID()) ||
                `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
            window.localStorage.setItem(DEVICE_ID_STORAGE_KEY, id);
        }
        return id;
    } catch {
        return null;
    }
}

async function rpc(name, body, accessToken) {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
        method: 'POST',
        // The publishable key is not a JWT, so a signed-out call sends only
        // `apikey`; a signed-in call adds the player's own access token.
        headers: {
            'Content-Type': 'application/json',
            apikey: SUPABASE_ANON_KEY,
            ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify(body),
    });
    if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw new Error(`${name} ${res.status}: ${text.slice(0, 200)}`);
    }
    const result = await res.json();
    if (name === 'fn_join_club_atomic' && accessToken && result?.success === true &&
        ['active', 'approved', 'automatic'].includes(result.status) && typeof window !== 'undefined' && window.location) {
        // Request dispatch only after commit. No identity or push payload travels
        // from the browser. Navigation must not depend on push availability.
        void fetch('/api/notifications/dispatch-join', {
            method: 'POST', headers: { Authorization: 'Bearer ' + accessToken }, keepalive: true,
        }).catch(() => console.warn('[JoinPush] Dispatch deferred'));
    }
    return result;
}

/**
 * SERVER ONLY. The landing page (getServerSideProps) and the link preview
 * read an invite with the service role: fn_club_invite_resolve counts opens,
 * so no anonymous browser may call it (Club Arena's definer-authorization
 * gate). The key is never NEXT_PUBLIC_, so this cannot run in a browser.
 */
export async function resolveInviteServer(code, { countClick = true } = {}) {
    const key = String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
    if (!key) throw new Error('fn_club_invite_resolve: SUPABASE_SERVICE_ROLE_KEY is not configured');
    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/fn_club_invite_resolve`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            apikey: key,
            // A legacy service JWT also goes in Authorization; a modern secret
            // key (sb_secret_...) is not a JWT and travels as apikey alone.
            ...(key.startsWith('eyJ') ? { Authorization: `Bearer ${key}` } : {}),
        },
        body: JSON.stringify({ p_code: code, p_count_click: countClick }),
    });
    if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw new Error(`fn_club_invite_resolve ${res.status}: ${text.slice(0, 200)}`);
    }
    return res.json();
}

/**
 * Attach the signed-in account to the invite it came from. Returns the
 * database's answer (status, join_path) or null when there is nothing to claim.
 */
export async function claimInvite(accessToken, invite) {
    const pending = invite || readPendingInvite();
    if (!accessToken || !pending?.code) return null;
    const result = await rpc(
        'fn_club_invite_claim',
        {
            p_code: pending.code,
            p_device_id: getDeviceId(),
            p_first_clicked_at: new Date(pending.firstSeen || Date.now()).toISOString(),
        },
        accessToken
    );
    return result || null;
}

/**
 * The club join page this signed-in account still owes a visit to, or null.
 * Asks fn_club_invite_pending (the account's own claim, server side), so it
 * works on a device that never saw the /i/ link. Never throws.
 */
export async function fetchPendingJoinPath(accessToken) {
    return (await lookupPendingJoinPath(accessToken)) ?? null;
}

/**
 * Like fetchPendingJoinPath, but tells "nothing pending" (null) apart from
 * "could not ask" (undefined), so a once-per-session forward only spends its
 * slot on a real answer. Never throws.
 */
export async function lookupPendingJoinPath(accessToken) {
    if (!accessToken) return undefined;
    try {
        const result = await rpc('fn_club_invite_pending', {}, accessToken);
        return result?.pending ? safeClubArenaPath(result.join_path) : null;
    } catch {
        return undefined;
    }
}

/**
 * Switching between /auth/signup and /auth/login keeps where the player was
 * going (?redirect=) and the invite code (?invite=), so an invited player who
 * picks the other form still lands on the club.
 */
export function authSwitchHref(path, query) {
    const first = (v) => (Array.isArray(v) ? v[0] : v);
    const params = new URLSearchParams();
    const rawRedirect = first(query?.redirect) || first(query?.next) || first(query?.returnTo) || first(query?.callbackUrl);
    const redirect = safeRedirectPath(rawRedirect, null);
    const invite = first(query?.invite);
    if (redirect) params.set('redirect', redirect);
    if (typeof invite === 'string' && invite) params.set('invite', invite);
    for (const key of ['ref', 'promo', 'pt']) {
        const value = first(query?.[key]);
        if (typeof value === 'string' && value) params.set(key, value);
    }
    const qs = params.toString();
    return qs ? `${path}?${qs}` : path;
}

/** Crawlers that fetch a link to draw its preview are not people opening it. */
export function isLinkPreviewBot(userAgent) {
    return /bot|crawl|spider|facebookexternalhit|whatsapp|telegram|slack|discord|twitter|linkedin|embedly|preview|skype|vkshare|pinterest|google-?structured|bingpreview|iMessage|Applebot/i.test(
        String(userAgent || '')
    );
}

/**
 * Deterministic RFC-4122-shaped UUID for idempotent club auto-join on signup.
 * Works identically in browser and Node without pulling Node crypto into client bundles.
 */
export function deterministicClubJoinRequestId(userId, clubIdentifier) {
    const seed = `club-invite-auto-join:${String(userId || '').trim()}:${String(clubIdentifier || '').trim().toLowerCase()}`;
    const lane = (salt) => {
        let h = (0x811c9dc5 ^ salt) >>> 0;
        for (let i = 0; i < seed.length; i += 1) {
            h ^= seed.charCodeAt(i);
            h = Math.imul(h, 0x01000193) >>> 0;
        }
        h ^= h >>> 16;
        h = Math.imul(h, 0x85ebca6b) >>> 0;
        h ^= h >>> 13;
        h = Math.imul(h, 0xc2b2ae35) >>> 0;
        h ^= h >>> 16;
        return (h >>> 0).toString(16).padStart(8, '0');
    };
    const hex = lane(1) + lane(2) + lane(3) + lane(4);
    const variant = ((parseInt(hex.slice(16, 18), 16) & 0x3f) | 0x80).toString(16).padStart(2, '0');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-${variant}${hex.slice(18, 20)}-${hex.slice(20, 32)}`;
}

/**
 * Immediately attach a club-invited player to the club via fn_join_club_atomic
 * (idempotent per user + club). Runs as the player so Club Arena's membership
 * rules, inviter upline placement (fn_redeem_club_invite_code), and
 * fn_club_invite_emit_joined execute atomically in one DB transaction.
 */
export async function autoJoinInvitedClub(accessToken, { clubId, clubNumber, referralCode, userId } = {}) {
    const identifier = String(clubNumber ?? clubId ?? '').trim();
    if (!accessToken || !identifier || !userId) return null;
    const requestId = deterministicClubJoinRequestId(userId, identifier);
    const ref = String(referralCode || '').trim();
    if (ref) {
        return await rpc('fn_join_club_atomic', {
            p_identifier: identifier,
            p_request_id: requestId,
            p_referral_code: ref,
        }, accessToken);
    }
    return await rpc('fn_join_club_atomic', {
        p_identifier: identifier,
        p_request_id: requestId,
    }, accessToken);
}

/** Finish an email-code signup using its returned session, before auth caches settle. */
export async function resolveSignupClubPath(session, redirect) {
    let next = safeClubArenaPath(redirect);
    const token = session?.access_token;
    if (!token) return next;
    const meta = session.user?.user_metadata || {};
    const code = normalizeInviteCode(meta.club_invite_code);
    const seen = Date.parse(meta.club_invite_first_seen || '');
    const invite = code ? {
        code, firstSeen: Number.isFinite(seen) ? seen : Date.now(),
    } : meta.referral_player_number || meta.arena_invite_code ? null : readPendingInvite();
    try {
        if (invite) {
            const claimed = await claimInvite(token, invite);
            next = safeClubArenaPath(claimed?.join_path) || next;
            if (claimed?.success && claimed?.status !== 'blocked' && session.user?.id
                && (claimed?.club?.club_id != null || claimed?.club?.id)) {
                try {
                    await autoJoinInvitedClub(token, {
                        clubId: claimed.club.id,
                        clubNumber: claimed.club.club_id,
                        userId: session.user.id,
                    });
                } catch { /* non-blocking: the club join page retries idempotently */ }
            }
        }
    } catch { /* the safe join page can claim again */ }
    return next || await fetchPendingJoinPath(token) || safeClubArenaPath(meta.club_join_path);
}
