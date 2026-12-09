/* ═══════════════════════════════════════════════════════════════════════════
   TWILIO SMS — SEND OTP VERIFICATION CODE
   POST /api/sms/send-otp

   HARDENED v2 — Feb 2026
   ─────────────────────────────────────────────────────────────────────────
   • Supabase-backed OTP store (survives serverless cold starts)
   • Per-phone rate limiting (max 5 codes per hour)
   • Auto-cleanup of expired OTP rows on every request
   • Shared phone normalisation logic (identical to verify-otp.js)
   • Defensive error handling at every Supabase + Twilio call
   ═══════════════════════════════════════════════════════════════════════════ */

import twilio from 'twilio';
import crypto from 'crypto';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { smsStatusCallbackUrl } from '../../../src/lib/dailyDigest/delivery.mjs';
import { durableAllow } from '../../../src/lib/mfaSmsCode';
import {
    normalizePhone,
    isValidPhoneE164,
    normalizeChannel,
    buildVoiceOtpTwiml,
    toWhatsAppAddress,
    otpDeliveryRoute,
    describeOtpDeliveryError,
    sendPreludeVerification,
    PRELUDE_VERIFY_MARKER,
} from '../../../src/lib/phoneVerification.mjs';

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
        _supabase = createClient(url, key);
    }
    return _supabase;
}


// [2026-07-25] .trim() is load-bearing, not cosmetic: the prod Vercel values
// for all three TWILIO_* vars end with a literal trailing "\n". Untrimmed, the
// account SID lands in the Twilio REST URL path (→ ERR_UNESCAPED_CHARACTERS),
// the auth token corrupts the Basic-auth header (→ 401), and the "from" number
// is rejected as non-E.164. Net effect before this fix: send-otp 500'd on every
// call in prod, and because signup REQUIRED phone verification at the time,
// NOBODY could complete the full signup form. (Since 2026-10-07 the phone is
// verified after login on /hub/verify-phone, which is this route's only caller.)
const preludeApiKey = (process.env.PRELUDE_API_KEY || '').trim();
const preludeWhatsAppEnabled = (process.env.PRELUDE_WHATSAPP_ENABLED || '').trim().toLowerCase() === 'true';
const accountSid = (process.env.TWILIO_ACCOUNT_SID || '').trim();
const authToken = (process.env.TWILIO_AUTH_TOKEN || '').trim();
const twilioPhone = (process.env.TWILIO_PHONE_NUMBER || '').trim();
const verifyServiceSid = (process.env.TWILIO_VERIFY_SERVICE_SID || '').trim();
const twilioWhatsAppPhone = (process.env.TWILIO_WHATSAPP_NUMBER || '').trim();
// Verify carries WhatsApp only once the account's own WhatsApp sender is
// registered; a Verify service alone answers 68008 (otpDeliveryRoute).
const verifyWhatsAppEnabled = (process.env.TWILIO_VERIFY_WHATSAPP_ENABLED || '').trim().toLowerCase() === 'true';
const whatsappContentSid = (process.env.TWILIO_WHATSAPP_CONTENT_SID || '').trim();

let _twilioClient = null;
function getTwilioClient() {
    if (!_twilioClient) {
        _twilioClient = twilio(accountSid, authToken);
    }
    return _twilioClient;
}

/* ── Durable send log (2026-10-23) ─────────────────────────────────────────
   sms_otp_codes is a scratch store: verify-otp deletes a code on use and every
   send purges expired codes, so it can never answer "how many codes did we
   send". The daily digest counted it anyway and reported 1 code sent on a day
   Twilio delivered 11. One row per attempt here (no phone number, no code) is
   what fn_sp_daily_metrics_compute counts. Best-effort: a logging failure must
   never block or fail a send. */
async function logSendAttempt(supabase, outcome, providerErrorCode = null, twilioSid = null) {
    try {
        const { error } = await supabase.from('sms_otp_send_log').insert({
            purpose: 'phone_verify',
            outcome,
            provider_error_code: providerErrorCode == null ? null : String(providerErrorCode),
            // 2026-11-06: the carrier's final answer for this code lands in
            // sms_delivery_receipts under this sid (statusCallback below).
            twilio_sid: twilioSid ? String(twilioSid).slice(0, 64) : null,
        });
        if (error) console.warn('[send-otp] send log insert failed:', error.message);
    } catch (logErr) {
        console.warn('[send-otp] send log insert threw:', logErr?.message || logErr);
    }
}

/* ── Identity: from the bearer token only (2026-12-03) ─────────────────────
   This route places texts and phone calls that cost money, and since
   2026-12-03 it reaches numbers in 45 countries. Its only caller,
   /hub/verify-phone, is a signed-in page and already sends the session
   token; verify-otp has required one since 2026-10-08. A caller with no
   session could ask for a code to any number in the world, five an hour for
   each number, so a send now needs a signed-in account as well. */
async function resolveAuthedUser(req, supabase) {
    const raw = req.headers.authorization || '';
    if (!raw.startsWith('Bearer ')) return { userId: null };
    const token = raw.slice(7).trim();
    if (!token) return { userId: null };
    try {
        const { data, error } = await supabase.auth.getUser(token);
        if (error || !data?.user?.id) return { userId: null, error: 'Invalid or expired session' };
        return { userId: data.user.id };
    } catch (err) {
        console.warn('[send-otp] auth.getUser threw:', err?.message || err);
        return { userId: null, error: 'Invalid or expired session' };
    }
}

/* ── Rate limit: max OTP requests per phone per hour ─────────────────────
   2026-12-08 (review F2.5): the row count below cannot hold this cap alone,
   because verify-otp deletes a row on use and every request purges expired
   rows. The durable counters (check_rate_limit_strict, never decremented)
   are the authority: per number and per account, and a counter that cannot
   be read refuses the send. The account cap is a little higher than the
   number cap so a mistyped number does not use up a new player's hour. */
const MAX_CODES_PER_HOUR = 5;
const MAX_CODES_PER_ACCOUNT_PER_HOUR = 8;

export default async function handler(req, res) {
  try {
    if (['POST','PUT','PATCH','DELETE'].includes(req.method)) {
      if (!applyRateLimit(req, res, LIMITS.write)) return;
    }

      if (req.method === 'GET') {
          const hasPrelude = Boolean(preludeApiKey);
          const hasTwilioDirect = Boolean(accountSid && authToken && twilioPhone);
          return res.status(200).json({
              success: true,
              international: true,
              provider: hasPrelude ? 'prelude' : 'twilio',
              channels: {
                  sms: hasPrelude || hasTwilioDirect,
                  call: hasPrelude || hasTwilioDirect,
                  whatsapp: otpDeliveryRoute({
                      channel: 'whatsapp', preludeApiKey, preludeWhatsAppEnabled, verifyServiceSid, verifyWhatsAppEnabled, whatsappNumber: twilioWhatsAppPhone,
                  }) !== 'unavailable' && (hasPrelude || Boolean(accountSid && authToken)),
                  internationalSms: hasPrelude || Boolean(accountSid && authToken && verifyServiceSid),
              },
          });
      }

      if (req.method !== 'POST') {
          return res.status(405).json({ success: false, error: 'Method not allowed' });
      }

      // ── Guard: environment variables ──────────────────────────────────────
      if (!preludeApiKey && (!accountSid || !authToken || !twilioPhone)) {
          console.warn('[send-otp] SMS credentials not configured (neither Prelude nor Twilio)');
          return res.status(500).json({ success: false, error: 'SMS service not configured' });
      }

      const supabase = getSupabase();

      // ── Guard: a signed-in account (see resolveAuthedUser) ───────────────
      const { userId: authedUserId, error: authError } = await resolveAuthedUser(req, supabase);
      if (authError) {
          return res.status(401).json({ success: false, error: authError });
      }
      if (!authedUserId) {
          return res.status(401).json({ success: false, error: 'Sign in to verify your phone number' });
      }

      // [2026-08-04] Rollback bookkeeping for the Twilio-failure branch below.
      // The OTP row is written BEFORE the SMS is handed to Twilio (we must not
      // text a code we failed to persist). The cost of that ordering is that a
      // Twilio outage leaves behind rows for codes the user never received —
      // and those dead rows still count against MAX_CODES_PER_HOUR. Five failed
      // sends and the user is locked out of signup for a full hour by codes
      // that never existed. We undo the insert when the send fails.
      let persistedOtp = null;
      let requestedChannel = 'sms';

      try {
          const { phone, countryCode, channel: rawChannel } = req.body || {};

          // ── Guard: delivery channel ('sms' | 'call' | 'whatsapp') ────────
          const channel = normalizeChannel(rawChannel || 'sms');
          if (!channel) {
              return res.status(400).json({ success: false, error: 'Invalid verification method. Choose SMS, Phone Call, or WhatsApp.' });
          }
          requestedChannel = channel;

          // ── Guard: phone required ────────────────────────────────────────
          if (!phone) {
              return res.status(400).json({ success: false, error: 'Phone number is required' });
          }

          const cleanPhone = normalizePhone(phone, countryCode || '+1');

          // ── Guard: valid US/Canada (+1 + 10 digits) or international E.164 ─
          if (!isValidPhoneE164(cleanPhone)) {
              return res.status(400).json({
                  success: false,
                  error: 'Please enter a valid phone number (select your country code for international numbers)',
              });
          }

          // ── Guard: channel availability before persisting OTP ────────────
          const deliveryRoute = otpDeliveryRoute({
              channel,
              phone: cleanPhone,
              preludeApiKey,
              preludeWhatsAppEnabled,
              verifyServiceSid,
              verifyWhatsAppEnabled,
              whatsappNumber: twilioWhatsAppPhone,
          });
          if (deliveryRoute === 'unavailable') {
              return res.status(503).json({
                  success: false,
                  error: 'WhatsApp verification is not enabled yet. Please use SMS Text or Phone Call instead.',
                  channelUnavailable: 'whatsapp',
                  suggestedChannel: 'call',
              });
          }

          // ── [Phase 6.1.19] Phone Uniqueness — MOVED downstream ──────────
          // Previously: we queried `profiles` here for an existing phone and
          // returned a 409 "already registered" error before sending an OTP.
          // That turned this endpoint into an account-enumeration oracle:
          // anyone could probe arbitrary phone numbers and learn which were
          // linked to real accounts. The duplicate-phone guard still exists
          // at verify-otp (line ~165) — it catches the abuse at the step
          // that actually writes to `profiles`, inside an authenticated
          // context, which is where business logic belongs anyway.
          //
          // Net effect: legitimate users see identical behavior; enumeration
          // attackers now just waste SMS quota with no signal. Rate limiting
          // (below) caps the quota drain at 5 codes / hour / phone.

          // ── Housekeeping: purge ALL expired OTP rows (any phone) ─────────
          // Keeps the table lean — runs on every send request
          const { error: err_sms_otp_codes_168ck } = await supabase
            .from('sms_otp_codes')
            .delete()
              .lt('expires_at', new Date().toISOString());
          if (err_sms_otp_codes_168ck) console.warn('[Supabase] Silent mutation failed in sms_otp_codes:', err_sms_otp_codes_168ck.message);

          // ── Rate limit: count codes sent to this phone in the last hour ──
          const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
          const { count, error: countError } = await supabase
              .from('sms_otp_codes')
              .select('id', { count: 'exact', head: true })
              .eq('phone', cleanPhone)
              .gte('created_at', oneHourAgo);

          if (countError) {
              console.warn('[send-otp] Rate limit check error:', countError);
              // Non-blocking: continue even if count fails
          } else if (count >= MAX_CODES_PER_HOUR) {
              await logSendAttempt(supabase, 'rate_limited');
              return res.status(429).json({
                  success: false, error: 'Too many verification requests. Please try again later.',
                  retryAfter: 3600
              });
          }

          // ── Durable caps: this number, then this account ─────────────────
          for (const [limitKey, limit] of [
              [`sms-code-send:phone-verify:${cleanPhone}`, MAX_CODES_PER_HOUR],
              [`sms-code-send:phone-verify-user:${authedUserId}`, MAX_CODES_PER_ACCOUNT_PER_HOUR],
          ]) {
              const verdict = await durableAllow(supabase, limitKey, limit, 3600);
              if (verdict === 'unavailable') {
                  return res.status(503).json({
                      success: false, error: 'Unable To Send A Code Right Now. Please Try Again.',
                  });
              }
              if (verdict !== 'ok') {
                  await logSendAttempt(supabase, 'rate_limited');
                  return res.status(429).json({
                      success: false, error: 'Too many verification requests. Please try again later.',
                      retryAfter: 3600
                  });
              }
          }

          // [2026-07-25] REMOVED the per-phone delete-all that used to run here.
          // It wiped the rows the rate-limit count (above) depends on, so the
          // MAX_CODES_PER_HOUR cap was dead code — a phone could be SMS-pumped
          // without limit. verify-otp only ever checks the NEWEST row and
          // enforces expires_at, so leaving prior (soon-expiring) rows in place
          // is safe: they can't be verified, they just make the cap functional.

          // ── Generate & store new 4-digit OTP (crypto-strong, not Math.random) ──
          // Prelude Verify v2 (primary when PRELUDE_API_KEY is set) or Twilio
          // Verify owns the code when carrying the send; verify-otp asks the
          // corresponding Verify API to check it when it sees the marker.
          const usePreludeVerify = deliveryRoute === 'prelude';
          const useTwilioVerify = deliveryRoute === 'verify';
          const otpCode = usePreludeVerify
              ? PRELUDE_VERIFY_MARKER
              : useTwilioVerify
                  ? '__TWILIO_VERIFY__'
                  : crypto.randomInt(100000, 1000000).toString();

          const { error: insertError } = await supabase
              .from('sms_otp_codes')
              .insert({
                  phone: cleanPhone,
                  code: otpCode,
                  expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
                  attempts: 0,
                  // The code belongs to the account that asked for it
                  // (sms_otp_codes.user_id, Club Arena 20261208170409).
                  // verify-otp only matches a code on this account AND number.
                  user_id: authedUserId,
              });

          if (insertError) {
              console.warn('[send-otp] DB insert error:', insertError);
              return res.status(500).json({ success: false, error: 'Failed to store verification code' });
          }

          // Row is live from here on — anything that throws below must undo it.
          persistedOtp = { phone: cleanPhone, code: otpCode, userId: authedUserId };

          // ── Deliver OTP via selected channel (Prelude Verify v2 / Twilio) ─
          if (usePreludeVerify) {
              const forwardedFor = req.headers['x-forwarded-for'];
              const clientIp = typeof forwardedFor === 'string'
                  ? forwardedFor.split(',')[0].trim()
                  : req.socket?.remoteAddress || null;
              const preludeVerification = await sendPreludeVerification({
                  apiKey: preludeApiKey,
                  phone: cleanPhone,
                  channel,
                  codeSize: 4,
                  ip: clientIp,
                  userAgent: req.headers['user-agent'] || null,
              });
              await logSendAttempt(supabase, 'sent', null, preludeVerification?.id);
              return res.status(200).json({
                  success: true,
                  channel,
                  phone: cleanPhone,
                  message: channel === 'call'
                      ? 'Verification phone call placed'
                      : channel === 'whatsapp'
                          ? 'Verification code sent via WhatsApp'
                          : 'Verification code sent',
                  messageId: null,
              });
          }

          const client = getTwilioClient();

          if (channel === 'call') {
              const call = await client.calls.create({
                  to: cleanPhone,
                  from: twilioPhone,
                  twiml: buildVoiceOtpTwiml(otpCode),
              });
              await logSendAttempt(supabase, 'sent', null, call?.sid);
              return res.status(200).json({
                  success: true,
                  channel: 'call',
                  phone: cleanPhone,
                  message: 'Verification phone call placed',
                  messageId: null,
              });
          }

          if (useTwilioVerify) {
              const verification = await client.verify.v2
                  .services(verifyServiceSid)
                  .verifications.create({
                      to: cleanPhone,
                      channel: channel === 'whatsapp' ? 'whatsapp' : 'sms',
                  });
              await logSendAttempt(supabase, 'sent', null, verification?.sid);
              return res.status(200).json({
                  success: true,
                  channel,
                  phone: cleanPhone,
                  message: channel === 'whatsapp' ? 'Verification code sent via WhatsApp' : 'Verification code sent',
                  messageId: null,
              });
          }

          if (channel === 'whatsapp') {
              const waPayload = {
                  from: toWhatsAppAddress(twilioWhatsAppPhone),
                  to: toWhatsAppAddress(cleanPhone),
                  statusCallback: smsStatusCallbackUrl(),
                  ...(whatsappContentSid
                      ? { contentSid: whatsappContentSid, contentVariables: JSON.stringify({ '1': otpCode }) }
                      : { body: `Your Smarter.Poker verification code is: ${otpCode}. Expires in 10 min.` }),
              };
              const waMessage = await client.messages.create(waPayload);
              await logSendAttempt(supabase, 'sent', null, waMessage?.sid);
              return res.status(200).json({
                  success: true,
                  channel: 'whatsapp',
                  phone: cleanPhone,
                  message: 'Verification code sent via WhatsApp',
                  messageId: waMessage?.sid || null,
              });
          }

          // statusCallback (2026-11-06): "sent" only ever meant Twilio accepted
          // the code. A new player asked for a code 42 s after signing up on
          // 2026-11-06 and nothing recorded whether the carrier delivered it.
          // The receipt now lands in sms_delivery_receipts, where a permanent
          // carrier refusal also suppresses and removes the number.
          const message = await client.messages.create({
              body: `Your Smarter.Poker code is: ${otpCode}. Expires in 10 min.`,
              from: twilioPhone,
              to: cleanPhone,
              statusCallback: smsStatusCallbackUrl(),
          });
          await logSendAttempt(supabase, 'sent', null, message?.sid);


          return res.status(200).json({
              success: true,
              channel: 'sms',
              phone: cleanPhone,
              message: 'Verification code sent',
              // The verify screen asks /api/sms/otp-status for its carrier answer.
              messageId: message?.sid || null,
          });

      } catch (error) {
          console.warn('[send-otp] Error:', error);

          // ── Undo the stored code if we never managed to text it ──────
          // Deleted by (phone, code) rather than by id so we do not depend on
          // `.select()` being permitted on the insert. The code is 4 digits and
          // the pair is effectively unique inside the 10-minute window; the
          // worst case is that we also drop an identical unsent code, which is
          // unverifiable anyway. Best-effort: never let cleanup mask the real
          // Twilio error we are about to report.
          if (persistedOtp) {
              try {
                  const { error: rollbackErr } = await supabase
                      .from('sms_otp_codes')
                      .delete()
                      .eq('phone', persistedOtp.phone)
                      .eq('code', persistedOtp.code)
                      .eq('user_id', persistedOtp.userId);
                  if (rollbackErr) console.warn('[send-otp] OTP rollback failed:', rollbackErr.message);
              } catch (rollbackThrow) {
                  console.warn('[send-otp] OTP rollback threw:', rollbackThrow?.message || rollbackThrow);
              }
          }

          if (persistedOtp) await logSendAttempt(supabase, 'failed', error?.code ?? null);

          // ── Provider-specific error codes (Prelude & Twilio) ─────────────
          const described = describeOtpDeliveryError(error?.code, requestedChannel);
          if (!described || described.status >= 500) {
              try { reportApiError(error, req); } catch (_reportError) { console.warn('[send-otp] reportApiError failed:', _reportError?.message || _reportError); }
          }
          if (described) {
              return res.status(described.status).json({ success: false, ...described.body });
          }

          return res.status(500).json({
              success: false, error: 'Failed to send verification code',
              details: process.env.NODE_ENV === 'development' ? error.message : undefined
          });
      }

  } catch (err) {
      try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
    console.warn('[API Error]', err);
    if (!res.headersSent) return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
