import { deliverClubJoinEmails } from '../../../src/lib/push/clubJoinEmail.mjs';
import { deliverWeeklyRakebackEmails } from '../../../src/lib/email/weeklyRakeback.mjs';
import { deliverHomeGameAlertEmails } from '../../../src/lib/push/homeGameEmail.mjs';
import { sweepSavedSearchAlerts } from '../../../src/lib/home-games/savedSearchAlerts.mjs';
import { publicImports } from '../../../src/lib/home-games/importServer.mjs';
import { askAfterGames, remindSavedGames, tellNewGames, tellPokerWeek } from '../../../src/lib/home-games/foundGames.mjs';
import { sendHostNotices } from '../../../src/lib/home-games/hostNotices.mjs';
import { mayDeliverNotification } from '../../../src/lib/notifications/deliveryPolicy.mjs';
/**
 * ===========================================================================
 *  CRON: /api/cron/push-dispatch
 *  Schedule: every minute, from Open Claw (Hetzner), NOT vercel.json.
 *            See CLAUDE.md section 11 -- vercel.json crons are frozen.
 *
 *  THE DURABILITY LAYER.
 *
 *  Inline delivery (push-enqueue -> push-deliver) is what makes a phone buzz
 *  within a second. This cron is what makes the system HONEST: if the serverless
 *  function died mid-send, if FCM was having a bad afternoon, if VAPID env vars
 *  were missing when the event fired -- the outbox row is still sitting there as
 *  `pending` and this run drains it.
 *
 *  Order of operations matters:
 *    1. Claim a deduplicated slot in push_dispatch_runs. Two dispatchers alive
 *       at once (which has happened -- see the duplicate-dispatcher incident in
 *       CLAUDE.md) would otherwise double-send every queued push.
 *    2. requeue_stuck_push_outbox() -- reclaim rows a crashed run left in
 *       `processing` for more than 15 minutes.
 *    3. claim_push_outbox_batch() -- FOR UPDATE SKIP LOCKED, up to 100 rows.
 *       Must be an RPC: PostgREST cannot express SKIP LOCKED.
 *    4. Send, and record the outcome per subscription.
 *
 *  Auth: standard repo cron guard (x-cron-secret / Bearer / ?secret=).
 *  Idempotent: re-running sends nothing twice -- claimed rows leave `pending`.
 * ===========================================================================
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import { validateCronAuth } from '../../../src/utils/cron-auth';
import { withCronHealth } from '../../../src/lib/cronHealth';
import { dispatchSatelliteAwardMessages } from '../../../src/lib/push/satellite-award-messages.mjs';
import { isPushConfigured } from '../../../src/lib/push/web-push';
import { sendPush, SUBSCRIPTION_COLUMNS } from '../../../src/lib/push/send-push';
import { recordSendFailure } from '../../../src/lib/push/push-deliver';
import { routeOperationalPushRows, routeQueuedOperationalPushes } from '../../../src/lib/push/operational-push-routing.mjs';
import { isAccountingPush, deliverAccountingPush, releaseAccountingPush } from '../../../src/lib/push/accounting-delivery';
import { isTournamentReminder, deliverTournamentReminder } from '../../../src/lib/push/tournament-reminder-delivery';
import { HELD_UNTIL_MORNING_EVENTS, loadGateContext, gateDecision, needsDailyCount, countSentTodayBatch, reserveOptionalPush } from '../../../src/lib/push/push-gate';
import { loadNotificationPushFacts } from '../../../src/lib/notifications/turnedOff.mjs';
import { sendJoinAlerts } from '../../../src/lib/push/joinDeviceDelivery.mjs';
import { isReceiptEvent, mintDeviceReceipt, withDeviceReceipt } from '../../../src/lib/push/device-receipt';
import { notePushAccepted } from '../../../src/lib/push/receipt-gap.mjs';
import { dispatchNoticeSmsBackups } from '../../../src/lib/push/sms-backup.mjs';
import { DIGEST_THRESHOLD, composeDigest, digestGroupKey } from '../../../src/lib/push/push-digest.mjs';
import { joinRequestPushActions, homeGamePushActions } from '../../../src/lib/push/push-actions.mjs';
import { formatNotificationDisplayText } from '../../../src/lib/notifications/operationalCopy.mjs';

// Vercel's default Pages-Router function timeout is short, and this route
// fans out to every subscription of up to BATCH_LIMIT recipients. Give it room,
// then police ourselves with TIME_BUDGET_MS so we always exit cleanly and leave
// unprocessed rows `pending` for the next tick instead of being killed
// mid-flight (which is what strands rows in `processing`).
export const config = { maxDuration: 300 };

const TIME_BUDGET_MS = 240_000;
// Raised from 100. Per-recipient device sends are parallel and each send has a
// 10s cap, so the real limiter is TIME_BUDGET_MS, not this number. At 100 a
// burst of a few hundred notifications took nearly an hour to reach phones.
const BATCH_LIMIT = 300;

// A push about something that happened an hour ago is not news, it is noise.
// Rows older than this are retired unsent. This bounds two real scenarios:
// a backlog that built up during an outage being dumped on users all at once,
// and a bulk backfill of `notifications` reaching phones long after the fact.
// The in-app bell still has every one of them -- that is the durable record.
const MAX_DELIVERY_AGE_MS = 60 * 60 * 1000;
// The longest a held row can wait: any window a player can set, plus an hour.
const MAX_OVERNIGHT_HOLD_MS = 24 * 60 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const STUCK_AFTER_MINUTES = 15;
// MUST match the Open Claw firing interval. The slot is a dedupe key: two
// dispatchers alive at once collide on it instead of double-sending. If this is
// coarser than the schedule, every run inside the same slot is discarded as
// "already claimed" -- at minute='*' with SLOT_MINUTES=5 that silently threw
// away 4 of every 5 runs and quietly restored the old 5-minute latency.
const SLOT_MINUTES = 1;

// How many same-type notifications for one person before they collapse into a
// single "N new messages" push lives in src/lib/push/push-digest.mjs
// (DIGEST_THRESHOLD = 3): two is a stack worth reading; three starts to be a
// pile the user swipes away without looking.

// Plural nouns for the digest line. Anything not listed falls back to
// "notifications", which is accurate if bland.
const DIGEST_SAFE = new Set([
    'new_message','friend_request','friend_accept','new_follow','like','comment','mention',
    'home_game_new','home_group_announcement','club_announcement','notice_board_mention','notice_board_reply',
    'club_invite_joined','member_joined','video_library_upload',
]);
const DIGEST_LABEL = {
    new_message: 'messages',
    friend_request: 'friend requests',
    friend_accept: 'accepted friend requests',
    new_follow: 'followers',
    like: 'likes',
    comment: 'comments',
    mention: 'mentions',
    home_game_new: 'home games',
    home_game_invite: 'game invites',
    home_group_announcement: 'group announcements',
    club_announcement: 'club announcements',
    notice_board_mention: 'notice board posts',
    notice_board_reply: 'notice board replies',
    cashout_overdue: 'unfulfilled payouts',
    cashout_prebreach_warning: 'pending payout reminders',
    invoice_reminder: 'invoice reminders',
    table_invite: 'table invites',
    tournament_starting: 'tournaments starting',
    // Raw event string again: the engine writes `tournament_resumed` after the
    // hourly maintenance break, and the alias to `tournament_starting` happens
    // inside the gate, after this lookup.
    tournament_resumed: 'tournaments resumed',
    trivia_nightly_reminder: 'trivia nightly reminders',
    trivia_round_open: 'live trivia rounds',
    trivia_nightly_invite: 'nightly trivia invites',
    // Keyed on the RAW event string, which is what carrier.event holds -- the
    // engine writes `waitlist_seat_open`, and the alias to `seat_open` happens
    // later, inside the gate. Without this entry the commonest notification on
    // the platform digested to "3 new notifications", which tells a player
    // nothing and buries the one thing they would have got out of bed for.
    waitlist_seat_open: 'seats open',
    diamond_received: 'diamond gifts',
    club_invite_joined: 'players from your invite',
};

// ═══════════════════════════════════════════════════════════════════════════
// A PUSH ABOUT SOMETHING THAT EXPIRES MUST EXPIRE WITH IT (Dan 2026-08-30)
//
// `sendWebPush` defaults to a 24-hour TTL, which is right for almost
// everything: a phone that is off still gets the message when it comes back.
// It is exactly wrong for a SEAT OFFER. That offer is dead after three minutes
// (`fn_offer_open_seat`, p_offer_ttl), so a phone that reconnects twenty
// minutes later gets "A Seat Just Opened. Tap To Claim It." for a seat long
// since given to somebody else — and tapping it lands them on a full table.
//
// From the player's side a push about a seat that is gone is indistinguishable
// from a push that was never theirs, which is the report Dan opened this whole
// thread with. The TTL is the only lever that stops the push service holding it
// past its own lifetime; nothing downstream can un-send it.
//
// A short grace is added on top of the offer window so a device reconnecting
// right at the boundary still gets a banner it can act on, rather than one that
// lapses between delivery and the tap.
//
// Keyed on the RAW event string (what push_outbox.event holds), like
// DIGEST_LABEL above. Anything not listed keeps the 24h default.
const EVENT_TTL_SECONDS = {
    waitlist_seat_open: 3 * 60 + 30,
    waitlist_offer_expired: 10 * 60,
    // 7:57 PM CT reminder for the 8:00 PM CT Tonight at 8 Trivia Nightly;
    // expires once Round 1's 5-minute window closes (3 + 5 = 8 min) so
    // reconnecting phones never buzz after elimination.
    trivia_nightly_reminder: 8 * 60,
    // Each Nightly Trivia round window is 5 minutes (300s); expire at close.
    trivia_round_open: 5 * 60,
    // Default TTL for Nightly acquisition invites (7:30 PM CT 30-min call).
    // Noon invites override to 8h in resolveEventTtlSeconds() so they expire at 8 PM CT.
    trivia_nightly_invite: 30 * 60,
    // A room camera is often on for minutes. Never invite a player to one that
    // went off hours ago because their phone was.
    home_game_live: 30 * 60,
};

function resolveEventTtlSeconds(row) {
    if (row?.confirmedJoin) return Math.floor((row.joinDeadline - Date.now()) / 1000);
    if (row?.homeDeadline) return Math.floor((row.homeDeadline - Date.now()) / 1000);
    if (!row || typeof row.event !== 'string') return undefined;
    if (
        row.event === 'trivia_nightly_invite'
        && typeof row.tag === 'string'
        && row.tag.startsWith('trivia_nightly_invite:noon:')
    ) {
        return 8 * 60 * 60;
    }
    // Home Game reminders share one event; the database names the moment each is
    // about (hg_alert_dispatch intent). "Game In 2 Hours" is not news tomorrow.
    if (row.event === 'home_game_reminder') {
        return { '2h': 2 * 60 * 60, reconfirm: 2 * 60 * 60, started: 3 * 60 * 60 }[row.homeIntent];
    }
    return EVENT_TTL_SECONDS[row.event];
}

// Notifications that REPLACE a banner rather than announcing something new.
// They share a tag with the thing they supersede (the mirror trigger groups
// seat events by table since 20260830030000), and `renotify` is what decides
// whether the OS re-alerts on a tag it already has on screen. Buzzing a phone
// to tell somebody an offer they already missed has now formally lapsed is a
// second interruption for strictly less news than the first.
const QUIET_EVENTS = new Set(['waitlist_offer_expired', 'weekly_rakeback_credit']);

let _supabase = null;
function getSupabase() {
    if (!_supabase) _supabase = createClient();
    return _supabase;
}

/** Floor `now` to the nearest 5-minute slot so a double-fire collides. */
function currentSlot() {
    const d = new Date();
    d.setUTCSeconds(0, 0);
    d.setUTCMinutes(Math.floor(d.getUTCMinutes() / SLOT_MINUTES) * SLOT_MINUTES);
    return d.toISOString();
}

async function handler(req, res) {
    if (typeof res?.setHeader === 'function') res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    let authed;
    try {
        authed = validateCronAuth(req);
    } catch (e) {
        return res.status(500).json({ error: 'Cron authentication is not configured' });
    }
    if (!authed) return res.status(401).json({ error: 'Unauthorized' });

    const startedAt = Date.now();
    const supabase = getSupabase();
    const slot = currentSlot();

    // ---- 1. Deduplicated slot claim ---------------------------------------
    const { data: runRow, error: runErr } = await supabase
        .from('push_dispatch_runs')
        .insert({ job: 'push-dispatch', slot })
        .select('id')
        .maybeSingle();

    if (runErr) {
        // Unique violation means another dispatcher already owns this slot.
        if (String(runErr.code) === '23505' || /duplicate key/i.test(runErr.message || '')) {
            return res.status(200).json({ ok: true, skipped: 'slot_already_claimed', slot });
        }
        console.warn('[push-dispatch] slot claim failed:', runErr.message || runErr);
        return res.status(500).json({ error: 'slot_claim_failed' });
    }
    const runId = runRow?.id || null;

    const stats = { requeued: 0, claimed: 0, sent: 0, failed: 0, skipped: 0, deactivated: 0, digested: 0, deferred: 0 };

    const finish = async (note) => {
        if (!runId) return;
        try {
            await supabase.from('push_dispatch_runs').update({
                finished_at: new Date().toISOString(),
                claimed: stats.claimed, sent: stats.sent,
                failed: stats.failed, skipped: stats.skipped,
                // push_dispatch_runs has no `digested` column and adding one for
                // a diagnostic counter is not worth a migration, so it rides in
                // the note where the dashboard already surfaces run detail.
                note: stats.digested > 0
                    ? `${note ? note + ' ' : ''}digested:${stats.digested}`
                    : (note || null),
            }).eq('id', runId);
        } catch { /* ignore */ }
    };

    // Advance expired offers under the same deduplicated minute slot, even
    // with no open tabs. A queue failure must not prevent unrelated pushes.
    try {
        const { data, error } = await supabase.rpc('hg_due_offers');
        stats.homeOffers = !error && data?.ok === true ? data : { ok: false };
    } catch { stats.homeOffers = { ok: false }; }
    let homeIncomplete = !stats.homeOffers.ok;

    // Preserve other pushes even when the email provider is unavailable.
    stats.rakebackEmails = await deliverWeeklyRakebackEmails(supabase).catch(() => ({ sent: 0, unconfirmed: 1 }));
    // Home Games (2026-12-17), all on this existing minute slot, no new schedule:
    //  - the email fallback for urgent alerts of players with no working push
    //    device (the database selects, re-checks consent and composes);
    //  - at most one "You Have N More Home Game Updates" per player per day
    //    once the daily push cap kept alerts in the bell;
    //  - the operational checks for the internal alert fleet (seat claim
    //    failures, Home Game push failure rate, stuck games). They write
    //    operational_alert_events only; they never text or message the owner.
    //  - saved search alerts (2026-12-22): at most twenty due searches whose
    //    owner opted in are checked against public discovery, inside a three
    //    second budget. The sweep never rejects; the catch is the second lock.
    //  - host notices (2026-12-30), one minute an hour: review requests, local
    //    demand to nearby hosts, one invitation to host.
    // A Home Games failure never blocks unrelated pushes.
    //  - saved poker nights (2027-01-01), one minute an hour: a player who saved a
    //    public game is told on the day it meets, and asked the next day how it went.
    //    Once a day, a player who asked for a town hears of its new games.
    [stats.homeEmails, stats.joinEmails, stats.homeSavedSearches, stats.hostNotices, stats.savedPokerNights, stats.askedAfterGames, stats.newPokerNights, stats.pokerWeek] = await Promise.all([
        deliverHomeGameAlertEmails(supabase).catch(() => ({ sent: 0, unconfirmed: 1 })),
        deliverClubJoinEmails(supabase).catch(() => ({ sent: 0, unconfirmed: 1 })),
        sweepSavedSearchAlerts(supabase).catch(() => ({ failed: 1 })),
        sendHostNotices(supabase).catch(() => ({ failed: 1 })),
        remindSavedGames(supabase).catch(() => ({ failed: 1 })),
        askAfterGames(supabase).catch(() => ({ failed: 1 })),
        tellNewGames(supabase).catch(() => ({ failed: 1 })),
        tellPokerWeek(supabase, publicImports).catch(() => ({ failed: 1 })),
    ]);
    try {
        const { data, error } = await supabase.rpc('hg_fatigue_summaries');
        stats.homeSummaries = error ? -1 : Number(data) || 0;
    } catch { stats.homeSummaries = -1; }
    try {
        const { data, error } = await supabase.rpc('hg_ops_watch', { p_force: false });
        stats.homeOps = error ? { ran: false, error: true } : data;
    } catch { stats.homeOps = { ran: false, error: true }; }
    // Is the Monday close check itself running? It is a pg_cron job, so the question is
    // asked from here, a different scheduler. Ten minutes apart; outside the checked
    // week the database answers at once.
    if (new Date().getUTCMinutes() % 10 === 4) {
        try {
            const { data, error } = await supabase.rpc('fn_weekly_close_check_ran');
            stats.mondayCheck = error ? { ok: false, error: true } : data;
        } catch { stats.mondayCheck = { ok: false, error: true }; }
    }
    // A Home Game email the provider did not accept stays queued in the
    // database and is retried on a later slot; it is reported in stats, the
    // staff page and the daily digest, not as a failed dispatcher run.
    const emailIncomplete = stats.rakebackEmails.unconfirmed > 0 || stats.joinEmails.unconfirmed > 0;
    const emailReason = stats.joinEmails.unconfirmed ? 'club_join_email_unconfirmed' : 'rakeback_email_unconfirmed';
    // The DB retains every undelivered award. This RPC is separate from both
    // settlement and phone delivery, including when web push is disabled.
    stats.satelliteMessages = await dispatchSatelliteAwardMessages(supabase);
    const messagesIncomplete = stats.satelliteMessages.unconfirmed || stats.satelliteMessages.deferred > 0;
    // SMS backup (2026-12-11): an important notice no device displayed within
    // its wait gets one text. Decided from earlier passes' terminal outcomes and
    // device receipts; independent of whether web push is configured right now.
    // See src/config/smsBackupNotices.mjs. Bounded so it never starves the sends.
    stats.smsBackups = await dispatchNoticeSmsBackups(supabase, { deadline: Date.now() + 20_000 });
    if (!isPushConfigured()) {
        const routing = await routeQueuedOperationalPushes(supabase);
        stats.skipped = routing.routed;
        stats.failed = routing.pending;
        const reason = routing.error ? 'operational_inbox_pending' : 'vapid_not_configured';
        await finish(reason);
        return res.status(routing.error || emailIncomplete || messagesIncomplete || homeIncomplete ? 503 : 200).json({ ok: false, reason, ...stats });
    }

    try {
        // ---- 2. Crash recovery --------------------------------------------
        const { data: requeued } = await supabase
            .rpc('requeue_stuck_push_outbox', { p_stale_minutes: STUCK_AFTER_MINUTES });
        stats.requeued = typeof requeued === 'number' ? requeued : 0;

        // ---- 3. Claim ------------------------------------------------------
        const { data: batch, error: claimErr } = await supabase
            .rpc('claim_push_outbox_batch', { p_limit: BATCH_LIMIT, p_max_attempts: MAX_ATTEMPTS });

        if (claimErr) {
            await finish(`claim_failed:${claimErr.message}`);
            console.warn('[push-dispatch] outbox claim failed:', claimErr.message || claimErr);
            return res.status(500).json({ error: 'outbox_claim_failed' });
        }

        const claimedRows = batch || [];
        stats.claimed = claimedRows.length;
        const result = await processClaimedRows(supabase, claimedRows, {
            startedAt, stats, slot, finish, homeIncomplete, messagesIncomplete, emailIncomplete, emailReason,
        });
        return res.status(result.ok ? 200 : 503).json(result);
    } catch (e) {
        await finish(`threw:${e?.message || e}`);
        console.warn('[push-dispatch] fatal:', e?.message || e);
        return res.status(500).json({ error: 'push_dispatch_failed' });
    }
}

// The authenticated admission path already owns these exact outbox claims.
// It must never run scheduled maintenance, claim other rows or send other events.
export async function dispatchClaimedJoins(supabase, claimedRows) {
    if (!Array.isArray(claimedRows) || claimedRows.length > BATCH_LIMIT ||
        new Set(claimedRows.map(row => row.id)).size !== claimedRows.length ||
        claimedRows.some(row => !row.id || row.status !== 'processing' || !row.claimed_at ||
            !row.recipient_user_id || row.id !== row.related_entity_id || row.accounting_notification_id ||
            !['club_invite_joined','member_joined'].includes(row.event))) {
        throw new Error('Invalid join delivery claims');
    }
    if (!isPushConfigured()) throw new Error('Push delivery is unavailable');
    return processClaimedRows(supabase, claimedRows, {
        joinOnly: true, startedAt: Date.now(), finish: async () => {},
        stats: { claimed: claimedRows.length, sent: 0, failed: 0, skipped: 0, deactivated: 0, digested: 0, deferred: 0 },
    });
}

async function processClaimedRows(supabase, claimedRows, {
    joinOnly = false, startedAt, stats, slot, finish, homeIncomplete, messagesIncomplete, emailIncomplete, emailReason,
}) {
        let accountingFailures = 0;
        // Route every original operational notice before preferences, age
        // gates and digest rewriting can discard or combine its evidence.
        const routing = joinOnly ? { remaining: claimedRows, routed: 0, pending: 0 }
            : await routeOperationalPushRows(supabase, claimedRows);
        const rows = routing.remaining;
        stats.skipped += routing.routed;
        stats.failed += routing.pending;

        // GATE AT SEND TIME, not at queue time.
        //
        // Rows arrive here from two places: enqueuePush (already gated once)
        // and the DB trigger that mirrors every `notifications` row, which has
        // never seen a preference in its life. Gating here is what makes the
        // trigger path safe, and it also means a user who mutes at 22:00 is not
        // pushed by a row that was queued at 21:58.
        //
        // Batched: two queries for the whole run, then pure in-memory decisions.
        const gateCtx = await loadGateContext(
            supabase,
            rows.map((r) => r.recipient_user_id).filter(Boolean)
        );

        if (rows.length === 0) {
            await finish(routing.pending ? 'operational_inbox_pending' : emailIncomplete ? emailReason : messagesIncomplete ? 'satellite_message_pending' : homeIncomplete ? 'home_alert_pending' : 'nothing_pending');
            return { ok: routing.pending === 0 && !emailIncomplete && !messagesIncomplete && !homeIncomplete, ...stats, slot };
        }

        // A NOTIFICATION STORED TURNED OFF IS NEVER PUSHED (2026-12-17).
        //
        // Dan: a type the player shuts off should "just stop being received".
        // The shared database stores such a row already read with
        // data.turned_off = true (Club Arena 20261218015640) instead of
        // dropping it, and fn_mirror_notification_to_push_outbox still mirrors
        // it here with related_entity_id = the notification id. The preference
        // gate below also refuses it while the type is off, but a player who
        // turns the type back on between the insert and this run would
        // otherwise be pushed a notification that was never received. So the
        // stored marker decides, independent of current preferences. A read we
        // could not make holds those rows (attempt given back) rather than
        // guessing; accounting rows keep their own strict sender.
        //
        // The same read names the switch each notification answers to: an
        // owner operations alert (type system, data.source owner-real-alert)
        // answers to ops_<kind>, which its outbox row cannot carry, so the
        // gate below is told it (Club Arena 20261218051241). Snoozes and the
        // phone:<key> switch are judged by the gate itself (pushTypeAllowed).
        let pushFacts = new Map();
        let joinPrefsMissing = false;
        let turnedOffUnconfirmed = false;
        const turnedOffCandidates = rows
            .filter(r => r.related_entity_id && !isAccountingPush(r))
            .map(r => r.related_entity_id);
        if (turnedOffCandidates.length) {
            try {
                pushFacts = await loadNotificationPushFacts(supabase, turnedOffCandidates);
            } catch (e) {
                turnedOffUnconfirmed = true;
                console.warn('[push-dispatch] turned-off check failed:', e?.message || e);
            }
        }

        const homeRows = rows.filter(r => r.related_entity_id &&
            /^(home_game_(new|new_followed|rsvp|rsvp_confirmed|cancelled|waitlist_promoted|reminder|seat|table|live|late)|home_group_announcement(_followed)?)$/.test(r.event));
        const homeIds = new Set(homeRows.map(r => r.id));
        let permitted = null;
        if (homeRows.length) {
            try {
                const { data, error } = await supabase.rpc('hg_alert_dispatch', {
                    p_ids: homeRows.map(r => r.related_entity_id),
                });
                if (!error && data && typeof data === 'object' && !Array.isArray(data)) permitted = data;
            } catch { /* No push without current consent. */ }
            if (!permitted) homeIncomplete = true;
        }
        // A receipt is historical. Before each batch, verify that the
        // admission, membership and exact recipient relationship still hold.
        let joinAccess = null;
        const confirmedIds = [...pushFacts].filter(([, f]) => f.confirmedJoin).map(([id]) => id);
        if (confirmedIds.length) {
            try {
                const { data, error } = await supabase.rpc('club_join_alert_eligible', { p_ids: confirmedIds });
                if (!error && Array.isArray(data)) joinAccess = new Map(data.map(item => [item.notification_id, item]));
            } catch { /* Only join claims are returned to pending on an unknown read. */ }
        }
        // Daily-cap counts for the whole batch in one query, but ONLY for the
        // users who actually have a cap configured -- most do not, so this is
        // usually a no-op.
        const capUserIds = rows
            .filter((r) => needsDailyCount(gateCtx.get(r.recipient_user_id) || {}, r.event))
            .map((r) => r.recipient_user_id);
        const capCounts = await countSentTodayBatch(supabase, capUserIds);

        // People with a device, asked only when a row in this batch might wait.
        const holdIds = [...new Set(rows.filter(r => HELD_UNTIL_MORNING_EVENTS.has(r.event) && r.recipient_user_id)
            .map(r => r.recipient_user_id))];
        const holdable = new Set();
        for (let start = 0; start < holdIds.length; start += 100) {
            const { data, error } = await supabase.from('push_subscriptions')
                .select('user_id').in('user_id', holdIds.slice(start, start + 100)).eq('is_active', true);
            // An unknown answer holds the rows; it never loses one.
            const reachable = !error && Array.isArray(data) ? data.map(item => item.user_id) : holdIds.slice(start, start + 100);
            for (const id of reachable) holdable.add(id);
        }

        // ---- 3b. ELIGIBILITY PRE-PASS --------------------------------------
        // Staleness, recipient and the preference gate are evaluated for every
        // row BEFORE anything is digested.
        //
        // Ordering matters and was wrong: the digest used to run first and mark
        // the absorbed rows `digested_into:<carrier>` immediately. If the
        // carrier was then suppressed -- quiet hours, mute_all, no device --
        // the user received nothing at all, and four rows were permanently
        // recorded as folded into a push that never went out. Gating first
        // means a digest is only ever built from rows that are genuinely about
        // to be delivered.
        const deliverable = [];
        // Suppressions are collected and written in ONE update per distinct
        // reason instead of one per row. At BATCH_LIMIT=300 the per-row form was
        // up to 300 sequential round trips BEFORE a single push went out -- and
        // the time budget is only checked in the send loop, so a batch that was
        // entirely suppressed could burn the whole function on bookkeeping and
        // be killed with nothing delivered.
        const suppressed = new Map(); // reason -> [rowId]
        const suppress = (row, reason) => {
            if (!suppressed.has(reason)) suppressed.set(reason, []);
            suppressed.get(reason).push(row.id);
            stats.skipped += 1;
        };

        for (const row of rows) {
            if (row.related_entity_id && !isAccountingPush(row)) {
                const fact = pushFacts.get(row.related_entity_id);
                if (fact?.confirmedJoin && (row.event === 'club_invite_joined' || row.event === 'member_joined')) {
                    row.confirmedJoin = true;
                    const choices = gateCtx.get(row.recipient_user_id)?.prefs?.preferences?.club_join || {};
                    const club = choices.clubs?.[fact.clubId];
                    const event = choices.events?.[fact.role];
                    const favorite = club?.favorite === true || choices.players?.[fact.playerId] === true;
                    if (fact.userId && fact.userId !== row.recipient_user_id) { suppress(row, 'join_recipient_changed'); continue; }
                    if (fact.seen) { suppress(row, 'join_already_read'); continue; }
                    if (fact.recovered) { suppress(row, 'join_recovered'); continue; }
                    if (fact.pushOff || choices.mutedUntil > Date.now() || event?.push === false || club?.push === false ||
                        (choices.favoritesOnly === true && !favorite)) { suppress(row, 'join_preferences_disabled'); continue; }
                    row.feedOff = fact.feedOff || event?.feed === false || club?.feed === false;
                    row.joinDeadline = Date.parse(row.created_at) + 60_000;
                    if (!Number.isFinite(row.joinDeadline) || row.joinDeadline <= Date.now()) {
                        suppress(row, 'join_expired'); continue;
                    }
                    row.soundOff = fact.soundOff || choices.sound === false || choices.volume === 0 ||
                        club?.sound === false || event?.sound === false;
                }
                if (turnedOffUnconfirmed) {
                    // Keep the claim recoverable without spending a send attempt.
                    const { error } = await supabase.from('push_outbox').update({
                        status: 'pending', claimed_at: null, attempts: Math.max(0, (row.attempts || 1) - 1),
                        failure_reason: 'turned_off_unconfirmed',
                    }).eq('id', row.id).eq('status', 'processing');
                    if (error) stats.failed += 1;
                    continue;
                }
                if (!row.confirmedJoin && (joinOnly || (row.id === row.related_entity_id &&
                    ['member_joined', 'club_invite_joined'].includes(row.event) && !fact))) {
                    suppress(row, 'join_receipt_missing');
                    continue;
                }
                if (row.confirmedJoin && (!joinAccess || gateCtx.get(row.recipient_user_id)?.unavailable)) {
                    joinPrefsMissing = true;
                    const { error } = await supabase.from('push_outbox').update({
                        status: 'pending', claimed_at: null, attempts: Math.max(0, (row.attempts || 1) - 1),
                        failure_reason: 'club_join_preferences_unavailable',
                    }).eq('id', row.id).eq('status', 'processing').eq('claimed_at', row.claimed_at);
                    if (error) stats.failed += 1;
                    continue;
                }
                if (row.confirmedJoin) {
                    const access = joinAccess.get(row.related_entity_id);
                    if (access?.recipient_user_id !== row.recipient_user_id || access.push_allowed !== true) {
                        suppress(row, 'join_no_longer_eligible');
                        continue;
                    }
                }
                if (pushFacts.get(row.related_entity_id)?.turnedOff) { suppress(row, 'notification_turned_off'); continue; }
            }
            if (homeIds.has(row.id)) {
                if (!permitted) {
                    // Keep the claim recoverable without spending a send attempt.
                    const { error } = await supabase.from('push_outbox').update({
                        status: 'pending', claimed_at: null, attempts: Math.max(0, (row.attempts || 1) - 1),
                        failure_reason: 'home_alert_unconfirmed',
                    }).eq('id', row.id).eq('status', 'processing');
                    if (error) stats.failed += 1;
                    continue;
                }
                const allowed = permitted[row.related_entity_id];
                if (!allowed) { suppress(row, 'home_alert_ineligible'); continue; }
                row.homeIntent = allowed.intent;
                if (allowed.expires) {
                    row.homeDeadline = Date.parse(allowed.expires);
                    if (!Number.isFinite(row.homeDeadline) || row.homeDeadline <= Date.now()) {
                        suppress(row, 'home_offer_expired'); continue;
                    }
                }
            }
            // Accounting uses strict, current preference/claim reads in its
            // sender. Never let a default-allow read or digest consume a receipt.
            if (isAccountingPush(row)) { deliverable.push(row); continue; }
            if (!row.recipient_user_id) { suppress(row, 'no_recipient'); continue; }

            if (!mayDeliverNotification(row.recipient_user_id, row)) {
                suppress(row, 'platform_alert_recipient_not_allowed');
                continue;
            }
            const ageMs = Date.now() - Date.parse(row.created_at || 0);
            // A row this queue itself held for the night is not stale in the morning.
            const heldOvernight = HELD_UNTIL_MORNING_EVENTS.has(row.event) && row.failure_reason === 'quiet_hours';
            if (row.event !== 'weekly_rakeback_credit' && Number.isFinite(ageMs)
                && ageMs > (heldOvernight ? MAX_OVERNIGHT_HOLD_MS : MAX_DELIVERY_AGE_MS)) {
                suppress(row, 'too_stale_to_deliver');
                continue;
            }

            const entry = gateCtx.get(row.recipient_user_id) || { prefs: null, legacy: null };
            const gateOpts = row.confirmedJoin ? { confirmedJoin: true } : {};
            // Set by the player for one tournament: a reminder, or word that it moved.
            if (row.event === 'pnm_follow_update' && /^\/hub\/poker-near-me\/tournament\//.test(row.url || '')) gateOpts.askedFor = true;
            if (needsDailyCount(entry, row.event)) {
                // Precomputed in ONE query before the loop. This used to be a
                // per-row `count: exact` awaited inside the send loop -- up to
                // BATCH_LIMIT sequential round trips competing with the same
                // TIME_BUDGET_MS that decides whether rows get requeued, which
                // undid the batching loadGateContext exists to provide.
                gateOpts.sentToday = capCounts.get(row.recipient_user_id) || 0;
            }
            const factKey = row.related_entity_id && !isAccountingPush(row) ? pushFacts.get(row.related_entity_id)?.prefKey : null;
            if (factKey) gateOpts.prefKey = factKey;
            const gate = gateDecision(entry, row.event, gateOpts);
            const holds = !gate.allowed && (gate.reason === 'quiet_hours'
                ? HELD_UNTIL_MORNING_EVENTS.has(row.event)
                : row.event === 'weekly_rakeback_credit' && gate.reason.startsWith('daily_cap_reached:'));
            // Held rows are re-claimed every minute, oldest first, and a run
            // claims at most BATCH_LIMIT. The nightly rakeback run writes about
            // 150 rows for people with no device; holding those would crowd out
            // seat offers until morning. Only a row that can be sent is held.
            if (holds && !holdable.has(row.recipient_user_id)) { suppress(row, 'no_subscription'); continue; }
            if (holds) {
                // NO next_attempt_at HERE (2026-12-11). push_outbox's CHECK
                // accounting_push_deferral_requires_typed_receipt allows a due
                // time only on a typed accounting receipt, and a weekly
                // rakeback row never has one, so this update was refused, the
                // throw below failed the WHOLE run, and every row of the batch
                // stayed 'processing', burning an attempt per requeue until
                // all of them were stranded at the attempt ceiling. The
                // released row is simply re-gated by the next run (one minute
                // later) until quiet hours or the daily cap allow it; the
                // attempt is given back each time, so waiting never exhausts it.
                const deferred = await supabase.from('push_outbox').update({
                    status: 'pending', claimed_at: null, attempts: Math.max(0, row.attempts - 1),
                    failure_reason: gate.reason,
                }).eq('id', row.id).eq('status', 'processing').eq('claimed_at', row.claimed_at).select('id');
                if (deferred.error || deferred.data?.length !== 1) throw new Error('Overnight push hold unconfirmed');
                stats.deferred += 1;
                continue;
            }
            if (!gate.allowed) { suppress(row, gate.reason); continue; }

            if (needsDailyCount(entry, row.event)) {
                capCounts.set(row.recipient_user_id, (capCounts.get(row.recipient_user_id) || 0) + 1);
            }
            if (gate.topic) row.attentionTopic = gate.topic;
            deliverable.push(row);
        }

        // One statement per distinct reason. Reasons come from a small fixed
        // vocabulary, so this is a handful of writes regardless of batch size.
        for (const [reason, ids] of suppressed) {
            try {
                const { error: suppressErr } = await supabase.from('push_outbox')
                    .update({ status: 'skipped', failure_reason: reason })
                    .in('id', ids);
                if (suppressErr) throw suppressErr;
            } catch (e) {
                // Leave them claimed; requeue_stuck_push_outbox reclaims them
                // rather than losing the rows to a bookkeeping failure.
                console.warn('[push-dispatch] suppression write failed:', e?.message || e);
                stats.skipped -= ids.length;
            }
        }

        // ---- 3c. DIGEST -----------------------------------------------------
        // Five separate banners for five new messages is not five times as
        // useful as one -- it is worse, because the user swipes the stack away
        // and learns to ignore the next one. When a single run holds several
        // notifications of the SAME type for the SAME person, send one push that
        // says how many and suppress the rest.
        //
        // The in-app bell still has every individual row: this only collapses
        // the interrupt, never the record. Rows absorbed into a digest are
        // marked `skipped` with a reason pointing at the carrier, so the
        // suppression breakdown on /admin/push-health stays honest.
        //
        // Done here rather than at enqueue time because this is the only place
        // that can see a whole burst at once -- and only over `deliverable`, so
        // a digest is never built around a carrier that is about to be gated.
        const digestGroups = new Map();
        for (const row of deliverable) {
            if (!row.event || isTournamentReminder(row) || homeIds.has(row.id)) continue;
            // New or unclassified events never silently enter a digest. Keep
            // financial, security and time-sensitive actions individually actionable.
            if (!DIGEST_SAFE.has(row.event) || row.confirmedJoin) continue;
            if (isAccountingPush(row) || row.event === 'weekly_rakeback_credit') continue;
            // Same person, same type. Invite joins also split joined from
            // requested to join (push-digest.mjs).
            const key = digestGroupKey(row);
            if (!digestGroups.has(key)) digestGroups.set(key, []);
            digestGroups.get(key).push(row);
        }

        const absorbed = new Set();
        for (const [, group] of digestGroups) {
            if (group.length < DIGEST_THRESHOLD) continue;
            // Newest row carries the digest so the deep link goes somewhere
            // current; the rest are folded into it.
            group.sort((a, b) => Date.parse(b.created_at || 0) - Date.parse(a.created_at || 0));
            const carrier = group[0];
            const rest = group.slice(1);

            // Invite joins name the players ("dudewhasup, Kurt678 And 10 More
            // Joined KINGS CLUB."); every other type keeps the counted copy.
            const label = DIGEST_LABEL[carrier.event] || 'notifications';
            const { title: digestTitle, body: digestBody, tag: digestTag } = composeDigest(group, label);

            try {
                // Update the carrier FIRST so if it fails, no absorbed rows
                // have been marked skipped yet and every row sends normally.
                const { error: carrierErr } = await supabase.from('push_outbox')
                    .update({ title: digestTitle, body: digestBody, tag: digestTag })
                    .eq('id', carrier.id);
                if (carrierErr) throw carrierErr;

                const { error: absorbErr } = await supabase.from('push_outbox')
                    .update({
                        // `skipped`, not `sent`: nothing was delivered for this
                        // row specifically, and marking it sent would inflate
                        // the delivery funnel with pushes that never existed.
                        status: 'skipped',
                        failure_reason: `digested_into:${carrier.id}`,
                    })
                    .in('id', rest.map((r) => r.id));
                if (absorbErr) throw absorbErr;

                carrier.title = digestTitle;
                carrier.body = digestBody;
                carrier.tag = digestTag;
                for (const r of rest) absorbed.add(r.id);
                stats.digested += rest.length;
            } catch (e) {
                // If the bookkeeping write fails, fall back to sending them
                // individually rather than dropping them.
                for (const r of rest) absorbed.delete(r.id);
                console.warn('[push-dispatch] digest bookkeeping failed:', e?.message || e);
            }
        }

        const optional = deliverable.filter(r => r.attentionTopic && !absorbed.has(r.id))
            .map(r => ({ id:r.id, topic:r.attentionTopic }));
        if (optional.length) {
            const decisions = await reserveOptionalPush(supabase, optional);
            for (const reason of new Set(decisions.values())) {
                const ids = [...decisions].filter(([,why]) => why === reason).map(([id]) => id);
                for (const id of ids) absorbed.add(id);
                // in-list: bounded by BATCH_LIMIT (300 UUIDs), split for PostgREST URL limits.
                for (let offset=0; offset<ids.length; offset+=75) {
                    const { error } = await supabase.from('push_outbox')
                        .update({ status:'skipped',failure_reason:reason })
                        .eq('status','processing').in('id',ids.slice(offset,offset+75));
                    if (error) throw error;
                }
                stats.skipped += ids.length;
            }
        }

        // ---- 4. Send -------------------------------------------------------
        const nowIso = new Date().toISOString();

        let ranOutOfTime = false;

        for (const row of deliverable) {
            // Folded into a digest carrier above; check BEFORE timeout so an
            // over-budget run never resurrects absorbed rows as individual pushes.
            if (absorbed.has(row.id)) continue;

            // Stop cleanly before the platform kills us. Remaining rows are
            // still `processing`; requeue_stuck_push_outbox reclaims them.
            if (Date.now() - startedAt > TIME_BUDGET_MS) {
                ranOutOfTime = true;
                if (isAccountingPush(row)) {
                    try { await releaseAccountingPush(supabase, row); stats.skipped += 1; }
                    catch { stats.failed += 1; accountingFailures += 1; }
                    continue;
                }
                // Give the attempt back. claim_push_outbox_batch already did
                // attempts = attempts + 1 for this row, but nothing was actually
                // attempted. Without the decrement a row unlucky enough to sit at
                // the tail of five consecutive over-budget runs reaches
                // attempts = MAX_ATTEMPTS and is failed permanently having never
                // been sent once. Guard `.eq('status', 'processing')` so an already
                // settled or digested row can never be overwritten back to pending.
                await supabase.from('push_outbox')
                    .update({
                        status: 'pending',
                        claimed_at: null,
                        attempts: Math.max(0, (row.attempts || 1) - 1),
                        failure_reason: 'time_budget_exhausted',
                    })
                    .eq('id', row.id)
                    .eq('status', 'processing');
                stats.skipped += 1;
                continue;
            }

            if (isAccountingPush(row)) {
                const outcome = await deliverAccountingPush(supabase, row);
                for (const key of ['sent', 'skipped', 'failed', 'deactivated', 'deferred']) stats[key] += outcome[key];
                if (outcome.uncertain) stats.failed += outcome.uncertain;
                accountingFailures += outcome.failed + outcome.uncertain;
                continue;
            }

            if (isTournamentReminder(row)) {
                const outcome = await deliverTournamentReminder(supabase, row);
                for (const key of ['sent', 'skipped', 'failed', 'deactivated']) stats[key] += outcome[key];
                if (outcome.uncertain) stats.failed += outcome.uncertain;
                continue;
            }

            const { data: subs, error: subsErr } = await supabase
                .from('push_subscriptions')
                .select(row.confirmedJoin ? SUBSCRIPTION_COLUMNS + ',device_id,created_at,rotation_revision::text' : SUBSCRIPTION_COLUMNS)
                .eq('user_id', row.recipient_user_id)
                .eq('is_active', true);

            if (subsErr) {
                // Transient DB read failure must NEVER be misclassified as
                // `no_subscription` (which permanently drops the push). Requeue
                // the row for retry on the next tick instead.
                console.warn('[push-dispatch] subscription lookup failed:', subsErr.message);
                const { error: requeueErr } = await supabase.from('push_outbox')
                    .update({ status: 'pending', claimed_at: null, failure_reason: `sub_lookup:${String(subsErr.message || 'error').slice(0, 200)}` })
                    .eq('id', row.id);
                if (requeueErr) console.warn('[push-dispatch] requeue write failed:', requeueErr.message);
                stats.failed += 1;
                continue;
            }

            let destinations = subs;
            if (!destinations || destinations.length === 0) {
                const { error: noSubErr } = await supabase.from('push_outbox')
                    .update({ status: 'skipped', failure_reason: 'no_subscription' })
                    .eq('id', row.id);
                if (noSubErr) {
                    console.warn('[push-dispatch] no_subscription write failed:', noSubErr.message);
                } else {
                    stats.skipped += 1;
                }
                continue;
            }

            // Never relay names, attribution, campaign codes, risk, actor IDs
            // or avatars for a confirmed join. Keep request actions separate.
            const notifData = row.data ?? (row.related_entity_id ? pushFacts?.get(row.related_entity_id)?.data ?? null : null);
            const payload = row.confirmedJoin ? {
                title: 'New Club Activity',
                body: 'Open Smarter Poker To View Club Joins',
                url: row.feedOff || gateCtx.get(row.recipient_user_id)?.prefs?.preferences?.club_join?.feed === false
                    ? '/hub/club-arena/' : '/hub/notifications',
                tag: 'club-join:' + row.id,
                renotify: false,
                silent: row.soundOff === true,
                data: { event: row.event, outboxId: row.id, confirmedJoin: true },
            } : {
                title: formatNotificationDisplayText(row.title, row.event, notifData),
                body: formatNotificationDisplayText(row.body, row.event, notifData),
                url: row.url,
                tag: row.tag || undefined,
                icon: row.icon_url || undefined,
                badge: row.badge_url || undefined,
                image: row.image_url || undefined,
                data: { event: row.event, outboxId: row.id },
            };

            // Dan 2026-08-30 — see EVENT_TTL_SECONDS. A seat offer dies after
            // three minutes; without this the push service holds it for a day
            // and delivers it to a phone that reconnects long after the seat
            // was given away.
            const ttl = resolveEventTtlSeconds(row);
            if (row.confirmedJoin && ttl < 1) {
                const { error } = await supabase.from('push_outbox').update({
                    status: 'skipped', failure_reason: 'join_expired',
                }).eq('id', row.id).eq('status', 'processing');
                if (error) stats.failed += 1;
                else stats.skipped += 1;
                continue;
            }
            if (row.homeDeadline && ttl < 1) {
                const { error } = await supabase.from('push_outbox').update({
                    status: 'skipped', failure_reason: 'home_offer_expired',
                }).eq('id', row.id).eq('status', 'processing');
                if (error) { stats.failed += 1; homeIncomplete = true; }
                else stats.skipped += 1;
                continue;
            }
            if (typeof ttl === 'number') {
                // `expiresAt` rides along so the service worker can close a
                // banner that outlived its offer while the device was awake —
                // the TTL only governs delivery, not what is already on screen.
                if (row.confirmedJoin) payload.data.expiresAt = row.joinDeadline;
                else payload.data.expiresAt = Date.parse(row.created_at || Date.now()) + ttl * 1000;
            }
            if (QUIET_EVENTS.has(row.event)) {
                // Replaces the banner it shares a tag with, without a second buzz.
                payload.renotify = false;
            }
            // A single request to join carries Approve / Deny. Each button only
            // opens the club's Applicants page for that request; the page asks
            // and decides under the operator's own session (push-actions.mjs).
            const joinActions = row.confirmedJoin ? null : joinRequestPushActions(row) || homeGamePushActions(row);
            if (joinActions) {
                payload.actions = joinActions.actions;
                payload.data.actionUrls = joinActions.actionUrls;
            }

            let accepted = 0;
            let lastError = null;

            // One recipient's devices go out in parallel. A slow Apple endpoint
            // must not delay that user's Android tablet, and sequential sends
            // across 100 recipients is what pushes this run past its budget.
            // DEVICE RECEIPT (2026-11-11). A reliability escalation carries a
            // per-device token so the receiving worker can prove THIS push
            // reached THIS device (src/lib/push/device-receipt.js). A mint
            // failure sends the push exactly as before, without a token.
            async function deliverToDevice(sub, payload) {
                const token = isReceiptEvent(row.event) ? await mintDeviceReceipt(supabase, row, sub) : null;
                return sendPush(sub, withDeviceReceipt(payload, row.id, token),
                    typeof ttl === 'number' ? { ttl } : undefined);
            }
            let results;
            if (row.confirmedJoin) {
                const delivery = await sendJoinAlerts(supabase, row, destinations, payload, joinOnly ? 'immediate' : 'scheduled', sendPush);
                const { data: saved, error } = await supabase.from('push_outbox').update({
                    status: delivery.status, failure_reason: delivery.reason,
                    ...(delivery.status === 'sent' ? { sent_at: new Date().toISOString() } : {}),
                }).eq('id', row.id).eq('status', 'processing').eq('claimed_at', row.claimed_at).select('id');
                if (error || saved?.length !== 1) stats.failed += 1;
                else stats[delivery.status] += 1;
                destinations = delivery.attempts.map(a => a.sub);
                results = delivery.attempts.map(a => a.result);
            } else {
                results = await Promise.all(destinations.map(sub => deliverToDevice(sub, payload)));
            }

            await Promise.all(results.map(async (result, i) => {
                const sub = destinations[i];
                if (result.ok) {
                    accepted += 1;
                    const success = supabase.from('push_subscriptions')
                        .update({ last_used_at: nowIso, failure_count: 0, last_failure_reason: null })
                        .eq('id', sub.id);
                    if (row.confirmedJoin) {
                        const ack = await success.eq('user_id', row.recipient_user_id).eq('rotation_revision', sub.rotation_revision).select('id');
                        if (ack.error || ack.data?.length !== 1) return;
                    } else await success;
                    // Accepted is not shown: a subscription that never sends a
                    // receipt again is retired here (src/lib/push/receipt-gap.mjs).
                    if (await notePushAccepted(supabase, sub)) stats.deactivated += 1;
                    return;
                }
                lastError = result.error;
                if (result.expired) {
                    const retirement = supabase.from('push_subscriptions')
                        .update({
                            is_active: false,
                            last_failure_reason: `expired_${result.statusCode || 410}`,
                            updated_at: nowIso,
                        })
                        .eq('id', sub.id);
                    if (row.confirmedJoin) {
                        const ack = await retirement.eq('user_id', row.recipient_user_id).eq('rotation_revision', sub.rotation_revision).select('id');
                        if (ack.error) stats.failed += 1;
                        else if (ack.data?.length === 1) stats.deactivated += 1;
                    } else {
                        await retirement;
                        stats.deactivated += 1;
                    }
                    return;
                }
                if (row.confirmedJoin) return; // An uncertain outcome cannot retire a device.
                // Shared with deliverPushNow so the two delivery paths cannot
                // drift. This copy previously incremented failure_count and
                // never acted on it, so a permanently-failing endpoint was
                // retried on every run forever -- and since the DB mirror
                // trigger makes THIS the dominant path, the retirement logic
                // was effectively dead.
                if (await recordSendFailure(supabase, sub.id, result, nowIso)) {
                    stats.deactivated += 1;
                }
            }));

            if (row.confirmedJoin) continue;
            if (accepted > 0) {
                stats.sent += 1;
                const { error: sentErr } = await supabase.from('push_outbox')
                    .update({ status: 'sent', sent_at: new Date().toISOString(), failure_reason: null })
                    .eq('id', row.id);
                if (sentErr) {
                    console.warn('[push-dispatch] sent-status write failed (retrying once):', sentErr.message);
                    const { error: retrySentErr } = await supabase.from('push_outbox')
                        .update({ status: 'sent', sent_at: new Date().toISOString(), failure_reason: null })
                        .eq('id', row.id);
                    if (retrySentErr) console.error('[push-dispatch] sent-status retry failed:', retrySentErr.message);
                }
            } else if ((row.attempts || 1) >= MAX_ATTEMPTS) {
                stats.failed += 1;
                const { error: failErr } = await supabase.from('push_outbox')
                    .update({ status: 'failed', failure_reason: String(lastError || 'all endpoints failed').slice(0, 300) })
                    .eq('id', row.id);
                if (failErr) console.warn('[push-dispatch] failed-status write failed:', failErr.message);
            } else {
                // Back to pending -- the next run retries. attempts was already
                // incremented inside claim_push_outbox_batch().
                stats.failed += 1;
                const { error: pendingErr } = await supabase.from('push_outbox')
                    .update({ status: 'pending', claimed_at: null, failure_reason: String(lastError || 'retry').slice(0, 300) })
                    .eq('id', row.id);
                if (pendingErr) console.warn('[push-dispatch] pending-status write failed:', pendingErr.message);
            }
        }

        const note = [joinPrefsMissing && 'club_join_preferences_unavailable', emailIncomplete && emailReason, homeIncomplete && 'home_alert_pending', turnedOffUnconfirmed && 'turned_off_unconfirmed', messagesIncomplete && 'satellite_message_pending', ranOutOfTime && 'time_budget_exhausted', routing.pending > 0 && 'operational_inbox_pending',
            accountingFailures > 0 && `accounting_delivery_incomplete:${accountingFailures}`,
            stats.deferred > 0 && `accounting_deferred:${stats.deferred}`].filter(Boolean).join(' ');
        await finish(note || null);
        // Neither an unresolved operational destination nor an uncertain
        // accounting receipt may be reported as a healthy dispatcher result.
        const incomplete = (joinOnly && stats.failed > 0) || routing.pending > 0 || accountingFailures > 0 || emailIncomplete || messagesIncomplete || homeIncomplete || joinPrefsMissing || turnedOffUnconfirmed;
        return { ok: !incomplete, ...stats, slot };
}

export default withCronHealth('push-dispatch', handler);
