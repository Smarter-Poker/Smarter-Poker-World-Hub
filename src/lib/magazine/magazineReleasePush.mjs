/**
 * Release-day phone alert for a new magazine issue (built 2026-12-23).
 *
 * =========================================================================
 * NOT APPROVED TO SEND. Dan has NOT approved the first real alert yet.
 * The switch MAGAZINE_RELEASE_PUSH is OFF unless it is exactly "on", and
 * it is not set anywhere. While it is off this module reads nothing,
 * claims nothing and pushes nothing; the issue's bell row stays in-app
 * only (_push: 'none'), exactly as before. Turn it on only after Dan
 * approves the first alert and its exact text (dryRunMagazineReleasePush
 * shows who would get it and the words, without sending).
 * =========================================================================
 *
 * When the switch is on, a newly published issue pushes ONCE to each player
 * who:
 *   1. is a real member (the same population as the bell row: no simulated
 *      players, no fixture or synthetic accounts),
 *   2. allows push: has at least one active push device
 *      (push_subscriptions.is_active), and
 *   3. has not turned this notification off: the shared push gate
 *      (src/lib/push/push-gate.js gateDecision) for the row's own type,
 *      monthly_magazine_published, whose switch is the one the settings page
 *      and the database map already give it (push-prefs.js EVENT_ALIASES and
 *      public.fn_notification_type_pref_key). Mute All, Push Off, the type
 *      switch, a running snooze, the phone-only switch and the legacy columns
 *      all refuse. A preference read that fails sends to no one (strict).
 *      Quiet hours and the daily cap are not refusals here: the dispatcher's
 *      gate holds the push at send time, as it does for every push.
 *
 * Once per issue: each recipient is claimed in
 * magazine_release_push_claims (primary key issue_period + user_id) before
 * the push row is written, and only rows the claim actually inserted are
 * pushed. A second publish, a retry or two runs at once can never push the
 * same issue to the same player twice.
 *
 * The push itself is the issue's ordinary bell row written without
 * _push: 'none', so the database mirror (fn_mirror_notification_to_push_outbox)
 * queues it and the dispatcher's own consent, quiet-hours and device gates
 * apply on top of the checks here.
 */
import { gateDecision, loadGateContext } from '../push/push-gate.js';

/** The switch. Only the exact value "on" turns it on; unset means OFF. */
export const MAGAZINE_RELEASE_PUSH_SWITCH = 'MAGAZINE_RELEASE_PUSH';
export const MAGAZINE_RELEASE_PUSH_ON_VALUE = 'on';
/** The notification type the issue's bell row already uses. */
export const MAGAZINE_RELEASE_PUSH_EVENT = 'monthly_magazine_published';
export const MAGAZINE_RELEASE_PUSH_CLAIMS_TABLE = 'magazine_release_push_claims';
/** Dan has not approved the first real alert yet (2026-12-23). */
export const MAGAZINE_RELEASE_PUSH_APPROVED_BY_DAN = false;

const SYNTHETIC_USERNAME_RE = /^(?:deleted-|crest_cert_|postdeploy|reels_qa|trivia_canary|codex-)/i;
const PERIOD_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const CHUNK = 200;
const str = (v) => (v == null ? '' : String(v));

/** True only when the switch is exactly "on". Anything else, or unset, is OFF. */
export function releasePushSwitchOn(env = process.env) {
    return str(env?.[MAGAZINE_RELEASE_PUSH_SWITCH]).trim() === MAGAZINE_RELEASE_PUSH_ON_VALUE;
}

/** "January 2027" for 2027-01, or '' for anything else. */
export function releasePushPeriodLabel(issuePeriod) {
    const m = PERIOD_RE.exec(str(issuePeriod).trim());
    return m ? `${MONTHS[Number(m[2]) - 1]} ${m[1]}` : '';
}

/** The exact words of the alert. Title Case, one short line, no dashes or emoji. */
export function releasePushText({ issuePeriod, slug } = {}) {
    const label = releasePushPeriodLabel(issuePeriod);
    const path = `/hub/magazine/${encodeURIComponent(str(slug || issuePeriod).trim() || 'live')}`;
    return {
        title: label ? `The ${label} Issue Is Out` : 'The New Issue Is Out',
        body: 'Tap To Read It On Smarter.Poker.',
        url: path,
    };
}

/** The bell row's population: a real member, never a simulated or fixture account. */
export function isMagazineMemberProfile(p) {
    return Boolean(
        p?.id &&
            p.is_horse !== true &&
            !str(p.id).startsWith('00000000-0000-0000-0000-') &&
            !SYNTHETIC_USERNAME_RE.test(str(p.username)),
    );
}

/** Consent reasons that the send-time gate decides, not this one. */
function deferredToSendTime(reason) {
    return reason === 'quiet_hours' || str(reason).startsWith('daily_cap_reached');
}

/**
 * Pure: which members get the alert, and why each other one does not.
 * `members` are profile rows or ids; `activeDeviceUserIds` a Set;
 * `gateContext` the Map loadGateContext returns; `claimedUserIds` the players
 * already pushed for this issue.
 */
export function selectReleasePushRecipients({ members = [], activeDeviceUserIds = new Set(), gateContext = new Map(), claimedUserIds = new Set(), now = Date.now() } = {}) {
    const recipients = [];
    const skipped = {};
    const skip = (reason) => {
        skipped[reason] = (skipped[reason] || 0) + 1;
    };
    const seen = new Set();
    for (const raw of Array.isArray(members) ? members : []) {
        const p = typeof raw === 'string' ? { id: raw } : raw;
        if (!isMagazineMemberProfile(p)) {
            skip('not_a_member');
            continue;
        }
        const id = str(p.id);
        if (seen.has(id)) continue;
        seen.add(id);
        if (claimedUserIds.has(id)) {
            skip('already_sent_this_issue');
            continue;
        }
        if (!activeDeviceUserIds.has(id)) {
            skip('no_push_device');
            continue;
        }
        const ctx = gateContext.get(id);
        if (!ctx || ctx.unavailable) {
            skip('preferences_unavailable');
            continue;
        }
        const decision = gateDecision(ctx, MAGAZINE_RELEASE_PUSH_EVENT, { now });
        if (!decision.allowed && !deferredToSendTime(decision.reason)) {
            skip(str(decision.reason).split(':')[0] || 'refused');
            continue;
        }
        recipients.push(id);
    }
    return { recipients, skipped };
}

function chunks(list) {
    const out = [];
    for (let i = 0; i < list.length; i += CHUNK) out.push(list.slice(i, i + CHUNK));
    return out;
}

/** Players with at least one active push device. Throws on a failed read. */
export async function loadActivePushDeviceUserIds(sb, userIds) {
    const out = new Set();
    for (const ids of chunks(Array.from(new Set((userIds || []).filter(Boolean))))) {
        const { data, error } = await sb
            .from('push_subscriptions')
            .select('user_id')
            // in-list: one chunk of at most 200 member ids
            .in('user_id', ids.slice(0, CHUNK))
            .eq('is_active', true)
            .limit(5000);
        if (error || !Array.isArray(data)) throw new Error('Push device lookup failed');
        for (const row of data) if (row?.user_id) out.add(str(row.user_id));
    }
    return out;
}

/** Players already pushed for this issue. Throws on a failed read. */
export async function loadReleasePushClaims(sb, issuePeriod, userIds) {
    const out = new Set();
    for (const ids of chunks(Array.from(new Set((userIds || []).filter(Boolean))))) {
        const { data, error } = await sb
            .from(MAGAZINE_RELEASE_PUSH_CLAIMS_TABLE)
            .select('user_id')
            .eq('issue_period', issuePeriod)
            // in-list: one chunk of at most 200 member ids
            .in('user_id', ids.slice(0, CHUNK))
            .limit(CHUNK);
        if (error || !Array.isArray(data)) throw new Error('Release push claim lookup failed');
        for (const row of data) if (row?.user_id) out.add(str(row.user_id));
    }
    return out;
}

async function selectFromDatabase(sb, { issuePeriod, members, now }) {
    const ids = (Array.isArray(members) ? members : [])
        .map((m) => (typeof m === 'string' ? { id: m } : m))
        .filter(isMagazineMemberProfile)
        .map((p) => str(p.id));
    const [activeDeviceUserIds, claimedUserIds] = await Promise.all([
        loadActivePushDeviceUserIds(sb, ids),
        loadReleasePushClaims(sb, issuePeriod, ids),
    ]);
    const withDevice = ids.filter((id) => activeDeviceUserIds.has(id) && !claimedUserIds.has(id));
    const gateContext = new Map();
    for (const part of chunks(withDevice)) {
        const ctx = await loadGateContext(sb, part, { strict: true });
        for (const [k, v] of ctx) gateContext.set(k, v);
    }
    return selectReleasePushRecipients({ members, activeDeviceUserIds, gateContext, claimedUserIds, now });
}

/**
 * Who would get the alert and its exact words. Reads only; never claims,
 * never writes a notification, never pushes, whatever the switch says.
 */
export async function dryRunMagazineReleasePush(sb, { issuePeriod, slug, members = [], env = process.env, now = Date.now() } = {}) {
    const text = releasePushText({ issuePeriod, slug });
    const base = {
        dryRun: true,
        sent: 0,
        switchOn: releasePushSwitchOn(env),
        approvedByDan: MAGAZINE_RELEASE_PUSH_APPROVED_BY_DAN,
        issuePeriod: str(issuePeriod),
        text,
    };
    try {
        const { recipients, skipped } = await selectFromDatabase(sb, { issuePeriod, members, now });
        return { ...base, wouldSend: recipients.length, recipients, skipped };
    } catch (err) {
        return { ...base, wouldSend: 0, recipients: [], skipped: {}, error: str(err?.message || err).slice(0, 160) };
    }
}

/**
 * The live path, called once when an issue is first published. With the
 * switch off it returns at once and touches nothing. With it on, it selects
 * the recipients, claims each one for this issue, and returns only the
 * players this call newly claimed: those are the bell rows written without
 * _push: 'none'. Any failure returns an empty set (the alert is skipped, the
 * bell rows still go in-app only). Never throws.
 */
export async function planMagazineReleasePush(sb, { issuePeriod, slug, members = [], env = process.env, now = Date.now() } = {}) {
    const text = releasePushText({ issuePeriod, slug });
    if (!releasePushSwitchOn(env)) return { switchOn: false, pushUserIds: new Set(), text, reason: 'switch_off' };
    if (!PERIOD_RE.test(str(issuePeriod))) return { switchOn: true, pushUserIds: new Set(), text, reason: 'invalid_issue_period' };
    try {
        const { recipients, skipped } = await selectFromDatabase(sb, { issuePeriod, members, now });
        const pushUserIds = new Set();
        const claimedAt = new Date(now).toISOString();
        for (const part of chunks(recipients)) {
            const { data, error } = await sb
                .from(MAGAZINE_RELEASE_PUSH_CLAIMS_TABLE)
                .upsert(
                    part.map((user_id) => ({ issue_period: issuePeriod, user_id, claimed_at: claimedAt })),
                    { onConflict: 'issue_period,user_id', ignoreDuplicates: true },
                )
                .select('user_id');
            if (error || !Array.isArray(data)) break;
            for (const row of data) if (row?.user_id) pushUserIds.add(str(row.user_id));
        }
        return { switchOn: true, pushUserIds, text, skipped, selected: recipients.length };
    } catch (err) {
        return { switchOn: true, pushUserIds: new Set(), text, reason: `failed: ${str(err?.message || err).slice(0, 120)}` };
    }
}
