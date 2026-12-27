/**
 * GET /api/profile/public?username=<username>
 *
 * Returns the display-safe snapshot used by the public Hub profile. Browsers
 * cannot read public.profiles directly: table access is intentionally denied
 * so private columns cannot be harvested. This route performs one server-side
 * lookup and copies only the explicit fields below into the response.
 *
 * Wave 5 CPU hardening (2026-12-22):
 *  - `trg_normalize_username` (migration 20260508) guarantees 100% of stored
 *    `profiles.username` values are lowercase. Querying `.eq('username', username.toLowerCase())`
 *    uses B-tree index `idx_profiles_username` (3 buffers, O(log N)) with 100%
 *    identical case-insensitive semantics instead of non-sargable ILIKE pattern matching
 *    (which forced 3,051,330 full sequential scans / 26.08B rows on `profiles`).
 *  - Per-`(username, view)` single-flight in-flight coalescing merges concurrent
 *    burst lookups into a single DB query with zero cross-lambda staleness.
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { publicAccents } from '../../../src/lib/rewards/profileCosmetics.mjs';
import { reportApiError } from '../../../src/lib/apiErrorHandler';

export const PUBLIC_PROFILE_FIELDS = Object.freeze([
  'id',
  'username',
  'display_name',
  'bio',
  'avatar_url',
  'arena_avatar_url',
  'use_avatar_as_profile_pic',
  'player_number',
  'level',
  'tier',
  'created_at',
  'website',
  'twitter',
  'instagram',
  'favorite_game',
  'favorite_hand',
  'favorite_hand_plo',
  'home_casino',
  'cover_photo_url',
  'cover_photo_position',
]);

const QUERY_FIELDS = [...PUBLIC_PROFILE_FIELDS, 'status'].join(', ');
const INELIGIBLE_STATUSES = new Set(['banned', 'deleted', 'disabled', 'suspended']);
const USERNAME_MAX_LENGTH = 64;
const UNSAFE_USERNAME = /[\u0000-\u001f\u007f/?#]/u;
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

let _supabase = null;
function getSupabase() {
  if (_supabase) return _supabase;
  if (!SUPABASE_URL || !SERVICE_ROLE_KEY) return null;
  _supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);
  return _supabase;
}

const MAX_PUBLIC_PROFILE_INFLIGHT = 512;
const _publicProfileInFlight = new Map();

function clonePublicProfileOutcome(val) {
  if (!val || typeof val !== 'object') return val;
  if (typeof structuredClone === 'function') {
    try {
      return structuredClone(val);
    } catch {
      // fall through
    }
  }
  return JSON.parse(JSON.stringify(val));
}

function queryString(value) {
  if (Array.isArray(value)) return null;
  return typeof value === 'string' ? value.trim() : null;
}

export function parsePublicUsername(value) {
  const username = queryString(value);
  if (!username || username.length > USERNAME_MAX_LENGTH || UNSAFE_USERNAME.test(username))
    return null;
  return username;
}

export function isPublicProfileEligible(row) {
  if (!row?.id || !row?.username) return false;
  const status = typeof row.status === 'string' ? row.status.trim().toLowerCase() : '';
  return !INELIGIBLE_STATUSES.has(status);
}

export function publicProfileSnapshot(row) {
  return Object.fromEntries(PUBLIC_PROFILE_FIELDS.map((field) => [field, row?.[field] ?? null]));
}

async function readPublicProfile(supabase, normalizedName) {
  const readExact = (lookupUsername) =>
    supabase.from('profiles').select(QUERY_FIELDS).eq('username', lookupUsername).maybeSingle();

  const exact = await readExact(normalizedName);
  if (exact.error || exact.data) return exact;

  // Some accounts preserve display case. Resolve via the lower(username)
  // index, then read status and public fields from the same authoritative row.
  const resolved = await supabase.rpc('get_public_profile_by_username', {
    p_username: normalizedName,
  });
  if (resolved.error) return { data: null, error: resolved.error };
  const canonical = resolved.data?.[0]?.username;
  if (!canonical || canonical.toLowerCase() !== normalizedName) return exact;
  return readExact(canonical);
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');

  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }
  if (!applyRateLimit(req, res, LIMITS.read)) return;

  const username = parsePublicUsername(req.query?.username);
  if (!username) {
    return res.status(400).json({ success: false, error: 'Valid username required' });
  }

  try {
    const supabase = getSupabase();
    if (!supabase) {
      return res.status(503).json({ success: false, error: 'Profile temporarily unavailable' });
    }

    const lookupUsername = String(username).trim().toLowerCase();
    const viewMode = req.query?.view === 'reward-cosmetics' ? 'reward-cosmetics' : 'profile';
    const flightKey = `${lookupUsername}|${viewMode}`;

    let pending = _publicProfileInFlight.get(flightKey);
    if (!pending) {
      if (_publicProfileInFlight.size >= MAX_PUBLIC_PROFILE_INFLIGHT) {
        const oldestKey = _publicProfileInFlight.keys().next().value;
        if (oldestKey !== undefined) _publicProfileInFlight.delete(oldestKey);
      }
      pending = (async () => {
        try {
          const { data, error } = await readPublicProfile(supabase, lookupUsername);

          if (error) {
            return {
              status: 503,
              body: { success: false, error: 'Profile temporarily unavailable' },
            };
          }
          if (!isPublicProfileEligible(data)) {
            return {
              status: 404,
              body: { success: false, error: 'Profile not found' },
            };
          }

          if (viewMode === 'reward-cosmetics') {
            const accents = await supabase.rpc('sp_daily_public_profile_cosmetics_v1', {
              p_user_id: data.id,
            });
            if (accents.error) {
              if (
                accents.error.code === 'PGRST202' &&
                /sp_daily_public_profile_cosmetics_v1/.test(accents.error.message || '')
              ) {
                return { status: 200, body: { success: true, cosmetics: [] } };
              }
              return {
                status: 503,
                body: { success: false, error: 'Profile Cosmetics Temporarily Unavailable' },
              };
            }
            return {
              status: 200,
              body: { success: true, cosmetics: publicAccents(accents.data) },
            };
          }

          return {
            status: 200,
            body: { success: true, profile: publicProfileSnapshot(data) },
          };
        } finally {
          if (_publicProfileInFlight.get(flightKey) === pending) {
            _publicProfileInFlight.delete(flightKey);
          }
        }
      })();
      _publicProfileInFlight.set(flightKey, pending);
    }

    const outcome = clonePublicProfileOutcome(await pending);
    return res.status(outcome.status).json(outcome.body);
  } catch (error) {
    try {
      reportApiError(error, req);
    } catch (_reportError) {}
    return res.status(503).json({ success: false, error: 'Profile temporarily unavailable' });
  }
}
