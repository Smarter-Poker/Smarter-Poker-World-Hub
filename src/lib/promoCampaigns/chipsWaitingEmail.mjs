/**
 * "Your 25 Free Chips Are Waiting", by email (words approved by Dan, 2027-01-01).
 *
 * Who: a real new player still owed the free 25 chips who has everything but the
 * phone step. Facebook signups first (their bell notice, verifyForChips.mjs, rang
 * no phone: 29 told, none with phone alerts on), then every other signup.
 *
 * WHY IT READS THE TABLES. fn_signup_chips_waiting_on_verification lists a player
 * once, until the bell notice is written, and only Facebook players, so it cannot
 * say who is still waiting afterwards. chipsStillOwed() below is the same test on
 * the same rows, asked again at the moment of sending. It only decides who hears
 * about it: fn_ca_signup_bonus decides who is paid.
 *
 * Once ever for each player. The receipt is low_chip_notices, its own stage
 * (promoLimit.mjs), claimed before the email leaves: a crash is one missed email,
 * never two. 9 AM to 8 PM Central, and every unsubscribe is kept by the gate.
 */
import { isRealHumanSignup } from '../acquisition/ownerNewUserAlert.mjs';
import { DECEMBER_SIGNUP_FROM, DECEMBER_SIGNUP_TO } from '../decemberSignupChips.mjs';
import { POSTAL_ADDRESS } from '../email/postalAddress.mjs';
import { PRESENCE_WINDOW_MS } from '../presenceHeartbeat.mjs';
import { WELCOME_BACK_FROM } from '../welcomeBack/run.mjs';
import { inSendHours } from './sendRules.mjs';
import { VERIFY_FOR_CHIPS_STAGE, VERIFY_PAGE } from './verifyForChips.mjs';

const SITE = 'https://smarter.poker';
const SUPPORT_LINE = '708-886-3172';
const MINUTE = 60_000;
const DAY = 86_400_000;
/** The free 25 window, from the one file that holds it. */
export const FREE_CHIPS_FROM = new Date(DECEMBER_SIGNUP_FROM).toISOString();
export const FREE_CHIPS_UNTIL = new Date(DECEMBER_SIGNUP_TO).toISOString();
/** A Facebook signup holding a reserved 25 counts from here, as in the bell notice. */
const FACEBOOK_FROM = '2026-12-19T06:00:00Z';
/** Facebook hears with its bell notice; anybody else is given a day to finish alone. */
const WAIT = Object.freeze({ facebook: 15 * MINUTE, other: DAY });

export const CHIPS_WAITING_STAGE = 'chips_waiting';
/** One later reminder. OFF: Dan has not seen these words. Nothing is read or sent until `live` is true. */
export const CHIPS_WAITING_AGAIN = Object.freeze({ live: false, stage: 'chips_waiting_again', afterMs: 4 * DAY });
/**
 * Facebook signups only. Dan was shown this email as going to them (2027-01-01);
 * the other signups still owed the chips get it once he says so.
 */
export const CHIPS_WAITING_EVERY_SIGNUP = Object.freeze({ live: false });
export const chipsWaitingKey = (userId, again = false) => `chips-waiting${again ? '-again' : ''}:${userId}`;

const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const screenName = (username) => (username && !/^Player[0-9a-f]{8,}$/i.test(username) ? String(username).slice(0, 28) : 'There');

export function chipsWaitingEmail(username, { site = SITE, code = null, again = false } = {}) {
    const subject = again ? 'Your 25 Free Chips Are Still Waiting' : 'Your 25 Free Chips Are Waiting';
    const words = again
        ? `Hi ${screenName(username)}, Your 25 Free Chips Are Still Reserved At KINGS CLUB. Verify Your Phone Number And We Add Them To Your Wallet. This Is The Last Reminder We Will Send.`
        : `Hi ${screenName(username)}, Your 25 Free Chips Are Reserved At KINGS CLUB. Verify Your Phone Number And We Add Them To Your Wallet.`;
    const button = 'Get My 25 Free Chips';
    const url = `${site}${code ? `/go/c/${code}?via=email` : VERIFY_PAGE}`;
    const art = `${site}/images/email/`;
    const F = 'font-family:Helvetica,Arial,sans-serif;';
    const pill = `color:#ffffff;${F}font-size:18px;line-height:58px;font-weight:bold;text-align:center;`;
    const help = `Questions? Text Our Customer Service Number At ${SUPPORT_LINE}.`;
    const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark"><meta name="supported-color-schemes" content="dark"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:#06080c;color:#ffffff;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#06080c" style="background:#06080c;"><tr><td align="center" style="padding:28px 10px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" bgcolor="#121a24" style="max-width:600px;width:100%;background:#121a24;background-image:linear-gradient(180deg,#263140 0%,#121a24 34%,#0a0e14 100%);border:1px solid #38465a;border-top:1px solid #9fb0c4;border-bottom:1px solid #04060a;border-radius:18px;">
<tr><td height="3" style="font-size:0;line-height:0;background:#2f8dea;background-image:linear-gradient(90deg,#121a24 0%,#2f8dea 28%,#d9f1ff 50%,#2f8dea 72%,#121a24 100%);border-radius:18px 18px 0 0;">&nbsp;</td></tr>
<tr><td align="center" style="padding:24px 24px 14px;"><img src="${art}smarter-poker-logo.png" width="150" alt="Smarter.Poker" border="0" style="display:block;width:150px;height:auto;border:0;color:#ffffff;${F}font-size:22px;font-weight:bold;"></td></tr>
<tr><td align="center" style="padding:0 1px;"><img src="${art}chips-waiting-hero.jpg" width="598" alt="" border="0" style="display:block;width:100%;max-width:598px;height:auto;border:0;"></td></tr>
<tr><td align="center" style="padding:20px 24px 6px;${F}font-size:28px;line-height:34px;font-weight:bold;color:#ffffff;">${esc(subject)}</td></tr>
<tr><td align="center" style="padding:6px 34px 22px;${F}font-size:16px;line-height:25px;color:#b4c0ce;">${esc(words)}</td></tr>
<tr><td align="center" style="padding:4px 12px 28px;"><table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0"><tr><td align="center" style="background:#1767c4;border-radius:29px;box-shadow:0 0 22px rgba(64,160,255,.55);"><a href="${esc(url)}" style="display:block;text-decoration:none;${pill}"><img src="${art}btn-get-free-chips.png" width="300" height="58" alt="${button}" border="0" style="display:block;width:300px;height:58px;border:0;outline:none;${pill}"></a></td></tr></table></td></tr>
<tr><td align="center" style="padding:16px 30px 24px;border-top:1px solid #243040;${F}font-size:13px;line-height:20px;color:#b4c0ce;">${help}</td></tr>
</table></td></tr></table></body></html>`;
    const text = [subject, '', words, '', `${button}: ${url}`, '', help, '', `Smarter.Poker, ${POSTAL_ADDRESS}`].join('\n');
    return { subject, html, text };
}

async function rows(query, what) {
    const { data, error } = await query;
    if (error) throw new Error(`${what}: ${error.message}`);
    return data || [];
}

async function pages(build, what) {
    const all = [];
    for (let from = 0; ; from += 1000) {
        const page = await rows(build().range(from, from + 999), what);
        all.push(...page);
        if (page.length < 1000) return all;
    }
}

const TICKET_HELD = new Set(['pending', 'auto_issued', 'manual_review']);

/** The chips were paid, refused, or are not this player's offer. Pure. */
function settled({ offers = [], queue = [], awards = [], reviews = [], chips = [] }) {
    if (offers.some((o) => o.offer_type === 'ticket35' && TICKET_HELD.has(o.status)) || queue.some((q) => q.offer_type === 'ticket35')) return true;
    if (offers.some((o) => o.status !== 'pending')) return true;
    if (awards.some((w) => w.status === 'awarded') || reviews.some((r) => r.decision === 'denied')) return true;
    if (queue.some((q) => q.offer_type === 'chips25' && (q.auto_payout_status === 'auto_issued' || q.auto_payout_transaction_id))) return true;
    return chips.some((t) => Number(t.amount) === 25 && t.is_reversed !== true);
}

/**
 * Is this player still owed the free 25, with only the phone step left? Pure, on
 * the rows readFacts() fetched: the tests of fn_signup_chips_waiting_on_verification,
 * is_december_free_signup and december_signup_chips_unclaimed.
 */
export function chipsStillOwed({ user, profile, ...facts }) {
    if (!user || !profile || profile.is_horse === true || profile.phone_verified === true) return false;
    if (!isRealHumanSignup(user, profile) || settled(facts)) return false;
    // A confirmed login email: where it goes, and what a Facebook player must prove before the chips.
    if (!String(user.email || '').includes('@') || !user.email_confirmed_at) return false;
    const { offers = [] } = facts;
    const signedUp = Math.min(...[user.created_at, profile.created_at].map((at) => Date.parse(at || '')).filter(Number.isFinite));
    const inWindow = signedUp >= Date.parse(FREE_CHIPS_FROM) && signedUp < Date.parse(FREE_CHIPS_UNTIL);
    const reserved = user.app_metadata?.provider === 'facebook' && signedUp >= Date.parse(FACEBOOK_FROM)
        && offers.some((o) => o.offer_type === 'chips25' && o.status === 'pending');
    return inWindow || reserved;
}

/** Every row chipsStillOwed() judges, for many players at once: player id -> rows. */
async function readFacts(sb, ids) {
    const facts = new Map(ids.map((id) => [id, { offers: [], queue: [], awards: [], reviews: [], chips: [] }]));
    const read = async (name, table, columns, key = 'user_id', narrow = (query) => query) => {
        for (let at = 0; at < ids.length; at += 100) {
            const part = ids.slice(at, at + 100);
            const found = await pages(() => narrow(sb.from(table).select(`${key}, ${columns}`).in(key, part)).order(key), table);
            for (const row of found) facts.get(row[key])?.[name].push(row);
        }
    };
    await Promise.all([
        read('offers', 'club_invite_promo_offers', 'offer_type, status'),
        read('queue', 'club_invite_ticket_queue', 'offer_type, auto_payout_status, auto_payout_transaction_id'),
        read('awards', 'sp_signup_welcome_back_awards', 'status'),
        read('reviews', 'ca_signup_bonus_reviews', 'decision'),
        read('chips', 'chip_transactions', 'amount, is_reversed', 'to_user_id', (query) => query.eq('transaction_type', 'promo_wallet_send').eq('amount', 25)),
    ]);
    return facts;
}

const COLUMNS = 'id, username, email, is_horse, phone_verified, created_at, last_seen';

/** Who might be waiting: every new account without a phone, and the Facebook players the bell told. Newest first. */
async function candidates(sb, { now, again }) {
    const stage = again ? CHIPS_WAITING_AGAIN.stage : CHIPS_WAITING_STAGE;
    const told = await pages(() => sb.from('low_chip_notices').select('user_id').eq('stage', stage).order('id'), 'low_chip_notices');
    const done = new Set(told.map((n) => n.user_id));
    let people;
    if (again) {
        const first = await pages(() => sb.from('low_chip_notices').select('user_id').eq('stage', CHIPS_WAITING_STAGE)
            .lte('created_at', new Date(now - CHIPS_WAITING_AGAIN.afterMs).toISOString()).order('id'), 'low_chip_notices');
        people = await byId(sb, first.map((n) => n.user_id).filter((id) => !done.has(id)));
    } else {
        // A Facebook player's profile can have no email while the login has one: those come from the bell's own list.
        const [fresh, facebook] = await Promise.all([
            pages(() => sb.from('profiles').select(COLUMNS).gte('created_at', FREE_CHIPS_FROM).lte('created_at', new Date(now - WAIT.facebook).toISOString())
                .not('phone_verified', 'is', true).not('is_horse', 'is', true).like('email', '%@%').not('email', 'ilike', '%.invalid').order('id'), 'profiles'),
            pages(() => sb.from('low_chip_notices').select('user_id').eq('stage', VERIFY_FOR_CHIPS_STAGE).order('id'), 'low_chip_notices'),
        ]);
        const known = new Set(fresh.map((p) => p.id));
        people = [...fresh, ...await byId(sb, facebook.map((n) => n.user_id).filter((id) => !known.has(id) && !done.has(id)))];
    }
    return people.filter((p) => !done.has(p.id) && p.phone_verified !== true)
        .sort((a, b) => Date.parse(b.created_at || '') - Date.parse(a.created_at || ''));
}

async function byId(sb, ids) {
    const out = [];
    for (let at = 0; at < ids.length; at += 100) out.push(...await rows(sb.from('profiles').select(COLUMNS).in('id', ids.slice(at, at + 100)), 'profiles'));
    return out;
}

/**
 * `sendEmail` is the gate's (promoLimit.mjs). Null at night, between its five
 * minutes, and for the reminder while it is off. `dryRun` reads and decides everything and sends nothing.
 */
export async function runChipsWaitingEmail(sb, { sendEmail, now = Date.now(), limit = 10, deadline = Infinity, again = false, live = CHIPS_WAITING_AGAIN.live, everySignup = CHIPS_WAITING_EVERY_SIGNUP.live, dryRun = false }) {
    // Every fifth minute is soon enough, and the minute job has other work.
    if ((again && !live) || new Date(now).getUTCMinutes() % 5 !== 0 || !inSendHours(null, new Date(now))) return null;
    const out = { due: 0, emailed: 0, facebook: 0, otherSignups: 0, early: 0, notOwed: 0, blocked: 0, held: 0, failed: 0 };
    const people = await candidates(sb, { now, again });
    const facts = await readFacts(sb, people.map((p) => p.id));
    for (const profile of people) {
        if (out.emailed >= limit || Date.now() >= deadline) break;
        try {
            // On the site right now: let them finish, a later minute asks again.
            if (now - Date.parse(profile.last_seen || '') < PRESENCE_WINDOW_MS) { out.early++; continue; }
            if (settled(facts.get(profile.id))) { out.notOwed++; continue; }
            const auth = await sb.auth.admin.getUserById(profile.id);
            if (auth.error || !auth.data?.user) throw new Error(`auth: ${auth.error?.message || 'no such user'}`);
            const player = { user: auth.data.user, profile, ...facts.get(profile.id) };
            const facebook = player.user.app_metadata?.provider === 'facebook';
            if (!facebook && !everySignup) { out.otherSignups++; continue; }
            if (now - Date.parse(profile.created_at || '') < (facebook ? WAIT.facebook : WAIT.other)) { out.early++; continue; }
            if (!chipsStillOwed(player)) { out.notOwed++; continue; }
            out.due++;
            if (dryRun) { if (facebook) out.facebook++; continue; }
            const mail = await sendEmail({
                to: [player.user.email], from: WELCOME_BACK_FROM, userId: profile.id, idempotencyKey: chipsWaitingKey(profile.id, again),
                compose: (code) => chipsWaitingEmail(profile.username, { code, again }),
            });
            if (mail.ok) { out.emailed++; if (facebook) out.facebook++; }
            else if (mail.blocked) out.blocked++;
            else if (mail.held) out.held++;
            else out.failed++;
        } catch (e) {
            out.failed++;
            console.error('[chips-waiting-email]', String(e?.message || e));
        }
    }
    return out;
}
