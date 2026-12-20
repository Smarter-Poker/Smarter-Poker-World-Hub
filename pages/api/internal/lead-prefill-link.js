/**
 * POST /api/internal/lead-prefill-link
 *
 * Mints a 7-day AES-256-GCM encrypted zero-PII signup prefill URL
 * (`https://smarter.poker/i/ZG9YGMZ?p=<ciphertext>`) for the owner's Mac Lead
 * Watcher so Facebook Instant Form leads land on Smarter.Poker with Name,
 * Email, and Phone already filled in — with zero PII in the URL or HTTP logs.
 *
 * Auth: `x-lead-key` header (32-128 chars), verified against
 * `smarter_private.lead_capture_keys` via `service_role`-only RPC
 * `public.fn_service_lead_key_ok`. Fails closed (401) on missing/invalid key.
 */
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { getMetaServiceSupabase } from '../../../src/lib/meta/capiServer.mjs';
import { sealPrefillToken } from '../../../src/lib/signupPrefillToken.js';

const INVITE_CODE_RE = /^[A-HJ-NP-Z2-9]{7}$/;
const DEFAULT_INVITE_CODE = 'ZG9YGMZ';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Allow', 'POST');

  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method Not Allowed' });
  }
  if (!applyRateLimit(req, res, LIMITS.write)) return;

  const leadKey = typeof req.headers['x-lead-key'] === 'string' ? req.headers['x-lead-key'].trim() : '';
  if (leadKey.length < 32 || leadKey.length > 128) {
    return res.status(401).json({ ok: false, error: 'Unauthorized' });
  }

  const supabase = getMetaServiceSupabase();
  if (!supabase) {
    return res.status(503).json({ ok: false, error: 'Service unavailable' });
  }

  const { data: keyOk, error: keyErr } = await supabase.rpc('fn_service_lead_key_ok', { p_key: leadKey });
  if (keyErr || keyOk !== true) {
    return res.status(401).json({ ok: false, error: 'Unauthorized' });
  }

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const rawCode = typeof body.inviteCode === 'string' ? body.inviteCode.trim().toUpperCase() : DEFAULT_INVITE_CODE;
  const inviteCode = INVITE_CODE_RE.test(rawCode) ? rawCode : DEFAULT_INVITE_CODE;

  const token = sealPrefillToken({
    firstName: typeof body.firstName === 'string' ? body.firstName : undefined,
    lastName: typeof body.lastName === 'string' ? body.lastName : undefined,
    fullName: typeof body.fullName === 'string' ? body.fullName : (typeof body.name === 'string' ? body.name : undefined),
    email: typeof body.email === 'string' ? body.email : undefined,
    phone: typeof body.phone === 'string' ? body.phone : undefined,
  });

  if (!token) {
    return res.status(400).json({ ok: false, error: 'No valid lead details or signing key unavailable' });
  }

  return res.status(200).json({
    ok: true,
    inviteCode,
    url: `https://smarter.poker/i/${inviteCode}?p=${encodeURIComponent(token)}`,
  });
}
