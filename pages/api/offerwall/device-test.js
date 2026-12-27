/**
 * GET/POST /api/offerwall/device-test
 * The designated real-device test account reads the checklist and records
 * evidence. Certification stays off until real-phone rows exist.
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import {
  DEVICE_TEST_TABLE,
  confirmDeviceTestAccount,
  normalizeEvidenceInput,
  publicDeviceTestKit,
} from '../../../src/lib/offerwall/deviceTestKit.mjs';
import { playerCountryFromRequest, playerDeviceFromRequest } from '../../../src/lib/offerwall/playerTargeting.mjs';

async function loadEvidence(supabase, userId) {
  try {
    const { data, error } = await supabase
      .from(DEVICE_TEST_TABLE)
      .select('id, kind, outcome, device_class, spent, real_device, simulated, offer_id, provider, notes, country, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(50);
    if (error) return [];
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Method Not Allowed' });
  }
  if (!applyRateLimit(req, res, req.method === 'GET' ? LIMITS.read : LIMITS.write)) return;

  let supabase;
  try {
    supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, requireServiceRoleKey('offerwall/device-test'));
  } catch (error) {
    return sendServiceKeyMissing(res, error);
  }

  const { user } = await getServerUserWithFallback(req, supabase);
  if (!user) return res.status(401).json({ error: 'Invalid Token' });
  if (!(await confirmDeviceTestAccount(supabase, user))) {
    return res.status(403).json({ error: 'This Checklist Is Only For The Designated Test Account.' });
  }

  const country = playerCountryFromRequest(req);
  const device = playerDeviceFromRequest(req);

  if (req.method === 'GET') {
    const evidence = await loadEvidence(supabase, user.id);
    res.setHeader('Cache-Control', 'private, no-store');
    return res.status(200).json(publicDeviceTestKit({ visible: true, evidence, country, device }));
  }

  const parsed = normalizeEvidenceInput(req.body && typeof req.body === 'object' ? req.body : {});
  if (!parsed.ok) return res.status(400).json({ error: parsed.error });

  const { error } = await supabase.from(DEVICE_TEST_TABLE).insert({
    user_id: user.id,
    ...parsed.row,
    country: country || null,
  });
  if (error) return res.status(503).json({ error: 'The Result Was Not Saved. Please Try Again.' });

  const evidence = await loadEvidence(supabase, user.id);
  res.setHeader('Cache-Control', 'private, no-store');
  return res.status(200).json(publicDeviceTestKit({ visible: true, evidence, country, device }));
}
