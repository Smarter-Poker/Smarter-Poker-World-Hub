/**
 * Reader hands for the magazine (Dan, 2026-12-23).
 *
 * A signed-in player sends in a hand: the game, the stakes, and the hand in
 * their own words or a replay link they shared from Club Arena
 * (smarter.poker/h/<token>). A submission is stored only with the player's
 * permission to print it (the box is required). Admins review submissions in
 * Magazine Studio; one APPROVED hand a month can be PICKED into that month's
 * issue, where it prints on p. 33 under the player's screen name. Nothing is
 * printed or sent to anyone without an admin approving and picking it.
 *
 * Pure helpers shared by /api/news/magazine-hands, the reader form, the admin
 * panel and the compiler. Pinned by __tests__/magazine-quiz-hands.law.test.mjs.
 */
import { formatPeriodLabel, isValidIssuePeriod, normalizeManifestReaderHand, stripMagazineDashes } from './magazineSchema.mjs';

/** Submissions per player per calendar month (America/Chicago). The database trigger holds the same number. */
export const READER_HAND_MONTHLY_LIMIT = 3;
export const READER_HAND_TEXT_MIN = 20;
export const READER_HAND_TEXT_MAX = 600;
export const READER_HAND_STAKES_MAX = 40;
export const READER_HAND_STATUSES = Object.freeze(['submitted', 'approved', 'declined', 'picked']);

export const READER_HAND_GAMES = Object.freeze([
    { key: 'nlh', label: "No Limit Hold'em" },
    { key: 'plo4', label: 'Pot Limit Omaha' },
    { key: 'plo5', label: '5 Card Omaha' },
    { key: 'plo6', label: '6 Card Omaha' },
    { key: 'mixed', label: 'Mixed Games' },
    { key: 'other', label: 'Other' },
]);
const GAME_KEYS = READER_HAND_GAMES.map((g) => g.key);

/** The exact words the player agrees to; stored with the row. */
export const READER_HAND_PERMISSION_TEXT =
    'I give Smarter.Poker permission to print this hand, under my screen name, in Smarter.Poker Magazine.';

export const READER_HAND_LABEL = 'Reader Hand Of The Month';

const REPLAY_TOKEN_RE = /^[A-Za-z0-9]{6,16}$/;
const URL_IN_TEXT_RE = /(https?:\/\/|www\.)/i;

function cleanText(value) {
    return String(value ?? '')
        .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
        .replace(/[<>]/g, '')
        .replace(/[ \t]+/g, ' ')
        .replace(/\s*\n\s*/g, '\n')
        .trim();
}

/**
 * A replay token from what the player pasted: the bare token
 * ("TSbeXaMy") or a share link ("smarter.poker/h/TSbeXaMy", with or without
 * https and a query). Returns the token or null.
 */
export function parseReplayToken(input) {
    const raw = String(input ?? '').trim();
    if (!raw) return null;
    if (REPLAY_TOKEN_RE.test(raw)) return raw;
    const m = /^(?:https?:\/\/)?(?:www\.)?smarter\.poker\/h\/([A-Za-z0-9]{6,16})(?:[/?#].*)?$/i.exec(raw);
    return m ? m[1] : null;
}

/**
 * Server-side check of one submission. Returns { ok, value } or
 * { ok: false, reason, error } with a Title Case error for the form.
 */
export function validateReaderHandSubmission(body = {}) {
    const b = body && typeof body === 'object' ? body : {};
    if (b.permissionToPrint !== true) {
        return { ok: false, reason: 'permission_required', error: 'Tick The Box To Give Permission To Print Your Hand.' };
    }
    const game = String(b.game || '');
    if (!GAME_KEYS.includes(game)) return { ok: false, reason: 'bad_game', error: 'Choose The Game.' };
    const stakes = cleanText(b.stakes).replace(/\n/g, ' ');
    if (!stakes || stakes.length > READER_HAND_STAKES_MAX || URL_IN_TEXT_RE.test(stakes)) {
        return { ok: false, reason: 'bad_stakes', error: 'Enter The Stakes, Up To 40 Characters.' };
    }
    const rawToken = String(b.replay ?? b.replayToken ?? '').trim();
    const replayToken = rawToken ? parseReplayToken(rawToken) : null;
    if (rawToken && !replayToken) {
        return { ok: false, reason: 'bad_replay', error: 'Paste A Replay Link From Smarter.Poker, Like smarter.poker/h/TSbeXaMy.' };
    }
    const handText = cleanText(b.handText);
    if (handText) {
        if (handText.length < READER_HAND_TEXT_MIN || handText.length > READER_HAND_TEXT_MAX) {
            return { ok: false, reason: 'bad_text', error: 'Tell The Hand In 20 To 600 Characters.' };
        }
        if (URL_IN_TEXT_RE.test(handText)) {
            return { ok: false, reason: 'link_in_text', error: 'Put The Replay Link In Its Own Box, Not In The Hand.' };
        }
    }
    if (!handText && !replayToken) {
        return { ok: false, reason: 'empty', error: 'Tell The Hand In Your Words Or Paste A Replay Link.' };
    }
    return { ok: true, value: { game, stakes, handText: handText || null, replayToken, permissionToPrint: true } };
}

/** The calendar month a submission counts toward, in Dan's time zone (America/Chicago). */
export function readerHandMonth(now = new Date()) {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit' }).formatToParts(now);
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    return `${y}-${m}`;
}

/** True while a player may still send a hand this month. */
export function readerHandWithinLimit(countThisMonth) {
    return Math.max(0, Math.trunc(Number(countThisMonth) || 0)) < READER_HAND_MONTHLY_LIMIT;
}

/** The row the route inserts. Status is always 'submitted'; nothing is reviewed yet. */
export function buildReaderHandRow({ value, userId, screenName, month }) {
    return {
        user_id: String(userId),
        submitted_month: month,
        screen_name: String(screenName || '').slice(0, 60),
        game: value.game,
        stakes: value.stakes,
        hand_text: value.handText,
        replay_token: value.replayToken,
        permission_to_print: true,
        permission_text: READER_HAND_PERMISSION_TEXT,
        status: 'submitted',
    };
}

const REVIEW_TRANSITIONS = Object.freeze({
    approve: { submitted: 'approved', declined: 'approved', approved: 'approved' },
    decline: { submitted: 'declined', approved: 'declined', picked: 'declined', declined: 'declined' },
    pick: { approved: 'picked', picked: 'picked' },
    unpick: { picked: 'approved', approved: 'approved' },
});

/**
 * An admin's review of one submission. Only a signed-in platform admin may
 * review (not the cron secret, not the operator key). A hand is picked only
 * after it was approved, only for a valid issue month, and only when it still
 * carries the player's permission.
 */
export function decideReaderHandReview({ auth, row, decision, period } = {}) {
    if (!auth || auth.kind !== 'admin' || !auth.userId) return { ok: false, reason: 'admin_session_required' };
    if (!row) return { ok: false, reason: 'not_found' };
    if (row.permission_to_print !== true) return { ok: false, reason: 'no_permission' };
    const table = REVIEW_TRANSITIONS[String(decision || '')];
    if (!table) return { ok: false, reason: 'bad_decision' };
    const next = table[String(row.status || '')];
    if (!next) return { ok: false, reason: 'bad_state' };
    if (next === 'picked' && !isValidIssuePeriod(period)) return { ok: false, reason: 'bad_period' };
    const pickedFor = next === 'picked' ? (row.status === 'picked' ? row.picked_for_period : period) : null;
    return {
        ok: true,
        status: next,
        pickedForPeriod: pickedFor,
        changed: next !== row.status || pickedFor !== (row.picked_for_period || null),
    };
}

export function readerHandGameLabel(key) {
    return READER_HAND_GAMES.find((g) => g.key === key)?.label || 'Poker';
}

/**
 * What prints for a picked hand: the player's own words as they sent them
 * (long dashes set in the house style), the game and stakes, and the
 * replay link when they gave one. Returns null for any row that is not picked
 * with permission.
 */
export function buildReaderHandStory(row) {
    if (!row || row.status !== 'picked' || row.permission_to_print !== true || !isValidIssuePeriod(row.picked_for_period)) return null;
    const name = cleanText(row.screen_name).replace(/\n/g, ' ').slice(0, 40);
    if (!name) return null;
    const game = readerHandGameLabel(row.game);
    const stakes = cleanText(row.stakes).replace(/\n/g, ' ');
    const words = stripMagazineDashes(cleanText(row.hand_text).replace(/\n+/g, ' '));
    const token = REPLAY_TOKEN_RE.test(String(row.replay_token || '')) ? String(row.replay_token) : '';
    const body = [`${game}, ${stakes}.`];
    if (words) body.push(words);
    if (token) body.push(`Watch the whole hand at smarter.poker/h/${token}.`);
    return normalizeManifestReaderHand({
        kind: 'reader_hand',
        label: READER_HAND_LABEL,
        headline: `Sent In By ${name}`,
        body,
        screenName: name,
        ...(token ? { replayPath: `/h/${token}` } : {}),
        handId: row.id,
        status: 'picked',
        permissionToPrint: true,
    });
}

/** The compiler hook: the manifest with readerHand set to the picked hand (or null). */
export function attachReaderHandToManifest(manifest, story) {
    if (!manifest || typeof manifest !== 'object') return manifest;
    const hand = normalizeManifestReaderHand(story);
    return { ...manifest, readerHand: hand, meta: { ...(manifest.meta || {}), readerHandPrinted: Boolean(hand) } };
}

/** What the player sees about their own submission. */
export function playerFacingReaderHand(row) {
    if (!row) return null;
    const statusLabel = {
        submitted: 'Waiting For Review',
        approved: 'Approved',
        declined: 'Not Picked This Time',
        picked: row.picked_for_period ? `Picked For The ${formatPeriodLabel(row.picked_for_period)} Issue` : 'Picked',
    };
    return {
        id: row.id,
        game: readerHandGameLabel(row.game),
        stakes: row.stakes,
        handText: row.hand_text || '',
        replayPath: row.replay_token ? `/h/${row.replay_token}` : '',
        status: READER_HAND_STATUSES.includes(row.status) ? row.status : 'submitted',
        statusLabel: statusLabel[row.status] || statusLabel.submitted,
        submittedAt: row.created_at || null,
    };
}
