/**
 * CRON: /api/cron/signup-welcome-back
 * Schedule: hourly (registered in scripts/openclaw-cron-dispatcher.py)
 *
 * Welcome-back chips (Dan, 2026-11-04): every real player who signed up 24+
 * hours ago and has not played a hand is paid 25 free chips from the Midway
 * Union promo wallet and told by push, email and text.
 *
 * Only for players who have never received a chip (Dan, 2026-11-14): anyone
 * ever sent chips by an agent, a club, the union or any system is skipped
 * (fn_sp_player_has_received_chips, migration 20261114163112).
 *
 * The database pays and raises the push (fn_sp_signup_welcome_back_run, Club
 * Arena migration 20261104145956, idempotent per player); this route sends the
 * email through Resend and the text through Twilio and records each channel's
 * receipt. A player with no phone on file gets no text, as Dan expects.
 *
 * Tournament Arena relaunch (Dan, 2026-11-05): after the welcome-back run this
 * route also sends the one-time relaunch email and text to every real player
 * (src/lib/tournamentRelaunch/notice.mjs). Receipts live in sp_relaunch_awards,
 * so once every player has been reached that step is a no-op.
 *
 * Player announcements (Dan, 2026-11-05): then it sends the email and text for
 * every owner announcement made with public.fn_sp_announce
 * (src/lib/playerAnnouncements/notice.mjs). Receipts live in
 * sp_player_announcement_recipients. These ride this schedule because CLAUDE.md
 * section 11 forbids a net-new cron route.
 *
 * This is a promotion on a clock, not a repair job: the schedule is the product.
 *
 * Auth: Bearer <CRON_SECRET>. `?limit=N` caps the players paid in one run.
 */

import { createClient } from '../../../src/lib/supabaseServerClient';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { withCronHealth } from '../../../src/lib/cronHealth';
import { authorizedAlert } from '../../../src/lib/operationalAlerts.mjs';
import { sendBulkEmail as bulkEmail, sendSms as textMessage } from '../../../src/lib/dailyDigest/delivery.mjs';
import { runWelcomeBack } from '../../../src/lib/welcomeBack/run.mjs';
import { runRelaunchNotice } from '../../../src/lib/tournamentRelaunch/notice.mjs';
import { runPlayerAnnouncements } from '../../../src/lib/playerAnnouncements/notice.mjs';
import { defaultSendLifecycleEmail, runLifecycleRetention } from '../../../src/lib/promoCampaigns/lifecycleEngine.mjs';
import { createPromoLimit } from '../../../src/lib/promoCampaigns/promoLimit.mjs';
import { runLowChipsNotices } from '../../../src/lib/promoCampaigns/lowChipsNotice.mjs';
import { runOrganicWelcomeDrip } from '../../../src/lib/seo/organicWelcomeDripRunner.mjs';
import { notify as notifyPlayer } from '../../../src/lib/notify';
import { runAcademyRetentionReminders } from '../../../src/lib/academy/retentionReminderRunner.mjs';
import { runJoinClubReminder } from '../../../src/lib/hub/joinClubReminder.mjs';
import { runKingsClubInviteOffers } from '../../../src/lib/acquisition/kingsClubInviteOffers.mjs';
import { runStep2AbandonmentRecovery } from '../../../src/lib/acquisition/step2Recovery.mjs';
import { runTicketQueueReconcileAndAlerts } from '../../../src/lib/acquisition/ticketQueueReconcile.mjs';
import { recordFunnelHealth, withLowChipsHealth, withQuietFeatures } from '../../../src/lib/acquisition/funnelHealthAlerts.mjs';
import { emailReferralVerification } from '../../../src/lib/referrals/verificationEmail.mjs';
import { runKingsClubAdOfferSweep } from '../../../src/lib/acquisition/kingsClubAdOfferPayout.mjs';

export const config = { maxDuration: 300 };

async function handler(req, res) {
    if (req.method !== 'GET' && req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });
    // Header only, constant time; an unset CRON_SECRET refuses everyone.
    if (!authorizedAlert(req, process.env.CRON_SECRET)) return res.status(401).json({ error: 'Unauthorized' });

    const startedAt = Date.now();
    // 60 disbursements measured at 35-320 ms each stay well inside the
    // database function's own statement budget.
    const limit = Math.max(1, Math.min(Number(req.query?.limit) || 50, 60));
    try {
        const sb = createClient();
        // One promotional message a player a day (2026-12-25). Every sender below
        // gets these transports, never the real ones, so none has to remember.
        // The chip notices claim in the database themselves (fn_low_chips_claim).
        const promoLimit = createPromoLimit(sb, { sendEmail: bulkEmail, sendSms: textMessage, notify: notifyPlayer });
        const { sendEmail: sendBulkEmail, sendSms, notify } = promoLimit;
        const { sendEmail: sendLifecycleEmail } = createPromoLimit(sb, { sendEmail: defaultSendLifecycleEmail, sendSms: textMessage, notify: notifyPlayer, summary: promoLimit.summary });
        const summary = await runWelcomeBack(sb, { limit, sendEmail: sendBulkEmail, sendSms, log: (m) => console.log(m) });

        // One-time relaunch notice. Its own try: a relaunch failure must never
        // turn a good welcome-back run red, and the receipts make it resumable.
        let relaunch = null;
        try {
            relaunch = await runRelaunchNotice(sb, { sendEmail: sendBulkEmail, sendSms, log: (m) => console.log(m), deadline: startedAt + 220_000 });
        } catch (e) {
            relaunch = { error: String(e?.message || e) };
            console.error('[tournament-relaunch]', relaunch.error);
        }

        // Owner announcements. Same rule: resumable, never turns the run red.
        let announcements = null;
        try {
            announcements = await runPlayerAnnouncements(sb, { sendEmail: sendBulkEmail, sendSms, log: (m) => console.log(m), deadline: startedAt + 245_000 });
        } catch (e) {
            announcements = { error: String(e?.message || e) };
            console.error('[player-announcements]', announcements.error);
        }

        // Idempotent Day-0 organic activation welcome drip + Phase B Day-1 behavioral
        // activation nudge + Phase C Day-3 unverified VIP urgency + Phase D upcoming
        // saved series event reminders (with non-blocking Web Push mirror via notify)
        // + Phase E Day-7/Day-21 habit digests + Phase F Day-25 VIP trial graduation
        // (single bounded user pass, zero net-new crons).
        // Isolated try/catch: never turns signup-welcome-back red.
        let organicDrip = null;
        try {
            const sendSeriesReminderPush = async ({ userId, title, body, url, spotId }) => {
                const res = await notify(sb, {
                    userId,
                    type: 'tournament_starting',
                    title,
                    body,
                    url,
                    tag: spotId ? `series-reminder:${spotId}` : undefined,
                    data: { spotId: spotId || null, source: 'organic_drip_series_reminder' },
                });
                const pushSkipped = Boolean(res?.push?.skipped);
                const deliveredOrQueued = Boolean(res?.push?.sent || res?.push?.outboxId);
                return {
                    ok: deliveredOrQueued && !pushSkipped,
                    skipped: pushSkipped,
                    reason: res?.push?.reason || null,
                };
            };
            organicDrip = await runOrganicWelcomeDrip(sb, {
                sendEmail: sendBulkEmail,
                sendPush: sendSeriesReminderPush,
                maxSends: 20,
                maxDay1Sends: 20,
                maxDay3Sends: 20,
                maxDay7Sends: 20,
                maxDay21Sends: 20,
                maxDay25VipSends: 20,
                maxReminderSends: 20,
                windowHours: 48,
                day1MinHours: 20,
                day1MaxHours: 96,
                day3MinHours: 68,
                day3MaxHours: 168,
                day7MinHours: 144,
                day7MaxHours: 336,
                day21MinHours: 480,
                day21MaxHours: 576,
                day25VipMinHours: 576,
                day25VipMaxHours: 696,
                reminderLeadHours: 24,
                deadline: startedAt + 265_000,
                log: (m) => console.log(m),
            });
        } catch (e) {
            organicDrip = { error: String(e?.message || e) };
            console.error('[organic-welcome-drip]', organicDrip.error);
        }

        // Daily player retention lifecycle triggers (16:00 UTC, max once per 20h).
        // Isolated try/catch: never turns signup-welcome-back red.
        let lifecycle = null;
        try {
            if (new Date().getUTCHours() === 16) {
                lifecycle = await runLifecycleRetention(sb, {
                    dryRun: false,
                    dailyGate: true,
                    sendEmailFn: sendLifecycleEmail,
                    sendSmsFn: sendSms,
                    deadline: startedAt + 290_000,
                });
            } else {
                lifecycle = { skipped: true, reason: 'outside_16h_utc_window' };
            }
        } catch (e) {
            lifecycle = { error: String(e?.message || e) };
            console.error('[lifecycle-retention]', lifecycle.error);
        }

        // Out of chips or very low (2026-12-24): one email, text and push to
        // re-up or deposit. Every hour, so a bust is caught the same day; the
        // database hands out each notice once. `?lowChipsDry=1` only counts.
        // Isolated try/catch: never turns signup-welcome-back red.
        let lowChips = null;
        try {
            lowChips = await runLowChipsNotices(sb, {
                dryRun: req.query?.lowChipsDry === '1',
                notifyFn: notifyPlayer,
                deadline: startedAt + 291_000,
            });
        } catch (e) {
            lowChips = { error: String(e?.message || e) };
            console.error('[low-chips]', lowChips.error);
        }

        // Poker Academy evening reminders (2026-12-05): a streak that ends
        // tonight or Mistake Vault cards that are due. Acts only from 17:00 to
        // 21:59 America/Chicago, at most one reminder per player per Academy
        // day, at most 500 per run. Rides this schedule because CLAUDE.md
        // section 11 forbids a new one. `?academyDry=1` counts without sending.
        // Isolated try/catch: never turns signup-welcome-back red.
        let academyReminders = null;
        try {
            academyReminders = await runAcademyRetentionReminders(sb, {
                notify,
                cap: 500,
                dryRun: req.query?.academyDry === '1',
                deadline: startedAt + 292_000,
                log: (m) => console.log(m),
            });
        } catch (e) {
            academyReminders = { error: String(e?.message || e) };
            console.error('[academy-reminders]', academyReminders.error);
        }

        // Phase 24: KINGS CLUB 25-chip invite offers (auto-claim for any invited
        // player who joined via any door + one-time branded Resend email & SMS).
        // Rides this hourly schedule (zero net-new crons). Isolated try/catch.
        let kingsClubInvites = null;
        try {
            kingsClubInvites = await runKingsClubInviteOffers(sb, {
                sendEmail: sendBulkEmail,
                sendSms,
                push: promoLimit.push,
                log: (m) => console.log(m),
                deadline: startedAt + 295_000,
            });
        } catch (e) {
            kingsClubInvites = { error: String(e?.message || e) };
            console.error('[kings-club-invites]', kingsClubInvites.error);
        }

        // Step-2 abandonment recovery email (2026-12-19): one-time personal nudge
        // for club-invited OAuth users who paused before picking Poker Alias + Avatar.
        // Rides this existing hourly schedule (zero net-new crons). Isolated try/catch.
        let step2Recovery = null;
        try {
            step2Recovery = await runStep2AbandonmentRecovery(sb, {
                sendEmail: sendBulkEmail,
                log: (m) => console.log(m),
                deadline: startedAt + 297_000,
            });
        } catch (e) {
            step2Recovery = { error: String(e?.message || e) };
            console.error('[step2-recovery]', step2Recovery.error);
        }

        // One bell reminder, once ever, on day three, for a new player with no
        // club (2026-12-22). No email, no text. Isolated try/catch.
        let joinClub = null;
        try {
            joinClub = await runJoinClubReminder(sb, { push: promoLimit.push, deadline: startedAt + 297_500 });
        } catch (e) {
            joinClub = { error: String(e?.message || e) };
            console.error('[join-club-reminder]', joinClub.error);
        }

        // A referral pays only after the friend verifies their phone and email
        // (2026-12-22): tell the friend, and the referrer whose bonus waits. The
        // database picks who, once each, 9 AM to 11 PM Central. Isolated try/catch.
        let referralVerification = null;
        try {
            const { data: told, error: tellErr } = await sb.rpc('fn_send_referral_verification_reminders');
            if (tellErr) throw tellErr;
            referralVerification = { ...told, ...await emailReferralVerification(sb, { sendEmail: sendBulkEmail, deadline: startedAt + 297_800 }) };
        } catch (e) {
            referralVerification = { error: String(e?.message || e) };
            console.error('[referral-verification]', referralVerification.error);
        }

        // December signup chips owed for 48 hours are named to the club owner, once
        // per player (2026-12-24). The database picks who, 9 AM to 11 PM Central,
        // and pays nothing: the player's own app open does. Isolated try/catch.
        let owedChipsNotice = null;
        try {
            const { data: named, error: namedErr } = await sb.rpc('fn_tell_owners_about_owed_signup_chips');
            if (namedErr) throw namedErr;
            owedChipsNotice = { named: Number(named || 0) };
        } catch (e) {
            owedChipsNotice = { error: String(e?.message || e) };
            console.error('[owed-signup-chips]', owedChipsNotice.error);
        }

        // Kings Club paid ad offer auto-payout sweep (2026-12-20):
        //   1. Expires unused 35-chip promo tickets past 30 days (returns 35 chips to Midway Union promo wallet).
        //   2. Retries pending verified (phone + email) ad offers that waited on club join or freeze.
        //   3. Sends 45-min verification nudges (SMS/email), Day 23/28 ticket expiry warnings,
        //      24h first-hand activation nudges, and runs the silent auto-payout stall canary.
        // Rides this existing hourly schedule (zero net-new crons). Isolated try/catch.
        // Before the health record below, so an alert covers every sender of this run.
        let kingsClubAdOffers = null;
        try {
            // sendBulkEmail delegates to dailyDigest/delivery.mjs which requires `to` to be an array.
            const sendAdOfferBulkEmail = (opts = {}) => sendBulkEmail({
                ...opts,
                to: Array.isArray(opts.to) ? opts.to : (opts.to ? [opts.to] : []),
            });
            kingsClubAdOffers = await runKingsClubAdOfferSweep(sb, {
                sendEmail: sendAdOfferBulkEmail,
                sendSms,
                notify,
                log: (m) => console.log(m),
            });
        } catch (e) {
            kingsClubAdOffers = { error: String(e?.message || e) };
            console.error('[kings-club-ad-offers]', kingsClubAdOffers.error);
        }

        // Authoritative ticket-queue reconciliation + silent-failure funnel health
        // alerts (2026-12-20): syncs club_joined/phone_verified/first_hand_played and
        // records a production alert while CAPI delivery or 24h lead follow-ups stall.
        // Rides this existing hourly schedule (zero net-new crons). Isolated try/catch.
        let funnelReconcile = null;
        try {
            funnelReconcile = await runTicketQueueReconcileAndAlerts(sb, {
                recordHealthFn: async (funnel) => {
                    const health = await withQuietFeatures(sb, funnel);
                    return recordFunnelHealth(sb, withLowChipsHealth(health, lowChips, promoLimit.summary));
                },
            });
        } catch (e) {
            funnelReconcile = { error: String(e?.message || e) };
            console.error('[funnel-reconcile]', funnelReconcile.error);
        }

        let leadAdNameSync = null;
        try {
            const { data: syncData, error: syncErr } = await sb.rpc('fn_sync_meta_lead_intake_ad_names');
            leadAdNameSync = syncErr ? { error: syncErr.message } : (syncData || { syncedFromContacts: 0 });
        } catch (e) {
            leadAdNameSync = { error: String(e?.message || e) };
            console.error('[meta-lead-ad-name-sync]', leadAdNameSync.error);
        }

        // A player the promotion could not pay is an incident, not a success:
        // non-200 lets the dispatcher count it and page after three failed
        // hours. It pages for an empty promo wallet (nobody can be paid) and
        // for a player who FIRST failed this run; one stuck player seen every
        // hour is reported in the digest under Could Not Be Paid instead, so
        // the pager does not become a permanent alarm anyone learns to mute.
        if (summary.wallet_empty || summary.failed_new > 0) {
            const why = summary.wallet_empty ? 'Midway Union promo wallet cannot fund the chips' : `${summary.failed_new} player(s) could not be paid`;
            return res.status(503).json({ success: false, error: why, ...summary, relaunch, announcements, lifecycle, lowChips, organicDrip, academyReminders, kingsClubInvites, step2Recovery, joinClub, referralVerification, owedChipsNotice, funnelReconcile, leadAdNameSync, kingsClubAdOffers, promoLimit: promoLimit.summary });
        }
        return res.status(200).json({ success: true, ...summary, relaunch, announcements, lifecycle, lowChips, organicDrip, academyReminders, kingsClubInvites, step2Recovery, joinClub, referralVerification, owedChipsNotice, funnelReconcile, leadAdNameSync, kingsClubAdOffers, promoLimit: promoLimit.summary });
    } catch (err) {
        reportApiError(err, req);
        console.error('[signup-welcome-back]', err?.message || err);
        return res.status(500).json({ success: false, error: String(err?.message || err) });
    }
}

export default withCronHealth('signup-welcome-back', handler);
