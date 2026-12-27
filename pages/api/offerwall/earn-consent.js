/**
 * GET/POST /api/offerwall/earn-consent
 * Diamonds terms acceptance and survey-matching opt-in. Identity from the session.
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { requireAuth } from '../../../src/lib/rewards/auth';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { loadEarnConsent, saveEarnConsent } from '../../../src/lib/offerwall/earnConsent.mjs';
import { isNativeAppRequest } from '../../../src/lib/offerwall/nativeAppMode.mjs';
import { DIAMONDS_TERMS_PATH, DIAMONDS_TERMS_SECTIONS } from '../../../src/lib/offerwall/diamondsTerms.mjs';
import { PARTNER_MATCH_SUPPORT } from '../../../src/lib/offerwall/surveyPartnerMatch.mjs';

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!applyRateLimit(req, res, req.method === 'GET' ? LIMITS.read : LIMITS.write)) return;

  let supabase;
  try {
    supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, requireServiceRoleKey('offerwall/earn-consent'));
  } catch (error) {
    return sendServiceKeyMissing(res, error);
  }
  const userId = await requireAuth(req, res, supabase);
  if (!userId) return;

  res.setHeader('Cache-Control', 'private, no-store');
  const storeSafe = isNativeAppRequest(req);

  if (req.method === 'GET') {
    const consent = await loadEarnConsent(supabase, userId);
    return res.status(200).json({
      ...consent,
      storeSafe,
      termsPath: DIAMONDS_TERMS_PATH,
      terms: DIAMONDS_TERMS_SECTIONS,
      matchSupport: PARTNER_MATCH_SUPPORT,
    });
  }

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const saved = await saveEarnConsent(supabase, userId, {
    diamondsTerms: body.diamondsTerms === true,
    surveyMatchOptIn: body.surveyMatchOptIn === true ? true : body.surveyMatchOptIn === false ? false : undefined,
    privacyAcknowledged: body.privacyAcknowledged === true,
  });
  if (!saved.ok) return res.status(400).json({ error: saved.error || 'Consent Could Not Be Saved' });
  return res.status(200).json({ ok: true, ...saved.consent, storeSafe });
}
