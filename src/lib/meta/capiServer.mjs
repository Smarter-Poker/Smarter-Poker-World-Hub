/**
 * Server-side Meta CAPI authentication, attribution cookie reading,
 * Lead Ads CRM matching, and atomic per-user idempotency helpers.
 *
 * Strictly server-only (imports supabaseServerClient & conversionsApi).
 * Never import from client pages or components.
 */
import { createClient } from '../supabaseServerClient';
import { getServerUserWithFallback } from '../serverAuth';
import {
  META_ATTR_COOKIE_NAME,
  parseMetaAttrCookie,
  readCookieFromHeader,
} from './attributionCookie.mjs';
import { hashEmailForCrm } from './conversionsApi.mjs';
import { splitFullName } from './nameParts.mjs';

let _adminClient = null;
export function getMetaServiceSupabase() {
  if (_adminClient) return _adminClient;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) return null;
  _adminClient = createClient(url, key);
  return _adminClient;
}

export function extractClientIp(req) {
  const forwarded = req?.headers?.['x-forwarded-for'];
  const raw = Array.isArray(forwarded) ? forwarded[0] : forwarded || req?.socket?.remoteAddress || '';
  return String(raw).split(',')[0].trim();
}

export function readMetaCookiesFromRequest(req) {
  const header = req?.headers?.cookie || '';
  const fbp = readCookieFromHeader(header, '_fbp');
  const fbc = readCookieFromHeader(header, '_fbc');
  const attr = parseMetaAttrCookie(readCookieFromHeader(header, META_ATTR_COOKIE_NAME));
  return { fbp, fbc, attr };
}

/**
 * Verify the caller's Supabase Bearer JWT and return authoritative identity
 * fields. Never trusts spoofable userId or email from request body.
 */
export async function resolveAuthenticatedCapiCaller(req, { authResolver = getServerUserWithFallback } = {}) {
  const authHeader = req?.headers?.authorization;
  if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ') || authHeader.length < 25) {
    return null;
  }
  const user = await authResolver(req);
  if (!user || !user.id) return null;
  const meta = user.user_metadata && typeof user.user_metadata === 'object' ? user.user_metadata : {};
  const fullName = meta.full_name || meta.name || '';
  const split = splitFullName(fullName);
  return {
    userId: user.id,
    email: typeof user.email === 'string' ? user.email : '',
    firstName: (typeof meta.first_name === 'string' && meta.first_name.trim()) || split.firstName || '',
    lastName: (typeof meta.last_name === 'string' && meta.last_name.trim()) || split.lastName || '',
  };
}

/**
 * Look up the most recent Meta Lead Ad `leadgen_id` matching this player's
 * normalized email SHA-256 (Meta Conversions API for CRM). When found, stamps
 * matched_user_id + matched_at on the intake row.
 */
export async function lookupAndMatchLeadId(supabase, { email, userId }) {
  if (!supabase || !email) return '';
  const emailHash = hashEmailForCrm(email);
  if (!emailHash) return '';
  try {
    const { data, error } = await supabase
      .from('meta_lead_ads_intake')
      .select('leadgen_id, matched_user_id')
      .eq('email_sha256', emailHash)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error || !data?.leadgen_id) return '';
    if (userId && !data.matched_user_id) {
      await supabase
        .from('meta_lead_ads_intake')
        .update({ matched_user_id: userId, matched_at: new Date().toISOString() })
        .eq('leadgen_id', data.leadgen_id)
        .is('matched_user_id', null)
        .select('leadgen_id');
    }
    return data.leadgen_id;
  } catch {
    return '';
  }
}

/**
 * Atomically claim a `(user_id, event_name, dedupe_key)` conversion receipt
 * in `public.meta_conversion_receipts` so bots, retries, or multi-device
 * replays can never double-count conversions in Meta Dataset 1146750628163022.
 */
export async function claimMetaConversionReceipt(
  supabase,
  { userId, eventName, dedupeKey = 'once', eventId, leadId = null }
) {
  if (!supabase || !userId || !eventName || !eventId) {
    return { claimed: true, duplicate: false, skippedDb: true };
  }
  const cleanKey = String(dedupeKey || 'once').trim().slice(0, 120) || 'once';
  try {
    const { error } = await supabase
      .from('meta_conversion_receipts')
      .insert({
        user_id: userId,
        event_name: eventName,
        dedupe_key: cleanKey,
        event_id: String(eventId).slice(0, 80),
        meta_sent: false,
        lead_id: leadId || null,
      });
    if (error) {
      const code = String(error.code || '');
      const msg = String(error.message || '').toLowerCase();
      if (code === '23505' || msg.includes('duplicate key') || msg.includes('unique constraint')) {
        return { claimed: false, duplicate: true };
      }
      return { claimed: true, duplicate: false, dbError: error.message };
    }
    return { claimed: true, duplicate: false };
  } catch {
    return { claimed: true, duplicate: false, skippedDb: true };
  }
}

export async function markMetaConversionReceiptSent(
  supabase,
  { userId, eventName, dedupeKey = 'once' }
) {
  if (!supabase || !userId || !eventName) return;
  const cleanKey = String(dedupeKey || 'once').trim().slice(0, 120) || 'once';
  try {
    await supabase
      .from('meta_conversion_receipts')
      .update({ meta_sent: true })
      .eq('user_id', userId)
      .eq('event_name', eventName)
      .eq('dedupe_key', cleanKey)
      .select('event_id');
  } catch {
    /* non-fatal audit flag */
  }
}
