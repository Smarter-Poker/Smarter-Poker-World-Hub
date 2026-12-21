/* ═══════════════════════════════════════════════════════════════════════════
   SHARED SMS SECOND-FACTOR PIPELINE  ·  src/lib/mfaSmsCode.js

   SMS FACTOR (Phase 6.1.27) — Aug 2026
   ─────────────────────────────────────────────────────────────────────────
   Everything the MFA routes need to send and check a text code, in one place:

     • pages/api/auth/mfa/setup.js      — first code, during enrolment
     • pages/api/auth/mfa/send-code.js  — every code after that
     • pages/api/auth/mfa/verify.js     — finishing enrolment
     • pages/api/auth/mfa/challenge.js  — step 2 of sign-in
     • pages/api/auth/mfa/disable.js    — proving you still hold the handset

   It was duplicated up to five ways before this file existed. Five copies of
   an attempt counter is five chances for one to drift into a free guess.

   ═══ WHY MFA CODES ARE NAMESPACED ══════════════════════════════════════
   MFA reuses the existing `sms_otp_codes` table, which is also driven by
   pages/api/sms/send-otp.js and verify-otp.js — and verify-otp is
   UNAUTHENTICATED by design, because signup verifies a phone before there is
   any session. That endpoint selects the NEWEST row for a phone, increments
   `attempts`, and DELETES the row once attempts hit the cap.

   Keyed on `phone` alone, that is a remote lockout of anybody whose number
   you know: post five wrong codes to /api/sms/verify-otp and you burn, then
   delete, whatever the newest row for that number is — including the
   victim's in-flight MFA challenge. Their correct code then answers "too
   many attempts". Repeat on every resend and they are permanently locked out
   of sign-in, cash-out approval and account deletion. Five requests is well
   under any rate limit.

   The table has no column to separate the two purposes and adding one needs
   a migration we cannot run from here. So MFA rows are stored under a
   NAMESPACED key — `mfa:+15551234567` — in the same `phone` column. Same
   table, no schema change, but MFA rows are invisible to every query in
   pages/api/sms/*, which all match on the bare E.164 number. Rate-limit
   counts, attempt counters and newest-row selection are now fully separate.

   Twilio is always given the REAL number; the namespace is a storage key
   only. And because we cannot verify from here that `phone` has no CHECK
   constraint, the namespaced insert FALLS BACK to the bare number if the
   database rejects it — degrading to the old (working, if lockout-prone)
   behaviour rather than breaking enrolment outright. Reads try the
   namespaced key first, then the bare number, so both shapes verify.

   Everything else matches pages/api/sms/verify-otp.js deliberately: newest
   row, 10-minute expiry, 5 attempts max, attempts incremented BEFORE the
   comparison (a crash mid-check must never hand out a free try), row deleted
   on success, 5 codes per hour per number.

   ═══ LIMITS THAT SURVIVE A NEW CODE (2026-12-08, review F2.5) ══════════
   The hourly cap used to count rows in sms_otp_codes, and a row was deleted
   once its five attempts were used, it expired or it was consumed. Burn five
   guesses, ask again, and the count had dropped: the cap never held, and
   every round texted the victim. A lookup that failed was treated as "under
   the cap". Now:
     • sends and checks are counted by check_rate_limit_strict (durable,
       service-role only, never decremented): 5 codes an hour per number and
       per account, 10 checks per 15 minutes per account across every code;
     • a counter that cannot be read is a refusal (503), never a pass;
     • an exhausted row is left to expire instead of being deleted;
     • new MFA codes are 6 digits. A 4-digit code already in flight still
       verifies, by exact match with what was stored.

   ═══ A REPEAT TAP IS NOT A FAILED SEND (2026-12-18) ════════════════════
   The provider refused a second send seconds after the first. Passing that on told
   a person whose code had just arrived "too many codes, try again in a few
   minutes". A repeat inside the 60 second resend interval now answers with the
   code already sent (same challenge id, time left). It asks nobody and spends
   no allowance; every cap below is unchanged for a real send. Same rule as
   /api/sms/send-otp, from one function: recentCodeSend (phoneVerification.mjs).

   ═══ BACKUP CODES ARE COUNTED TOO (2026-12-20) ═════════════════════════
   The text code had the durable per-account counter above; the backup code,
   checked by three routes (challenge, disable, authenticator remove), had
   only each route's in-memory limiter, and fn_consume_mfa_backup_code keeps
   no count of misses. Someone holding the password could keep guessing: a
   new server instance, or a new address, started them at zero again.
   consumeBackupCode below is the ONE door to that function: it counts the
   attempt per account (10 per 15 minutes, hit or miss, its own key so a
   locked text code still leaves the backup code usable) BEFORE the consume
   call, and a counter that cannot be read is a refusal.

   ═══ THE FACTOR IS BOUND TO ITS NUMBER (2026-12-08, review F2.3) ═══════
   Codes used to go to whatever profiles.phone said at that moment, and a
   password-only session could change that column. The enrolled number is now
   written on the factor row (user_mfa_factors.secret = 'sms:+1...') when
   enrolment finishes, and codes go only there. A factor enrolled before this
   change still reads profiles.phone until its first successful text-code
   challenge binds it.
   ═══════════════════════════════════════════════════════════════════════════ */

import crypto from 'crypto';
import { smsNumberSuppressed, sendSms, smsStatusCallbackUrl } from './dailyDigest/delivery.mjs';
import { guardSmsSend } from './smsSendGuard.mjs';
import { durableCallerKey } from './apiRateLimit';
import {
    sendTwilioCodeText,
    checkTwilioVerification,
    twilioCredentials,
    twilioTextConfigured,
    twilioVerifyConfigured,
    recentCodeSend,
    TWILIO_VERIFY_MARKER,
    OTP_RESEND_SECONDS,
} from './phoneVerification.mjs';
import { sendTransactionalEmail, isDeliverableAddress } from './email/transactionalEmail.mjs';

export const MAX_ATTEMPTS = 5;
export const MAX_CODES_PER_HOUR = 5;
export const OTP_TTL_MS = 10 * 60 * 1000;
export const MFA_KEY_PREFIX = 'mfa:';
export const MFA_CODE_LENGTH = 6;
export const MAX_CHECKS_PER_WINDOW = 10;
export const CHECK_WINDOW_SECONDS = 15 * 60;
export const FACTOR_SECRET_PREFIX = 'sms:';

const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

/* ── Twilio texts every second-factor code (owner direction, 2026-12-19:
      Twilio is back; the stand-in provider used while it was locked is
      removed). A 6-digit code is generated here and texted from the
      platform's own number; every send still passes guardSmsSend and the
      durable caps below. Credentials are read per call and trimmed:
      production env values have carried a trailing newline. */
export function smsProviderConfigured() {
    return twilioTextConfigured(twilioCredentials());
}
export const twilioConfigured = smsProviderConfigured;

/** Normalise any phone input to E.164. Identical to send-otp.js. */
export function normalizePhone(raw) {
    const digits = String(raw || '').replace(/\D/g, '');
    if (digits.length === 10) return '+1' + digits;
    if (digits.length === 11 && digits.startsWith('1')) return '+' + digits;
    return '+' + digits;
}

/** `+15551234567` → `••• ••• 4567`. Never render a full number back. */
export function maskPhone(e164) {
    const s = String(e164 || '');
    return s.length < 4 ? '••••' : '••• ••• ' + s.slice(-4);
}

/** A US mobile we are willing to text. */
export function isSendablePhone(e164) {
    return /^\+1\d{10}$/.test(String(e164 || ''));
}

/** Storage key that hides MFA rows from every pages/api/sms/* query. */
export function mfaPhoneKey(e164) {
    return MFA_KEY_PREFIX + String(e164 || '');
}

/** `user_mfa_factors.secret` value that binds an SMS factor to one number. */
export function factorSecretFor(e164) {
    return FACTOR_SECRET_PREFIX + String(e164 || '');
}

/** The number an SMS factor is bound to, or null for a factor not yet bound. */
/**
 * The marker a factor row carries when its ONLY factor is the authenticator
 * app (2026-12-11, wave 2): no phone is bound, so no code may be texted for
 * it, and a phone change does not move it. A row that has a phone (sms:...)
 * keeps it when an authenticator app is added beside it.
 */
export const AUTHENTICATOR_FACTOR_SECRET = 'totp';

export function isAuthenticatorOnlyFactor(secret) {
    return String(secret || '') === AUTHENTICATOR_FACTOR_SECRET;
}

export function boundFactorPhone(secret) {
    const value = String(secret || '');
    if (!value.startsWith(FACTOR_SECRET_PREFIX)) return null;
    const phone = value.slice(FACTOR_SECRET_PREFIX.length);
    return isSendablePhone(phone) ? phone : null;
}

/**
 * One durable, never-decremented counter step (check_rate_limit_strict).
 * Three outcomes, never two: 'ok', 'limited', or 'unavailable' when the
 * counter could not be read. Callers refuse on anything but 'ok'.
 */
export async function durableAllow(supabase, key, limit, windowSeconds) {
    try {
        const { data, error } = await supabase.rpc('check_rate_limit_strict', {
            p_key: String(key).slice(0, 240),
            p_limit: limit,
            p_window_seconds: windowSeconds,
        });
        if (error) {
            console.warn('[mfaSmsCode] Durable limit unavailable:', error.message);
            return 'unavailable';
        }
        return data === true ? 'ok' : 'limited';
    } catch (err) {
        console.warn('[mfaSmsCode] Durable limit threw:', err?.message || err);
        return 'unavailable';
    }
}

/* ── Backup codes: one counted door to fn_consume_mfa_backup_code ───────── */

export const MAX_BACKUP_CODE_CHECKS_PER_WINDOW = 10;
export const BACKUP_CODE_CHECK_WINDOW_SECONDS = 15 * 60;

/** A backup code is 8 hex characters. */
export function looksLikeBackupCode(code) {
    return /^[0-9a-fA-F]{8}$/.test(String(code || '').trim());
}

/** Backup codes are stored as the sha256 of their upper-case form. */
export function hashBackupCode(code) {
    return crypto.createHash('sha256').update(String(code).trim().toUpperCase()).digest('hex');
}

/**
 * Count one backup-code attempt for `userId`, then consume the code.
 * `userId` must be the id verified from the session, never a body value.
 *
 * @returns {ok:true, remaining}
 *        | {ok:false, reason:'limited'|'unavailable', status, body}  counter refused: nothing was consumed
 *        | {ok:false, reason:'error', error}                         the consume call failed
 *        | {ok:false, reason:'invalid'}                              wrong or already-used code
 */
export async function consumeBackupCode(supabase, userId, rawCode) {
    if (!supabase || !userId || !looksLikeBackupCode(rawCode)) {
        return { ok: false, reason: 'invalid' };
    }
    const lock = await durableAllow(
        supabase, `backup-code-check:mfa:${userId}`,
        MAX_BACKUP_CODE_CHECKS_PER_WINDOW, BACKUP_CODE_CHECK_WINDOW_SECONDS,
    );
    if (lock === 'unavailable') {
        return {
            ok: false, reason: 'unavailable', status: 503,
            body: { error: 'Unable to verify right now. Please try again.' },
        };
    }
    if (lock !== 'ok') {
        return {
            ok: false, reason: 'limited', status: 429,
            body: {
                error: 'Too many attempts. Try again in 15 minutes.',
                tooManyAttempts: true,
                locked: true,
                retryAfter: BACKUP_CODE_CHECK_WINDOW_SECONDS,
            },
        };
    }
    // The RPC holds SELECT ... FOR UPDATE, so two concurrent requests with
    // the same code cannot both succeed.
    const { data, error } = await supabase.rpc('fn_consume_mfa_backup_code', {
        p_user_id: userId,
        p_hashed_code: hashBackupCode(rawCode),
    });
    if (error) return { ok: false, reason: 'error', error };
    const row = Array.isArray(data) ? data[0] : data;
    if (!row?.consumed) return { ok: false, reason: 'invalid' };
    return { ok: true, remaining: row.remaining_count };
}

/**
 * Answer for a counter refusal from consumeBackupCode. True when it answered.
 * `titleCase` is for the routes whose copy is Title Case.
 */
export function sendBackupCodeRefusal(res, result, { titleCase = false } = {}) {
    if (!result || result.ok || (result.reason !== 'limited' && result.reason !== 'unavailable')) return false;
    const body = { ...result.body };
    if (titleCase) {
        body.error = result.reason === 'limited'
            ? 'Too Many Attempts. Try Again In 15 Minutes.'
            : 'Backup Code Could Not Be Checked. Try Again';
    }
    if (result.reason === 'limited') res.setHeader('Retry-After', String(BACKUP_CODE_CHECK_WINDOW_SECONDS));
    res.status(result.status).json(body);
    return true;
}

/**
 * Send an MFA code through the shared sms_otp_codes pipeline.
 * `userId` adds the per-account hourly cap; every route passes it.
 * A repeat inside the resend interval is ok:true with alreadySent, retryAfter
 * and the message to show; nothing new is texted.
 * @returns {ok:true, challengeId, phoneHint} | {ok:false, status, error, ...hints}
 */
export async function sendMfaCode(supabase, phone, { userId = null, req = null } = {}) {
    if (!smsProviderConfigured()) {
        console.warn('[mfaSmsCode] Twilio is not configured');
        return {
            ok: false,
            status: 503,
            error: 'Text messaging is temporarily unavailable. Use a backup code to continue.',
            useBackupCode: true,
        };
    }

    if (await smsNumberSuppressed(phone, { sb: supabase })) {
        return {
            ok: false,
            status: 400,
            error: 'That mobile number was refused by the carrier. Use a backup code or update your phone number.',
            code: 'PHONE_SUPPRESSED',
            useBackupCode: true,
        };
    }

    const key = mfaPhoneKey(phone);

    const live = await recentCodeSend(supabase, { userId, phoneKey: key, label: 'mfaSmsCode' });
    if (live) return alreadySent(live, phone, key);

    // Housekeeping — purge expired rows. Safe to leave unscoped: it only ever
    // removes rows that can no longer be verified by anyone.
    const { error: purgeErr } = await supabase
        .from('sms_otp_codes')
        .delete()
        .lt('expires_at', new Date().toISOString());
    if (purgeErr) console.warn('[mfaSmsCode] OTP purge failed:', purgeErr.message);

    // Rate limit, counted on the MFA namespace ONLY — otherwise anyone could
    // exhaust a victim's MFA quota by spamming the public signup OTP endpoint.
    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const { count, error: countError } = await supabase
        .from('sms_otp_codes')
        .select('id', { count: 'exact', head: true })
        .eq('phone', key)
        .gte('created_at', oneHourAgo);

    const tooMany = {
        ok: false,
        status: 429,
        error: 'Too many codes requested. Try again in an hour, or use a backup code.',
        useBackupCode: true,
    };
    const cannotTell = {
        ok: false,
        status: 503,
        error: 'Unable to send a code right now. Please try again, or use a backup code.',
        useBackupCode: true,
    };

    if (countError) {
        console.warn('[mfaSmsCode] Rate limit check error:', countError.message);
        return cannotTell;
    }
    if (count >= MAX_CODES_PER_HOUR) return tooMany;

    // The durable cap. Rows above are deleted on use and on expiry, so they
    // cannot hold an hourly limit on their own.
    const sendKeys = [`sms-code-send:mfa:${phone}`];
    if (userId) sendKeys.push(`sms-code-send:mfa-user:${userId}`);
    for (const sendKey of sendKeys) {
        const verdict = await durableAllow(supabase, sendKey, MAX_CODES_PER_HOUR, 3600);
        if (verdict === 'unavailable') return cannotTell;
        if (verdict !== 'ok') return tooMany;
    }

    // Platform guard (src/lib/smsSendGuard.mjs): allowed country and line
    // type, then durable per-number, per-account, per-address and
    // platform-wide counters. Anything but a pass refuses the send.
    const guard = await guardSmsSend(supabase, {
        phone,
        purpose: 'mfa',
        userId,
        callerKey: req ? durableCallerKey(req) : null,
    });
    if (!guard.ok) {
        if (guard.status === 429) return tooMany;
        if (guard.status === 400) return { ok: false, status: 400, error: guard.error, useBackupCode: true };
        return cannotTell;
    }

    const otpCode = crypto.randomInt(10 ** (MFA_CODE_LENGTH - 1), 10 ** MFA_CODE_LENGTH).toString();
    const expiresAt = new Date(Date.now() + OTP_TTL_MS).toISOString();

    // Namespaced insert, falling back to the bare number if the column
    // refuses the prefix. A CHECK constraint we cannot see from here must
    // degrade MFA to the old behaviour, not disable it.
    let row = null;
    let usedKey = key;
    let { data, error: insertError } = await supabase
        .from('sms_otp_codes')
        .insert({ phone: key, code: otpCode, expires_at: expiresAt, attempts: 0, user_id: userId })
        .select('id')
        .maybeSingle();

    if (insertError) {
        console.warn('[mfaSmsCode] Namespaced OTP insert failed, falling back to bare number:', insertError.message);
        usedKey = phone;
        ({ data, error: insertError } = await supabase
            .from('sms_otp_codes')
            .insert({ phone, code: otpCode, expires_at: expiresAt, attempts: 0, user_id: userId })
            .select('id')
            .maybeSingle());
        if (insertError) {
            console.warn('[mfaSmsCode] OTP insert error:', insertError.message);
            return { ok: false, status: 500, error: 'Failed to store verification code' };
        }
    }
    row = data;

    try {
        await sendTwilioCodeText({
            phone,                              // always the REAL number
            body: `Your Smarter.Poker code is: ${otpCode}. Expires in 10 min.`,
            statusCallback: smsStatusCallbackUrl(),
        });
    } catch (err) {
        // Do not leave an unusable code behind if the carrier refused it.
        if (row?.id) {
            const { error: delErr } = await supabase.from('sms_otp_codes').delete().eq('id', row.id);
            if (delErr) console.warn('[mfaSmsCode] Failed to clean up unsent OTP:', delErr.message);
        }
        console.warn('[mfaSmsCode] SMS send error:', err?.message || err);
        if (err?.code === 21211) return { ok: false, status: 400, error: 'Invalid phone number format', useBackupCode: true };
        if (err?.code === 21614) return { ok: false, status: 400, error: 'That number is not a valid mobile number', useBackupCode: true };
        if (err?.code === 21608 || err?.code === 21610) return { ok: false, status: 400, error: 'Cannot send SMS to that phone number', useBackupCode: true };
        if (err?.code === 'too_many_requests') {
            // Two taps that raced past the check above: the first one's code is
            // on its way. Only this request's own row was removed.
            const first = await recentCodeSend(supabase, { userId, phoneKey: key, label: 'mfaSmsCode' });
            if (first) return alreadySent(first, phone, key);
        }
        if (err?.code === 'too_many_requests') return { ok: false, status: 429, error: 'Too many codes requested. Try again in a few minutes, or use a backup code.', useBackupCode: true };
        if (err?.code === 'unauthorized') {
            return { ok: false, status: 503, error: 'Text messaging is temporarily unavailable. Use a backup code to continue.', useBackupCode: true };
        }
        return { ok: false, status: 502, error: 'Failed to send your code. Try again, or use a backup code.', useBackupCode: true };
    }

    return {
        ok: true,
        challengeId: row?.id || null,
        phoneHint: maskPhone(phone),
        codeLength: MFA_CODE_LENGTH,
        expiresInSec: Math.floor(OTP_TTL_MS / 1000),
        storageKey: usedKey,
    };
}

/** The answer to a repeat tap: the code already sent, under its own challenge id. */
function alreadySent({ id, retryAfter, message }, phone, storageKey) {
    return {
        ok: true,
        alreadySent: true,
        retryAfter,
        message,
        challengeId: id || null,
        phoneHint: maskPhone(phone),
        codeLength: MFA_CODE_LENGTH,
        expiresInSec: Math.floor(OTP_TTL_MS / 1000) - (OTP_RESEND_SECONDS - retryAfter),
        storageKey,
    };
}

/** One pass of the check against a single storage key. */
async function checkAgainstKey(supabase, key, code, challengeId, userId) {
    // Matched on the number AND the account that asked for the code
    // (sms_otp_codes.user_id): a code another account requested for the same
    // number is not this account's code.
    let query = supabase.from('sms_otp_codes').select('*').eq('phone', key).eq('user_id', userId);
    // Only trust a well-formed uuid — a malformed one would make Postgres
    // throw 22P02 instead of simply not matching.
    if (challengeId && UUID_RE.test(String(challengeId))) {
        query = query.eq('id', String(challengeId));
    }

    const { data: stored, error: fetchError } = await query
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

    if (fetchError) {
        console.warn('[mfaSmsCode] OTP fetch error:', fetchError.message);
        return { ok: false, status: 500, error: 'Failed to verify code' };
    }
    if (!stored) return { ok: false, notFound: true };

    if (new Date() > new Date(stored.expires_at)) {
        const { error: e } = await supabase.from('sms_otp_codes').delete().eq('id', stored.id);
        if (e) console.warn('[mfaSmsCode] Expired-row cleanup failed:', e.message);
        return { ok: false, status: 400, error: 'That code has expired. Please request a new one.', expired: true };
    }
    if (stored.attempts >= MAX_ATTEMPTS) {
        // The exhausted row stays until it expires. Deleting it here is what
        // let a caller reset the hourly cap by burning five guesses.
        return { ok: false, status: 429, error: 'Too many attempts. Please request a new code.', tooManyAttempts: true };
    }

    // Increment BEFORE comparing so a crash can never hand out a free guess.
    // An increment that did not land is a refusal: an uncounted try is a free one.
    const newAttempts = stored.attempts + 1;
    const { error: bumpErr } = await supabase
        .from('sms_otp_codes')
        .update({ attempts: newAttempts })
        .eq('id', stored.id);
    if (bumpErr) {
        console.warn('[mfaSmsCode] Attempt increment failed:', bumpErr.message);
        return { ok: false, status: 503, error: 'Unable to verify right now. Please try again.' };
    }

    let codeMatched = false;
    if (stored.code === TWILIO_VERIFY_MARKER) {
        // A code the phone-verification page asked Twilio Verify to send
        // (a current-number proof during a number change reads that row).
        const twilio = twilioCredentials();
        if (!twilioVerifyConfigured(twilio)) {
            return { ok: false, status: 503, error: 'Text messaging is temporarily unavailable. Use a backup code to continue.', useBackupCode: true };
        }
        try {
            const rawPhone = key.startsWith(MFA_KEY_PREFIX) ? key.slice(MFA_KEY_PREFIX.length) : key;
            const check = await checkTwilioVerification({
                phone: rawPhone,
                code,
                creds: twilio,
            });
            if (check.expired) {
                const { error: e } = await supabase.from('sms_otp_codes').delete().eq('id', stored.id);
                if (e) console.warn('[mfaSmsCode] Expired-row cleanup failed:', e.message);
                return { ok: false, status: 400, error: 'That code has expired. Please request a new one.', expired: true };
            }
            codeMatched = check.approved === true;
        } catch (verifyErr) {
            console.warn('[mfaSmsCode] Twilio Verify check failed:', verifyErr?.message || verifyErr);
            codeMatched = false;
        }
    } else {
        codeMatched = stored.code === code;
    }

    if (!codeMatched) {
        const remaining = MAX_ATTEMPTS - newAttempts;
        return {
            ok: false,
            status: 400,
            error: `Invalid verification code. ${remaining} attempt${remaining !== 1 ? 's' : ''} remaining.`,
            remainingAttempts: remaining,
        };
    }

    const { error: delErr } = await supabase.from('sms_otp_codes').delete().eq('id', stored.id);
    if (delErr) console.warn('[mfaSmsCode] Consumed-code cleanup failed:', delErr.message);

    return { ok: true };
}

/**
 * Check a texted MFA code (6 digits; a 4-digit code issued before 2026-12-08
 * still verifies). Tries the namespaced key first, then the bare number, so
 * codes written by the insert fallback still verify.
 *
 * `userId` keys the cross-code lock: 10 checks per 15 minutes per account,
 * whatever code they are aimed at. Every route passes it.
 *
 * @returns {ok:true} | {ok:false, status, error, ...hints}
 */
export async function checkSmsCode(supabase, phone, rawCode, challengeId, { userId = null } = {}) {
    const code = String(rawCode || '').trim();
    // A code belongs to an account. Without one there is nothing to match it
    // against, and "could not tell" is never a pass.
    if (!userId) {
        return { ok: false, status: 401, error: 'Sign in to verify a code' };
    }
    if (!/^\d{4,6}$/.test(code)) {
        return { ok: false, status: 400, error: `Verification code must be ${MFA_CODE_LENGTH} digits` };
    }

    const lock = await durableAllow(
        supabase, `sms-code-check:mfa:${userId}`, MAX_CHECKS_PER_WINDOW, CHECK_WINDOW_SECONDS,
    );
    if (lock === 'unavailable') {
        return { ok: false, status: 503, error: 'Unable to verify right now. Please try again.' };
    }
    if (lock !== 'ok') {
        return {
            ok: false,
            status: 429,
            error: 'Too many attempts. Try again in 15 minutes, or use a backup code.',
            tooManyAttempts: true,
            locked: true,
            useBackupCode: true,
            retryAfter: CHECK_WINDOW_SECONDS,
        };
    }

    const { error: purgeErr } = await supabase
        .from('sms_otp_codes')
        .delete()
        .lt('expires_at', new Date().toISOString());
    if (purgeErr) console.warn('[mfaSmsCode] OTP purge failed:', purgeErr.message);

    const primary = await checkAgainstKey(supabase, mfaPhoneKey(phone), code, challengeId, userId);
    if (!primary.notFound) return primary;

    const fallback = await checkAgainstKey(supabase, phone, code, challengeId, userId);
    if (!fallback.notFound) return fallback;

    return {
        ok: false,
        status: 400,
        error: 'No verification code found. Please request a new code.',
        expired: true,
    };
}

/**
 * Resolve the phone that backs a user's SMS factor.
 *
 * A bound factor answers with the number written on the factor row at
 * enrolment, whatever profiles.phone says now. Only a factor enrolled before
 * binding existed falls back to the profile's verified number.
 *
 * @returns {ok:true, phone, bound} | {ok:false, status, error, ...hints}
 */
export async function resolveFactorPhone(supabase, userId) {
    const { data: factor, error: factorError } = await supabase
        .from('user_mfa_factors')
        .select('secret')
        .eq('user_id', userId)
        .maybeSingle();
    if (factorError) {
        console.warn('[mfaSmsCode] Factor lookup failed:', factorError.message);
        return { ok: false, status: 503, error: 'Unable to verify right now. Please try again.' };
    }
    const bound = boundFactorPhone(factor?.secret);
    if (bound) return { ok: true, phone: bound, bound: true };

    // Authenticator only: there is no number to text. Never fall back to the
    // profile phone, which was never proven as this account's factor.
    if (isAuthenticatorOnlyFactor(factor?.secret)) {
        return {
            ok: false,
            status: 409,
            error: 'This Account Uses An Authenticator App. Enter The 6 Digit Code From Your App, Or A Backup Code.',
            code: 'AUTHENTICATOR_ONLY',
            useAuthenticator: true,
        };
    }

    const { data: profile, error } = await supabase
        .from('profiles')
        .select('phone, phone_verified')
        .eq('id', userId)
        .maybeSingle();

    if (error) {
        console.warn('[mfaSmsCode] Profile lookup failed:', error.message);
        return { ok: false, status: 503, error: 'Unable to verify right now. Please try again.' };
    }

    const phone = profile?.phone ? normalizePhone(profile.phone) : null;
    if (!phone || !isSendablePhone(phone) || profile?.phone_verified !== true) {
        return {
            ok: false,
            status: 409,
            error: 'The mobile number on this account is no longer verified. Use one of your backup codes instead.',
            code: 'PHONE_NOT_VERIFIED',
            useBackupCode: true,
        };
    }

    return { ok: true, phone, bound: false };
}

/**
 * What stands on the account before a phone number is written: the verified
 * number (if any), whether two-factor is on, and the number the factor texts.
 * Used by /api/sms/verify-otp to decide whether a write is a first
 * verification or a change of someone's sign-in factor. The caller's own row
 * only; nothing here is returned to a browser. Unreadable is `ok:false`.
 *
 * @returns {ok:true, verifiedPhone, mfaOn, factorPhone} | {ok:false}
 */
export async function readStandingPhoneFactor(supabase, userId) {
    const { data: profile, error: profileError } = await supabase
        .from('profiles')
        .select('phone, phone_verified')
        .eq('id', userId)
        .maybeSingle();
    const { data: factor, error: factorError } = await supabase
        .from('user_mfa_factors')
        .select('enabled, secret')
        .eq('user_id', userId)
        .maybeSingle();
    if (profileError || factorError) {
        console.warn('[mfaSmsCode] Standing factor read failed:', profileError?.message || factorError?.message);
        return { ok: false };
    }
    const raw = profile?.phone_verified === true && profile.phone ? String(profile.phone).trim() : '';
    // Stored numbers are E.164 already; a bare 10 or 11 digit US number is tolerated.
    const verifiedPhone = raw.startsWith('+') ? '+' + raw.replace(/\D/g, '') : (raw ? normalizePhone(raw) : '');
    // A factor that is only the authenticator app does not live on a phone, so
    // a number change neither needs nor moves it (2026-12-11, wave 2).
    const mfaOn = factor?.enabled === true && !isAuthenticatorOnlyFactor(factor?.secret);
    const factorPhone = mfaOn ? (boundFactorPhone(factor.secret) || verifiedPhone) : '';
    return { ok: true, verifiedPhone, mfaOn, factorPhone };
}

/**
 * Tell the account holder that a sign-in setting changed: one email to the
 * account's address and, when a number is given and direct texting is
 * configured, one text to that number (the OLD number on a phone change).
 * Best effort by design: the change it reports has already been authorized
 * and saved, so a notice that cannot be sent never undoes or blocks it.
 *
 * @returns {email:boolean, sms:boolean}
 */
export async function sendAccountSecurityNotice({
    userId, email = '', phone = '', what, sendEmail = sendTransactionalEmail, sendSmsImpl = sendSms, nowMs = Date.now(),
} = {}) {
    const result = { email: false, sms: false };
    const line = `${what} If this was not you, change your password now and contact support@smarter.poker.`;
    try {
        if (email && isDeliverableAddress(email)) {
            const sent = await sendEmail({
                to: email,
                subject: 'A Sign-In Setting On Your Smarter.Poker Account Changed',
                text: line,
                html: `<p style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5;">${line}</p>`,
                idempotencyKey: `security-notice:${String(userId).toLowerCase()}:${Math.floor(nowMs / 60000)}`,
            });
            result.email = sent?.ok === true;
        }
    } catch (err) {
        console.warn('[mfaSmsCode] Security notice email failed:', err?.message || err);
    }
    try {
        // The text leg uses the shared REST sender (no SDK); it does nothing
        // when no direct texting provider is configured.
        if (phone && isSendablePhone(phone)) {
            const sent = await sendSmsImpl(`Smarter.Poker: ${line}`, { to: phone });
            result.sms = sent?.ok === true;
        }
    } catch (err) {
        console.warn('[mfaSmsCode] Security notice text failed:', err?.message || err);
    }
    return result;
}

export default {
    MAX_ATTEMPTS,
    MAX_CODES_PER_HOUR,
    OTP_TTL_MS,
    MFA_KEY_PREFIX,
    twilioConfigured,
    smsProviderConfigured,
    normalizePhone,
    maskPhone,
    isSendablePhone,
    mfaPhoneKey,
    sendMfaCode,
    checkSmsCode,
    resolveFactorPhone,
    factorSecretFor,
    boundFactorPhone,
    durableAllow,
    readStandingPhoneFactor,
    sendAccountSecurityNotice,
};
