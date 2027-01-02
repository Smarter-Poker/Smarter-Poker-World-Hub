/* ═══════════════════════════════════════════════════════════════════════════
   TWILIO SMS — VERIFY OTP CODE
   POST /api/sms/verify-otp

   HARDENED v2 — Feb 2026
   ─────────────────────────────────────────────────────────────────────────
   • Supabase-backed OTP store (survives serverless cold starts)
   • Shared phone normalisation logic (identical to send-otp.js)
   • Strict 4-digit code validation
   • Auto-cleanup of expired rows before lookup
   • Atomic attempt tracking + remaining-attempt feedback
   • Defensive error handling at every Supabase call

   HARDENED v3 — July 26, 2026 (Diamond Rewards Standard v2)
   ─────────────────────────────────────────────────────────────────────────
   THE HOLE: this route read `userId` straight out of the REQUEST BODY with no
   JWT check whatsoever, then stamped `phone_verified = true`, `is_vip = true`
   and a 90-day `vip_expires_at` onto that account — running under the SERVICE
   ROLE, so RLS and the profiles guard trigger waved it through. Anyone who
   could receive an SMS on any phone could hand themselves (or overwrite) VIP
   on ANY account id they could guess or scrape. Free money, no login required.

   THE FIX
     1. The body-supplied `userId` is now IGNORED, always. The only identity
        this route will act on comes from a verified `Authorization: Bearer
        <jwt>` resolved through supabase.auth.getUser(token) — the
        argument-ful, server-side form. (Written here without the token
        argument until 2026-08-25, which is a lie about what line 97 does
        AND trips CHECK C in the pre-commit hook: that guard greps file
        CONTENT, so a comment spelling the forbidden call made every future
        edit to this file uncommittable.)
     2. A token that is present but invalid/expired is a hard 401 — no silent
        downgrade to the anonymous path.
     3. NO token at all is a hard 401 (2026-10-08). The signup form stopped
        verifying a phone before supabase.auth.signUp() on 2026-10-07; the
        only caller is the signed-in /hub/verify-phone screen.
     4. Free VIP grant cut 90 days → 30 days, matching the standard signup
        trial (supabase/migrations/20260330120000_vip_paywall_30day_trial.sql).
        VIP is a subscription; a 90-day giveaway for owning a phone was three
        months of 150/day + 4,500/month diamond ceilings ($45/mo of headroom)
        for $0.
     5. Phone verification now pays the catalog's `phone_verified` action
        (25 diamonds) through award_diamonds_v2 — the single capped, idempotent,
        service-role-only award path — instead of writing a cosmetic
        zero-amount diamond_transactions row that credited nothing.
        SUPERSEDED 2026-12-14 (Dan): the phone pays the free VIP month only.
        No catalog Diamonds, no welcome Diamonds, no signup chips; those come
        with the paid $1 first month of VIP (src/lib/store/vipSignupPromo.mjs).
        SUPERSEDED 2026-12-17 (Dan, two rulings the same evening):
          "eliminate the 'verify your phone number' for one month free vip,
           that doesn't exist anymore, its $1 VIP Only." and then
          "no don't retire it completly, they can still get 500 diamonds for
           verifying there phone number... make that the promo and thing to
           do to get more phone number validations."
        Verifying a phone now pays 500 promotional Diamonds once per account
        and grants NO VIP. This route never writes is_vip or vip_expires_at,
        so nobody's existing VIP time is shortened or revoked. The 500 are
        minted through fn_ca_mint under op signup:<uid> (the welcome package's
        own lifetime-once op), so an account already paid under that op, or
        at birth (src/lib/welcomePackage.js), is never paid twice. The $1 VIP
        signup's 500 Diamonds are a separate op (vip-signup:<uid>) and neither
        blocks the other.
     7. (2026-12-08, review F2.3 and F2.5) A number that is already someone's
        sign-in factor cannot be replaced on a session alone. When the account
        has two-factor on, moving it to another number needs the current
        factor: a fresh second-factor confirmation, or a code texted to the
        number the factor is bound to. When the account has a verified number
        and no two-factor, it needs a code sent to that current number. A
        first verification needs neither. The old number and the account's
        email are told about the change. Checks are counted durably per
        account across codes, an exhausted code is left to expire instead of
        being deleted, and anything that cannot be read is a refusal.
     8. Ownership is checked before sending, then again after a correct
        code in case another account verified the number in the meantime.
   ═══════════════════════════════════════════════════════════════════════════ */

import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { isDisposableEmail } from '../../../src/lib/antiAbuse';
import { resolvePhone } from '../../../src/lib/smsSendGuard.mjs';
import {
    isValidPhoneE164,
    checkTwilioVerification,
    lookupPhoneCarrierType,
    twilioCredentials,
    twilioVerifyConfigured,
    TWILIO_VERIFY_MARKER,
    OTP_MAX_ATTEMPTS,
} from '../../../src/lib/phoneVerification.mjs';

import { requireRecentMfa, raiseMfaProofEpoch } from '../../../src/lib/mfaGate';
import {
    checkSmsCode,
    readStandingPhoneFactor,
    factorSecretFor,
    isSendablePhone,
    maskPhone,
    durableAllow,
    sendAccountSecurityNotice,
    MAX_CHECKS_PER_WINDOW,
    CHECK_WINDOW_SECONDS,
} from '../../../src/lib/mfaSmsCode';
import { requestVipSignupChips } from '../../../src/lib/store/vipSignupPromo.mjs';
import { welcomePackageAlreadyPaid } from '../../../src/lib/welcomePackage';
import { sendEmailVerification } from '../../../src/lib/email/sendEmailVerification.mjs';
import {
    resolveExistingVerifiedPhoneOwner,
    buildExistingAccountRecoveryHint,
    recordDeviceSightingBeforeVerification,
    isValidDeviceSightingUuid,
} from '../../../src/lib/security/antiAbuseShadow.mjs';

const GROWTH_PARTNER_CODE_RE = /^(?:DEALER|CREATOR)-[A-Z0-9]{4,16}$/i;
const GROWTH_SOURCE_REF_CODE_RE = /^lf_[a-z0-9_-]{4,40}$/i;
const GROWTH_TABLE_CODE_RE = /^[A-Z0-9]{2,10}(?:-[A-Z0-9]{2,16})+$/;

function normalizeGrowthTableCode(raw) {
    const clean = String(raw || '').trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
    if (!clean || clean.length < 4 || clean.length > 28) return '';
    return GROWTH_TABLE_CODE_RE.test(clean) ? clean : '';
}

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        const key = requireServiceRoleKey('sms/verify-otp');
        _supabase = createClient(url, key);
    }
    return _supabase;
}

const MAX_ATTEMPTS = OTP_MAX_ATTEMPTS;

// The profile trigger can settle the phone reward before the subsequent
// idempotent signup claim runs. Never infer a new credit from an existing
// award or a wallet balance, and never turn an unreadable receipt into a
// failed verification that asks the player for a second code.
async function signupChipReceipt(db, userId) {
    try {
        const { data, error } = await db.from('sp_signup_welcome_back_awards')
            .select('op_id, club_id, amount, transaction_id')
            .eq('user_id', userId).eq('status', 'awarded').limit(2);
        if (error || !Array.isArray(data) || data.length > 1) return undefined;
        return data.length === 0 ? null : data[0];
    } catch { return undefined; }
}

async function postedSignupChips(db, userId, receipt) {
    if (!receipt?.op_id || !receipt.club_id || Number(receipt.amount) !== 25) return 0;
    try {
        const { data, error } = await db.from('chip_ledger').select('id')
            .eq('correlation_id', receipt.op_id).eq('club_id', receipt.club_id)
            .eq('to_entity_id', userId).eq('to_type', 'player_wallet')
            .eq('status', 'posted').in('category', ['promo', 'promo_send']).eq('amount', 25).limit(2);
        return !error && Array.isArray(data) && data.length === 1 ? 25 : 0;
    } catch { return 0; }
}

/* ── Phone verification pays 500 Diamonds, never VIP (Dan, 2026-12-17). The
      free VIP month it used to pay (90 days, then 30) is retired: VIP starts
      with the $1 first month only. The response still carries
      vipGranted:false / vipDays:0 so older clients keep working. ─────────── */
const PHONE_VERIFY_DIAMONDS = 500;

/**
 * Resolve the caller's identity from the Authorization header ONLY.
 *
 * Returns { userId, email, error }.
 *   • no header            → { userId: null }          (refused with 401 below)
 *   • header + valid jwt   → { userId: '<uuid>', email }
 *   • header + bad jwt     → { userId: null, error: 'Invalid or expired session' }
 *
 * The request body is never consulted. That was the whole vulnerability.
 */
async function resolveAuthedUser(req, supabase) {
    const raw = req.headers.authorization || '';
    if (!raw.startsWith('Bearer ')) return { userId: null };

    const token = raw.slice(7).trim();
    if (!token) return { userId: null };

    try {
        const { data, error } = await supabase.auth.getUser(token);
        if (error || !data?.user?.id) {
            return { userId: null, error: 'Invalid or expired session' };
        }
        return {
            userId: data.user.id,
            email: typeof data.user.email === 'string' ? data.user.email.trim() : '',
            userMetadata: data.user.user_metadata || {},
            authUser: data.user,
        };
    } catch (err) {
        console.warn('[verify-otp] auth.getUser threw:', err?.message || err);
        return { userId: null, error: 'Invalid or expired session' };
    }
}

export default async function handler(req, res) {
  try {
    if (['POST','PUT','PATCH','DELETE'].includes(req.method)) {
      if (!applyRateLimit(req, res, LIMITS.write)) return;
    }

      if (req.method !== 'POST') {
          return res.status(405).json({ success: false, error: 'Method not allowed' });
      }

      const supabase = getSupabase();

      // ═══════════════════════════════════════════════════════════════════
      // IDENTITY — from the JWT, never from the body.
      // A present-but-invalid token is rejected outright so a stale session
      // is never mistaken for a signed-out caller.
      // ═══════════════════════════════════════════════════════════════════
      const { userId: authedUserId, email: authedEmail, userMetadata: authedUserMetadata, authUser: authedUserObj, error: authError } = await resolveAuthedUser(req, supabase);
      if (authError) {
          return res.status(401).json({ success: false, error: authError });
      }
      // AUTHENTICATED ONLY (2026-10-08). The signup form no longer verifies a
      // phone before supabase.auth.signUp(), so the session-less path has no
      // caller left. Leaving it open let anyone burn OTP attempts and write
      // phone_verification_receipts with no account at all.
      if (!authedUserId) {
          return res.status(401).json({ success: false, error: 'Sign in to verify your phone number' });
      }

      try {
          const { phone, countryCode, code, deviceId: rawBodyDeviceId } = req.body || {};

          // Loud breadcrumb if a client still ships userId in the body — it is
          // inert now, but it tells us which callers still need updating.
          if (req.body?.userId && req.body.userId !== authedUserId) {
              console.warn(
                  '[verify-otp] Ignoring body-supplied userId',
                  req.body.userId,
                  '- identity comes from the bearer token only (authed:', authedUserId || 'none', ')'
              );
          }

          // ── Guard: inputs required ───────────────────────────────────────
          if (!phone || !code) {
              return res.status(400).json({ success: false, error: 'Phone number and code are required' });
          }

          // ── Guard: code must be 4-6 digits (4 for SMS/Call, 4-6 for Verify) ─
          const trimmedCode = String(code).trim();
          if (!/^\d{4,6}$/.test(trimmedCode)) {
              return res.status(400).json({ success: false, error: 'Verification Code Must Be 4 To 6 Digits' });
          }

          const cleanPhone = resolvePhone(phone, countryCode || '+1');

          // ── Guard: valid US/Canada (+1 + 10 digits) or international E.164 ─
          if (!isValidPhoneE164(cleanPhone)) {
              return res.status(400).json({ success: false, error: 'Invalid phone number format' });
          }

          // ── Durable check lock: this account, across every code ──────────
          const checkLock = await durableAllow(
              supabase, `sms-code-check:phone-verify:${authedUserId}`, MAX_CHECKS_PER_WINDOW, CHECK_WINDOW_SECONDS,
          );
          if (checkLock === 'unavailable') {
              return res.status(503).json({ success: false, error: 'Unable To Verify Right Now. Please Try Again.' });
          }
          if (checkLock !== 'ok') {
              return res.status(429).json({
                  success: false,
                  error: 'Too Many Attempts. Please Wait 15 Minutes And Try Again.',
                  tooManyAttempts: true,
                  locked: true,
                  retryAfter: CHECK_WINDOW_SECONDS,
              });
          }

          // ═══════════════════════════════════════════════════════════════
          // CURRENT-FACTOR PROOF (F2.3). Runs before the new number's code
          // is looked at, so a refused change does not use that code up.
          // ═══════════════════════════════════════════════════════════════
          const standing = await readStandingPhoneFactor(supabase, authedUserId);
          if (!standing.ok) {
              return res.status(503).json({ success: false, error: 'Unable To Verify Right Now. Please Try Again.' });
          }
          const { verifiedPhone, mfaOn, factorPhone } = standing;
          const changingNumber = mfaOn
              ? factorPhone !== cleanPhone
              : Boolean(verifiedPhone) && verifiedPhone !== cleanPhone;

          if (changingNumber) {
              const currentCode = typeof req.body?.currentCode === 'string' ? req.body.currentCode.trim() : '';
              const currentChallengeId = typeof req.body?.currentChallengeId === 'string' ? req.body.currentChallengeId : null;
              if (mfaOn) {
                  if (!isSendablePhone(cleanPhone)) {
                      return res.status(400).json({
                          success: false,
                          code: 'MFA_NUMBER_NOT_TEXTABLE',
                          error: 'Two-Factor Codes Can Only Be Texted To A US Mobile Number. Turn Off Two-Factor Before Moving To This Number.',
                      });
                  }
                  let proven = (await requireRecentMfa(req, supabase, { id: authedUserId })).ok === true;
                  if (!proven && currentCode && factorPhone) {
                      const proof = await checkSmsCode(supabase, factorPhone, currentCode, currentChallengeId, { userId: authedUserId });
                      if (!proof.ok) {
                          const { ok: _ok, status, ...rest } = proof;
                          return res.status(status).json({ success: false, code: 'CURRENT_FACTOR_REQUIRED', ...rest });
                      }
                      proven = true;
                  }
                  if (!proven) {
                      return res.status(403).json({
                          success: false,
                          code: 'CURRENT_FACTOR_REQUIRED',
                          error: 'Confirm With Your Current Two-Factor Code Before Changing The Phone Number On This Account.',
                          requiresMfa: true,
                          requiresStepUp: true,
                      });
                  }
              } else {
                  if (!currentCode) {
                      return res.status(403).json({
                          success: false,
                          code: 'CURRENT_PHONE_CODE_REQUIRED',
                          error: 'Enter A Code Sent To Your Current Phone Number Before Changing It.',
                          requiresCurrentPhoneCode: true,
                          currentPhoneHint: maskPhone(verifiedPhone),
                      });
                  }
                  const proof = await checkSmsCode(supabase, verifiedPhone, currentCode, null, { userId: authedUserId });
                  if (!proof.ok) {
                      const { ok: _ok, status, ...rest } = proof;
                      return res.status(status).json({ success: false, code: 'CURRENT_PHONE_CODE_REQUIRED', ...rest });
                  }
              }
          }

          // ── Housekeeping: purge expired OTP rows (any phone) ─────────────
          const { error: err_sms_otp_codes_3z13v } = await supabase
            .from('sms_otp_codes')
            .delete()
              .lt('expires_at', new Date().toISOString());
          if (err_sms_otp_codes_3z13v) console.warn('[Supabase] Silent mutation failed in sms_otp_codes:', err_sms_otp_codes_3z13v.message);

          // ── Look up stored OTP ───────────────────────────────────────────
          // A code is matched on the number AND the signed-in account that
          // asked for it (sms_otp_codes.user_id, written by send-otp). Keyed on
          // the number alone, the newest code for a number was whoever asked
          // last: a second account requesting a code for the same number
          // replaced (and spent attempts on) the first account's code, and a
          // code requested by one account could be redeemed by another.
          // A row with no user_id (written before send-otp recorded it) never
          // matches; it expires within ten minutes.
          const { data: storedOtp, error: fetchError } = await supabase
              .from('sms_otp_codes')
              .select('*')
              .eq('phone', cleanPhone)
              .eq('user_id', authedUserId)
              .order('created_at', { ascending: false })
              .limit(1)
              .maybeSingle();

          if (fetchError) {
              console.warn('[verify-otp] DB fetch error:', fetchError);
              return res.status(500).json({ success: false, error: 'Failed to verify code' });
          }

          if (!storedOtp) {
              return res.status(400).json({
                  success: false, error: 'No verification code found. Please request a new code.',
                  expired: true
              });
          }

          // ── Check if expired (belt-and-suspenders after cleanup) ─────────
          if (new Date() > new Date(storedOtp.expires_at)) {
              const { error: err_sms_otp_codes_swatr } = await supabase.from('sms_otp_codes').delete().eq('id', storedOtp.id);
              if (err_sms_otp_codes_swatr) console.warn('[Supabase] Silent mutation failed in sms_otp_codes:', err_sms_otp_codes_swatr.message);
              return res.status(400).json({
                  success: false, error: 'Verification code has expired. Please request a new code.',
                  expired: true
              });
          }

          // ── Check attempt limit ──────────────────────────────────────────
          // The exhausted row is left to expire: deleting it reset the hourly
          // send cap for anyone willing to burn five guesses (F2.5).
          if (storedOtp.attempts >= MAX_ATTEMPTS) {
              return res.status(429).json({
                  success: false, error: 'Too many attempts. Please request a new code.',
                  tooManyAttempts: true
              });
          }

          // ── Increment attempts BEFORE comparing ──────────────────────────
          const newAttempts = storedOtp.attempts + 1;
          const { error: err_sms_otp_codes_e62kk } = await supabase
            .from('sms_otp_codes')
            .update({ attempts: newAttempts })
              .eq('id', storedOtp.id);
          if (err_sms_otp_codes_e62kk) {
              // An attempt that was not counted is a free guess. Refuse it.
              console.warn('[verify-otp] attempt increment failed:', err_sms_otp_codes_e62kk.message);
              return res.status(503).json({ success: false, error: 'Unable To Verify Right Now. Please Try Again.' });
          }

          // ── Compare code (Twilio Verify, or a local code still in sms_otp_codes) ─
          let codeMatched = false;
          if (storedOtp.code === TWILIO_VERIFY_MARKER) {
              const twilio = twilioCredentials();
              if (!twilioVerifyConfigured(twilio)) {
                  return res.status(503).json({ success: false, error: 'Verification service temporarily unavailable.' });
              }
              try {
                  const check = await checkTwilioVerification({
                      phone: cleanPhone,
                      code: trimmedCode,
                      creds: twilio,
                  });
                  if (check.expired) {
                      const { error: delExpErr } = await supabase.from('sms_otp_codes').delete().eq('id', storedOtp.id);
                      if (delExpErr) console.warn('[verify-otp] expired verify row delete failed:', delExpErr.message);
                      return res.status(400).json({
                          success: false,
                          error: 'Verification code has expired. Please request a new code.',
                          expired: true,
                      });
                  }
                  codeMatched = check.approved === true;
              } catch (verifyErr) {
                  console.warn('[verify-otp] Twilio Verify check failed:', verifyErr?.message || verifyErr);
                  // Twilio never judged this code. Calling it wrong cost the player
                  // an attempt and sent them hunting for a typo that was not there.
                  if (verifyErr?.code === 'too_many_requests') {
                      return res.status(429).json({ success: false, error: 'Too many attempts. Please request a new code.', tooManyAttempts: true });
                  }
                  // Twilio refusing the code's own form is an answer: it is wrong.
                  if (verifyErr?.status !== 400) {
                      const { error: refundErr } = await supabase.from('sms_otp_codes')
                          .update({ attempts: newAttempts - 1 }).eq('id', storedOtp.id).eq('attempts', newAttempts);
                      if (refundErr) console.warn('[verify-otp] attempt refund failed:', refundErr.message);
                      return res.status(503).json({ success: false, error: 'Your Code Could Not Be Checked Right Now. Please Try Again.' });
                  }
              }
          } else {
              // A local code (digits). A marker left by the retired stand-in
              // provider is never digits, so it can only fail and expire.
              codeMatched = storedOtp.code === trimmedCode;
          }

          if (!codeMatched) {
              const remaining = MAX_ATTEMPTS - newAttempts;
              return res.status(400).json({
                  success: false, error: `Invalid verification code. ${remaining} attempt${remaining !== 1 ? 's' : ''} remaining.`,
                  invalid: true,
                  remainingAttempts: remaining
              });
          }

          // The code is right. Its row is deleted below, once the one question that
          // can still say "could not tell" has been answered.


          // ═══════════════════════════════════════════════════════════════
          // GUARD: PHONE UNIQUENESS — runs on BOTH paths.
          // ───────────────────────────────────────────────────────────────
          // One verified handset, one account. This is the single strongest
          // anti-multi-account / anti-farming control we have: every free
          // diamond in the catalog is real money, and the cheapest attack on
          // the whole economy is 50 throwaway accounts.
          //
          // Recheck after the code matched. A second account might have
          // verified this number after the authenticated pre-send check.
          // The caller's own row is excluded so re-verifying your own number
          // is allowed (it pays nothing a second time, see below).
          // ═══════════════════════════════════════════════════════════════
          const dupCheck = await resolveExistingVerifiedPhoneOwner(supabase, {
              cleanPhone,
              authedUserId,
          });

          if (dupCheck.dbError) {
              // Fail CLOSED. A DB hiccup must not become a free pass around the
              // one control standing between us and mass account farming.
              console.warn('[verify-otp] Duplicate-phone check failed:', dupCheck.dbError.message);
              // And it must not cost the player their code (2027-01-02): Twilio
              // approves a code once, so the same code typed again was answered
              // "expired". The code they just proved is kept here until it expires.
              const { error: keepErr } = await supabase.from('sms_otp_codes')
                  .update({ code: trimmedCode, attempts: newAttempts - 1 }).eq('id', storedOtp.id).eq('attempts', newAttempts);
              if (keepErr) console.warn('[verify-otp] proven code not kept:', keepErr.message);
              return res.status(503).json({
                  success: false,
                  error: 'Your Code Is Right, But This Number Could Not Be Checked Just Now. Please Try Again.'
              });
          }

          // ── ✅ Success — delete the OTP row ──────────────────────────────
          const { error: err_sms_otp_codes_kisnd } = await supabase.from('sms_otp_codes').delete().eq('id', storedOtp.id);
          if (err_sms_otp_codes_kisnd) console.warn('[Supabase] Silent mutation failed in sms_otp_codes:', err_sms_otp_codes_kisnd.message);

          if (dupCheck.ownerId) {
              console.warn(
                  `[verify-otp] Security block: ${authedUserId} tried to verify phone ${cleanPhone} already bound to verified account ${dupCheck.ownerId} (${dupCheck.source || 'profiles'}).`
              );
              const existingAccount = await buildExistingAccountRecoveryHint(supabase, {
                  ownerId: dupCheck.ownerId,
                  ownerUsername: dupCheck.ownerUsername,
              });
              return res.status(409).json({
                  success: false,
                  reason: 'phone_taken',
                  code: 'PHONE_BOUND_TO_EXISTING_ACCOUNT',
                  error: 'This Phone Number Is Already Verified On Your Existing Smarter.Poker Account.',
                  existingAccount,
              });
          }

          // ── Record browser device + public client IP sighting BEFORE updating
          // profiles.phone_verified or invoking fn_ca_signup_bonus so World Hub
          // verifiers never stall on fn_ca_free_signup_bonus_auto_deny's
          // `device_sighting_required` check (blakeh 35h root-cause fix).
          {
              let candidateDeviceId = isValidDeviceSightingUuid(rawBodyDeviceId) ? rawBodyDeviceId : null;
              if (!candidateDeviceId) {
                  try {
                      const { readDeviceIdFromRequest } = await import('../../../src/lib/acquisition/deviceIdCookie.mjs');
                      candidateDeviceId = readDeviceIdFromRequest(req);
                  } catch { /* optional cookie fallback */ }
              }
              if (candidateDeviceId) {
                  await recordDeviceSightingBeforeVerification(supabase, {
                      userId: authedUserId,
                      deviceId: candidateDeviceId,
                      headers: req.headers || {},
                      remoteAddress: String(req.socket?.remoteAddress || ''),
                  });
              }
          }

          // ═══════════════════════════════════════════════════════════════
          // AUTHENTICATED PATH — persist the verification and pay the 500
          // phone-verification Diamonds. NEVER VIP.
          //
          // Dan, 2026-12-17: "eliminate the 'verify your phone number' for
          // one month free vip, that doesn't exist anymore, its $1 VIP Only."
          // and minutes later: "no don't retire it completly, they can still
          // get 500 diamonds for verifying there phone number... make that
          // the promo and thing to do to get more phone number validations."
          // (Supersedes 2026-12-14: "if they verify there phone number they
          // will still get 1 month vip, but only vip.")
          //
          // The phone pays 500 Diamonds once per account (first verification,
          // non-disposable email). The seasonal phone chips are separate
          // from the paid VIP chips. VIP time is never changed here.
          // ═══════════════════════════════════════════════════════════════
          const vipGranted    = false;
          let diamondsAwarded = 0;
          let welcomeDiamonds = 0;
          let promoChipsGranted = 0;
          let promoChipsStatus  = null;
          let emailVerificationSent = false;
          let emailCodeSent = false;
          let emailMasked = '';
          let adOffer = null;
          // What the verification did, for an honest success screen:
          //   'granted'             the 500 Diamonds were minted now
          //   'already_claimed'     this account was paid before (replayed)
          //   'phone_verified'      a re-verification or number change: the
          //                         Diamonds are for the first verification
          //   'withheld_disposable' throwaway inbox: verified, nothing paid
          //   'mint_refused'        the Mint refused or could not be asked
          let packageStatus   = 'phone_verified';

          // Same throwaway-inbox rule ensure-profile applies: the account
          // keeps full access and a verified phone, but no free money.
          const isDisposable = isDisposableEmail(authedEmail || '');

          try {
              const { data: profile, error: profileReadErr } = await supabase
                  .from('profiles')
                  .select('phone_verified, email_verified, created_at')
                  .eq('id', authedUserId)
                  .maybeSingle();
              // FAIL CLOSED (2026-10-08): no row at all means nothing can be saved.
              if (profileReadErr || !profile) {
                  console.warn('[verify-otp] profile read failed:', profileReadErr?.message || 'no profile row');
                  return res.status(503).json({
                      success: false,
                      error: 'Your Code Was Correct But We Could Not Save The Verification. Please Request A New Code And Try Again.',
                  });
              }

              const firstVerification = profile.phone_verified !== true;
              const signupBefore = firstVerification && !isDisposable
                  ? await signupChipReceipt(supabase, authedUserId) : undefined;
              // Always update phone + phone_verified
              const updateFields = {
                  phone: cleanPhone,
                  phone_verified: true,
              };

              const { data: updatedRows, error: updateError } = await supabase
                  .from('profiles')
                  .update(updateFields)
                  .eq('id', authedUserId)
                  .select('id');

              if (updateError || !updatedRows || updatedRows.length === 0) {
                  // FAIL CLOSED (2026-10-08). The OTP row is already consumed; a
                  // 200 here used to tell the player "You're all set" while the
                  // profile still said unverified, and the hub sent them straight
                  // back to the welcome screen for a fresh code with no explanation.
                  console.warn('[verify-otp] Profile update error:', updateError?.message || 'no row updated');
                  return res.status(503).json({
                      success: false,
                      error: 'Your Code Was Correct But We Could Not Save The Verification. Please Request A New Code And Try Again.',
                  });
              } else {
                  // ── The number changed: move the factor, tell the holder ──
                  if (changingNumber) {
                      if (mfaOn) {
                          const { error: rebindErr } = await supabase
                              .from('user_mfa_factors')
                              .update({ secret: factorSecretFor(cleanPhone) })
                              .eq('user_id', authedUserId);
                          // Unsaved means codes keep going to the old, proven number.
                          if (rebindErr) console.warn('[verify-otp] second-factor rebind failed:', rebindErr.message);
                          // The factor now lives on another handset: every
                          // proof minted against the old one is void (F2.12).
                          if (!rebindErr) {
                              const raised = await raiseMfaProofEpoch(supabase, authedUserId);
                              if (!raised.ok) console.warn('[verify-otp] second-factor proof epoch not raised:', raised.error?.message || raised.error);
                          }
                      }
                      try {
                          await sendAccountSecurityNotice({
                              userId: authedUserId,
                              email: authedEmail,
                              phone: factorPhone || verifiedPhone,
                              what: 'The phone number on your Smarter.Poker account was changed.',
                          });
                      } catch (noticeErr) {
                          console.warn('[verify-otp] change notice failed (non-blocking):', noticeErr?.message || noticeErr);
                      }
                  }

                  if (isDisposable) {
                      packageStatus = 'withheld_disposable';
                      console.warn('[ANTI-ABUSE] Disposable signup domain verified a phone - nothing granted.', { userId: authedUserId });
                  }

                  // Zero-human abuse gate (2026-12-29): an account already denied for
                  // multi-account / VoIP bonus farming in ca_signup_bonus_reviews
                  // receives no free 500 welcome Diamonds on phone verification either.
                  let isAbuseDenied = false;
                  if (!isDisposable && firstVerification) {
                      try {
                          const { data: reviewRow } = await supabase
                              .from('ca_signup_bonus_reviews')
                              .select('decision')
                              .eq('user_id', authedUserId)
                              .maybeSingle();
                          if (reviewRow?.decision === 'denied') {
                              isAbuseDenied = true;
                              packageStatus = 'withheld_abuse';
                          }
                      } catch (reviewErr) {
                          console.warn('[verify-otp] abuse review lookup failed (non-blocking):', reviewErr?.message || reviewErr);
                      }
                  }

                  // ── Link any captured growth tool / QR / ambassador lead conversion ──
                  try {
                      if (typeof supabase?.rpc === 'function') {
                          const reqBody = req.body && typeof req.body === 'object' ? req.body : {};
                          const partnerCandidates = [
                              reqBody.dealerReferralCode,
                              reqBody.creatorReferralCode,
                              reqBody.dealerCode,
                              reqBody.creatorCode,
                              reqBody.dealer_referral_code,
                              reqBody.creator_referral_code,
                              authedUserMetadata?.dealer_referral_code,
                              authedUserMetadata?.creator_referral_code,
                              authedUserMetadata?.dealer_code,
                              authedUserMetadata?.creator_code,
                              authedUserMetadata?.referral_code,
                          ];
                          let partnerCode = null;
                          for (const cand of partnerCandidates) {
                              const raw = String(cand || '').trim().toUpperCase();
                              if (GROWTH_PARTNER_CODE_RE.test(raw)) {
                                  partnerCode = raw;
                                  break;
                              }
                          }

                          const tableCandidates = [
                              reqBody.tableCode,
                              reqBody.table,
                              reqBody.table_code,
                              authedUserMetadata?.table_code,
                              authedUserMetadata?.tableCode,
                          ];
                          let tableCode = null;
                          for (const cand of tableCandidates) {
                              const norm = normalizeGrowthTableCode(cand);
                              if (norm) {
                                  tableCode = norm;
                                  break;
                              }
                          }

                          const refCandidates = [
                              reqBody.sourceRefCode,
                              reqBody.refCode,
                              reqBody.source_ref_code,
                              authedUserMetadata?.source_ref_code,
                              authedUserMetadata?.sourceRefCode,
                              authedUserMetadata?.ref_code,
                          ];
                          let sourceRefCode = null;
                          for (const cand of refCandidates) {
                              const raw = String(cand || '').trim();
                              if (GROWTH_SOURCE_REF_CODE_RE.test(raw)) {
                                  sourceRefCode = raw;
                                  break;
                              }
                          }

                          const nameCandidates = [
                              reqBody.playerName,
                              reqBody.player,
                              reqBody.player_name,
                              authedUserMetadata?.player_name,
                              authedUserMetadata?.playerName,
                          ];
                          let playerName = null;
                          for (const cand of nameCandidates) {
                              if (typeof cand === 'string' && cand.trim()) {
                                  playerName = cand.trim().replace(/\s+/g, ' ').slice(0, 80);
                                  break;
                              }
                          }

                          if (tableCode || sourceRefCode || playerName) {
                              const { data: extRes, error: extErr } = await supabase.rpc(
                                  'fn_growth_link_table_or_social_conversion',
                                  {
                                      p_user_id: authedUserId,
                                      p_email: authedEmail || null,
                                      p_phone_e164: cleanPhone,
                                      p_dealer_code: partnerCode,
                                      p_table_code: tableCode,
                                      p_source_ref_code: sourceRefCode,
                                      // A name in a link proves nothing, so no standing is taken over by it (2027-01-02).
                                      p_player_name: null,
                                  }
                              );
                              const isMissingExtRpc =
                                  (extErr &&
                                      (String(extErr.code || '') === 'PGRST202' ||
                                          /not[\s_-]*found|could not find the function/i.test(
                                              String(extErr.message || '')
                                          ))) ||
                                  (!extErr && !extRes);
                              if (isMissingExtRpc) {
                                  await supabase.rpc('fn_growth_link_user_conversion', {
                                      p_user_id: authedUserId,
                                      p_email: authedEmail || null,
                                      p_phone_e164: cleanPhone,
                                      p_dealer_code: partnerCode,
                                  });
                              }
                          } else {
                              await supabase.rpc('fn_growth_link_user_conversion', {
                                  p_user_id: authedUserId,
                                  p_email: authedEmail || null,
                                  p_phone_e164: cleanPhone,
                                  p_dealer_code: partnerCode,
                              });
                          }
                      }
                  } catch {
                      /* non-blocking best-effort growth lead conversion link */
                  }

                  // ── The 500 phone-verification Diamonds, through the Mint ──
                  // First verification only. Idempotent on op signup:<uid>;
                  // src/lib/welcomePackage.js answers "already paid" for the
                  // older paths fn_ca_mint's replay check cannot see. Fail
                  // closed: a read error pays nothing.
                  if (!isDisposable && !isAbuseDenied && firstVerification) {
                      let alreadyPaid = { paid: false };
                      try {
                          alreadyPaid = await welcomePackageAlreadyPaid(supabase, authedUserId, profile.created_at);
                      } catch (paidErr) {
                          alreadyPaid = { paid: true, reason: 'unknown', error: paidErr?.message };
                      }
                      if (alreadyPaid.paid && alreadyPaid.reason !== 'unknown') {
                          packageStatus = 'already_claimed';
                      } else if (alreadyPaid.paid) {
                          packageStatus = 'mint_refused';
                          console.warn('[verify-otp] phone-diamonds paid check failed; not minting:', alreadyPaid.error);
                      } else try {
                          // Keep the active-number check above for MFA and number changes.
                          // Only a first grant needs the permanent verified-number check.
                          // The worker reads the paired ledger entry before confirming a credit.
                          const { data: eligible, error: bindingError } = await supabase.rpc(
                              'fn_prepare_phone_diamond_receipt', { p_user_id: authedUserId }
                          );
                          if (bindingError || typeof eligible !== 'boolean') {
                              packageStatus = 'mint_refused';
                              console.warn('[verify-otp] Unable to confirm reward eligibility', bindingError?.code);
                          } else if (!eligible) {
                              packageStatus = 'already_claimed';
                          } else {
                              const { data: minted, error: mintErr } = await supabase.rpc('fn_ca_mint', {
                                  p_asset: 'diamonds',
                                  p_destination: 'player',
                                  p_target_id: authedUserId,
                                  p_amount: PHONE_VERIFY_DIAMONDS,
                                  p_reason: 'Phone verification: 500 Diamonds',
                                  p_op_id: `signup:${authedUserId}`,
                                  p_class: 'promotional',
                              });
                              if (mintErr) {
                                  packageStatus = 'mint_refused';
                                  console.warn('[verify-otp] phone-diamonds mint failed:', mintErr.message);
                              } else if (minted?.ok && !minted?.replayed) {
                                  welcomeDiamonds = PHONE_VERIFY_DIAMONDS;
                                  packageStatus = 'granted';
                              } else if (minted?.replayed) {
                                  packageStatus = 'already_claimed';
                              } else {
                                  packageStatus = 'mint_refused';
                                  console.warn('[verify-otp] The Mint did not issue the phone Diamonds:', minted?.reason);
                              }
                          }
                      } catch (mintThrow) {
                          packageStatus = 'mint_refused';
                          console.warn('[verify-otp] phone-diamonds mint threw (non-blocking):', mintThrow?.message || mintThrow);
                      }
                  }

                  // ── Resolve any bound Kings Club ad offer (25 Chips / 35 Ticket) ──
                  // Sync lead intake first so Route B / Instant Form leads who landed
                  // via Meta's stripped Thank You button still bind to their exact ad offer.
                  let resolvedAdOfferType = null;
                  try {
                      await supabase
                          .from('club_invite_ticket_queue')
                          .update({ phone_verified: true, updated_at: new Date().toISOString() })
                          .eq('user_id', authedUserId);
                  } catch { /* non-blocking queue sync */ }
                  let matchedLeadId = '';
                  try {
                      const {
                          lookupAndMatchLeadId,
                          claimMetaConversionReceipt,
                          markMetaConversionReceiptSent,
                      } = await import('../../../src/lib/meta/capiReceipts.mjs');
                      matchedLeadId = await lookupAndMatchLeadId(supabase, {
                          email: authedEmail || '',
                          phone: cleanPhone || '',
                          userId: authedUserId,
                      });
                      // Phone-matched leads often used a different email on Facebook than on signup;
                      // immediately emit CRM QualifiedLead (and ConvertedLead once dual-verified).
                      if (matchedLeadId && /^[0-9]{6,32}$/.test(String(matchedLeadId).trim())) {
                          const { sendMetaCrmConversion, splitFullName } = await import('../../../src/lib/meta/conversionsApi.mjs');
                          const cleanLid = String(matchedLeadId).trim();
                          const split = splitFullName(profile?.full_name || '');
                          const qId = `crm_qual_${cleanLid}`;
                          const qClaim = await claimMetaConversionReceipt(supabase, {
                              userId: authedUserId,
                              eventName: 'CompleteRegistration',
                              dedupeKey: 'crm_qualified',
                              eventId: qId,
                              leadId: cleanLid,
                          });
                          if (!qClaim.duplicate) {
                              const qRes = await sendMetaCrmConversion({
                                  stage: 'QualifiedLead',
                                  leadId: cleanLid,
                                  eventId: qClaim.existingEventId || qId,
                                  userId: authedUserId,
                                  email: authedEmail || undefined,
                                  phone: cleanPhone || undefined,
                                  firstName: split.firstName || undefined,
                                  lastName: split.lastName || undefined,
                              });
                              if (qRes?.sent === true) {
                                  await markMetaConversionReceiptSent(supabase, {
                                      userId: authedUserId,
                                      eventName: 'CompleteRegistration',
                                      dedupeKey: 'crm_qualified',
                                  });
                              }
                          }
                      }
                  } catch { /* non-blocking lead phone match & CRM sync */ }
                  if (!isDisposable) {
                      try {
                          const [
                              {
                                  resolveUserKingsClubAdOffer,
                                  seedKingsClubAdOffer,
                                  attemptKingsClubAdOfferAutoPayout,
                              },
                              { readDeviceIdFromRequest, isVerifiedGoogleOAuthUser, isVerifiedFacebookOAuthUser },
                              smsGuardMod,
                          ] = await Promise.all([
                              import('../../../src/lib/acquisition/kingsClubAdOfferPayout.mjs'),
                              import('../../../src/lib/acquisition/deviceIdCookie.mjs'),
                              import('../../../src/lib/smsSendGuard.mjs').catch(() => null),
                          ]);
                          // Verified Google and Facebook OAuth accounts already proved email
                          // ownership with their OAuth provider: auto-stamp profiles.email_verified
                          // so social signups unlock their KINGS CLUB offer immediately on SMS OTP.
                          if (
                              profile.email_verified !== true
                              && (isVerifiedGoogleOAuthUser(authedUserObj) || isVerifiedFacebookOAuthUser(authedUserObj))
                          ) {
                              const { error: gUpdErr } = await supabase
                                  .from('profiles')
                                  .update({ email_verified: true })
                                  .eq('id', authedUserId);
                              if (!gUpdErr) profile.email_verified = true;
                          }
                          const resolvedOffer = await resolveUserKingsClubAdOffer(supabase, {
                              userId: authedUserId,
                              email: authedEmail || '',
                              phone: cleanPhone || '',
                          });
                          resolvedAdOfferType = resolvedOffer?.offerType || null;
                          if (resolvedAdOfferType) {
                              const fwdHeader = req.headers?.['x-forwarded-for'];
                              const clientIp = typeof fwdHeader === 'string' && fwdHeader.trim()
                                  ? fwdHeader.split(',')[0].trim()
                                  : String(req.socket?.remoteAddress || '').trim();
                              const deviceId = readDeviceIdFromRequest(req);
                              let carrierType = typeof lookupPhoneCarrierType === 'function'
                                  ? await lookupPhoneCarrierType({ phone: cleanPhone }).catch(() => null)
                                  : null;
                              if (!carrierType && typeof smsGuardMod?.checkSmsDestination === 'function') {
                                  carrierType = smsGuardMod.checkSmsDestination(cleanPhone)?.type || null;
                              }
                              await seedKingsClubAdOffer(supabase, {
                                  userId: authedUserId,
                                  offerType: resolvedAdOfferType,
                                  inviteCode: resolvedOffer?.inviteCode || 'ZG9YGMZ',
                                  adId: resolvedOffer?.adId || null,
                                  formId: resolvedOffer?.formId || null,
                                  utmCampaign: resolvedOffer?.utmCampaign || null,
                                  offerSource: resolvedOffer?.offerSource || null,
                                  email: authedEmail || '',
                                  phone: cleanPhone || '',
                                  clientIp,
                                  carrierType,
                              });
                              let triggerAwardReceipt = null;
                              if (resolvedAdOfferType === 'chips25' && signupBefore === null) {
                                  try {
                                      const rec = await signupChipReceipt(supabase, authedUserId);
                                      if (rec?.op_id) triggerAwardReceipt = rec;
                                  } catch { /* non-blocking receipt check */ }
                              }
                              adOffer = await attemptKingsClubAdOfferAutoPayout(supabase, {
                                  userId: authedUserId,
                                  explicitOffer: resolvedAdOfferType,
                                  email: authedEmail || '',
                                  phone: cleanPhone || '',
                                  deviceId,
                                  clientIp,
                                  carrierType,
                                  alreadySettledBySignupBonus: Boolean(triggerAwardReceipt),
                                  settledReceipt: triggerAwardReceipt
                                      ? { transactionId: triggerAwardReceipt.transaction_id || null, amount: Number(triggerAwardReceipt.amount || 25) }
                                      : null,
                              });
                              // Facebook shared no email (Dan, 2026-12-31). The door calls that
                              // account ineligible; what it is missing is the email.
                              if (!authedEmail && adOffer?.status === 'ineligible_account') {
                                  adOffer = { ...adOffer, status: 'waiting_email_verification', needsEmailAddress: true };
                              }
                          }
                      } catch (adOfferThrow) {
                          console.warn('[verify-otp] Kings Club ad offer auto-payout threw (non-blocking):', adOfferThrow?.message || adOfferThrow);
                      }
                  }

                  // ── Email verification link + 6-digit code (Dan 2026-12-02 & 2026-12-20) ──
                  // Both verified phone AND verified email are required before a
                  // Kings Club ad offer auto-pays. Generates a 6-digit code for
                  // in-page verification (mobile IAB friendly) while keeping the
                  // 1-click verification link intact.
                  if (!isDisposable && authedEmail && profile.email_verified !== true) {
                      try {
                          let generatedCode = null;
                          if (resolvedAdOfferType) {
                              try {
                                  const {
                                      EMAIL_CODE_TTL_MS,
                                      generateSixDigitEmailCode,
                                      hashEmailVerifyCode,
                                      maskEmailAddress,
                                  } = await import('../../../src/lib/email/emailVerifyCode.mjs');
                                  emailMasked = maskEmailAddress(authedEmail || '');
                                  const rawCode = generateSixDigitEmailCode();
                                  const codeHash = hashEmailVerifyCode({ userId: authedUserId, email: authedEmail, code: rawCode });
                                  if (codeHash) {
                                      const nowIso = new Date().toISOString();
                                      const { error: codeStoreErr } = await supabase
                                          .from('club_invite_promo_offers')
                                          .update({
                                              email_code_hash: codeHash,
                                              email_code_expires_at: new Date(Date.now() + EMAIL_CODE_TTL_MS).toISOString(),
                                              email_code_attempts: 0,
                                              email_code_sent_at: nowIso,
                                              updated_at: nowIso,
                                          })
                                          .eq('user_id', authedUserId);
                                      if (!codeStoreErr) generatedCode = rawCode;
                                  }
                              } catch { /* fallback to link-only email */ }
                          }
                          const sentEmail = resolvedAdOfferType
                              ? await sendEmailVerification({ userId: authedUserId, email: authedEmail, adOffer: resolvedAdOfferType, emailCode: generatedCode })
                              : await sendEmailVerification({ userId: authedUserId, email: authedEmail });
                          emailVerificationSent = sentEmail.ok === true;
                          emailCodeSent = emailVerificationSent && Boolean(generatedCode);
                          if (!sentEmail.ok) console.warn('[verify-otp] email verification not sent:', sentEmail.error);
                      } catch (emailThrow) {
                          console.warn('[verify-otp] email verification threw (non-blocking):', emailThrow?.message || emailThrow);
                      }
                  }

                  // ── Claim any pending club_invite_chip_offers once phone is verified ──
                  // Players who joined Kings Club before verifying their phone shouldn't
                  // wait for the scheduled sweep to receive their pending promo chips.
                  // Never steal a player's bound Nightly 35K Tournament Ticket (ticket35)
                  // ad offer with a legacy 25-chip claim while they finish email verification.
                  let claimedInviteChips = 0;
                  const holdsTicket35Offer = resolvedAdOfferType === 'ticket35' || adOffer?.offer_type === 'ticket35';
                  if (!isDisposable && !holdsTicket35Offer) {
                      try {
                          const { data: claimRes } = await supabase.rpc('fn_claim_club_invite_chip_offers', { p_user_id: authedUserId });
                          if (claimRes && Number(claimRes.claimed_count || 0) > 0 && Array.isArray(claimRes.claimed)) {
                              claimedInviteChips = claimRes.claimed.reduce((sum, item) => sum + Number(item?.amount || 0), 0);
                          }
                      } catch { /* non-blocking: fn_claim_club_invite_chip_offers is idempotent */ }
                  }

                  // ── Auto-settle 10-Chip Player Survey referral bonus if referee is eligible ──
                  if (!isDisposable) {
                      try {
                          const { settleSurveyReferralChips } = await import('../../../src/lib/playerSurvey/referralChips.mjs');
                          await settleSurveyReferralChips(supabase, authedUserId);
                      } catch (surveyRefErr) {
                          console.warn('[verify-otp] survey referral chip settle failed (non-blocking):', surveyRefErr?.message || surveyRefErr);
                      }
                  }

                  // This existing locked claim can return a fresh posting, or a
                  // replay when the profile trigger already credited this account.
                  if (!isDisposable) {
                      const chips = await requestVipSignupChips(supabase, authedUserId);
                      const signupAfter = signupBefore === null
                          ? await signupChipReceipt(supabase, authedUserId) : null;
                      // With no VIP row, the claim and the trigger share the free
                      // operation. A separate paid operation counts independently.
                      const separateClaim = chips.amount > 0 && chips.operation !== signupAfter?.op_id
                          && chips.operation !== signupBefore?.op_id;
                      const [newSignup, claimAmount] = await Promise.all([
                          postedSignupChips(supabase, authedUserId, signupAfter),
                          separateClaim ? postedSignupChips(supabase, authedUserId, {
                              op_id: chips.operation, club_id: chips.clubId, amount: chips.amount,
                          }) : 0,
                      ]);
                      promoChipsGranted = newSignup + claimAmount + claimedInviteChips;
                      promoChipsStatus = promoChipsGranted > 0 ? 'granted'
                          : signupAfter?.op_id || chips.status === 'granted' ? 'unconfirmed' : chips.status;
                  }
              }
          } catch (profileErr) {
              if (sendServiceKeyMissing(res, profileErr)) return;
              // Never answer "verified" on a path that may not have saved.
              console.warn('[verify-otp] Profile update error:', profileErr);
              return res.status(503).json({
                  success: false,
                  error: 'Your Code Was Correct But We Could Not Save The Verification. Please Request A New Code And Try Again.',
              });
          }

          return res.status(200).json({
              success: true,
              message: 'Phone number verified successfully',
              verified: true,
              vipGranted,
              diamondsAwarded,
              welcomeDiamonds,
              promoChipsGranted,
              promoChipsStatus,
              emailVerificationSent,
              emailCodeSent,
              ...(emailMasked ? { emailMasked } : {}),
              ...(adOffer ? { adOffer } : {}),
              vipDays: 0,
              packageStatus,
          });

      } catch (error) {
          if (sendServiceKeyMissing(res, error)) return;
          console.warn('[verify-otp] Error:', error);
          return res.status(500).json({
              success: false, error: 'Failed to verify code',
              details: process.env.NODE_ENV === 'development' ? error.message : undefined
          });
      }

  } catch (err) {
      if (sendServiceKeyMissing(res, err)) return;
      try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
    console.warn('[API Error]', err);
    if (!res.headersSent) return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
