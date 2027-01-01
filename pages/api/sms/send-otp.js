/* ═══════════════════════════════════════════════════════════════════════════
   PHONE VERIFICATION — SEND A CODE (TWILIO VERIFY)
   POST /api/sms/send-otp

   2026-12-19 (owner direction): Twilio is back and is the only provider; the
   stand-in provider used while the Twilio account was locked is removed.
   Twilio Verify carries SMS and voice codes worldwide and holds the code
   itself (verify-otp asks it to check). Every send first passes
   guardSmsSend() (src/lib/smsSendGuard.mjs): allowed countries and line types,
   then durable per-number, per-account, per-address and platform-wide
   counters, refusing when a counter cannot be read.
   ═══════════════════════════════════════════════════════════════════════════ */

import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS, durableCallerKey } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import {
    isValidPhoneE164,
    normalizeChannel,
    describeOtpDeliveryError,
    sendTwilioVerification,
    twilioCredentials,
    twilioVerifyConfigured,
    TWILIO_VERIFY_MARKER,
    recentCodeSend,
    dialCodeForCountryName,
} from '../../../src/lib/phoneVerification.mjs';
import {
    guardSmsSend,
    checkSmsDestination,
    checkTwilioVoipLineType,
    checkGeoCountryMismatch,
    checkDatacenterOrVpnAsn,
    checkBotVelocityAndAgent,
    isDisposableEmailDomain,
    canonicalEmailHash,
    isValidHardwareFingerprintHash,
    NON_LEAKING_OFFRAMP_MESSAGE,
    resolvePhone,
} from '../../../src/lib/smsSendGuard.mjs';
import { botVerdictFor } from '../../../src/lib/security/botGate.mjs';
import { FRONT_DOOR_MESSAGES } from '../../../src/lib/security/frontDoor.mjs';
import {
    isAllowedSmsOtpOutcome,
    evaluateCompoundHwFpSubnetShadow,
    recordShadowEvaluation,
} from '../../../src/lib/security/antiAbuseShadow.mjs';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        const key = requireServiceRoleKey('sms/send-otp');
        _supabase = createClient(url, key);
    }
    return _supabase;
}

// Read per request (twilioCredentials trims: production env values have
// carried a trailing "\n").

/* ── Durable send log (2026-10-23) ─────────────────────────────────────────
   sms_otp_codes is a scratch store: verify-otp deletes a code on use and every
   send purges expired codes, so it can never answer "how many codes did we
   send". The daily digest counted it anyway and reported 1 code sent on a day
   Twilio delivered 11. One row per attempt here (no phone number, no code) is
   what fn_sp_daily_metrics_compute counts. Best-effort: a logging failure must
   never block or fail a send. */
async function logSendAttempt(supabase, userId, outcome, providerErrorCode = null, twilioSid = null) {
    if (!isAllowedSmsOtpOutcome(outcome)) {
        console.warn('[send-otp] refusing unknown send-log outcome:', outcome);
        return;
    }
    try {
        const { error } = await supabase.from('sms_otp_send_log').insert({
            purpose: 'phone_verify',
            // Until 2026-12-31 this was left out: 450 codes in ten days, and no way to
            // tell which players never got through.
            user_id: userId,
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
        return { userId: data.user.id, email: data.user.email || '' };
    } catch (err) {
        console.warn('[send-otp] auth.getUser threw:', err?.message || err);
        return { userId: null, error: 'Invalid or expired session' };
    }
}

export default async function handler(req, res) {
  try {
    if (['POST','PUT','PATCH','DELETE'].includes(req.method)) {
      if (!applyRateLimit(req, res, LIMITS.write)) return;
    }

      if (req.method === 'GET') {
          const creds = twilioCredentials();
          const hasVerify = twilioVerifyConfigured(creds);
          let pendingAdOffer = null;
          let homeDialCode = null;
          if (typeof req.headers?.authorization === 'string' && req.headers.authorization.startsWith('Bearer ')) {
              try {
                  const sb = getSupabase();
                  const { userId: authedId } = await resolveAuthedUser(req, sb);
                  if (authedId) {
                      // profiles.country is not readable by the browser; only the
                      // dial code leaves here, and only for the caller's own account.
                      const { data: home } = await sb.from('profiles').select('country').eq('id', authedId).maybeSingle();
                      homeDialCode = dialCodeForCountryName(home?.country);
                      const { resolveUserKingsClubAdOffer } = await import('../../../src/lib/acquisition/kingsClubAdOfferPayout.mjs');
                      const { describeKingsClubAdOffer } = await import('../../../src/lib/acquisition/kingsClubAdOffers.mjs');
                      const resolved = await resolveUserKingsClubAdOffer(sb, { userId: authedId });
                      if (resolved?.offerType && resolved.status !== 'auto_issued' && resolved.status !== 'declined' && resolved.status !== 'expired' && resolved.status !== 'already_claimed') {
                          const meta = describeKingsClubAdOffer(resolved.offerType);
                          if (meta) {
                              pendingAdOffer = {
                                  offerType: meta.key,
                                  amount: meta.amount,
                                  expiryDays: meta.expiryDays,
                                  status: resolved.status || 'pending',
                              };
                          }
                      }
                  }
              } catch { /* non-blocking offer lookup */ }
          }
          return res.status(200).json({
              success: true,
              international: true,
              provider: hasVerify ? 'twilio' : null,
              channels: {
                  sms: hasVerify,
                  call: hasVerify,
                  whatsapp: hasVerify && creds.verifyWhatsAppEnabled,
                  internationalSms: hasVerify,
              },
              ...(homeDialCode ? { homeDialCode } : {}),
              ...(pendingAdOffer ? { pendingAdOffer } : {}),
          });
      }

      if (req.method !== 'POST') {
          return res.status(405).json({ success: false, error: 'Method not allowed' });
      }

      // ── Guard: Vercel BotID (front door, 2026-12-11) ───────────────────────
      // A definite bot is refused before any counter or provider is touched.
      // BotID unavailable: continue, because guardSmsSend below still applies
      // its durable per-number, per-account and per-address caps.
      if ((await botVerdictFor(req)).verdict === 'bot') {
          return res.status(403).json({ success: false, error: FRONT_DOOR_MESSAGES.bot });
      }

      // ── Guard: provider configured (fail closed) ──────────────────────────
      const twilio = twilioCredentials();
      if (!twilioVerifyConfigured(twilio)) {
          console.warn('[send-otp] Twilio Verify not configured');
          return res.status(503).json({ success: false, error: 'SMS service not configured' });
      }

      const supabase = getSupabase();

      // ── Guard: a signed-in account (see resolveAuthedUser) ───────────────
      const { userId: authedUserId, email: authedEmail, error: authError } = await resolveAuthedUser(req, supabase);
      if (authError) {
          return res.status(401).json({ success: false, error: authError });
      }
      if (!authedUserId) {
          return res.status(401).json({ success: false, error: 'Sign in to verify your phone number' });
      }
      try {
          const { ensureDeviceIdCookie } = await import('../../../src/lib/acquisition/deviceIdCookie.mjs');
          ensureDeviceIdCookie(req, res);
      } catch { /* non-blocking device cookie stamp */ }

      // The marker row is written BEFORE Twilio is asked to send (we never
      // send a code we could not record), and removed again if the send fails.
      let persistedOtp = null;
      let requestedChannel = 'sms';

      try {
          const { phone, countryCode, channel: rawChannel, hwFp: rawHwFp } = req.body || {};
          const hwFp = isValidHardwareFingerprintHash(rawHwFp) ? rawHwFp : null;

          // ── Guard: delivery channel ('sms' | 'call' | 'whatsapp') ────────
          const channel = normalizeChannel(rawChannel || 'sms');
          if (!channel) {
              return res.status(400).json({ success: false, error: 'Invalid verification method. Choose SMS, Phone Call, or WhatsApp.' });
          }
          requestedChannel = channel;

          if (!phone) {
              return res.status(400).json({ success: false, error: 'Phone number is required' });
          }

          const cleanPhone = resolvePhone(phone, countryCode || '+1');
          if (!isValidPhoneE164(cleanPhone)) {
              return res.status(400).json({
                  success: false,
                  error: 'Please enter a valid phone number (select your country code for international numbers)',
              });
          }

          if (channel === 'whatsapp' && !twilio.verifyWhatsAppEnabled) {
              return res.status(503).json({
                  success: false,
                  error: 'WhatsApp verification is not enabled yet. Please use SMS Text or Phone Call instead.',
                  channelUnavailable: 'whatsapp',
                  suggestedChannel: 'call',
              });
          }

          // ── Guard: destination, then durable counters (smsSendGuard) ─────
          // ── Repeat tap: the code is already on its way (2026-12-18) ──────
          // A second send seconds after the first is refused or replaces the
          // code being typed. Asking anyway spent the caller's allowance, logged a failed send, and the
          // clean-up below then deleted the marker of the code they had just
          // received, so the good code was refused when they typed it.
          const liveSend = await recentCodeSend(supabase, { userId: authedUserId, phoneKey: cleanPhone, label: 'send-otp' });
          if (liveSend) return sendAlreadySent(res, liveSend, channel, cleanPhone);

          const verdict = await guardSmsSend(supabase, {
              phone: cleanPhone,
              purpose: 'phone-verify',
              userId: authedUserId,
              callerKey: durableCallerKey(req),
          });
          if (!verdict.ok) {
              if (verdict.status === 429 || verdict.reason === 'limited_global') {
                  await logSendAttempt(supabase, authedUserId, 'rate_limited');
              }
              if (verdict.retryAfter) res.setHeader('Retry-After', String(verdict.retryAfter));
              return res.status(verdict.status).json({
                  success: false,
                  error: verdict.error,
                  ...(verdict.retryAfter ? { retryAfter: verdict.retryAfter } : {}),
              });
          }

          // [2026-12-31] Never leak existing-account phone ownership in send-otp.js
          // (before OTP proof). Ownership uniqueness and self-resolution recovery
          // run strictly in verify-otp.js AFTER the caller submits the valid OTP
          // code proving real-time possession of the handset.

          // ── Guard: pre-Twilio abuse-denied, disposable/duplicate email, VPN ASN & bot velocity ──
          // A throwaway inbox is refused on the login's own email first (2026-12-31).
          // Only profiles.email was asked, which a player can leave empty or change,
          // and only inside the try below, which carries on when a read fails. A
          // verified phone is what makes the database pay, so no code is sent.
          if (isDisposableEmailDomain(authedEmail)) {
              await logSendAttempt(supabase, authedUserId, 'disposable_email');
              return res.status(403).json({
                  success: false,
                  reason: 'promo_ineligible',
                  error: NON_LEAKING_OFFRAMP_MESSAGE,
                  vipOffRamp: true,
              });
          }

          // Accounts denied for multi-account / VoIP / chargeback / VPN / burner-email
          // abuse must not burn Twilio Lookup v2 or Verify SMS credits, and receive
          // uniform non-leaking copy so attackers cannot probe individual detectors.
          try {
              const [{ data: reviewRow }, { data: selfProfile }] = await Promise.all([
                  supabase
                      .from('ca_signup_bonus_reviews')
                      .select('decision')
                      .eq('user_id', authedUserId)
                      .maybeSingle(),
                  supabase
                      .from('profiles')
                      .select('email, created_at')
                      .eq('id', authedUserId)
                      .maybeSingle(),
              ]);

              if (reviewRow?.decision === 'denied') {
                  await logSendAttempt(supabase, authedUserId, 'abuse_denied');
                  return res.status(403).json({
                      success: false,
                      reason: 'promo_ineligible',
                      error: NON_LEAKING_OFFRAMP_MESSAGE,
                      vipOffRamp: true,
                  });
              }

              const selfEmail = selfProfile?.email || '';
              if (selfEmail && isDisposableEmailDomain(selfEmail)) {
                  await logSendAttempt(supabase, authedUserId, 'disposable_email');
                  return res.status(403).json({
                      success: false,
                      reason: 'promo_ineligible',
                      error: NON_LEAKING_OFFRAMP_MESSAGE,
                      vipOffRamp: true,
                  });
              }

              const emailHash = selfEmail ? canonicalEmailHash(selfEmail) : null;
              if (emailHash) {
                  const { data: emailClaim } = await supabase
                      .from('ca_signup_promo_identity_claims')
                      .select('user_id')
                      .eq('identity_kind', 'email')
                      .eq('identity_hash', emailHash)
                      .neq('user_id', authedUserId)
                      .limit(1)
                      .maybeSingle();
                  if (emailClaim?.user_id) {
                      await logSendAttempt(supabase, authedUserId, 'duplicate_canonical_email');
                      return res.status(403).json({
                          success: false,
                          reason: 'promo_ineligible',
                          error: NON_LEAKING_OFFRAMP_MESSAGE,
                          vipOffRamp: true,
                      });
                  }
              }

              const botVerdict = checkBotVelocityAndAgent(req.headers, selfProfile?.created_at);
              if (!botVerdict.ok) {
                  await logSendAttempt(supabase, authedUserId, botVerdict.reason || 'bot_velocity');
                  return res.status(403).json({
                      success: false,
                      reason: 'promo_ineligible',
                      error: NON_LEAKING_OFFRAMP_MESSAGE,
                      vipOffRamp: true,
                  });
              }

              const asnVerdict = checkDatacenterOrVpnAsn(req.headers);
              if (!asnVerdict.ok) {
                  await logSendAttempt(supabase, authedUserId, 'datacenter_vpn_asn');
                  return res.status(403).json({
                      success: false,
                      reason: 'promo_ineligible',
                      error: NON_LEAKING_OFFRAMP_MESSAGE,
                      vipOffRamp: true,
                  });
              }

              if (hwFp) {
                  // [2026-12-31] Never hard-block on hw_fp alone: identical consumer
                  // models in the same timezone (especially iPhones on iOS Safari,
                  // where Apple standardizes screen/GPU/WebGL values) produce the
                  // exact same hw_fp hash for unrelated players on different IPs.
                  // Stamp hw_fp onto app_metadata as a non-blocking telemetry signal
                  // only; duplicate-account enforcement relies on unique identifiers
                  // (phone, canonical email, persistent device_id, IP /24, 2-hop ring).
                  try {
                      const { data: authRec } = await supabase.auth.admin.getUserById(authedUserId);
                      let prevAppMeta = authRec?.user?.app_metadata || {};
                      if (prevAppMeta.hw_fp !== hwFp) {
                          await supabase.auth.admin.updateUserById(authedUserId, {
                              app_metadata: { ...prevAppMeta, hw_fp: hwFp },
                          });
                          prevAppMeta = { ...prevAppMeta, hw_fp: hwFp };
                      }
                      const shadowEval = evaluateCompoundHwFpSubnetShadow({
                          hwFp,
                          headers: req.headers || {},
                          remoteAddress: String(req.socket?.remoteAddress || ''),
                      });
                      if (shadowEval.compoundHash) {
                          await recordShadowEvaluation(supabase, {
                              userId: authedUserId,
                              ruleName: shadowEval.ruleName,
                              compoundHash: shadowEval.compoundHash,
                              subnetPrefix: shadowEval.subnetPrefix,
                              hwFp,
                              prevAppMeta,
                          });
                      }
                  } catch { /* non-blocking hw_fp + shadow subnet24 stamp */ }
              }
          } catch (reviewErr) {
              console.warn('[send-otp] abuse pre-check failed (continuing):', reviewErr?.message || reviewErr);
          }

          // ── Guard: zero-cost geo-country mismatch (x-vercel-ip-country) ──
          const geoVerdict = checkGeoCountryMismatch(req.headers, verdict.country);
          if (!geoVerdict.ok) {
              await logSendAttempt(supabase, authedUserId, 'geo_blocked');
              return res.status(403).json({
                  success: false,
                  reason: 'promo_ineligible',
                  error: NON_LEAKING_OFFRAMP_MESSAGE,
                  vipOffRamp: true,
              });
          }

          // ── Guard: block virtual/app VoIP numbers via cached Twilio Lookup v2 ──
          const voipVerdict = await checkTwilioVoipLineType(supabase, cleanPhone, { creds: twilio });
          if (!voipVerdict.ok) {
              await logSendAttempt(supabase, authedUserId, 'voip_blocked');
              return res.status(voipVerdict.status || 400).json({
                  success: false,
                  reason: voipVerdict.reason,
                  error: voipVerdict.error,
              });
          }

          // Housekeeping: purge every expired code (any number).
          const { error: purgeErr } = await supabase
              .from('sms_otp_codes')
              .delete()
              .lt('expires_at', new Date().toISOString());
          if (purgeErr) console.warn('[send-otp] OTP purge failed:', purgeErr.message);

          const { data: inserted, error: insertError } = await supabase
              .from('sms_otp_codes')
              .insert({
                  phone: cleanPhone,
                  code: TWILIO_VERIFY_MARKER,
                  expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
                  attempts: 0,
                  // verify-otp only matches a code on this account AND number.
                  user_id: authedUserId,
              })
              .select('id')
              .maybeSingle();
          if (insertError || !inserted?.id) {
              console.warn('[send-otp] DB insert error:', insertError);
              return res.status(500).json({ success: false, error: 'Failed to store verification code' });
          }
          persistedOtp = { id: inserted.id, phone: cleanPhone, userId: authedUserId };

          const verification = await sendTwilioVerification({
              phone: cleanPhone,
              channel,
              creds: twilio,
          });
          await logSendAttempt(supabase, authedUserId, 'sent', null, verification?.id);
          try {
              const detectedLineType = verification?.carrierType
                  || (typeof checkSmsDestination === 'function' ? checkSmsDestination(cleanPhone)?.type : null);
              if (detectedLineType) {
                  await supabase
                      .from('club_invite_promo_offers')
                      .update({
                          carrier_type: String(detectedLineType).trim().toLowerCase().slice(0, 40),
                          updated_at: new Date().toISOString(),
                      })
                      .eq('user_id', authedUserId)
                      .in('status', ['pending', 'manual_review']);
              }
          } catch { /* non-blocking line-type stamp */ }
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

      } catch (error) {
          if (sendServiceKeyMissing(res, error)) return;
          console.warn('[send-otp] Error:', error);

          // ── Undo THIS request's marker, and only this one ────────────────
          // Deleting by number and account took the marker of an earlier code
          // that HAD been sent with it (2026-12-17, two players).
          if (persistedOtp) {
              try {
                  const { error: rollbackErr } = await supabase
                      .from('sms_otp_codes')
                      .delete()
                      .eq('id', persistedOtp.id);
                  if (rollbackErr) console.warn('[send-otp] OTP rollback failed:', rollbackErr.message);
              } catch (rollbackThrow) {
                  console.warn('[send-otp] OTP rollback threw:', rollbackThrow?.message || rollbackThrow);
              }
              // Two taps that raced past the check above: the first one's code
              // is on its way, so the second is a repeat, not a failed send.
              if (error?.code === 'too_many_requests') {
                  await logSendAttempt(supabase, authedUserId, 'rate_limited', error.code);
                  const liveSend = await recentCodeSend(supabase, { userId: persistedOtp.userId, phoneKey: persistedOtp.phone, label: 'send-otp' });
                  if (liveSend) return sendAlreadySent(res, liveSend, requestedChannel, persistedOtp.phone);
              } else {
                  await logSendAttempt(supabase, authedUserId, 'failed', error?.code ?? null);
              }
          }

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
      if (sendServiceKeyMissing(res, err)) return;
      try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
    console.warn('[API Error]', err);
    if (!res.headersSent) return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}

function sendAlreadySent(res, { retryAfter, message }, channel, phone) {
    return res.status(200).json({
        success: true,
        alreadySent: true,
        channel,
        phone,
        retryAfter,
        message,
        messageId: null,
    });
}
