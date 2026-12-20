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
import { hashEmailForCrm } from '../../../src/lib/meta/conversionsApi.mjs';
import { hashPhoneForLeadMatch } from '../../../src/lib/meta/leadPhoneMatch.mjs';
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

  // Persist sealed Route B prefill + phone_sha256 on meta_lead_ads_intake (non-blocking)
  // so leads handled by the Mac Lead Watcher can also use Route B Phone Match on /auth/signup.
  try {
    const phoneSha256 = hashPhoneForLeadMatch(typeof body.phone === 'string' ? body.phone : '');
    const emailSha256 = hashEmailForCrm(typeof body.email === 'string' ? body.email : '');
    const rawLeadId = typeof body.leadgenId === 'string' ? body.leadgenId.trim() : '';
    const firstName = typeof body.firstName === 'string' ? body.firstName.trim().slice(0, 64) : '';
    if (phoneSha256 || emailSha256) {
      if (rawLeadId && /^[0-9]{6,32}$/.test(rawLeadId)) {
        await supabase.from('meta_lead_ads_intake').upsert({
          leadgen_id: rawLeadId,
          ...(emailSha256 ? { email_sha256: emailSha256 } : {}),
          ...(phoneSha256 ? { phone_sha256: phoneSha256 } : {}),
          encrypted_prefill: token,
          ...(firstName ? { first_name: firstName } : {}),
        }, { onConflict: 'leadgen_id' });
      } else if (emailSha256) {
        const { data: latest } = await supabase
          .from('meta_lead_ads_intake')
          .select('leadgen_id')
          .eq('email_sha256', emailSha256)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();
        if (latest?.leadgen_id) {
          await supabase.from('meta_lead_ads_intake').update({
            ...(phoneSha256 ? { phone_sha256: phoneSha256 } : {}),
            encrypted_prefill: token,
          }).eq('leadgen_id', latest.leadgen_id);
        }
      }
    }
  } catch { /* non-blocking Route B persistence */ }

  return res.status(200).json({
    ok: true,
    inviteCode,
    url: `https://smarter.poker/i/${inviteCode}?p=${encodeURIComponent(token)}`,
  });
}
