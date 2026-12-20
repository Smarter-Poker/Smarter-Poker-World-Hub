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
import { splitFullName } from './nameParts.mjs';
export {
  cancelScheduledResendEmail,
  claimMetaConversionReceipt,
  lookupAndMatchLeadId,
  markMetaConversionReceiptSent,
} from './capiReceipts.mjs';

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
export async function resolveAuthenticatedCapiCaller(req, { authResolver = getServerUserWithFallback, supabase = null } = {}) {
  const authHeader = req?.headers?.authorization;
  if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ') || authHeader.length < 25) {
    return null;
  }
  const sb = supabase || getMetaServiceSupabase();
  const resolved = await authResolver(req, sb);
  // getServerUserWithFallback returns `{ user, error, status? }`; unwrap cleanly
  // while still accepting a bare `{ id, email }` user from custom test resolvers.
  const user =
    resolved && typeof resolved === 'object' && 'user' in resolved
      ? resolved.user
      : resolved;
  if (!user || !user.id) return null;
  const meta = user.user_metadata && typeof user.user_metadata === 'object' ? user.user_metadata : {};
  const fullName = meta.full_name || meta.name || '';
  const split = splitFullName(fullName);
  const appMeta = user.app_metadata && typeof user.app_metadata === 'object' ? user.app_metadata : {};
  const clubInviteCode = String(meta.club_invite_code || appMeta.signup_referral?.code || '').trim().toUpperCase();
  return {
    userId: user.id,
    email: typeof user.email === 'string' ? user.email : '',
    firstName: (typeof meta.first_name === 'string' && meta.first_name.trim()) || split.firstName || '',
    lastName: (typeof meta.last_name === 'string' && meta.last_name.trim()) || split.lastName || '',
    ...(clubInviteCode ? { clubInviteCode } : {}),
  };
}
// Conversion receipts (`meta_conversion_receipts`) & Lead Ads matching (`meta_lead_ads_intake`)
// are implemented in `./capiReceipts.mjs` and re-exported above.
