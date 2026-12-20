/**
 * POST /api/auth/lead-phone-match
 *
 * Route B Personal Prefill (Dan Dec 19, 2026 Addendum):
 * When a lead arrives from Facebook's Lead Form Thank You button (which strips
 * URL parameters) and enters the phone number they used on Facebook on
 * /auth/signup, look up their SHA-256 hashed phone in `meta_lead_ads_intake`,
 * decrypt their sealed AES-256-GCM prefill payload, persist the short-lived
 * HttpOnly prefill & verify-phone cookies, and return their name + email.
 */
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { isInviteCode, normalizeInviteCode } from '../../../src/lib/clubInvite';
import { getMetaServiceSupabase } from '../../../src/lib/meta/capiServer.mjs';
import { hashPhoneForLeadMatch, lookupLeadPrefillByPhone } from '../../../src/lib/meta/leadPhoneMatch.mjs';
import { writePrefillCookie } from '../../../src/lib/signupPrefill.mjs';
import { openPrefillToken } from '../../../src/lib/signupPrefillToken.js';
import { upgradeSignupReferralOffer } from '../../../src/lib/signupReferralBinding';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Allow', 'POST');

  if (req.method !== 'POST') {
    return res.status(405).json({ matched: false, error: 'Method Not Allowed' });
  }
  if (!applyRateLimit(req, res, LIMITS.write)) return;

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const rawPhone = typeof body.phone === 'string' ? body.phone.trim() : '';
  if (!hashPhoneForLeadMatch(rawPhone)) {
    return res.status(400).json({ matched: false, error: 'Enter A Valid 10-Digit Phone Number.' });
  }

  const supabase = getMetaServiceSupabase();
  if (!supabase) {
    return res.status(503).json({ matched: false, error: 'Lookup Temporarily Unavailable.' });
  }

  const result = await lookupLeadPrefillByPhone(supabase, {
    phone: rawPhone,
    openTokenFn: openPrefillToken,
  });

  const code = normalizeInviteCode(body.inviteCode);
  if (code && isInviteCode(code)) {
    try {
      await supabase.from('club_invite_funnel_events').insert({
        invite_code: code,
        step: result.matched ? 'route_b_match' : 'route_b_miss',
        provider: 'email',
      });
    } catch { /* telemetry never blocks lookup */ }
  }

  if (!result.matched) {
    return res.status(200).json({ matched: false });
  }

  // Write the same HttpOnly prefill + 30-min phone-verify cookies used by Route A
  // so /hub/verify-phone also receives their phone automatically after signup.
  writePrefillCookie(res, {}, undefined, {
    firstName: result.firstName,
    lastName: result.lastName,
    email: result.email,
    phone: result.phone,
  });
  if (result.offerType && typeof upgradeSignupReferralOffer === 'function') {
    try {
      upgradeSignupReferralOffer(req, res, {
        adOffer: result.offerType,
        adId: result.adId || null,
        formId: result.formId || null,
      });
    } catch { /* non-blocking offer binding upgrade */ }
  }

  return res.status(200).json({
    matched: true,
    firstName: result.firstName,
    lastName: result.lastName,
    email: result.email,
    phone: result.phone,
    ...(result.offerType ? { offerType: result.offerType } : {}),
  });
}
