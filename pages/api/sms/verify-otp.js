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
     6. The duplicate-phone guard runs after a correct code. It is the single strongest anti-multi-account
        control in the codebase and the signup path had no equivalent. It
        cannot be used to enumerate accounts: it only fires AFTER a correct
        OTP, which means the caller physically controls that handset.
   ═══════════════════════════════════════════════════════════════════════════ */

import twilio from 'twilio';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { isDisposableEmail } from '../../../src/lib/antiAbuse';
import { welcomePackageAlreadyPaid } from '../../../src/lib/welcomePackage';
import {
    normalizePhone,
    isValidPhoneE164,
    checkPreludeVerification,
    PRELUDE_VERIFY_MARKER,
} from '../../../src/lib/phoneVerification.mjs';

const preludeApiKey = (process.env.PRELUDE_API_KEY || '').trim();
const verifyAccountSid = (process.env.TWILIO_ACCOUNT_SID || '').trim();
const verifyAuthToken = (process.env.TWILIO_AUTH_TOKEN || '').trim();
const verifyServiceSid = (process.env.TWILIO_VERIFY_SERVICE_SID || '').trim();

let _verifyTwilioClient = null;
function getVerifyTwilioClient() {
    if (!_verifyTwilioClient && verifyAccountSid && verifyAuthToken) {
        _verifyTwilioClient = twilio(verifyAccountSid, verifyAuthToken);
    }
    return _verifyTwilioClient;
}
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
import { isValidDeviceUuid, verifyPromoSignupToken } from '../../../src/lib/promoCampaigns/promoSignupToken.mjs';
import { sendEmailVerification } from '../../../src/lib/email/sendEmailVerification.mjs';

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
        _supabase = createClient(url, key);
    }
    return _supabase;
}

const MAX_ATTEMPTS = 5;

/* ── Free VIP granted for verifying a phone.
      30 days — same length as the standard signup trial. Was 90. ────────── */
const PHONE_VIP_TRIAL_DAYS = 30;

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
      const { userId: authedUserId, email: authedEmail, userMetadata: authedUserMetadata, error: authError } = await resolveAuthedUser(req, supabase);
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
          const { phone, countryCode, code } = req.body || {};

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
              return res.status(400).json({ success: false, error: 'Verification Code Must Be 4 Digits' });
          }

          const cleanPhone = normalizePhone(phone, countryCode || '+1');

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

          // ── Compare code (Prelude Verify v2, Twilio Verify, or local sms_otp_codes) ─
          let codeMatched = false;
          if (storedOtp.code === PRELUDE_VERIFY_MARKER) {
              if (!preludeApiKey) {
                  return res.status(503).json({ success: false, error: 'Verification service temporarily unavailable.' });
              }
              try {
                  const check = await checkPreludeVerification({
                      apiKey: preludeApiKey,
                      phone: cleanPhone,
                      code: trimmedCode,
                  });
                  if (check.expired) {
                      const { error: delExpErr } = await supabase.from('sms_otp_codes').delete().eq('id', storedOtp.id);
                      if (delExpErr) console.warn('[verify-otp] expired prelude row delete failed:', delExpErr.message);
                      return res.status(400).json({
                          success: false,
                          error: 'Verification code has expired. Please request a new code.',
                          expired: true,
                      });
                  }
                  codeMatched = check.approved === true;
              } catch (preludeErr) {
                  console.warn('[verify-otp] Prelude Verify check failed:', preludeErr?.message || preludeErr);
                  codeMatched = false;
              }
          } else if (storedOtp.code === '__TWILIO_VERIFY__') {
              const verifyClient = getVerifyTwilioClient();
              if (!verifyClient || !verifyServiceSid) {
                  return res.status(503).json({ success: false, error: 'Verification service temporarily unavailable.' });
              }
              try {
                  const check = await verifyClient.verify.v2
                      .services(verifyServiceSid)
                      .verificationChecks.create({ to: cleanPhone, code: trimmedCode });
                  codeMatched = check?.status === 'approved';
              } catch (verifyErr) {
                  console.warn('[verify-otp] Twilio Verify check failed:', verifyErr?.message || verifyErr);
                  codeMatched = false;
              }
          } else {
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

          // ── ✅ Success — delete the OTP row ──────────────────────────────
          const { error: err_sms_otp_codes_kisnd } = await supabase.from('sms_otp_codes').delete().eq('id', storedOtp.id);
          if (err_sms_otp_codes_kisnd) console.warn('[Supabase] Silent mutation failed in sms_otp_codes:', err_sms_otp_codes_kisnd.message);


          // ═══════════════════════════════════════════════════════════════
          // GUARD: PHONE UNIQUENESS — runs on BOTH paths.
          // ───────────────────────────────────────────────────────────────
          // One verified handset, one account. This is the single strongest
          // anti-multi-account / anti-farming control we have: every free
          // diamond in the catalog is real money, and the cheapest attack on
          // the whole economy is 50 throwaway accounts.
          //
          // It runs AFTER the code matched, so reaching this branch means the
          // caller physically controls the handset — it is not an account
          // enumeration oracle (which is exactly why send-otp deliberately
          // defers the check to here).
          //
          // The caller's own row is excluded so re-verifying your own number
          // is allowed (it pays nothing a second time, see below).
          // ═══════════════════════════════════════════════════════════════
          const { data: duplicateProfiles, error: dupError } = await supabase
              .from('profiles')
              .select('id')
              .eq('phone', cleanPhone)
              .eq('phone_verified', true)
              .neq('id', authedUserId)
              .limit(1);

          if (dupError) {
              // Fail CLOSED. A DB hiccup must not become a free pass around the
              // one control standing between us and mass account farming.
              console.warn('[verify-otp] Duplicate-phone check failed:', dupError.message);
              return res.status(503).json({
                  success: false,
                  error: 'Unable to verify phone number right now. Please try again.'
              });
          }

          if (duplicateProfiles && duplicateProfiles.length > 0) {
              console.warn(
                  `[verify-otp] Security block: ${authedUserId} tried to verify phone ${cleanPhone} already in use by another verified account.`
              );
              return res.status(409).json({
                  success: false,
                  error: 'This phone number is already registered to another verified account.'
              });
          }

          // ═══════════════════════════════════════════════════════════════
          // AUTHENTICATED PATH — persist verification, grant the 30-day VIP
          // trial, pay the catalog's phone_verified action, and issue the
          // WELCOME PACKAGE.
          //
          // THE WELCOME PACKAGE IS PAID HERE, NOT AT SIGNUP (2026-10-07, Dan).
          // The signup form no longer collects a phone number; a new player
          // confirms email, logs in, and is shown /hub/verify-phone. Verifying
          // the handset is what earns the welcome package: the 30-day VIP card
          // (below) and the 500 welcome diamonds, issued by the Mint under the
          // same op id handle_new_user used to mint at birth - signup:<uid> -
          // so a player who was already granted at birth under the old flow
          // is replayed as a no-op and never paid twice. handle_new_user and
          // ensure-profile no longer grant either at profile creation.
          // ═══════════════════════════════════════════════════════════════
          let vipGranted      = false;
          let diamondsAwarded = 0;
          let welcomeDiamonds = 0;
          let promoChipsGranted = 0;
          let promoChipsStatus  = null;
          let emailVerificationSent = false;
          // What happened to the welcome package, for an honest success screen:
          //   'granted'            paid now
          //   'already_claimed'    this account was paid before (replayed)
          //   'withheld_disposable' throwaway inbox: verified, nothing paid
          //   'mint_refused'       the Mint refused (issuance freeze); the
          //                        later-login re-ask in ensure-profile restarts it
          let packageStatus   = 'mint_refused';

          // 🛡️ Same throwaway-inbox rule ensure-profile applies: the account
          // keeps full access and a verified phone, but no free money.
          const isDisposable = isDisposableEmail(authedEmail || '');

          try {
              const now        = new Date();
              const vipExpires = new Date(now.getTime() + PHONE_VIP_TRIAL_DAYS * 24 * 60 * 60 * 1000);

              // ── SAFETY: never shorten an existing longer/paid VIP ────────
              const { data: profile, error: profileReadErr } = await supabase
                  .from('profiles')
                  .select('is_vip, vip_tier, vip_expires_at, phone_verified, email_verified, created_at')
                  .eq('id', authedUserId)
                  .maybeSingle();
              // FAIL CLOSED (2026-10-08): with no profile read, the VIP safety
              // checks below would treat a paid or lifetime card as absent and
              // could shorten it. No row at all means nothing can be saved.
              if (profileReadErr || !profile) {
                  console.warn('[verify-otp] profile read failed:', profileReadErr?.message || 'no profile row');
                  return res.status(503).json({
                      success: false,
                      error: 'Your Code Was Correct But We Could Not Save The Verification. Please Request A New Code And Try Again.',
                  });
              }

              // Lifetime VIP is never touched. Otherwise only extend, never shorten.
              // FIRST VERIFICATION ONLY (2026-10-08): re-verifying your own number,
              // or a new number on an already-verified account, used to hand out
              // another 30 days every time. The card is part of a one-time
              // welcome package; the catalog award below is lifetime-once for
              // the same reason.
              const existingExpiry   = profile?.vip_expires_at ? new Date(profile.vip_expires_at) : null;
              const isLifetime       = profile?.vip_tier === 'lifetime';
              const firstVerification = profile?.phone_verified !== true;
              const shouldGrantVip = firstVerification
                  && !isDisposable
                  && !isLifetime
                  && (!profile?.is_vip || !existingExpiry || existingExpiry < vipExpires);

              // Always update phone + phone_verified
              const updateFields = {
                  phone: cleanPhone,
                  phone_verified: true,
              };

              if (shouldGrantVip) {
                  updateFields.is_vip         = true;
                  updateFields.vip_expires_at = vipExpires.toISOString();
              }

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
                  vipGranted = shouldGrantVip;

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

                  // ── Diamond award: catalog action `phone_verified` (25 diamonds) ──
                  // Lifetime-once, exempt from the daily cap, amount resolved
                  // server-side from diamond_reward_catalog. award_diamonds_v2 is
                  // idempotent on the reference id, so a re-verify pays nothing.
                  // The reference id is USER-SCOPED: diamond_transactions.reference_id
                  // is globally unique, so an unscoped id would let the first
                  // claimer permanently block everyone else.
                  if (!isDisposable) try {
                      const { data: award, error: awardError } = await supabase.rpc('award_diamonds_v2', {
                          p_user_id:      authedUserId,
                          p_action_key:   'phone_verified',
                          p_reference_id: `phone_verified_${authedUserId}`,
                          p_target_id:    null,
                          p_metadata:     { source: 'sms_verify_otp' },
                      });

                      if (awardError) {
                          // 42501 here means the route is holding the ANON key, not
                          // the service role — award_diamonds_v2 is service_role only.
                          console.warn('[verify-otp] award_diamonds_v2 failed:', awardError.message);
                      } else if (award?.success) {
                          diamondsAwarded = award.awarded || 0;
                      } else if (award?.reason && award.reason !== 'duplicate') {
                          console.warn('[verify-otp] phone_verified not awarded:', award.reason);
                      }
                  } catch (awardErr) {
                      console.warn('[verify-otp] Diamond award error (non-blocking):', awardErr?.message || awardErr);
                  }

                  // ── Welcome package: 500 diamonds through the Mint ──────────
                  // Idempotent on op_id signup:<uid> (replayed → already paid).
                  // A refusal (diamond_issuance freeze) is not fatal: the profile
                  // row now says phone_verified, and ensure-profile re-asks the
                  // Mint for the same op id on the next login of a verified,
                  // zero-balance player, so the grant restarts from its record.
                  // Older accounts were paid at birth by paths fn_ca_mint's own
                  // replay check cannot see (seed:, signup_bonus, pre-register).
                  // src/lib/welcomePackage.js is the single answer to "already paid".
                  let alreadyPaid = { paid: false };
                  if (!isDisposable) {
                      try {
                          alreadyPaid = await welcomePackageAlreadyPaid(supabase, authedUserId, profile.created_at);
                      } catch (paidErr) {
                          alreadyPaid = { paid: true, reason: 'unknown', error: paidErr?.message };
                      }
                  }
                  if (isDisposable) {
                      packageStatus = 'withheld_disposable';
                      console.warn('[ANTI-ABUSE] Disposable signup domain verified a phone - WITHHOLDING welcome package.', { userId: authedUserId });
                  } else if (alreadyPaid.paid && alreadyPaid.reason !== 'unknown') {
                      packageStatus = 'already_claimed';
                  } else if (alreadyPaid.paid) {
                      // Could not tell: pay nothing now, the ensure-profile re-ask retries.
                      packageStatus = 'mint_refused';
                      console.warn('[verify-otp] welcome-paid check failed; not minting:', alreadyPaid.error);
                  } else try {
                      const { data: minted, error: mintErr } = await supabase.rpc('fn_ca_mint', {
                          p_asset: 'diamonds',
                          p_destination: 'player',
                          p_target_id: authedUserId,
                          p_amount: 500,
                          p_reason: 'Welcome package issued on phone verification',
                          p_op_id: `signup:${authedUserId}`,
                          p_class: 'promotional',
                      });
                      if (mintErr) {
                          console.warn('[verify-otp] welcome package mint failed:', mintErr.message);
                      } else if (minted?.ok && !minted?.replayed) {
                          welcomeDiamonds = 500;
                          packageStatus = 'granted';
                      } else if (minted?.replayed) {
                          packageStatus = 'already_claimed';
                      } else {
                          console.warn('[verify-otp] The Mint did not issue the welcome package:', minted?.reason);
                      }
                  } catch (mintThrow) {
                      console.warn('[verify-otp] welcome package mint threw (non-blocking):', mintThrow?.message || mintThrow);
                  }

                  // ── Audit trail for the VIP grant itself (no diamond value) ──
                  // Kept as a ledger note only; the actual 25 diamonds credit is the
                  // award_diamonds_v2 row above, not this one.
                  if (shouldGrantVip) {
                      const { error: err_diamond_transactions_tcij9 } = await supabase
                        .from('diamond_transactions')
                        .insert({
                              user_id: authedUserId,
                              amount: 0,
                              transaction_type: 'bonus',
                              description: `VIP Card Activated - ${PHONE_VIP_TRIAL_DAYS}-Day FREE VIP For Phone Verification`,
                              metadata: {
                                  source: 'phone_verification_vip',
                                  phone: cleanPhone,
                                  vip_expires_at: vipExpires.toISOString(),
                                  trial_days: PHONE_VIP_TRIAL_DAYS,
                              },
                              balance_after: 0,
                          });
                      if (err_diamond_transactions_tcij9) console.warn('[Supabase] Silent mutation failed in diamond_transactions:', err_diamond_transactions_tcij9.message);
                  }

                  // ── Email verification link (Dan 2026-12-02) ──
                  // "they have to verify there phone number and email to
                  // qualify." A verified phone is half of it; the signed link
                  // sent here is the other half. /api/email/verify stamps
                  // profiles.email_verified and asks the KingFish signup bonus
                  // door. Never blocks the phone verification.
                  if (!isDisposable && authedEmail && profile.email_verified !== true) {
                      try {
                          const sentEmail = await sendEmailVerification({ userId: authedUserId, email: authedEmail });
                          emailVerificationSent = sentEmail.ok === true;
                          if (!sentEmail.ok) console.warn('[verify-otp] email verification not sent:', sentEmail.error);
                      } catch (emailThrow) {
                          console.warn('[verify-otp] email verification threw (non-blocking):', emailThrow?.message || emailThrow);
                      }
                  }

                  // ── Promotional 25 Free Chips in KINGS CLUB (Dan 2026-11-23) ──
                  // Owner direction: "free chips should be granted at sign up
                  // through this promotion only". Only accounts carrying an
                  // unforgeable HMAC-signed promo signup token (from the Email
                  // CTA or /go/promo SMS link) qualify; organic signups never
                  // call fn_sp_grant_promo_signup_chips.
                  const candidatePromoToken =
                      (typeof req.body?.promoToken === 'string' && req.body.promoToken.trim()) ||
                      (typeof authedUserMetadata?.promo_signup_token === 'string' && authedUserMetadata.promo_signup_token.trim()) ||
                      '';
                  if (!isDisposable && candidatePromoToken) {
                      const promoCheck = verifyPromoSignupToken(candidatePromoToken);
                      if (!promoCheck.valid) {
                          promoChipsStatus = `invalid_promo_token:${promoCheck.reason}`;
                      } else {
                          const rawDeviceId = typeof req.body?.deviceId === 'string' ? req.body.deviceId.trim().toLowerCase() : '';
                          const validDeviceId = isValidDeviceUuid(rawDeviceId) ? rawDeviceId : null;
                          try {
                              const { data: chipGrant, error: chipErr } = await supabase.rpc('fn_sp_grant_promo_signup_chips', {
                                  p_user_id: authedUserId,
                                  p_device_id: validDeviceId,
                              });
                              if (chipErr) {
                                  console.warn('[verify-otp] fn_sp_grant_promo_signup_chips failed:', chipErr.message);
                                  promoChipsStatus = 'rpc_error';
                              } else {
                                  promoChipsStatus = chipGrant?.status || null;
                                  if (chipGrant?.ok && !chipGrant?.replayed) {
                                      promoChipsGranted = Number(chipGrant.amount || 0);
                                  }
                              }
                          } catch (chipThrow) {
                              console.warn('[verify-otp] fn_sp_grant_promo_signup_chips threw (non-blocking):', chipThrow?.message || chipThrow);
                              promoChipsStatus = 'rpc_exception';
                          }
                      }
                  }
              }
          } catch (profileErr) {
              // Never answer "verified" on a path that may not have saved.
              console.warn('[verify-otp] Profile/VIP update error:', profileErr);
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
              vipDays: vipGranted ? PHONE_VIP_TRIAL_DAYS : 0,
              packageStatus,
          });

      } catch (error) {
          console.warn('[verify-otp] Error:', error);
          return res.status(500).json({
              success: false, error: 'Failed to verify code',
              details: process.env.NODE_ENV === 'development' ? error.message : undefined
          });
      }

  } catch (err) {
      try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
    console.warn('[API Error]', err);
    if (!res.headersSent) return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
