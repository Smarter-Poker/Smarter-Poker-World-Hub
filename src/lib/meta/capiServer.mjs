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

function safeDecodeHeader(raw) {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    return decodeURIComponent(trimmed).trim();
  } catch {
    return trimmed;
  }
}

/**
 * Enrich Meta CAPI user_data fields (EMQ lift) without ever leaking raw PII back
 * to the caller: falls back from explicit request body -> authenticated caller
 * metadata -> `profiles` row (`phone`, `city`, `state`, `country`, `full_name`)
 * -> Vercel edge geo headers (`x-vercel-ip-city`, `x-vercel-ip-country-region`,
 * `x-vercel-ip-country`). Always fail-open on profile lookup errors.
 */
export async function enrichCapiUserData(req, supabase, caller = {}, body = {}) {
  const pick = (v) => (typeof v === 'string' && v.trim() ? v.trim() : '');
  let firstName = pick(body.firstName) || pick(caller.firstName);
  let lastName = pick(body.lastName) || pick(caller.lastName);
  let phone = pick(body.phone);
  let city = pick(body.city);
  let state = pick(body.state);
  let country = pick(body.country);

  const needsProfile = Boolean(
    supabase
    && typeof supabase.from === 'function'
    && caller?.userId
    && (!firstName || !lastName || !phone || !city || !state || !country)
  );
  if (needsProfile) {
    try {
      const { data: prof } = await supabase
        .from('profiles')
        .select('full_name, phone, city, state, country')
        .eq('id', caller.userId)
        .maybeSingle();
      if (prof && typeof prof === 'object') {
        const split = splitFullName(prof.full_name || '');
        if (!firstName && split.firstName) firstName = split.firstName;
        if (!lastName && split.lastName) lastName = split.lastName;
        if (!phone && pick(prof.phone)) phone = pick(prof.phone);
        if (!city && pick(prof.city)) city = pick(prof.city);
        if (!state && pick(prof.state)) state = pick(prof.state);
        if (!country && pick(prof.country)) country = pick(prof.country);
      }
    } catch {
      /* fail-open: never block CAPI emission if profile enrichment fails */
    }
  }

  const headers = req?.headers || {};
  if (!city) city = safeDecodeHeader(headers['x-vercel-ip-city']);
  if (!state) state = safeDecodeHeader(headers['x-vercel-ip-country-region']);
  if (!country) country = safeDecodeHeader(headers['x-vercel-ip-country']);

  return {
    firstName: firstName || undefined,
    lastName: lastName || undefined,
    phone: phone || undefined,
    city: city || undefined,
    state: state || undefined,
    country: country || undefined,
  };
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
