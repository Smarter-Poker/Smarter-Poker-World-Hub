/**
 * The one set of rules every promotional message passes, whoever sends it:
 * when it may go out, whether this person said stop, and, for a text, whether
 * they ever said yes. promoLimit.mjs asks here before each send; no sender
 * carries its own copy.
 *
 * Verification codes, receipts and anything else a player just asked for do not
 * come here at all, so nothing in this file can hold one back.
 */
export const SEND_FROM_HOUR = 9;
export const SEND_UNTIL_HOUR = 20;
const DEFAULT_TZ = 'America/Chicago';
const DAY_MS = 86_400_000;
/** The opt-in promises "up to 2 texts a month" (src/config/lowChipTexts.mjs). */
export const PROMO_TEXTS_PER_30_DAYS = 2;

/** 9 AM to 8 PM on the given clock, Chicago when none is known. */
export function inSendHours(timezone, now = new Date()) {
    const hourIn = (timeZone) => Number(new Intl.DateTimeFormat('en-US', { hour: 'numeric', hourCycle: 'h23', timeZone }).format(now));
    let hour;
    try { hour = hourIn(timezone || DEFAULT_TZ); } catch { hour = hourIn(DEFAULT_TZ); }
    return hour >= SEND_FROM_HOUR && hour < SEND_UNTIL_HOUR;
}

/** The latest moment inside the hours that is not after `at`: a scheduled promotion is never late, and never at night. */
export function latestSendTime(at) {
    const time = new Date(at);
    while (!inSendHours(null, time)) time.setTime(time.getTime() - 15 * 60_000);
    return time;
}

/** "Weekly Wire only" and an unfinished snooze both mean no promotions. */
export function isSourceSuppressedForLifecycle(source, nowMs = Date.now()) {
    const clean = String(source || '').trim();
    if (clean === 'pref:wire_only') return true;
    if (!clean.toLowerCase().startsWith('snooze:')) return false;
    const raw = clean.slice('snooze:'.length).trim();
    const until = /^\d{10,13}$/.test(raw) ? Number(raw) * (raw.length === 10 ? 1000 : 1) : Date.parse(raw);
    return Number.isFinite(until) && until > nowMs;
}

/** A text always says how to stop it. */
export function ensureSmsStopFooter(rawSms) {
    const trimmed = String(rawSms || '').replace(/\s+/g, ' ').trim();
    if (!trimmed) return '';
    if (/\bstop\b/i.test(trimmed)) return trimmed.slice(0, 480);
    return `${trimmed} Reply STOP to opt out.`.slice(0, 480);
}

/** How newsletter_subscribers names a phone: the key the STOP webhook writes. */
export function smsSubscriberKey(phone) {
    const digits = String(phone || '').replace(/\D/g, '');
    return digits ? `sms:+${digits.length === 10 ? '1' : ''}${digits}` : null;
}

/** Responsible gaming, as fn_chip_notice_block reads it: excluded, cooling off, or any limit of their own. */
export const PLAY_LIMIT_COLUMNS = 'self_excluded_until, cooling_off_until, daily_deposit_limit, weekly_deposit_limit, monthly_deposit_limit, daily_loss_limit';
export function hasPlayLimit(row, nowMs = Date.now()) {
    if (!row) return false;
    return [row.self_excluded_until, row.cooling_off_until].some((until) => Date.parse(until || '') > nowMs)
        || [row.daily_deposit_limit, row.weekly_deposit_limit, row.monthly_deposit_limit, row.daily_loss_limit].some((limit) => limit != null);
}

async function rows(query, what) {
    const { data, error } = await query;
    if (error) throw new Error(`${what}: ${error.message}`);
    return Array.isArray(data) ? data : data ? [data] : [];
}

/**
 * When this player said yes to promotional texts, in ms, or null.
 *
 * Signing up is not a yes: the terms ask for a "Separate Opt-In" for promotional
 * messages (pages/terms.js). Two places record one: the choice in settings
 * (player_text_choices, for the phone it was made on) and the player survey
 * ("May We Text You About Offers And New Features?").
 */
export async function textPermissionAt(sb, userId) {
    const [choice, survey] = await Promise.all([
        sb.rpc('fn_player_text_choice', { p_user: userId, p_topic: 'low_chips' }),
        rows(sb.from('player_profile_survey').select('sms_opt_in, consent_at').eq('user_id', userId).limit(1), 'player_profile_survey'),
    ]);
    if (choice.error) throw new Error(`fn_player_text_choice: ${choice.error.message}`);
    const times = [];
    if (choice.data?.opted_in === true) times.push(Date.parse(choice.data.chosen_at || ''));
    // A later "no" in settings beats an earlier yes in the survey.
    const saidNoAt = choice.data?.chosen_at && choice.data.phone_verified === true && choice.data.opted_in !== true ? Date.parse(choice.data.chosen_at) : 0;
    if (survey[0]?.sms_opt_in === true && Date.parse(survey[0].consent_at || '') > saidNoAt) times.push(Date.parse(survey[0].consent_at));
    const known = times.filter(Number.isFinite);
    return known.length ? Math.max(...known) : null;
}

/** Has this player had the month's promotional texts, whichever sender sent them? Throws when unreadable. */
export async function textsUsedUp(sb, userId, now = new Date()) {
    const since = new Date(now.getTime() - 30 * DAY_MS).toISOString();
    const sent = await rows(sb.from('low_chip_notices').select('id').eq('user_id', userId).gte('created_at', since).eq('channels->>sms', 'sent').limit(PROMO_TEXTS_PER_30_DAYS), 'low_chip_notices');
    return sent.length >= PROMO_TEXTS_PER_30_DAYS;
}

/**
 * Why this promotional message may not reach this player, or null when it may.
 * Throws when a choice cannot be read: the caller then waits, it does not guess.
 *
 * `onlyRealChoices` (the $1 VIP offer, Dan 2026-12-31: every account without VIP).
 * marketing_enabled is created false for everybody, no settings page has ever
 * offered it, and turning on push creates the row, so on its own it skipped
 * exactly the players whose phones can ring. Every real stop also leaves its
 * own row, and those are still kept: an unsubscribe, a complaint, Weekly Wire
 * only, a snooze. A bounced address is a dead mailbox, not a choice: no email,
 * but the message and the notice still go.
 */
export async function promoRefusal(sb, { channel, userId, email = null, phone = null, now = new Date(), onlyRealChoices = false }) {
    const address = String(email || '').trim();
    const smsKey = channel === 'sms' ? smsSubscriberKey(phone) : null;
    const names = channel === 'sms' ? [smsKey] : [...new Set([address, address.toLowerCase()])];
    const subscriber = () => sb.from('newsletter_subscribers').select('email, is_active, source');
    const skipNames = channel === 'push' && !onlyRealChoices;
    const [prefs, stopped, byName, byUser, limits] = await Promise.all([
        rows(sb.from('notification_preferences').select('mute_all, marketing_enabled, email_enabled, sms_enabled, updated_at').eq('user_id', userId).limit(1), 'notification_preferences'),
        rows(sb.from('email_preferences').select('unsubscribed_at').eq('user_id', userId).limit(1), 'email_preferences'),
        skipNames || !names[0] ? [] : rows(subscriber().in('email', names.slice(0, 2)).limit(20), 'newsletter_subscribers'),
        channel === 'sms' ? [] : rows(subscriber().eq('user_id', userId).limit(20), 'newsletter_subscribers'),
        rows(sb.from('responsible_gaming_limits').select(PLAY_LIMIT_COLUMNS).eq('user_id', userId).limit(1), 'responsible_gaming_limits'),
    ]);
    const pref = prefs[0] || {};
    if (pref.mute_all === true) return 'muted';
    if (hasPlayLimit(limits[0], now.getTime())) return 'self-excluded or has a play limit';
    const off = (row) => row.is_active === false || isSourceSuppressedForLifecycle(row.source, now.getTime());

    if (channel === 'sms') {
        if (!smsKey) return 'no phone';
        if (byName.some(off)) return 'replied STOP';
        const yes = await textPermissionAt(sb, userId);
        if (yes === null) return 'no permission for promotional texts';
        // The column is created false for everybody, so false only counts when it was set after the yes.
        if (pref.sms_enabled === false && Date.parse(pref.updated_at || '') > yes) return 'texts turned off';
        return await textsUsedUp(sb, userId, now) ? 'two texts this month already' : null;
    }
    if (pref.marketing_enabled === false && !onlyRealChoices) return 'marketing off';
    const stop = (row) => off(row) && !(onlyRealChoices && channel === 'push' && row.source === 'resend_bounce');
    if (stopped[0]?.unsubscribed_at || [...byName, ...byUser].some(stop)) return 'unsubscribed';
    if (channel === 'email') return !address ? 'no email' : pref.email_enabled === false ? 'email turned off' : null;
    return null;
}
