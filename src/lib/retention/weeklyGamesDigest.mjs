/**
 * Weekly Games: a person picks a city and a radius, confirms from their own
 * mailbox, and gets one email a week of nearby tournaments and public home games.
 *
 * SENDING IS OFF until the switch in weeklyGamesSwitch.mjs is set. Off, nothing
 * here writes a subscription or sends anything; Confirm and Unsubscribe always work.
 *
 * What may not be loosened:
 *  - Opening a link changes nothing. Mail scanners open every link in a message,
 *    so Confirm and Unsubscribe each need a press on the page the link opens.
 *  - Only a confirmed row is mailed, and it is read again right before the send.
 *  - A signed-out visitor can never change or learn about somebody's subscription:
 *    the answer is the same whether or not the address is on the list.
 *  - weekly_games_sends holds one row per subscription per ISO week, and the
 *    Resend idempotency key repeats it, so a second pass never sends twice.
 */
import crypto from 'crypto';
import { POSTAL_ADDRESS } from '../email/postalAddress.mjs';
import { resendApiKey } from '../email/resendAccount.mjs';
import { haversineDistanceMi } from '../poker-near-me/roadTripPlanner.mjs';
import { isListedRoom } from '../poker-near-me/listedRooms.mjs';
import { isServableDailyTournamentRow } from '../poker-near-me/dailyTournamentData.mjs';
import { BUILTIN_CITY_COORDS, resolveStateAbbrev } from '../poker-near-me/venueQueryHelpers.mjs';
import { exactEmailPattern } from '../security/exactEmailPattern.mjs';
import { hasPlayLimit, PLAY_LIMIT_COLUMNS } from '../promoCampaigns/sendRules.mjs';
import { weeklyGamesEmailOn } from './weeklyGamesSwitch.mjs';

const PURPOSE_UNSUB = 'wgd:';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CITY_RE = /^[A-Za-z][A-Za-z .']{0,78}$/;
export const ALLOWED_RADIUS_MILES = Object.freeze([10, 25, 50, 100]);
const BATCH_SIZE = 20;
const SEND_CONCURRENCY = 4;
const DEFAULT_LIMIT = 400;
const DEFAULT_BUDGET_MS = 240000;
const CONFIRM_TTL_MS = 48 * 60 * 60 * 1000;
const PAGE_PATH = '/hub/weekly-games';
const NEARBY_PATH = '/hub/poker-near-me/lobby';
const PER_ROOM = 3;
const BLOCKED_CAPTURE_DOMAINS = new Set([
    'example.com', 'example.org', 'example.net', 'test.com', 'invalid', 'localhost', 'horse.ai',
]);

export function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

export function publicBase(env = process.env) {
    const raw = typeof env.DIGEST_PUBLIC_BASE_URL === 'string' && env.DIGEST_PUBLIC_BASE_URL.trim()
        ? env.DIGEST_PUBLIC_BASE_URL.trim()
        : 'https://smarter.poker';
    return raw.replace(/\/+$/, '');
}

export function unsubscribeSecret(env = process.env) {
    const dedicated = typeof env.NEWSLETTER_UNSUBSCRIBE_SECRET === 'string' ? env.NEWSLETTER_UNSUBSCRIBE_SECRET.trim() : '';
    if (dedicated) return dedicated;
    return typeof env.CRON_SECRET === 'string' ? env.CRON_SECRET.trim() : '';
}

function b64url(buf) {
    return Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function safeEqual(a, b) {
    const left = Buffer.from(String(a));
    const right = Buffer.from(String(b));
    if (left.length !== right.length || left.length === 0) return false;
    return crypto.timingSafeEqual(left, right);
}

export function isoWeekParts(input) {
    const src = input instanceof Date ? input : new Date(input);
    const d = new Date(Date.UTC(src.getUTCFullYear(), src.getUTCMonth(), src.getUTCDate()));
    const day = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() + 4 - day);
    const isoYear = d.getUTCFullYear();
    const yearStart = new Date(Date.UTC(isoYear, 0, 1));
    const week = Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
    return { isoYear, week };
}

export function weekKeyFromDate(input) {
    const { isoYear, week } = isoWeekParts(input);
    return `${isoYear}-W${String(week).padStart(2, '0')}`;
}

export function hashConfirmToken(token) {
    return crypto.createHash('sha256').update(String(token || ''), 'utf8').digest('hex');
}

export function makeConfirmToken() {
    return b64url(crypto.randomBytes(32));
}

function signPayload(purpose, id, env, hmacLabel) {
    const secret = unsubscribeSecret(env);
    const normalized = String(id || '').trim().toLowerCase();
    if (!secret || !UUID_RE.test(normalized)) return null;
    const payload = b64url(Buffer.from(`${purpose}${normalized}`, 'utf8'));
    const sig = b64url(crypto.createHmac('sha256', secret).update(`${hmacLabel}.${payload}`).digest());
    return `${payload}.${sig}`;
}

function verifyPayload(token, purpose, env, hmacLabel) {
    const secret = unsubscribeSecret(env);
    if (!secret || typeof token !== 'string') return null;
    const dot = token.lastIndexOf('.');
    if (dot <= 0) return null;
    const payload = token.slice(0, dot);
    const sig = token.slice(dot + 1);
    if (sig.length !== 43) return null;
    const expected = b64url(crypto.createHmac('sha256', secret).update(`${hmacLabel}.${payload}`).digest());
    if (!safeEqual(sig, expected)) return null;
    let decoded;
    try {
        decoded = Buffer.from(payload.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
    } catch {
        return null;
    }
    if (!decoded.startsWith(purpose)) return null;
    const id = decoded.slice(purpose.length).trim().toLowerCase();
    return UUID_RE.test(id) ? id : null;
}

export function makeWeeklyGamesUnsubscribeToken(subscriptionId, env = process.env) {
    return signPayload(PURPOSE_UNSUB, subscriptionId, env, 'weekly-games');
}

export function verifyWeeklyGamesUnsubscribeToken(token, env = process.env) {
    return verifyPayload(token, PURPOSE_UNSUB, env, 'weekly-games');
}

export function unsubscribeUrl(subscriptionId, env = process.env) {
    const token = makeWeeklyGamesUnsubscribeToken(subscriptionId, env);
    if (!token) return null;
    return `${publicBase(env)}/api/retention/weekly-games-unsubscribe?t=${encodeURIComponent(token)}`;
}

export function confirmUrl(rawToken, env = process.env) {
    return `${publicBase(env)}/api/retention/weekly-games-confirm?t=${encodeURIComponent(rawToken)}`;
}

export function normalizeEmail(value) {
    return String(value || '').trim().toLowerCase();
}

export function isBlockedCaptureEmail(email) {
    const clean = normalizeEmail(email);
    const at = clean.lastIndexOf('@');
    if (at <= 0) return true;
    const domain = clean.slice(at + 1);
    if (!domain || BLOCKED_CAPTURE_DOMAINS.has(domain)) return true;
    if (domain.endsWith('.invalid') || domain.endsWith('.localhost') || domain.endsWith('.example')) return true;
    return false;
}

export function parseSubscribeInput(body = {}) {
    const city = String(body.city || '').trim().replace(/\s+/g, ' ');
    // Required: without it "Springfield" was the average of every Springfield.
    const state = resolveStateAbbrev(body.state);
    const radius = Number(body.radiusMiles);
    if (!CITY_RE.test(city)) return { ok: false, error: 'city_invalid' };
    if (!state) return { ok: false, error: 'state_invalid' };
    if (!ALLOWED_RADIUS_MILES.includes(radius)) return { ok: false, error: 'radius_invalid' };
    return { ok: true, city, state, radiusMiles: radius, email: normalizeEmail(body.email) };
}

export function formatBuyIn(value) {
    if (value == null || value === '') return '';
    const raw = String(value).trim();
    if (!raw) return '';
    if (raw.startsWith('$')) return raw;
    const numeric = Number(String(raw).replace(/[^0-9.]/g, ''));
    if (Number.isFinite(numeric) && numeric > 0) return `$${numeric % 1 === 0 ? numeric.toFixed(0) : numeric.toFixed(2)}`;
    return raw;
}

export function formatStakes(value) {
    const raw = String(value || '').trim();
    if (!raw) return '';
    if (raw.includes('$')) return raw;
    const pair = raw.match(/^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/);
    if (pair) return `$${pair[1]}/$${pair[2]}`;
    return raw;
}

function venueCoords(venue) {
    const lat = Number(venue?.latitude ?? venue?.lat);
    const lng = Number(venue?.longitude ?? venue?.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    return { lat, lng };
}

export function milesBetween(lat1, lng1, lat2, lng2) {
    return haversineDistanceMi(Number(lat1), Number(lng1), Number(lat2), Number(lng2));
}

export function boundingBox(lat, lng, radiusMiles) {
    const dLat = radiusMiles / 69;
    const cos = Math.cos((Number(lat) * Math.PI) / 180);
    const dLng = radiusMiles / (69 * Math.max(0.2, Math.abs(cos)));
    return {
        latMin: Math.max(-90, lat - dLat),
        latMax: Math.min(90, lat + dLat),
        lngMin: lng - dLng,
        lngMax: lng + dLng,
    };
}

export function pickCityCenter(venues, homeGroups, city, state) {
    const cityNeedle = String(city || '').trim().toLowerCase();
    const stateNeedle = String(state || '').trim().toLowerCase();
    const points = [];
    for (const venue of venues || []) {
        if (!isListedRoom(venue)) continue;
        if (String(venue.city || '').trim().toLowerCase() !== cityNeedle) continue;
        if (stateNeedle && String(venue.state || '').trim().toLowerCase() !== stateNeedle) continue;
        const coords = venueCoords(venue);
        if (coords) points.push(coords);
    }
    if (!points.length) {
        for (const group of homeGroups || []) {
            if (group?.is_private === true || group?.is_active === false) continue;
            if (String(group.city || '').trim().toLowerCase() !== cityNeedle) continue;
            if (stateNeedle && String(group.state || '').trim().toLowerCase() !== stateNeedle) continue;
            const lat = Number(group.latitude);
            const lng = Number(group.longitude);
            if (Number.isFinite(lat) && Number.isFinite(lng)) points.push({ lat, lng });
        }
    }
    if (!points.length) return null;
    const lat = points.reduce((sum, p) => sum + p.lat, 0) / points.length;
    const lng = points.reduce((sum, p) => sum + p.lng, 0) / points.length;
    return { lat, lng };
}

function upcomingIsoDates(now, days = 7) {
    const start = now instanceof Date ? now : new Date(now);
    const out = [];
    for (let i = 0; i < days; i += 1) {
        const d = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate() + i));
        out.push(d.toISOString().slice(0, 10));
    }
    return out;
}

const phoneWords = (value) => String(value || '').replace(/^\+1(\d{3})(\d{3})(\d{4})$/, '($1) $2-$3');
const DIGEST_QUALITIES = ['scraped_verified', 'scraped_inferred', 'manual_research'];

export function selectNearbyDigestRows({
    venues = [],
    tournaments = [],
    commanderGroups = [],
    homeGameGroups = [],
    publicGames = [],
    lat,
    lng,
    radiusMiles,
    now = new Date(),
} = {}) {
    const dates = upcomingIsoDates(now, 7);
    const venueById = new Map();
    for (const venue of venues) {
        if (!isListedRoom(venue)) continue;
        const coords = venueCoords(venue);
        if (!coords) continue;
        const miles = milesBetween(lat, lng, coords.lat, coords.lng);
        if (miles > radiusMiles) continue;
        venueById.set(String(venue.id), { ...venue, miles });
    }

    const tournamentRows = [];
    for (const row of tournaments) {
        if (row?.is_active === false || row?.is_suppressed === true) continue;
        if (!isServableDailyTournamentRow(row, now.getTime())) continue;
        const venue = venueById.get(String(row.venue_id));
        if (!venue) continue;
        // A published occurrence in another week cannot be moved by its weekday.
        const date = row.event_date;
        if (!dates.includes(date) || !DIGEST_QUALITIES.includes(row.data_quality)) continue;
        tournamentRows.push({
            kind: 'tournament',
            venueName: venue.name || row.venue_name || 'Poker Room',
            city: venue.city || '',
            state: venue.state || '',
            title: row.tournament_name || 'Tournament',
            date,
            when: [
                new Date(`${date}T00:00:00.000Z`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }),
                row.start_time,
            ].filter(Boolean).join(', '),
            buyIn: formatBuyIn(row.buy_in),
            miles: venue.miles,
            venueId: String(venue.id),
        });
    }
    tournamentRows.sort((a, b) => a.miles - b.miles || a.date.localeCompare(b.date));
    // One busy room must not fill the whole list.
    const perRoom = new Map();
    const listed = tournamentRows.filter(({ venueId }) => {
        perRoom.set(venueId, (perRoom.get(venueId) || 0) + 1);
        return perRoom.get(venueId) <= PER_ROOM;
    });

    const homeRows = [];
    const seenHome = new Set();
    for (const group of commanderGroups) {
        if (group?.is_private === true || group?.is_active !== true) continue;
        const gLat = Number(group.latitude);
        const gLng = Number(group.longitude);
        if (!Number.isFinite(gLat) || !Number.isFinite(gLng)) continue;
        const miles = milesBetween(lat, lng, gLat, gLng);
        if (miles > radiusMiles) continue;
        const key = String(group.id);
        seenHome.add(key);
        homeRows.push({
            kind: 'home',
            name: group.name || 'Home Game',
            city: group.city || '',
            state: group.state || '',
            stakes: formatStakes(group.default_stakes),
            when: [group.typical_day, group.typical_time, group.frequency].filter(Boolean).join(' '),
            miles,
        });
    }
    for (const group of homeGameGroups) {
        if (group?.is_private === true || group?.is_active === false) continue;
        const key = String(group.id);
        if (seenHome.has(key)) continue;
        homeRows.push({
            kind: 'home',
            name: group.name || 'Home Game',
            city: group.city || '',
            state: group.state || '',
            stakes: formatStakes(group.default_stakes),
            when: '',
            miles: null,
        });
    }
    for (const game of publicGames) {
        homeRows.push({
            kind: 'home', name: game.title, city: game.city || '', state: game.state || '', stakes: formatStakes(game.stakes),
            when: game.when || '', miles: game.miles, phone: phoneWords(game.contact?.phone),
        });
    }
    homeRows.sort((a, b) => (a.miles ?? 999) - (b.miles ?? 999));

    return {
        tournaments: listed.slice(0, 12),
        homeGames: homeRows.slice(0, 8),
    };
}

function footerBits(unsubscribeHref) {
    const href = String(unsubscribeHref || '').trim();
    return {
        text: [
            '',
            'You Asked For This Weekly Games Email.',
            `Smarter.Poker, ${POSTAL_ADDRESS}`,
            href ? `Unsubscribe: ${href}` : 'Unsubscribe',
        ].join('\n'),
        html: `<p style="margin:16px 0 0 0;font-size:13px;line-height:1.5;color:#9fbacc;">You Asked For This Weekly Games Email.</p>
<p style="margin:8px 0 0 0;font-size:12px;line-height:1.5;color:#9fbacc;">Smarter.Poker, ${escapeHtml(POSTAL_ADDRESS)}</p>
<p style="margin:8px 0 0 0;font-size:13px;line-height:1.5;color:#9fbacc;">${href ? `<a href="${escapeHtml(href)}" style="color:#86daff;text-decoration:underline;">Unsubscribe</a>` : 'Unsubscribe'}</p>`,
    };
}

const IGNORE = 'If You Did Not Ask For This, Ignore It And Nothing More Will Be Sent.';

export function buildConfirmEmail({ city, radiusMiles, confirmHref, unsubscribeHref }) {
    const subject = 'Confirm Your Weekly Games Email';
    const place = String(city || '').trim();
    const radius = Number(radiusMiles);
    const confirm = String(confirmHref || '').trim();
    const foot = footerBits(unsubscribeHref);
    const text = [
        'Smarter.Poker',
        '',
        subject,
        '',
        `Confirm Weekly Games Near ${place} Within ${radius} Miles.`,
        'Open This Link And Press Confirm To Start The Weekly Email:',
        confirm,
        '',
        IGNORE,
        foot.text,
    ].join('\n');
    const html = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;padding:0;background:#07111f;color:#f2f7ff;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#07111f;margin:0;padding:24px 12px;">
<tr><td align="center">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#0c1830;border:1px solid #8ea4bc;border-radius:16px;">
<tr><td style="padding:28px;font-family:Inter,Segoe UI,Arial,sans-serif;">
<p style="margin:0;font-size:13px;letter-spacing:0.08em;color:#bdd0e2;">Smarter.Poker</p>
<h1 style="margin:12px 0 0 0;font-size:28px;line-height:1.25;font-weight:700;color:#f2f7ff;">Confirm Your Weekly Games Email</h1>
<p style="margin:16px 0 0 0;font-size:16px;line-height:1.55;color:#d5e2ef;">Confirm Weekly Games Near ${escapeHtml(place)} Within ${escapeHtml(String(radius))} Miles.</p>
<p style="margin:24px 0 0 0;"><a href="${escapeHtml(confirm)}" style="display:inline-block;background:#087cfa;color:#f2f7ff;text-decoration:none;font-family:Inter,Segoe UI,Arial,sans-serif;font-size:16px;font-weight:700;padding:14px 22px;border-radius:10px;">Confirm Weekly Games</a></p>
<p style="margin:16px 0 0 0;font-size:14px;line-height:1.5;color:#d5e2ef;">${IGNORE}</p>
${foot.html}
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
    return { subject, html, text };
}

/** For an address already on the list when somebody signed out asks again. Nothing changed. */
export function buildAlreadyOnEmail({ unsubscribeHref, pageUrl }) {
    const subject = 'You Already Get The Weekly Games Email';
    const line = 'Somebody Asked To Start Weekly Games For This Address. It Is Already On, So Nothing Changed. To Change Your City, Sign In With This Email And Open Weekly Games.';
    const foot = footerBits(unsubscribeHref);
    return {
        subject,
        text: ['Smarter.Poker', '', line, `Weekly Games: ${pageUrl}`, foot.text].join('\n'),
        html: `<!DOCTYPE html><html lang="en"><body style="margin:0;background:#07111f;color:#d5e2ef;font-family:Inter,Segoe UI,Arial,sans-serif;"><div style="max-width:600px;margin:0 auto;padding:28px;"><p style="font-size:16px;line-height:1.55;">${escapeHtml(line)}</p><p><a href="${escapeHtml(pageUrl)}" style="color:#86daff;">Open Weekly Games</a></p>${foot.html}</div></body></html>`,
    };
}

function listHtml(items, emptyLabel, render) {
    if (!items.length) return `<p style="margin:0;font-size:15px;line-height:1.5;color:#d5e2ef;">${escapeHtml(emptyLabel)}</p>`;
    return `<ul style="margin:0;padding:0 0 0 18px;color:#d5e2ef;">${items.map(render).join('')}</ul>`;
}

export function buildWeeklyGamesEmail({ city, radiusMiles, digest, unsubscribeHref, pageUrl }) {
    const place = String(city || '').trim();
    const radius = Number(radiusMiles);
    const subject = `Weekly Games Near ${place}`;
    const tournaments = digest?.tournaments || [];
    const homeGames = digest?.homeGames || [];
    const href = String(unsubscribeHref || '').trim();
    const page = String(pageUrl || '').trim();
    const foot = footerBits(href);
    const tournamentLines = tournaments.map((row) => {
        const buy = row.buyIn ? ` Buy In ${row.buyIn}.` : '';
        return `${row.venueName}: ${row.title}${row.when ? ` ${row.when}` : ''}.${buy}`;
    });
    const homeLines = homeGames.map((row) => {
        const stakes = row.stakes ? ` Stakes ${row.stakes}.` : '';
        return `${row.name}${row.city ? ` In ${row.city}` : ''}${row.phone && row.when ? `, ${row.when}` : ''}.${stakes}${row.phone ? ` Call ${row.phone}.` : ''}`;
    });
    const text = [
        'Smarter.Poker',
        '',
        subject,
        '',
        `Room Tournaments And Public Home Games Within ${radius} Miles Of ${place}.`,
        '',
        'Room Tournaments',
        ...(tournamentLines.length ? tournamentLines : ['No Room Tournaments Matched This Week.']),
        '',
        'Public Home Games',
        ...(homeLines.length ? homeLines : ['No Public Home Games Matched This Week.']),
        '',
        page ? `See Nearby Games: ${page}` : '',
        foot.text,
    ].filter((line) => line !== '').join('\n');

    const html = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;padding:0;background:#07111f;color:#f2f7ff;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#07111f;margin:0;padding:24px 12px;">
<tr><td align="center">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#0c1830;border:1px solid #8ea4bc;border-radius:16px;">
<tr><td style="padding:28px 28px 8px 28px;font-family:Inter,Segoe UI,Arial,sans-serif;">
<p style="margin:0;font-size:13px;letter-spacing:0.08em;color:#bdd0e2;">Smarter.Poker</p>
<h1 style="margin:12px 0 0 0;font-size:28px;line-height:1.25;font-weight:700;color:#f2f7ff;">${escapeHtml(subject)}</h1>
<p style="margin:12px 0 0 0;font-size:16px;line-height:1.55;color:#d5e2ef;">Room Tournaments And Public Home Games Within ${escapeHtml(String(radius))} Miles Of ${escapeHtml(place)}.</p>
</td></tr>
<tr><td style="padding:8px 28px 0 28px;font-family:Inter,Segoe UI,Arial,sans-serif;">
<h2 style="margin:16px 0 8px 0;font-size:16px;font-weight:700;color:#bdd0e2;">Room Tournaments</h2>
${listHtml(tournaments, 'No Room Tournaments Matched This Week.', (row) => {
        const buy = row.buyIn ? ` Buy In ${escapeHtml(row.buyIn)}.` : '';
        return `<li style="margin:0 0 8px 0;font-size:15px;line-height:1.5;">${escapeHtml(row.venueName)}: ${escapeHtml(row.title)}${row.when ? ` ${escapeHtml(row.when)}` : ''}.${buy}</li>`;
    })}
<h2 style="margin:22px 0 8px 0;font-size:16px;font-weight:700;color:#bdd0e2;">Public Home Games</h2>
${listHtml(homeGames, 'No Public Home Games Matched This Week.', (row) => {
        const stakes = row.stakes ? ` Stakes ${escapeHtml(row.stakes)}.` : '';
        return `<li style="margin:0 0 8px 0;font-size:15px;line-height:1.5;">${escapeHtml(row.name)}${row.city ? ` In ${escapeHtml(row.city)}` : ''}${row.phone && row.when ? `, ${escapeHtml(row.when)}` : ''}.${stakes}${row.phone ? ` Call ${escapeHtml(row.phone)}.` : ''}</li>`;
    })}
</td></tr>
<tr><td style="padding:24px 28px 8px 28px;" align="left">
<a href="${escapeHtml(page)}" style="display:inline-block;background:#087cfa;color:#f2f7ff;text-decoration:none;font-family:Inter,Segoe UI,Arial,sans-serif;font-size:16px;font-weight:700;padding:14px 22px;border-radius:10px;">See Nearby Games</a>
</td></tr>
<tr><td style="padding:8px 28px 28px 28px;font-family:Inter,Segoe UI,Arial,sans-serif;">
${foot.html}
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
    return { subject, html, text };
}

async function eachPage(fetchPage) {
    const rows = [];
    let from = 0;
    const size = 1000;
    for (;;) {
        const { data, error } = await fetchPage(from, from + size - 1);
        if (error) throw error;
        const batch = data || [];
        rows.push(...batch);
        if (batch.length < size) return rows;
        from += size;
        if (from > 200000) return rows;
    }
}

export function createWeeklyGamesStore(sb) {
    if (!sb) throw new Error('supabase client missing');
    return {
        async findByEmail(email) {
            const { data, error } = await sb
                .from('weekly_games_subscriptions')
                .select('id, email, user_id, city, state, latitude, longitude, radius_miles, status, confirm_token_hash, confirm_expires_at, confirmed_at, unsubscribed_at')
                .ilike('email', exactEmailPattern(email))
                .limit(5);
            if (error) throw error;
            const needle = normalizeEmail(email);
            return (data || []).find((row) => normalizeEmail(row.email) === needle) || null;
        },
        async findById(id) {
            const { data, error } = await sb
                .from('weekly_games_subscriptions')
                .select('id, email, user_id, city, state, latitude, longitude, radius_miles, status, confirm_token_hash, confirm_expires_at, confirmed_at, unsubscribed_at')
                .eq('id', id)
                .maybeSingle();
            if (error) throw error;
            return data || null;
        },
        async upsertPending(row) {
            const now = new Date().toISOString();
            const existing = await this.findByEmail(row.email);
            if (existing) {
                const patch = {
                    user_id: row.userId || existing.user_id,
                    city: row.city,
                    state: row.state,
                    latitude: row.latitude,
                    longitude: row.longitude,
                    radius_miles: row.radiusMiles,
                    updated_at: now,
                };
                if (existing.status !== 'confirmed') {
                    patch.status = 'pending';
                    patch.confirm_token_hash = row.confirmTokenHash;
                    patch.confirm_expires_at = row.confirmExpiresAt;
                    // unsubscribed_at stays until they confirm: a request is not a yes.
                }
                const { data, error } = await sb
                    .from('weekly_games_subscriptions')
                    .update(patch)
                    .eq('id', existing.id)
                    .select('id, email, status')
                    .maybeSingle();
                if (error) throw error;
                return data;
            }
            const { data, error } = await sb
                .from('weekly_games_subscriptions')
                .insert({
                    email: row.email,
                    user_id: row.userId || null,
                    city: row.city,
                    state: row.state,
                    latitude: row.latitude,
                    longitude: row.longitude,
                    radius_miles: row.radiusMiles,
                    status: 'pending',
                    confirm_token_hash: row.confirmTokenHash,
                    confirm_expires_at: row.confirmExpiresAt,
                })
                .select('id, email, status')
                .maybeSingle();
            if (error) throw error;
            return data;
        },
        async confirmByHash(tokenHash, now = new Date()) {
            const { data, error } = await sb
                .from('weekly_games_subscriptions')
                .select('id, status, confirm_expires_at, confirm_token_hash')
                .eq('confirm_token_hash', tokenHash)
                .maybeSingle();
            if (error) throw error;
            if (!data) return { ok: false, reason: 'invalid' };
            if (data.status === 'unsubscribed') return { ok: false, reason: 'unsubscribed' };
            if (data.status === 'confirmed') return { ok: true, already: true, id: data.id };
            const expires = Date.parse(data.confirm_expires_at || 0);
            if (!Number.isFinite(expires) || expires < now.getTime()) return { ok: false, reason: 'expired' };
            const stamp = now.toISOString();
            const updated = await sb
                .from('weekly_games_subscriptions')
                .update({
                    status: 'confirmed',
                    confirmed_at: stamp,
                    unsubscribed_at: null,
                    updated_at: stamp,
                })
                .eq('id', data.id)
                .eq('status', 'pending')
                .eq('confirm_token_hash', tokenHash)
                .select('id');
            if (updated.error) throw updated.error;
            // The hash stays, so a second press says "confirmed" and not "not valid".
            if (!updated.data?.length) return { ok: false, reason: 'invalid' };
            return { ok: true, id: data.id };
        },
        async unsubscribe(id) {
            const now = new Date().toISOString();
            const { error } = await sb
                .from('weekly_games_subscriptions')
                .update({
                    status: 'unsubscribed',
                    unsubscribed_at: now,
                    confirm_token_hash: null,
                    confirm_expires_at: null,
                    updated_at: now,
                })
                .eq('id', id);
            if (error) throw error;
        },
        /** Read right before the send: still confirmed, and a linked player has not muted or limited themselves. */
        async stillWanted(id) {
            const row = await this.findById(id);
            if (row?.status !== 'confirmed') return false;
            if (!row.user_id) return true;
            const [prefs, limits] = await Promise.all([
                sb.from('notification_preferences').select('mute_all').eq('user_id', row.user_id).maybeSingle(),
                sb.from('responsible_gaming_limits').select(PLAY_LIMIT_COLUMNS).eq('user_id', row.user_id).maybeSingle(),
            ]);
            if (prefs.error) throw prefs.error;
            if (limits.error) throw limits.error;
            return prefs.data?.mute_all !== true && !hasPlayLimit(limits.data);
        },
        async listConfirmed() {
            return eachPage((from, to) => sb
                .from('weekly_games_subscriptions')
                .select('id, email, city, state, latitude, longitude, radius_miles, status')
                .eq('status', 'confirmed')
                .order('id', { ascending: true })
                .range(from, to));
        },
        async listSent(weekKey) {
            const rows = await eachPage((from, to) => sb
                .from('weekly_games_sends')
                .select('subscription_id')
                .eq('week_key', weekKey)
                .eq('status', 'sent')
                .order('id', { ascending: true })
                .range(from, to));
            return rows.map((row) => row.subscription_id).filter(Boolean);
        },
        async claimSend({ subscriptionId, weekKey }) {
            const { data, error } = await sb
                .from('weekly_games_sends')
                .insert({
                    subscription_id: subscriptionId,
                    week_key: weekKey,
                    status: 'pending',
                })
                .select('id')
                .maybeSingle();
            if (!error && data?.id) return { claimed: true, id: data.id };
            if (error && error.code !== '23505') throw error;
            const existing = await sb
                .from('weekly_games_sends')
                .select('id, status, created_at')
                .eq('subscription_id', subscriptionId)
                .eq('week_key', weekKey)
                .maybeSingle();
            if (existing.error) throw existing.error;
            const row = existing.data;
            if (!row || row.status === 'sent') return { claimed: false, reason: 'duplicate' };
            const ageMs = Date.now() - Date.parse(row.created_at || 0);
            if (row.status === 'pending' && ageMs > 15 * 60 * 1000) {
                // Two passes can both see the old row; only the one that moves its time has it.
                const taken = await sb
                    .from('weekly_games_sends')
                    .update({ created_at: new Date().toISOString() })
                    .eq('id', row.id)
                    .eq('status', 'pending')
                    .eq('created_at', row.created_at)
                    .select('id');
                if (taken.error) throw taken.error;
                if (taken.data?.length) return { claimed: true, id: row.id, reclaimed: true };
            }
            return { claimed: false, reason: 'duplicate' };
        },
        async markSent(id, resendId) {
            const { error } = await sb
                .from('weekly_games_sends')
                .update({
                    status: 'sent',
                    resend_id: resendId || null,
                    sent_at: new Date().toISOString(),
                })
                .eq('id', id);
            if (error) throw error;
        },
        async releaseClaim(id) {
            const { error } = await sb.from('weekly_games_sends').delete().eq('id', id);
            if (error) throw error;
        },
        async loadCityCandidates(city, state) {
            let venueQuery = sb
                .from('poker_venues')
                .select('id, name, slug, city, state, latitude, longitude, lat, lng, is_active, is_suppressed, canonical_venue_id, source, data_quality, venue_type')
                .ilike('city', exactEmailPattern(city))
                .eq('is_active', true)
                .limit(80);
            if (state) venueQuery = venueQuery.eq('state', state);
            const venues = await venueQuery;
            if (venues.error) throw venues.error;
            let groupQuery = sb
                .from('commander_home_groups')
                .select('id, name, city, state, latitude, longitude, is_private, is_active')
                .ilike('city', exactEmailPattern(city))
                .eq('is_active', true)
                .eq('is_private', false)
                .is('inactivity_hidden_sent_at', null)
                .limit(80);
            if (state) groupQuery = groupQuery.eq('state', state);
            const groups = await groupQuery;
            if (groups.error) throw groups.error;
            return { venues: venues.data || [], homeGroups: groups.data || [] };
        },
        async loadNearbySources({ lat, lng, radiusMiles, city, state, now = new Date() }) {
            const week = upcomingIsoDates(now, 7);
            const box = boundingBox(lat, lng, radiusMiles);
            const venues = await sb
                .from('poker_venues')
                .select('id, name, slug, city, state, latitude, longitude, lat, lng, is_active, is_suppressed, canonical_venue_id, source, data_quality, venue_type')
                .eq('is_active', true)
                .gte('latitude', box.latMin)
                .lte('latitude', box.latMax)
                .gte('longitude', box.lngMin)
                .lte('longitude', box.lngMax)
                .limit(400);
            if (venues.error) throw venues.error;
            const listed = (venues.data || []).filter((venue) => {
                const coords = venueCoords(venue);
                if (!coords) return false;
                if (coords.lng < box.lngMin || coords.lng > box.lngMax) return false;
                return isListedRoom(venue);
            });
            const venueIds = listed.map((venue) => venue.id).filter((id) => id != null);
            let tournaments = [];
            if (venueIds.length) {
                const t = await sb
                    .from('venue_daily_tournaments')
                    .select('id, venue_id, venue_name, tournament_name, buy_in, start_time, data_quality, event_date, is_active, is_suppressed, is_recurring, last_scraped, scrape_timestamp, flags')
                    .in('venue_id', venueIds.slice(0, 200))
                    .eq('is_active', true)
                    // in-list: bounded by the three public tournament quality values
                    .in('data_quality', DIGEST_QUALITIES)
                    .or('is_suppressed.is.null,is_suppressed.eq.false')
                    .gte('event_date', week[0])
                    .lte('event_date', week[6])
                    .order('event_date', { ascending: true })
                    .order('id', { ascending: true })
                    .limit(800);
                if (t.error) throw t.error;
                tournaments = t.data || [];
            }
            const groups = await sb
                .from('commander_home_groups')
                .select('id, name, city, state, latitude, longitude, is_private, is_active, default_stakes, typical_day, typical_time, frequency, club_code')
                .eq('is_active', true)
                .eq('is_private', false)
                .is('inactivity_hidden_sent_at', null)
                .gte('latitude', box.latMin)
                .lte('latitude', box.latMax)
                .gte('longitude', box.lngMin)
                .lte('longitude', box.lngMax)
                .limit(200);
            if (groups.error) throw groups.error;
            let homeGameQuery = sb
                .from('home_game_groups')
                .select('id, name, slug, city, state, default_stakes, is_private, is_active')
                .eq('is_private', false)
                .eq('is_active', true)
                .ilike('city', exactEmailPattern(city))
                .limit(40);
            if (state) homeGameQuery = homeGameQuery.eq('state', state);
            const homeGames = await homeGameQuery;
            if (homeGames.error) throw homeGames.error;
            // Bar leagues, lodges and senior tables: the closest ones with a phone.
            const { publicImports } = await import('../home-games/importServer.mjs');
            const { listings } = await publicImports(sb, { from: { lat, lng }, radius: radiusMiles, bars: true, offset: 0, limit: 20 }, now)
                // The rooms and hosted games are still worth sending without them.
                .catch(() => ({ listings: [] }));
            return {
                venues: listed,
                tournaments,
                commanderGroups: groups.data || [],
                homeGameGroups: homeGames.data || [],
                publicGames: listings.filter((row) => row.contact?.phone),
            };
        },
    };
}

async function runPool(items, concurrency, worker) {
    const results = new Array(items.length);
    let cursor = 0;
    const lanes = Math.max(1, Math.min(concurrency, items.length || 1));
    async function lane() {
        for (;;) {
            const index = cursor;
            cursor += 1;
            if (index >= items.length) return;
            results[index] = await worker(items[index]);
        }
    }
    await Promise.all(Array.from({ length: lanes }, () => lane()));
    return results;
}

export function selectDigestRecipients(rows, sentIds) {
    const sent = new Set((sentIds || []).map((id) => String(id || '').trim().toLowerCase()).filter(Boolean));
    const seen = new Set();
    const out = [];
    for (const row of rows || []) {
        const id = String(row?.id || '').trim().toLowerCase();
        const email = normalizeEmail(row?.email);
        if (!UUID_RE.test(id) || !EMAIL_RE.test(email)) continue;
        if (row.status !== 'confirmed') continue;
        if (seen.has(id) || sent.has(id)) continue;
        seen.add(id);
        out.push(row);
    }
    return out;
}

export async function runWeeklyGamesDigest({
    env = process.env,
    now = new Date(),
    store = null,
    sendEmail = null,
    dryRun = false,
    limit = DEFAULT_LIMIT,
    budgetMs = DEFAULT_BUDGET_MS,
} = {}) {
    const weekKey = weekKeyFromDate(now);
    const base = {
        ok: true,
        weekKey,
        sent: 0,
        skipped: 0,
        failed: 0,
        empty: 0,
        candidates: 0,
        has_more: false,
        inert: false,
        dry_run: false,
    };
    if (!weeklyGamesEmailOn(env)) return { ...base, inert: true, reason: 'switched_off' };
    if (!resendApiKey(env)) return { ...base, inert: true, reason: 'resend_not_configured' };
    if (!unsubscribeSecret(env)) return { ...base, inert: true, reason: 'unsubscribe_secret_missing' };
    if (!store) return { ...base, ok: false, status: 503, error: 'supabase_not_configured' };

    const [confirmed, sent] = await Promise.all([
        store.listConfirmed(),
        store.listSent(weekKey),
    ]);
    const recipients = selectDigestRecipients(confirmed, sent);
    base.candidates = recipients.length;
    if (dryRun) return { ...base, dry_run: true };
    if (typeof sendEmail !== 'function') return { ...base, ok: false, status: 500, error: 'sender_missing' };

    const capped = recipients.slice(0, limit);
    if (recipients.length > capped.length) base.has_more = true;
    const started = Date.now();

    for (let offset = 0; offset < capped.length; offset += BATCH_SIZE) {
        if (Date.now() - started > budgetMs) {
            base.has_more = true;
            break;
        }
        const slice = capped.slice(offset, offset + BATCH_SIZE);
        await runPool(slice, SEND_CONCURRENCY, async (row) => {
            if (row.status !== 'confirmed') {
                base.skipped += 1;
                return;
            }
            const link = unsubscribeUrl(row.id, env);
            if (!link) {
                base.skipped += 1;
                return;
            }
            let claim;
            try {
                claim = await store.claimSend({ subscriptionId: row.id, weekKey });
            } catch {
                base.failed += 1;
                return;
            }
            if (!claim?.claimed) {
                base.skipped += 1;
                return;
            }
            const release = async () => { try { await store.releaseClaim(claim.id); } catch { /* the next pass takes an old claim */ } };
            let digest;
            try {
                const sources = await store.loadNearbySources({
                    lat: Number(row.latitude),
                    lng: Number(row.longitude),
                    radiusMiles: Number(row.radius_miles),
                    city: row.city,
                    state: row.state,
                    now,
                });
                digest = selectNearbyDigestRows({
                    ...sources,
                    lat: Number(row.latitude),
                    lng: Number(row.longitude),
                    radiusMiles: Number(row.radius_miles),
                    now,
                });
            } catch {
                await release();
                base.failed += 1;
                return;
            }
            // An email that says "nothing this week" is not worth a person's inbox.
            if (!digest.tournaments.length && !digest.homeGames.length) {
                await release();
                base.empty += 1;
                return;
            }
            const message = buildWeeklyGamesEmail({
                city: row.city,
                radiusMiles: row.radius_miles,
                digest,
                unsubscribeHref: link,
                pageUrl: `${publicBase(env)}${NEARBY_PATH}`,
            });
            let wanted;
            try { wanted = await store.stillWanted(row.id); } catch { wanted = null; }
            if (wanted !== true) {
                await release();
                if (wanted === null) base.failed += 1; else base.skipped += 1;
                return;
            }
            let result;
            try {
                result = await sendEmail({
                    to: row.email,
                    subject: message.subject,
                    html: message.html,
                    text: message.text,
                    headers: {
                        'List-Unsubscribe': `<${link}>`,
                        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
                    },
                    idempotencyKey: `weekly-games/${weekKey}/${row.id}`,
                });
            } catch (err) {
                result = { ok: false, error: String(err?.message || err).slice(0, 200) };
            }
            if (result?.ok) {
                try {
                    await store.markSent(claim.id, result.id || null);
                    base.sent += 1;
                } catch {
                    base.failed += 1;
                }
                return;
            }
            await release();
            base.failed += 1;
        });
    }
    return base;
}

function readToken(req) {
    const queryToken = req?.query?.t;
    if (typeof queryToken === 'string' && queryToken.trim()) return queryToken.trim();
    return '';
}

/** The page a link in our email opens. `press` is the one button that does the thing. */
export function renderStatusPage({ heading, body, press = null }) {
    const key = 'display:inline-block;min-height:48px;background:#087cfa;color:#f2f7ff;border:0;text-decoration:none;font:700 16px Inter,Segoe UI,Arial,sans-serif;padding:14px 22px;border-radius:10px;cursor:pointer;box-sizing:border-box;';
    const action = press
        ? `<form method="post" action="${escapeHtml(press.action)}" style="margin:0;"><button type="submit" style="${key}">${escapeHtml(press.label)}</button></form>`
        : `<a href="${publicBase()}${PAGE_PATH}" style="${key}">Weekly Games</a>`;
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<meta name="referrer" content="no-referrer">
<title>${escapeHtml(heading)}</title>
</head>
<body style="margin:0;padding:24px 16px;background:#07111f;color:#f2f7ff;font-family:Inter,Segoe UI,Arial,sans-serif;">
<main style="box-sizing:border-box;max-width:560px;margin:24px auto;padding:24px;background:#0c1830;border:1px solid #8ea4bc;border-radius:16px;">
<p style="margin:0;color:#bdd0e2;font-size:13px;">Smarter.Poker</p>
<h1 style="margin:12px 0;font-size:26px;line-height:1.25;color:#f2f7ff;">${escapeHtml(heading)}</h1>
<p style="margin:0 0 24px 0;font-size:16px;line-height:1.5;color:#d5e2ef;">${escapeHtml(body)}</p>
${action}
</main>
</body>
</html>`;
}

function sendPage(res, status, page) {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.status(status).send(renderStatusPage(page));
}

const TRY_LATER = { heading: 'That Did Not Go Through', body: 'Nothing Was Changed. Please Open The Link In Your Email And Try Again In A Few Minutes.' };

export async function handleWeeklyGamesUnsubscribe(req, res, deps = {}) {
    const method = req?.method || 'GET';
    if (method !== 'GET' && method !== 'POST') {
        res.setHeader('Allow', 'GET, POST');
        return res.status(405).json({ ok: false, error: 'method_not_allowed' });
    }
    const token = readToken(req);
    const subscriptionId = verifyWeeklyGamesUnsubscribeToken(token, deps.env || process.env);
    res.setHeader('Cache-Control', 'no-store');
    if (!subscriptionId) {
        return sendPage(res, 400, {
            heading: 'This Unsubscribe Link Is Not Valid',
            body: 'Open The Unsubscribe Link From The Latest Weekly Games Email And Try Again.',
        });
    }
    if (method === 'GET') {
        return sendPage(res, 200, {
            heading: 'Stop The Weekly Games Email?',
            body: 'Press Unsubscribe And We Will Not Send It Again.',
            press: { label: 'Unsubscribe', action: `/api/retention/weekly-games-unsubscribe?t=${encodeURIComponent(token)}` },
        });
    }
    // A mailbox's own Unsubscribe button posts here (RFC 8058) and reads only the status.
    if (!deps.store) return sendPage(res, 503, TRY_LATER);
    try {
        await deps.store.unsubscribe(subscriptionId);
    } catch {
        return sendPage(res, 500, TRY_LATER);
    }
    return sendPage(res, 200, {
        heading: 'You Are Unsubscribed',
        body: 'The Weekly Games Email Has Stopped. Nearby Listings Stay Available On Smarter.Poker.',
    });
}

export async function handleWeeklyGamesConfirm(req, res, deps = {}) {
    const method = req?.method || 'GET';
    if (method !== 'GET' && method !== 'POST') {
        res.setHeader('Allow', 'GET, POST');
        return res.status(405).json({ ok: false, error: 'method_not_allowed' });
    }
    res.setHeader('Cache-Control', 'no-store');
    const token = readToken(req);
    const invalid = { heading: 'This Confirm Link Is Not Valid', body: 'Links Work For 48 Hours. Ask For A New One On The Weekly Games Page.' };
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return sendPage(res, 400, invalid);
    if (method === 'GET') {
        return sendPage(res, 200, {
            heading: 'Start The Weekly Games Email?',
            body: 'Press Confirm To Get Nearby Tournaments And Public Home Games Once A Week. You Can Stop It Any Time.',
            press: { label: 'Confirm', action: `/api/retention/weekly-games-confirm?t=${encodeURIComponent(token)}` },
        });
    }
    if (!deps.store) return sendPage(res, 503, TRY_LATER);
    let result;
    try {
        result = await deps.store.confirmByHash(hashConfirmToken(token), deps.now || new Date());
    } catch {
        return sendPage(res, 500, TRY_LATER);
    }
    if (!result?.ok) return sendPage(res, 400, invalid);
    return sendPage(res, 200, {
        heading: 'Weekly Games Is Confirmed',
        body: 'You Will Get Nearby Tournaments And Public Home Games Once A Week.',
    });
}

export function cronAuthorized(req, env = process.env) {
    const secret = typeof env.CRON_SECRET === 'string' ? env.CRON_SECRET.trim() : '';
    if (!secret) return false;
    const header = req?.headers?.authorization || req?.headers?.Authorization || '';
    const bearer = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    return safeEqual(bearer, secret);
}

export async function handleWeeklyGamesCron(req, res, deps = {}) {
    const method = req?.method || 'GET';
    if (method !== 'GET' && method !== 'POST') {
        res.setHeader('Allow', 'GET, POST');
        return res.status(405).json({ ok: false, error: 'method_not_allowed' });
    }
    const env = deps.env || process.env;
    if (!cronAuthorized(req, env)) return res.status(401).json({ ok: false, error: 'unauthorized' });
    res.setHeader('Cache-Control', 'no-store');
    try {
        const query = req.query || {};
        const dryRun = query.dryRun === '1' || query.dryRun === 'true';
        const result = await runWeeklyGamesDigest({
            env,
            now: deps.now,
            store: deps.store || null,
            sendEmail: deps.sendEmail,
            dryRun,
            limit: deps.limit,
            budgetMs: deps.budgetMs,
        });
        const status = result.ok === false ? (result.status || 500) : 200;
        return res.status(status).json(result);
    } catch {
        return res.status(500).json({ ok: false, error: 'weekly_games_failed' });
    }
}

/** A room in that city, the built-in list, then a lookup by name: most towns have no room of their own. */
async function placeCity(store, city, state, geocode) {
    const { venues, homeGroups } = await store.loadCityCandidates(city, state);
    const known = pickCityCenter(venues, homeGroups, city, state) || BUILTIN_CITY_COORDS[`${city}, ${state}`.toLowerCase()];
    const found = known || (typeof geocode === 'function' ? await geocode(city, state) : null);
    const lat = Number(found?.lat);
    const lng = Number(found?.lng);
    return found && Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
}

export async function handleWeeklyGamesSubscribe(req, res, deps = {}) {
    if (req?.method !== 'POST') {
        res.setHeader('Allow', 'POST');
        return res.status(405).json({ ok: false, error: 'method_not_allowed' });
    }
    res.setHeader('Cache-Control', 'no-store');
    const env = deps.env || process.env;
    const { store, user } = deps;
    if (!weeklyGamesEmailOn(env)) return res.status(503).json({ ok: false, error: 'not_open' });
    if (!store || !unsubscribeSecret(env)) return res.status(503).json({ ok: false, error: 'not_configured' });
    const parsed = parseSubscribeInput(req.body || {});
    if (!parsed.ok) return res.status(400).json({ ok: false, error: parsed.error });

    // The session speaks for an address only once Auth has seen it confirmed.
    const owned = user?.id && user.email && user.email_confirmed_at ? normalizeEmail(user.email) : null;
    const email = owned || normalizeEmail(user?.email) || parsed.email;
    if (!EMAIL_RE.test(email) || isBlockedCaptureEmail(email)) return res.status(400).json({ ok: false, error: 'email_invalid' });

    let center;
    let existing;
    try {
        [center, existing] = await Promise.all([placeCity(store, parsed.city, parsed.state, deps.geocode), store.findByEmail(email)]);
    } catch {
        return res.status(500).json({ ok: false, error: 'subscribe_failed' });
    }
    if (!center) return res.status(400).json({ ok: false, error: 'city_not_found' });

    const area = {
        email, userId: owned ? user.id : null, city: parsed.city, state: parsed.state,
        latitude: center.lat, longitude: center.lng, radiusMiles: parsed.radiusMiles,
    };
    const alreadyOn = existing?.status === 'confirmed';
    if (alreadyOn && owned) {
        try { await store.upsertPending(area); } catch { return res.status(500).json({ ok: false, error: 'subscribe_failed' }); }
        return res.status(200).json({ ok: true, status: 'confirmed', message: 'Your Weekly Games Area Was Updated.' });
    }

    // From here an email goes to an address nobody has proved is theirs.
    if (deps.limitAddress && !await deps.limitAddress(email)) return undefined;
    let mail;
    let key;
    if (alreadyOn) {
        mail = buildAlreadyOnEmail({ unsubscribeHref: unsubscribeUrl(existing.id, env), pageUrl: `${publicBase(env)}${PAGE_PATH}` });
        key = `weekly-games-already/${existing.id}/${new Date().toISOString().slice(0, 10)}`;
    } else {
        const rawToken = makeConfirmToken();
        const hash = hashConfirmToken(rawToken);
        let saved;
        try {
            saved = await store.upsertPending({ ...area, confirmTokenHash: hash, confirmExpiresAt: new Date(Date.now() + CONFIRM_TTL_MS).toISOString() });
        } catch {
            saved = null;
        }
        if (!saved?.id) return res.status(500).json({ ok: false, error: 'subscribe_failed' });
        mail = buildConfirmEmail({
            city: parsed.city, radiusMiles: parsed.radiusMiles, confirmHref: confirmUrl(rawToken, env), unsubscribeHref: unsubscribeUrl(saved.id, env),
        });
        key = `weekly-games-confirm/${saved.id}/${hash.slice(0, 16)}`;
    }
    const sent = await deps.sendConfirmEmail({ to: email, subject: mail.subject, html: mail.html, text: mail.text, idempotencyKey: key });
    if (!sent?.ok) return res.status(502).json({ ok: false, error: 'confirm_email_failed' });
    return res.status(200).json({ ok: true, status: 'pending', message: 'Check Your Email To Confirm Weekly Games.' });
}

/**
 * Closing an account only soft-deletes the Auth user, so nothing cascades. The
 * address leaves the list and the row; the row stays so its unsubscribe link works.
 */
export async function forgetWeeklyGamesSubscriber(sb, userId) {
    const { error } = await sb
        .from('weekly_games_subscriptions')
        .update({
            email: `closed-${userId}@account.invalid`, city: 'Closed', state: null, latitude: 0, longitude: 0,
            status: 'unsubscribed', confirm_token_hash: null, confirm_expires_at: null, updated_at: new Date().toISOString(),
        })
        .eq('user_id', userId);
    if (error) throw error;
}
