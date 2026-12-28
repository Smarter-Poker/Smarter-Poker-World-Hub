/**
 * GET /api/admin/micro-task-device-test
 * Owner view of real-device Micro Tasks evidence. Certification is read from
 * the rows. A missing real-phone result stays uncertified.
 */
import { withAdminSecondFactor } from '../../../src/lib/adminSecondFactor.js';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import {
  DEVICE_TEST_EMAIL,
  DEVICE_TEST_TABLE,
  certificationFromEvidence,
  publicDeviceTestKit,
} from '../../../src/lib/offerwall/deviceTestKit.mjs';

async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method Not Allowed' });
  }
  if (!applyRateLimit(req, res, LIMITS.read)) return;

  let supabase;
  try {
    supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, requireServiceRoleKey('admin/micro-task-device-test'));
  } catch (error) {
    return sendServiceKeyMissing(res, error);
  }

  let evidence = [];
  try {
    const { data, error } = await supabase
      .from(DEVICE_TEST_TABLE)
      .select('id, user_id, kind, outcome, device_class, spent, real_device, simulated, offer_id, provider, notes, country, created_at')
      .order('created_at', { ascending: false })
      .limit(100);
    if (!error && Array.isArray(data)) evidence = data;
  } catch {
    evidence = [];
  }

  const certification = certificationFromEvidence(evidence);
  res.setHeader('Cache-Control', 'private, no-store');
  return res.status(200).json({
    designatedEmail: DEVICE_TEST_EMAIL,
    evidence,
    ...publicDeviceTestKit({ visible: true, evidence }),
    ...certification,
  });
}

export default withAdminSecondFactor(handler);
