/**
 * smsBackupNotices.mjs -- THE ONE REVIEWED LIST of notices that fall back to a
 * text message when no device showed them (2026-12-11).
 *
 * Read by src/lib/push/sms-backup.mjs, which the existing push dispatcher
 * (pages/api/cron/push-dispatch.js) runs on every pass. The database side is
 * Club Arena migration 20261211142733_notice_sms_backup_and_push_receipt_gap:
 * it receives RULES as p_rules, so this file is the only place the list lives.
 *
 * WHEN A NOTICE QUALIFIES (decided in SQL, fn_notice_sms_backup_candidates):
 *   * no device could be reached (outbox skipped `no_subscription`, or failed
 *     after every attempt), or
 *   * the push was sent WITH a per-device receipt and no device recorded
 *     `displayed` within WAIT_MINUTES. A push sent without a receipt is never
 *     texted: no proof is not proof of absence. Per-device receipts for these
 *     events come from the push-proof lane's mint allowlist (device-receipt.js
 *     / fn_mint_push_receipt); until an event is on it, only undeliverable
 *     pushes of that event fall back to SMS.
 *   * never if the person already read it in the bell, never older than
 *     MAX_AGE_MINUTES (a backlog or backfill is not texted).
 *
 * CONSENT (decided in sms-backup.mjs): a verified phone (profiles.phone_verified),
 * notification_preferences.sms_enabled not switched off (the Twilio STOP
 * webhook writes false), mute_all off, the person's own per-type push choice
 * for this event on, and outside quiet hours (their own window if they set
 * one, otherwise DEFAULT_QUIET_HOURS). Carrier-refused numbers are refused by
 * sendSms's suppression check. At most one text per notice, ever, and at most
 * DAILY_CAP per person per rolling 24 hours.
 *
 * WHY 5 MINUTES. Inline delivery reaches an awake phone in seconds and its
 * service worker acknowledges within the same second; the dispatcher runs
 * every minute and retries a transient provider failure on each pass, so five
 * minutes is five retry passes. Waiting longer makes an operator learn of a
 * join request late; waiting less texts people whose phone was merely asleep
 * through one retry. A sent push is measured from sent_at, not created_at.
 */

import { DEFAULT_QUIET_HOURS } from '../lib/push/push-prefs.js';

export const WAIT_MINUTES = 5;
export const MAX_AGE_MINUTES = 60;
export const DAILY_CAP = 3;
export const CANDIDATE_LIMIT = 50;

// America/Chicago is the platform's home zone; a person's own quiet window
// (notification_preferences.quiet_hours_*) always wins over this default.
// One default for texts and pushes.
export { DEFAULT_QUIET_HOURS };

/**
 * event -> { min_amount?: number }. min_amount is compared with the notice's
 * data.amount (chips); a rule with a minimum never texts a notice that has no
 * amount.
 */
export const RULES = Object.freeze({
    // A missing push receipt is not proof of a missed membership alert.
    // Signups and confirmed joins never generate a second alert by SMS.
    // A player asked to join an operator's club. No producer writes this
    // event yet; listed so the producer only has to emit it.
    club_join_request: Object.freeze({}),
    // A large chip transfer was received. No producer writes this event yet.
    chip_transfer_received: Object.freeze({ min_amount: 500 }),
    // A tournament prize was paid into the wallet (fn tournament settlement).
    // Freeroll min-cashes of a few chips are not worth a text.
    tournament_cash: Object.freeze({ min_amount: 25 }),
    // A player reached four verified referrals, or asked to be a 40% Agent.
    // Each is written once per player, to the club owner (Dan, 2026-12-23).
    referral_agent_goal_reached: Object.freeze({}),
    agent_upgrade_request: Object.freeze({}),
});

export function smsBackupBody(row) {
    const title = String(row?.title || 'You have a new Smarter.Poker notice').replace(/\s+/g, ' ').trim();
    const body = String(row?.body || '').replace(/\s+/g, ' ').trim();
    const path = typeof row?.url === 'string' && row.url.startsWith('/') ? row.url : '/hub';
    const text = `Smarter.Poker: ${title}${body && body !== title ? ` - ${body}` : ''}`;
    const link = ` https://smarter.poker${path}`;
    const tail = ' Reply STOP to opt out.';
    const room = 300 - link.length - tail.length;
    return `${text.length > room ? `${text.slice(0, room - 3)}...` : text}${link}${tail}`;
}

export default { WAIT_MINUTES, MAX_AGE_MINUTES, DAILY_CAP, CANDIDATE_LIMIT, DEFAULT_QUIET_HOURS, RULES, smsBackupBody };
