/**
 * Delivery helpers for the daily digest and the critical pager: Resend email,
 * Twilio SMS, provider spend, and the signed "view online" link.
 * Every network call is bounded and returns a result object; nothing throws.
 */
import crypto from 'crypto';
import {
    validateSmsDestination,
    truncateSmsBody,
    isPermanentTwilioErrorCode,
    isSuppressibleTwilioErrorCode,
} from '../sms/smsSafety.mjs';
import { resendApiKey, resendFrom } from '../email/resendAccount.mjs';
import { isVipCompensatedRefundReason } from '../store/vipCompensatedRefundReasons.mjs';

const trim = (v) => (typeof v === 'string' ? v.trim() : '');

/**
 * Who gets the digest: every account that can open the admin dashboard
 * (profiles.is_admin, the same flag the admin pages check), at the email on
 * its sign-in. This is how the Pep Nation Lab digest picks its admins, and it
 * keeps every address out of the code (repo law: a script never wears a
 * person's face). DAILY_DIGEST_TO is only a fallback for when no admin
 * account has an email, so the send fails loudly instead of going nowhere.
 */
export async function adminRecipients(sb) {
    const out = [];
    try {
        const { data: admins } = await sb.from('profiles').select('id, full_name, username').eq('is_admin', true).limit(50);
        for (const a of admins || []) {
            try {
                const { data } = await sb.auth.admin.getUserById(a.id);
                const email = data?.user?.email;
                if (email && email.includes('@')) out.push({ id: a.id, name: (a.full_name || a.username || '').trim() || 'Admin', email });
            } catch { /* one admin's lookup never blocks the rest */ }
        }
    } catch { /* fall through to the env fallback */ }
    if (!out.length) for (const email of digestRecipients()) out.push({ id: null, name: 'Admin', email });
    return out;
}

/** Fallback addresses from DAILY_DIGEST_TO (comma separated); empty when unset. */
export function digestRecipients() {
    const raw = trim(process.env.DAILY_DIGEST_TO);
    return raw.split(',').map((s) => s.trim()).filter(Boolean);
}

export function digestFrom() {
    const addr = trim(process.env.RESEND_FROM_EMAIL) || 'alerts@smarter.poker';
    return `Smarter.Poker <${addr}>`;
}

/**
 * Player campaigns (welcome-back, tournament relaunch, owner announcements)
 * send through the Pro Resend account, whose verified sending domain is
 * mail.smarter.poker (Dan, 2026-11-05). RESEND_API_KEY belongs to a Free-plan
 * account that owns the root smarter.poker domain and is capped at 100
 * emails a day; on 2026-11-05 it refused 49 relaunch emails with
 * daily_quota_exceeded while the Pro key refused the root domain as
 * unverified. So a campaign uses the bulk key AND its own domain together, or,
 * when the bulk key is not configured, the original key and the caller's
 * sender, exactly as before.
 */
export function bulkEmailConfig() {
    const apiKey = trim(process.env.RESEND_BULK_API_KEY);
    if (!apiKey) return null;
    const addr = trim(process.env.RESEND_BULK_FROM_EMAIL) || 'noreply@mail.smarter.poker';
    return { apiKey, addr };
}

function withAddress(from, addr) {
    const m = /^(.*?)\s*<[^>]*>\s*$/.exec(String(from || ''));
    const name = (m && m[1].trim()) || 'Smarter.Poker';
    return `${name} <${addr}>`;
}

export async function sendBulkEmail(opts = {}) {
    const bulk = bulkEmailConfig();
    if (!bulk) return sendEmail(opts);
    return sendEmail({ ...opts, from: withAddress(opts.from || digestFrom(), bulk.addr), apiKey: bulk.apiKey });
}

export async function sendEmail({ to, subject, html, text, idempotencyKey, from = null, headers = null, apiKey: keyOverride = null, fetchImpl = fetch }) {
    // No explicit key: the account helper picks the Pro key when it is set and
    // moves an @smarter.poker sender onto mail.smarter.poker to match it.
    const apiKey = trim(keyOverride) || resendApiKey();
    if (!apiKey) return { ok: false, error: 'RESEND_API_KEY not configured' };
    const sender = trim(keyOverride) ? (from || digestFrom()) : resendFrom(from || digestFrom());
    // Accept either a single email string or an array of email strings so callers
    // passing a single recipient (ad-offer nudges, Step-2 recovery) never fail
    // silently against Resend's array-only `to` schema.
    const recipients = Array.isArray(to)
        ? to.map((v) => trim(v)).filter(Boolean)
        : (typeof to === 'string' && trim(to) ? [trim(to)] : []);
    if (!recipients.length) return { ok: false, error: 'DAILY_DIGEST_TO not configured' };
    let lastError = '';
    for (let attempt = 1; attempt <= 3; attempt++) {
        try {
            const res = await fetchImpl('https://api.resend.com/emails', {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${apiKey}`,
                    'Content-Type': 'application/json',
                    ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
                },
                signal: AbortSignal.timeout(10000),
                body: JSON.stringify({ from: sender, to: recipients, subject, html, text, ...(headers ? { headers } : {}) }),
            });
            const body = await res.json().catch(() => ({}));
            if (res.ok && body?.id) return { ok: true, id: body.id };
            lastError = `resend ${res.status}: ${JSON.stringify(body).slice(0, 300)}`;
            if (res.status >= 400 && res.status < 500 && res.status !== 429) break;
        } catch (err) {
            lastError = `resend threw: ${String(err?.message || err).slice(0, 200)}`;
        }
        await new Promise((r) => setTimeout(r, 800 * attempt));
    }
    return { ok: false, error: lastError };
}

/**
 * Where Twilio reports each text's final carrier result (delivered /
 * undelivered + error code). Dan, 2026-11-05: a 200 from Twilio only means
 * "accepted"; the carrier silently dropped every relaunch text to the owner's
 * phone while the platform recorded them as sent. The callback lands in
 * sms_delivery_receipts (pages/api/webhooks/twilio-status.js).
 */
export function smsStatusCallbackUrl() {
    const explicit = trim(process.env.TWILIO_STATUS_CALLBACK_URL);
    if (explicit) return explicit;
    const base = trim(process.env.DIGEST_PUBLIC_BASE_URL)
        || trim(process.env.NEXT_PUBLIC_SITE_URL)
        || 'https://smarter.poker';
    return `${base.replace(/\/+$/, '')}/api/webhooks/twilio-status`;
}

export function smsInboundWebhookUrl() {
    const explicit = trim(process.env.TWILIO_INBOUND_WEBHOOK_URL);
    if (explicit) return explicit;
    const base = trim(process.env.DIGEST_PUBLIC_BASE_URL)
        || trim(process.env.NEXT_PUBLIC_SITE_URL)
        || 'https://smarter.poker';
    return `${base.replace(/\/+$/, '')}/api/webhooks/twilio-inbound`;
}

/**
 * A number a carrier permanently refused (30004/30005/30006/21211/21610/21614)
 * is suppressed by the sms_delivery_receipts trigger and removed from every
 * table (2026-11-06). The notice lists can no longer store one; this is the
 * last door, for a number that reaches sendSms some other way. A lookup that
 * fails does not block the text: suppression is a courtesy to the carrier,
 * not a money gate.
 */
export async function smsNumberSuppressed(to, { sb = null } = {}) {
    try {
        let client = sb;
        if (!client && !trim(process.env.SUPABASE_SERVICE_ROLE_KEY)) return false;
        if (!client) {
            const { createClient } = await import('../supabaseServerClient');
            client = createClient();
        }
        const { data, error } = await client.rpc('fn_sms_number_is_suppressed', { p_phone: to });
        return !error && data === true;
    } catch {
        return false;
    }
}

/**
 * Batch-checks candidate phone strings against smarter_private.sms_suppressed_numbers
 * via public.fn_sms_filter_suppressed_phones(text[]). Because trg_sms_receipt_suppresses_refused_number
 * blanks sms_delivery_receipts.to_number on permanent carrier refusal, batch audience
 * builders cannot rely on reading to_number from sms_delivery_receipts alone.
 * Returns a Set of matching input phone strings (never throws in unit mocks without rpc).
 */
export async function filterSuppressedPhones(sb, candidatePhones, { chunkSize = 500 } = {}) {
    const suppressed = new Set();
    if (!sb || typeof sb.rpc !== 'function' || !Array.isArray(candidatePhones) || candidatePhones.length === 0) {
        return suppressed;
    }
    const unique = [...new Set(candidatePhones.filter((p) => typeof p === 'string' && p.trim()))];
    for (let i = 0; i < unique.length; i += chunkSize) {
        const chunk = unique.slice(i, i + chunkSize);
        try {
            const { data, error } = await sb.rpc('fn_sms_filter_suppressed_phones', { p_phones: chunk });
            if (!error && Array.isArray(data)) {
                for (const p of data) {
                    if (typeof p === 'string' && p.trim()) suppressed.add(p.trim());
                }
            }
        } catch {
            // Non-fatal in lightweight test mocks without the RPC.
        }
    }
    return suppressed;
}

/**
 * Best-effort record of a synchronous Twilio HTTP 400 permanent recipient
 * rejection (21211, 21610, 21614, 30004, 30005, 30006) into
 * sms_delivery_receipts so trg_sms_receipt_suppresses_refused_number adds the
 * number to smarter_private.sms_suppressed_numbers immediately. Twilio never
 * fires StatusCallback on synchronous 400 rejections.
 */
async function recordSyncRejectionReceipt(to, code, message, { sb = null } = {}) {
    if (!isSuppressibleTwilioErrorCode(code)) return;
    try {
        const { isProtectedOwnerPhone } = await import('../sms/ownerPhoneProtection.mjs');
        const omitOwnerSuppressionPhone = isProtectedOwnerPhone({ phone: to, env: process.env });
        let client = sb;
        if (!client && !trim(process.env.SUPABASE_SERVICE_ROLE_KEY)) return;
        if (!client) {
            const { createClient } = await import('../supabaseServerClient');
            client = createClient();
        }
        if (!client || typeof client.from !== 'function') return;
        const sid = `sync-reject-${code}-${crypto.randomBytes(8).toString('hex')}`;
        await client.from('sms_delivery_receipts').upsert({
            sid,
            to_number: omitOwnerSuppressionPhone ? null : String(to).slice(0, 32),
            status: 'failed',
            error_code: Number(code),
            error_message: String(message || '').slice(0, 300) || null,
            updated_at: new Date().toISOString(),
        }, { onConflict: 'sid' });
    } catch {
        // Best-effort: never fail or throw when recording a rejection receipt.
    }
}

/**
 * Texts `to` (E.164). There is no default number: until 2026-12-24 a call
 * without one texted the owner and skipped the carrier-refused list. The owner
 * is messaged instead (src/lib/ops/ownerMessenger.mjs).
 */
export async function sendSms(body, { fetchImpl = fetch, to = null, sb = null, suppressionCheck = smsNumberSuppressed } = {}) {
    const sid = trim(process.env.TWILIO_ACCOUNT_SID);
    const token = trim(process.env.TWILIO_AUTH_TOKEN);
    const from = trim(process.env.TWILIO_PHONE_NUMBER);
    if (!sid || !token || !from) return { ok: false, error: 'Twilio not configured' };
    if (!to) return { ok: false, error: 'No phone number' };
    const validated = validateSmsDestination(to, from);
    if (!validated.ok) {
        return { ok: false, permanent: true, code: validated.code, error: validated.reason };
    }
    const dest = validated.to;
    if (await suppressionCheck(dest, { sb })) {
        return { ok: false, suppressed: true, permanent: true, error: 'number refused by the carrier (suppressed)' };
    }
    try {
        const res = await fetchImpl(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
            method: 'POST',
            headers: {
                Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString('base64')}`,
                'Content-Type': 'application/x-www-form-urlencoded',
            },
            signal: AbortSignal.timeout(30000),
            body: new URLSearchParams({ To: dest, From: from, Body: truncateSmsBody(body, 600), StatusCallback: smsStatusCallbackUrl() }).toString(),
        });
        const json = await res.json().catch(() => ({}));
        if (res.ok && json?.sid) return { ok: true, id: json.sid };
        const code = Number.isFinite(Number(json?.code)) ? Number(json.code) : null;
        const permanent = isPermanentTwilioErrorCode(code);
        if (isSuppressibleTwilioErrorCode(code)) {
            await recordSyncRejectionReceipt(dest, code, json?.message, { sb });
        }
        return {
            ok: false,
            code,
            permanent,
            error: `twilio ${res.status}${code ? ` (${code})` : ''}: ${String(json?.message || '').slice(0, 200)}`,
        };
    } catch (err) {
        return { ok: false, error: `twilio threw: ${String(err?.message || err).slice(0, 200)}` };
    }
}

/** Yesterday's spend from Twilio and Vercel. A provider that cannot be read says so. */
export async function providerSpend(day, { fetchImpl = fetch } = {}) {
    const items = [];
    const sid = trim(process.env.TWILIO_ACCOUNT_SID);
    const token = trim(process.env.TWILIO_AUTH_TOKEN);
    if (sid && token) {
        try {
            const url = `https://api.twilio.com/2010-04-01/Accounts/${sid}/Usage/Records/Daily.json?Category=totalprice&StartDate=${day}&EndDate=${day}`;
            const res = await fetchImpl(url, {
                headers: { Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString('base64')}` },
                signal: AbortSignal.timeout(10000),
            });
            const json = await res.json().catch(() => ({}));
            const rec = (json?.usage_records || [])[0];
            items.push({ label: 'Twilio (SMS)', value: res.ok ? Number(rec?.price || 0) : null, note: res.ok ? '' : `HTTP ${res.status}` });
        } catch (err) {
            items.push({ label: 'Twilio (SMS)', value: null, note: 'Not reachable' });
        }
    } else {
        items.push({ label: 'Twilio (SMS)', value: null, note: 'Not configured' });
    }

    const vToken = trim(process.env.VERCEL_TOKEN);
    const teamId = trim(process.env.VERCEL_TEAM_ID) || 'team_SVD8r7AOPH065G3usBxVvrBc';
    if (vToken) {
        try {
            const from = `${day}T00:00:00.000Z`;
            const toDate = new Date(Date.parse(from) + 86400000).toISOString();
            const res = await fetchImpl(`https://api.vercel.com/v1/billing/charges?teamId=${teamId}&from=${encodeURIComponent(from)}&to=${encodeURIComponent(toDate)}`, {
                headers: { Authorization: `Bearer ${vToken}` },
                signal: AbortSignal.timeout(10000),
            });
            if (!res.ok) {
                // 401/403/404 here means the stored VERCEL_TOKEN cannot read this team's billing
                const note = [401, 403, 404].includes(res.status)
                    ? `VERCEL_TOKEN cannot read team billing (HTTP ${res.status})`
                    : `HTTP ${res.status}`;
                items.push({ label: 'Vercel', value: null, note });
            } else {
                // FOCUS rows, newline-delimited JSON; sum BilledCost
                const raw = await res.text();
                let total = 0;
                let rows = 0;
                for (const line of raw.split('\n')) {
                    const t = line.trim();
                    if (!t) continue;
                    try {
                        const r = JSON.parse(t);
                        const c = Number(r.BilledCost ?? r.billedCost ?? r.EffectiveCost ?? 0);
                        if (Number.isFinite(c)) { total += c; rows++; }
                    } catch { /* skip non-JSON lines */ }
                }
                items.push({ label: 'Vercel', value: Math.round(total * 100) / 100, note: rows ? '' : 'No charges reported' });
            }
        } catch (err) {
            items.push({ label: 'Vercel', value: null, note: 'Not reachable' });
        }
    } else {
        items.push({ label: 'Vercel', value: null, note: 'Not configured' });
    }
    items.push({ label: 'Resend (Email)', value: null, note: 'Flat plan, no daily billing API' });
    items.push({ label: 'Supabase', value: null, note: 'Flat compute tier, see Capacity above' });
    return { items };
}

/**
 * Computes UTC unix-second boundaries [start, end) for one America/Chicago calendar day
 * (YYYY-MM-DD), handling CST (-06:00) and CDT (-05:00) transitions accurately.
 */
export function chicagoDayUnixRange(day) {
    if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
    const chicagoMidnightUtcMs = (isoDate) => {
        const [y, m, d] = isoDate.split('-').map(Number);
        // Guess 06:00 UTC (CST midnight); refine using America/Chicago wall-clock offset.
        const guess = Date.UTC(y, m - 1, d, 6, 0, 0);
        const fmt = new Intl.DateTimeFormat('en-US', {
            timeZone: 'America/Chicago',
            year: 'numeric', month: '2-digit', day: '2-digit',
            hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
        });
        const parts = Object.fromEntries(fmt.formatToParts(new Date(guess)).map((p) => [p.type, p.value]));
        const wallAsUtc = Date.UTC(
            Number(parts.year), Number(parts.month) - 1, Number(parts.day),
            Number(parts.hour) % 24, Number(parts.minute), Number(parts.second),
        );
        const offsetMs = guess - wallAsUtc;
        return Date.UTC(y, m - 1, d, 0, 0, 0) + offsetMs;
    };
    const nextDate = new Date(`${day}T12:00:00Z`);
    nextDate.setUTCDate(nextDate.getUTCDate() + 1);
    const nextIso = nextDate.toISOString().slice(0, 10);
    return {
        start: Math.floor(chicagoMidnightUtcMs(day) / 1000),
        end: Math.floor(chicagoMidnightUtcMs(nextIso) / 1000),
    };
}

/**
 * Daily Stripe Balance Transactions summary for one America/Chicago day:
 * gross charges, refunds, Stripe processing fees, and net settled cash.
 * Returns null if STRIPE_SECRET_KEY is not configured; never throws.
 *
 * It also names the charges that were never a sale (2026-12-24). When the
 * webhook refuses a VIP payment (the member already holds VIP, or the
 * discounted first month is not theirs) it refunds the whole amount and stamps
 * the refund with one of VIP_COMPENSATED_REFUND_REASONS. Stripe still counts
 * the charge as gross; the database rightly records no sale. On 2026-12-23 one
 * such 1.00 payment made the summary report "Stripe gross charges ($24.00)
 * differ from database revenue ($23.00)". `compensated_usd` is the gross of
 * those charges, proven per charge by its own succeeded full refund, so the
 * comparison can leave exactly them out. A charge whose refund cannot be read
 * is not left out: the difference stays reported.
 */
export async function stripeDailySummary(day, { fetchImpl = fetch, apiKey: keyOverride = null } = {}) {
    const key = trim(keyOverride) || trim(process.env.STRIPE_SECRET_KEY);
    if (!key) return null;
    const range = chicagoDayUnixRange(day);
    if (!range) return { day, error: 'Invalid digest day' };

    let grossCents = 0;
    let refundCents = 0;
    let feeCents = 0;
    let chargeCount = 0;
    let refundCount = 0;
    let startingAfter = null;
    let truncated = false;
    // charge id -> cents, for every charge of the day that Stripe shows as given back in full
    const fullyRefunded = new Map();
    // charge ids whose succeeded refund of this day carries a platform refusal reason
    const compensatedByRefund = new Set();
    const idOf = (v) => (typeof v === 'string' ? v : (typeof v?.id === 'string' ? v.id : null));
    const stripeGet = (path, params) => fetchImpl(`https://api.stripe.com/v1/${path}?${params.toString()}`, {
        headers: { Authorization: `Bearer ${key}` },
        signal: AbortSignal.timeout(10000),
    });

    try {
        for (let page = 0; page < 5; page++) {
            const params = new URLSearchParams({
                'created[gte]': String(range.start),
                'created[lt]': String(range.end),
                limit: '100',
            });
            params.append('expand[]', 'data.source');
            if (startingAfter) params.set('starting_after', startingAfter);
            const res = await stripeGet('balance_transactions', params);
            const body = await res.json().catch(() => ({}));
            if (!res.ok) return { day, error: `Stripe HTTP ${res.status}` };
            const rows = Array.isArray(body?.data) ? body.data : [];
            for (const tx of rows) {
                const amt = Number(tx?.amount) || 0;
                const fee = Number(tx?.fee) || 0;
                const type = String(tx?.type || '');
                const source = tx?.source && typeof tx.source === 'object' ? tx.source : null;
                if (type === 'charge' || type === 'payment') {
                    grossCents += amt;
                    feeCents += fee;
                    chargeCount += 1;
                    const chargeId = idOf(tx?.source);
                    if (chargeId && source?.refunded === true && amt > 0
                        && Number(source.amount_refunded) === Number(source.amount)
                        && Number(source.amount) === amt) {
                        fullyRefunded.set(chargeId, amt);
                    }
                } else if (type === 'refund' || type === 'payment_refund') {
                    refundCents += Math.abs(amt);
                    feeCents += fee;
                    refundCount += 1;
                    const chargeId = idOf(source?.charge);
                    if (chargeId && source?.status === 'succeeded'
                        && isVipCompensatedRefundReason(source?.metadata?.smarter_poker_reason)) {
                        compensatedByRefund.add(chargeId);
                    }
                }
            }
            if (!body?.has_more || !rows.length) break;
            startingAfter = rows[rows.length - 1]?.id || null;
            if (!startingAfter) break;
            if (page === 4) truncated = true;
        }

        // A charge is left out of the revenue comparison only on proof: its own
        // succeeded refund of the whole amount, stamped with a refusal reason. The
        // refund is usually in the same day's rows; one made after midnight is
        // read from the charge. Unread, unproven or over the lookup limit: counted.
        let compensatedCents = 0;
        let compensatedCount = 0;
        let lookups = 0;
        for (const [chargeId, cents] of fullyRefunded) {
            let proven = compensatedByRefund.has(chargeId);
            if (!proven && lookups < 10) {
                lookups += 1;
                try {
                    const res = await stripeGet('refunds', new URLSearchParams({ charge: chargeId, limit: '100' }));
                    const body = res.ok ? await res.json().catch(() => null) : null;
                    proven = Array.isArray(body?.data) && body.has_more === false && body.data.some((refund) =>
                        refund?.status === 'succeeded'
                        && Number(refund.amount) === cents
                        && idOf(refund.charge) === chargeId
                        && isVipCompensatedRefundReason(refund.metadata?.smarter_poker_reason));
                } catch { proven = false; }
            }
            if (proven) {
                compensatedCents += cents;
                compensatedCount += 1;
            }
        }
        const grossUsd = Math.round(grossCents) / 100;
        const refundsUsd = Math.round(refundCents) / 100;
        const feesUsd = Math.round(feeCents) / 100;
        const netUsd = Math.round(grossCents - refundCents - feeCents) / 100;
        return {
            day,
            gross_usd: grossUsd,
            refunds_usd: refundsUsd,
            fees_usd: feesUsd,
            net_usd: netUsd,
            charge_count: chargeCount,
            refund_count: refundCount,
            compensated_usd: Math.round(compensatedCents) / 100,
            compensated_count: compensatedCount,
            truncated,
        };
    } catch (err) {
        return { day, error: `Stripe unreachable: ${String(err?.message || err).slice(0, 120)}` };
    }
}

/* ── Signed "view online" link: day + expiry, HMAC with the cron secret ── */
function viewKey() {
    const secret = trim(process.env.DIGEST_VIEW_SECRET) || trim(process.env.CRON_SECRET);
    if (!secret) return null;
    return crypto.createHash('sha256').update(`sp-daily-digest-view:${secret}`).digest();
}

export function signViewToken(day, ttlDays = 45, now = Date.now()) {
    const key = viewKey();
    if (!key) return null;
    const exp = Math.floor(now / 1000) + ttlDays * 86400;
    const payload = `${day}.${exp}`;
    const sig = crypto.createHmac('sha256', key).update(payload).digest('base64url');
    return `${payload}.${sig}`;
}

export function verifyViewToken(token, now = Date.now()) {
    const key = viewKey();
    if (!key || typeof token !== 'string') return null;
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [day, exp, sig] = parts;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !/^\d+$/.test(exp)) return null;
    const expected = crypto.createHmac('sha256', key).update(`${day}.${exp}`).digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    if (Number(exp) * 1000 < now) return null;
    return day;
}

export function viewUrlFor(day) {
    const t = signViewToken(day);
    if (!t) return null;
    const base = trim(process.env.DIGEST_PUBLIC_BASE_URL) || 'https://smarter.poker';
    return `${base}/api/digest/view?t=${encodeURIComponent(t)}`;
}

export const INTERNAL_AUDIT_RECIPIENTS = Object.freeze(['admin@smarter.poker', 'support@smarter.poker']);
const EXPECTED_INTERNAL_SUBJECT_RE = /Daily Digest|Support Ticket|Bug Report|Whale Lead|Commander Demo|Returning Whale|Hourly Poker Lead Delta|Morning Poker Lead Playbook/i;

/**
 * Live 24h Resend audit of emails delivered to internal owner/support mailboxes
 * (`admin@smarter.poker`, `support@smarter.poker`) during the Chicago digest day.
 * Catches unexpected leaks from out-of-repo scripts or Edge Functions. Fail-open.
 */
export async function resendInternalEmailAudit(day, { fetchImpl = fetch, env = process.env } = {}) {
    const apiKey = resendApiKey(env);
    if (!apiKey) return { ok: false, day, error: 'RESEND_API_KEY not configured' };
    const range = chicagoDayUnixRange(day);
    if (!range) return { ok: false, day, error: 'Invalid digest day' };
    try {
        const res = await fetchImpl('https://api.resend.com/emails?limit=100', {
            headers: { Authorization: `Bearer ${apiKey}` },
            signal: AbortSignal.timeout(6000),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) return { ok: false, day, error: `Resend HTTP ${res.status}` };
        const rows = Array.isArray(body?.data) ? body.data : [];
        const byRecipient = { 'admin@smarter.poker': 0, 'support@smarter.poker': 0 };
        const unexpectedSubjects = [];
        let total = 0;
        for (const row of rows) {
            const tsSec = Math.floor(Date.parse(String(row?.created_at || '')) / 1000);
            if (!Number.isFinite(tsSec) || tsSec < range.start || tsSec >= range.end) continue;
            const tos = (Array.isArray(row?.to) ? row.to : [row?.to])
                .map((x) => String(x || '').trim().toLowerCase())
                .filter(Boolean);
            const matched = tos.filter((addr) => INTERNAL_AUDIT_RECIPIENTS.includes(addr));
            if (!matched.length) continue;
            total += 1;
            for (const addr of matched) byRecipient[addr] = (byRecipient[addr] || 0) + 1;
            const subj = String(row?.subject || '').trim();
            if (!EXPECTED_INTERNAL_SUBJECT_RE.test(subj)) {
                unexpectedSubjects.push(subj.slice(0, 90) || '(no subject)');
            }
        }
        return {
            ok: true,
            day,
            total,
            unexpected: unexpectedSubjects.length,
            by_recipient: byRecipient,
            sample_unexpected: unexpectedSubjects.slice(0, 5),
        };
    } catch (err) {
        return { ok: false, day, error: String(err?.message || err).slice(0, 120) };
    }
}
