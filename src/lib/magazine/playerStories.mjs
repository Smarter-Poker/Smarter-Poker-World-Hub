/**
 * Player stories that print only with the player's permission (Dan, 2026-12-22).
 *
 * Two monthly stories name one real Club Arena player:
 *
 *   club_champion  The Club Champion. Rule: across every Club Arena multi table
 *                  tournament (tournament_type MTT, status COMPLETED) that ended
 *                  inside the issue month (UTC, the same window the vault
 *                  harvests), the player with the most cashes (prize > 0) wins.
 *                  Ties go to the most prize chips won, then the best finish,
 *                  then the most wins, then the earliest cash, then the account
 *                  id, so the pick is the same every time it runs. An optional
 *                  club filter (tournament_players.club_id) narrows it to one
 *                  club, for example Kings Club.
 *   hand_of_month  The player behind the Hand Of The Month: the sender of the
 *                  same shared hand the issue already prints (pickHandOfTheMonth).
 *                  The story is about the player; the existing hand box is
 *                  unchanged and keeps its own rules.
 *
 * Only human players are asked. A simulated player cannot give permission, so
 * the pickers drop those accounts before ranking, quietly: nothing returned by
 * this module says that an account was dropped, why, or how many were. Platform
 * admin accounts and synthetic test accounts are dropped the same way.
 *
 * A story prints only from a consent row whose status is `granted`, for the
 * same issue period, built from the facts the player saw when they said yes
 * (`selectPrintablePlayerStories`). Any other status prints nothing and names
 * nobody. A player answers only their own row (`decidePlayerAnswer`, and RLS
 * on public.magazine_story_consents).
 *
 * Pure module: no database, no network.
 */
import { pickHandOfTheMonth } from './handOfTheMonth.mjs';
import {
    MAGAZINE_PLAYER_STORY_KINDS,
    formatPeriodLabel,
    isValidIssuePeriod,
    normalizeManifestPlayerStories,
} from './magazineSchema.mjs';

/** One list of kinds, shared with the manifest normalizer in magazineSchema.mjs. */
export const PLAYER_STORY_KINDS = MAGAZINE_PLAYER_STORY_KINDS;
export const PLAYER_STORY_LABELS = Object.freeze({
    club_champion: 'Club Champion',
    hand_of_month: 'Hand Of The Month Player',
});
export const PLAYER_STORY_STATUSES = Object.freeze(['requested', 'granted', 'declined', 'withdrawn']);
export const PLAYER_STORY_PERMISSION_PATH = '/hub/magazine/permission';
export const PLAYER_STORY_NOTIFICATION_TYPE = 'magazine_story_permission';

const ADMIN_ROLES = new Set(['admin', 'superadmin', 'god']);
const SYNTHETIC_NAME_RE = /^(?:deleted-|crest_cert_|postdeploy|reels_qa|trivia_canary|codex-|test[_-]|qa[_-])/i;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DASH_RE = /[\u2012\u2013\u2014\u2015\u2212]|\s-\s|--/;

function cleanName(value) {
    return String(value ?? '')
        .replace(/[\u2012\u2013\u2014\u2015\u2212]/g, ' ')
        .replace(/[<>]/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 40);
}

function profileFrom(profiles, id) {
    if (!id) return null;
    const key = String(id);
    return profiles instanceof Map ? profiles.get(key) || null : profiles?.[key] || null;
}

/**
 * True for an account that may be asked: a real, human, non-staff player with
 * a readable screen name. `simulatedIds` is the set of accounts that cannot
 * give permission; it is never echoed back.
 */
export function isAskablePlayer(userId, { profiles = new Map(), simulatedIds = new Set() } = {}) {
    if (!userId || !UUID_RE.test(String(userId))) return false;
    if (simulatedIds.has(String(userId))) return false;
    const p = profileFrom(profiles, userId);
    if (!p) return false;
    if (p.is_horse === true) return false;
    if (p.is_admin === true || ADMIN_ROLES.has(String(p.role || '').toLowerCase())) return false;
    const name = screenNameOf(p);
    return Boolean(name) && !SYNTHETIC_NAME_RE.test(name);
}

export function screenNameOf(profile, fallback = '') {
    return cleanName(profile?.username || profile?.display_name || fallback);
}

function ordinal(n) {
    const v = Math.round(Number(n) || 0);
    const s = ['th', 'st', 'nd', 'rd'];
    const m = v % 100;
    return `${v}${s[(m - 20) % 10] || s[m] || s[0]}`;
}

function chips(n) {
    return Math.round(Number(n) || 0).toLocaleString('en-US');
}

/**
 * The Club Champion for the month, or null.
 *
 * @param {Array} results rows of { user_id, tournament_id, position, prize, club_id, ended_at, username }
 *                        for completed MTTs that ended in the month (the caller reads them).
 */
export function pickClubChampion(results = [], { profiles = new Map(), simulatedIds = new Set(), clubId = null } = {}) {
    const byUser = new Map();
    for (const r of Array.isArray(results) ? results : []) {
        const prize = Number(r?.prize);
        if (!(prize > 0)) continue;
        if (clubId && String(r?.club_id || '') !== String(clubId)) continue;
        const uid = String(r?.user_id || '');
        if (!isAskablePlayer(uid, { profiles, simulatedIds })) continue;
        let agg = byUser.get(uid);
        if (!agg) {
            agg = { userId: uid, cashes: 0, prizeChips: 0, bestFinish: Infinity, wins: 0, firstCashAt: '', events: new Set(), fallbackName: '' };
            byUser.set(uid, agg);
        }
        const tid = String(r?.tournament_id || '');
        if (tid && agg.events.has(tid)) continue; // one cash per tournament
        if (tid) agg.events.add(tid);
        agg.cashes += 1;
        agg.prizeChips += prize;
        const pos = Number(r?.position);
        if (Number.isFinite(pos) && pos > 0) {
            agg.bestFinish = Math.min(agg.bestFinish, pos);
            if (pos === 1) agg.wins += 1;
        }
        const at = String(r?.ended_at || '');
        if (at && (!agg.firstCashAt || at < agg.firstCashAt)) agg.firstCashAt = at;
        if (!agg.fallbackName && r?.username) agg.fallbackName = String(r.username);
    }
    const ranked = [...byUser.values()].sort(
        (a, b) =>
            b.cashes - a.cashes ||
            b.prizeChips - a.prizeChips ||
            a.bestFinish - b.bestFinish ||
            b.wins - a.wins ||
            String(a.firstCashAt || '9').localeCompare(String(b.firstCashAt || '9')) ||
            a.userId.localeCompare(b.userId)
    );
    const top = ranked[0];
    if (!top) return null;
    // A tie on cashes is broken by prize chips (then finish, wins, time, id) so
    // the pick is stable, but the printed words must not claim "more than any
    // other player" when others cashed just as often. These two facts let the
    // story say exactly what is true.
    const level = ranked.filter((r) => r !== top && r.cashes === top.cashes);
    const tiedOnCashes = level.length;
    const aheadOnPrize = level.every((r) => Math.round(r.prizeChips) < Math.round(top.prizeChips));
    const screenName = screenNameOf(profileFrom(profiles, top.userId), top.fallbackName);
    if (!screenName) return null;
    return {
        kind: 'club_champion',
        userId: top.userId,
        screenName,
        tournamentId: null,
        handToken: null,
        facts: {
            screenName,
            cashes: top.cashes,
            wins: top.wins,
            bestFinish: Number.isFinite(top.bestFinish) ? top.bestFinish : null,
            prizeChips: Math.round(top.prizeChips),
            tiedOnCashes,
            aheadOnPrize,
            clubScoped: Boolean(clubId),
        },
    };
}

/**
 * The player behind the Hand Of The Month, or null. Uses the same pick the
 * issue prints, so the story is always about the printed hand. When that hand's
 * sender cannot be asked there is simply no story this month.
 */
export function pickHandOfMonthPlayer(sharedRows = [], { profiles = new Map(), simulatedIds = new Set(), excludedSenderIds } = {}) {
    const hand = pickHandOfTheMonth(sharedRows, excludedSenderIds ? { excludedSenderIds } : {});
    if (!hand || !hand.senderId) return null;
    if (!isAskablePlayer(hand.senderId, { profiles, simulatedIds })) return null;
    const screenName = cleanName(hand.senderName) || screenNameOf(profileFrom(profiles, hand.senderId));
    if (!screenName) return null;
    return {
        kind: 'hand_of_month',
        userId: String(hand.senderId),
        screenName,
        tournamentId: null,
        handToken: hand.token,
        facts: {
            screenName,
            token: hand.token,
            variant: hand.variant,
            stakes: hand.stakes,
            tableName: hand.tableName,
            handNumber: hand.handNumber,
            potLabel: hand.potLabel,
            potChips: Math.round(hand.potChips),
            potBigBlinds: hand.potBigBlinds,
            board: hand.board,
        },
    };
}

/** The printed story for one kind, built only from the facts the player saw. */
export function buildPlayerStory(kind, facts = {}, period = '') {
    const month = formatPeriodLabel(period);
    const name = cleanName(facts?.screenName);
    if (!name) return null;
    if (kind === 'club_champion') {
        const cashes = Math.max(0, Math.round(Number(facts.cashes) || 0));
        if (!cashes) return null;
        const wins = Math.max(0, Math.round(Number(facts.wins) || 0));
        const best = Number(facts.bestFinish) || 0;
        const record = wins > 0
            ? `${wins} ${wins === 1 ? 'win' : 'wins'}`
            : best > 0 ? `a best finish of ${ordinal(best)}` : '';
        const tied = Math.round(Number(facts.tiedOnCashes) || 0) > 0;
        const body = tied
            ? [
                `${name} tied for the most Club Arena tournament cashes in ${month}, with ${cashes}${record ? `, and had ${record}` : ''}.`,
                facts.aheadOnPrize === true
                    ? `That run was worth ${chips(facts.prizeChips)} chips in prizes, more than any other player who cashed ${cashes === 1 ? 'once' : `${cashes} times`}.`
                    : `That run was worth ${chips(facts.prizeChips)} chips in prizes.`,
            ]
            : [
                `${name} cashed in ${cashes} Club Arena ${cashes === 1 ? 'tournament' : 'tournaments'} in ${month}, more than any other player${record ? `, with ${record}` : ''}.`,
                `That run was worth ${chips(facts.prizeChips)} chips in prizes.`,
            ];
        return {
            kind,
            label: PLAYER_STORY_LABELS[kind],
            headline: `Club Champion: ${name}`,
            body,
            screenName: name,
        };
    }
    if (kind === 'hand_of_month') {
        const token = String(facts?.token || '');
        if (!/^[A-Za-z0-9]{6,16}$/.test(token)) return null;
        const game = [facts.variant, facts.stakes].filter(Boolean).join(' ');
        const bbs = Number(facts.potBigBlinds) || 0;
        const pot = String(facts.potLabel || chips(facts.potChips));
        const body = [
            `${name} shared the biggest pot of ${month}: ${pot} chips${bbs > 0 ? `, ${bbs.toLocaleString('en-US', { maximumFractionDigits: 1 })} big blinds` : ''}${game ? `, at ${game}` : ''}.`,
            `Watch the whole hand at smarter.poker/h/${token}.`,
        ];
        return {
            kind,
            label: PLAYER_STORY_LABELS[kind],
            headline: `The Player Behind The Hand Of The Month: ${name}`,
            body,
            screenName: name,
            replayPath: `/h/${token}`,
        };
    }
    return null;
}

/**
 * The drafted request for one candidate: the notification words (Dan's voice,
 * first person, no dashes) and the exact story the player is asked about.
 * Drafting sends nothing.
 */
export function buildPlayerStoryRequestDraft(candidate, period) {
    if (!candidate || !PLAYER_STORY_KINDS.includes(candidate.kind) || !isValidIssuePeriod(period)) return null;
    const story = buildPlayerStory(candidate.kind, candidate.facts, period);
    if (!story) return null;
    const month = formatPeriodLabel(period);
    const tied = Math.round(Number(candidate.facts?.tiedOnCashes) || 0) > 0;
    const why = candidate.kind !== 'club_champion'
        ? `you shared the biggest pot of ${month}`
        : !tied
          ? `you cashed in more Club Arena tournaments than anyone in ${month}`
          : candidate.facts?.aheadOnPrize === true
            ? `you tied for the most Club Arena tournament cashes in ${month} and won the most prize chips of the players level with you`
            : `you tied for the most Club Arena tournament cashes in ${month}`;
    const title = 'Can I Feature You In The Magazine?';
    const message = `I'd like to put you in the ${month} issue of Smarter.Poker Magazine, because ${why}. It prints under your screen name only if you say yes, and you can change your mind before the issue goes out.`;
    return {
        kind: candidate.kind,
        label: PLAYER_STORY_LABELS[candidate.kind],
        userId: candidate.userId,
        screenName: candidate.screenName,
        period,
        facts: candidate.facts,
        story,
        notification: {
            type: PLAYER_STORY_NOTIFICATION_TYPE,
            title,
            message,
            pushUrl: PLAYER_STORY_PERMISSION_PATH,
        },
        confirmToken: playerStoryConfirmToken(candidate, period),
    };
}

/** True when drafted words break Dan's copy rules. */
export function playerStoryCopyProblems(draft) {
    const problems = [];
    const words = [draft?.notification?.title, draft?.notification?.message, draft?.story?.headline, ...(draft?.story?.body || [])]
        .map((s) => String(s || ''))
        .join('\n');
    if (DASH_RE.test(words)) problems.push('has_dash');
    // The player's own screen name is theirs; the words around it never say
    // anything about simulated players.
    const name = String(draft?.screenName || '');
    const around = name ? words.split(name).join(' ') : words;
    if (/horse|simulated|\bbots?\b/i.test(around)) problems.push('names_simulation');
    return problems;
}

/** FNV-1a fingerprint of the exact request an admin confirms. */
export function playerStoryConfirmToken(candidate, period) {
    const text = JSON.stringify([period, candidate?.kind, candidate?.userId, candidate?.facts || {}]);
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i += 1) {
        h ^= text.charCodeAt(i);
        h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h.toString(16).padStart(8, '0');
}

/**
 * The one gate in front of creating a request row and notifying the player:
 * a signed-in admin confirmed this period, kind, player and exact facts.
 */
export function verifyPlayerStoryRequestConfirmation({ auth, draft, confirmation } = {}) {
    if (!auth || auth.kind !== 'admin' || !auth.userId) return { ok: false, reason: 'admin_session_required' };
    if (!draft) return { ok: false, reason: 'not_a_candidate' };
    const c = confirmation && typeof confirmation === 'object' ? confirmation : null;
    if (!c || c.confirmedByAdmin !== true) return { ok: false, reason: 'confirmation_required' };
    if (String(c.userId || '') !== String(draft.userId) || String(c.kind || '') !== draft.kind) {
        return { ok: false, reason: 'confirmation_mismatch' };
    }
    if (String(c.token || '') !== draft.confirmToken) return { ok: false, reason: 'draft_changed' };
    if (playerStoryCopyProblems(draft).length) return { ok: false, reason: 'draft_breaks_copy_rules' };
    return { ok: true };
}

const TRANSITIONS = {
    grant: { requested: 'granted', declined: 'granted', withdrawn: 'granted', granted: 'granted' },
    decline: { requested: 'declined', declined: 'declined', granted: 'withdrawn', withdrawn: 'withdrawn' },
    withdraw: { granted: 'withdrawn', withdrawn: 'withdrawn', requested: 'declined', declined: 'declined' },
};

/**
 * A player's answer. Only the row's own player may answer, and only with
 * grant, decline or withdraw. Returns the status to write.
 */
export function decidePlayerAnswer({ row, userId, decision } = {}) {
    if (!row) return { ok: false, reason: 'not_found' };
    if (!userId || String(row.user_id || '') !== String(userId)) return { ok: false, reason: 'not_yours' };
    const table = TRANSITIONS[String(decision || '')];
    if (!table) return { ok: false, reason: 'bad_decision' };
    const next = table[String(row.status || '')];
    if (!next) return { ok: false, reason: 'bad_state' };
    return { ok: true, status: next, changed: next !== row.status };
}

/** What the player sees on the permission page for one of their rows. */
export function playerFacingRequest(row) {
    if (!row || !PLAYER_STORY_KINDS.includes(row.story_kind)) return null;
    const story = buildPlayerStory(row.story_kind, row.story_facts || {}, row.issue_period);
    if (!story) return null;
    return {
        id: row.id,
        period: row.issue_period,
        periodLabel: formatPeriodLabel(row.issue_period),
        kind: row.story_kind,
        label: PLAYER_STORY_LABELS[row.story_kind],
        status: PLAYER_STORY_STATUSES.includes(row.status) ? row.status : 'requested',
        story,
        answeredAt: row.answered_at || null,
    };
}

/**
 * The stories the issue may print: granted rows for this period only, one per
 * kind. Anything not granted yields nothing at all, so the player is not named.
 */
export function selectPrintablePlayerStories(rows = [], period = '') {
    if (!isValidIssuePeriod(period)) return [];
    const out = [];
    const kinds = new Set();
    const sorted = (Array.isArray(rows) ? rows : [])
        .filter((r) => r && r.status === 'granted' && r.issue_period === period && PLAYER_STORY_KINDS.includes(r.story_kind))
        .sort((a, b) => String(b.answered_at || '').localeCompare(String(a.answered_at || '')));
    for (const r of sorted) {
        if (kinds.has(r.story_kind)) continue;
        const story = buildPlayerStory(r.story_kind, r.story_facts || {}, period);
        if (!story) continue;
        kinds.add(r.story_kind);
        out.push({ ...story, consentId: r.id, consentStatus: 'granted' });
    }
    return out.sort((a, b) => PLAYER_STORY_KINDS.indexOf(a.kind) - PLAYER_STORY_KINDS.indexOf(b.kind));
}

/**
 * The compiler hook: returns the manifest with `playerStories` set to the
 * printable stories (possibly none). It never adds a name that is not in a
 * granted story: a story without consentStatus 'granted' and a consentId is
 * dropped, whatever else it carries.
 */
export function attachPlayerStoriesToManifest(manifest, printableStories = []) {
    if (!manifest || typeof manifest !== 'object') return manifest;
    // Only a story that came from a granted consent row passes; the schema's
    // normalizer (the same one every reader, print proof and PDF runs) drops
    // anything else, so attach and render agree on what may print.
    const stories = normalizeManifestPlayerStories(
        (Array.isArray(printableStories) ? printableStories : []).filter(
            (s) => s && PLAYER_STORY_KINDS.includes(s.kind) && s.consentId && s.consentStatus === 'granted'
        )
    );
    return {
        ...manifest,
        playerStories: stories,
        meta: { ...(manifest.meta || {}), playerStoryCount: stories.length },
    };
}
