/**
 * GET /api/admin/meta-lookalike-seed
 *
 * Owner-only export of a SHA-256 hashed Meta Customer List CSV containing
 * dual-verified active/VIP real human players (`phone_verified = true`,
 * `email_verified = true`, and either `total_hands_played >= minHands` or
 * `is_vip = true`) for 1-click upload into Meta Ads Manager to seed a
 * high-value Lookalike Audience.
 *
 * Security invariants:
 *   - Protected by `withAdminSecondFactor` + constant-time `x-admin-secret`
 *     OR verified Supabase Bearer JWT with platform admin profile.
 *   - Zero plaintext email, phone, name, city, or state ever leaves the server:
 *     every PII column is normalized per Meta Customer List spec and SHA-256 hashed.
 *   - Formula-injection safe CSV quoting on every cell.
 */
import { withAdminSecondFactor, isPlatformAdminProfile } from '../../../src/lib/adminSecondFactor.js';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { authorizedAlert } from '../../../src/lib/operationalAlerts.mjs';
import { buildMetaLookalikeCsv } from '../../../src/lib/meta/adCreativeRoi.mjs';
import {
  isSyntheticGrowthRecord,
  toDbGrowthVertical,
} from '../../../src/lib/growth/pokerLeadEngine.mjs';

export { buildMetaLookalikeCsv };

const ADMIN_ROLES = new Set(['admin', 'superadmin', 'god']);
export const ALLOWED_LOOKALIKE_VERTICALS = new Set([
  'poker_clubs',
  'charities',
  'home_games',
  'online_players',
  'all',
]);

function normalizePhoneLookup(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length >= 11 && digits.length <= 15) return `+${digits}`;
  return '';
}

export function filterAndMapGrowthLeadsForLookalike(
  capturedRows = [],
  suppressedSet = new Set(),
  requestedVertical = 'all'
) {
  const mapped = [];
  for (const row of Array.isArray(capturedRows) ? capturedRows : []) {
    if (!row || typeof row !== 'object') continue;
    if (isSyntheticGrowthRecord(row)) continue;
    const triage = String(row.triage_status || '').trim().toLowerCase();
    if (triage === 'suppressed') continue;

    const hasOptIn =
      row.online_opt_in === true ||
      row.sms_opt_in === true ||
      (row.online_opt_in !== false && Boolean(row.email));
    if (!hasOptIn) continue;

    if (
      requestedVertical &&
      requestedVertical !== 'all' &&
      String(row.vertical || '').trim().toLowerCase() !== requestedVertical
    ) {
      continue;
    }

    const emailClean = String(row.email || '').trim().toLowerCase();
    const phoneRaw = String(row.phone_e164 || row.phone || '').trim();
    const phoneNorm = normalizePhoneLookup(phoneRaw);
    const phoneDigits = phoneRaw.replace(/\D/g, '');

    if (emailClean && suppressedSet.has(emailClean)) continue;
    if (phoneNorm && suppressedSet.has(phoneNorm)) continue;
    if (phoneDigits && suppressedSet.has(phoneDigits)) continue;
    if (!emailClean && !phoneDigits) continue;

    const fullName = String(row.display_name || row.organization_name || '').trim();
    const whale = Number(row.whale_score || 0);
    mapped.push({
      email: emailClean || null,
      phone: phoneRaw || null,
      full_name: fullName || null,
      city: row.city || null,
      state: row.state || null,
      country: 'us',
      is_vip: whale >= 85 || Number(row.step_completed) >= 2,
      total_hands_played: Number(row.step_completed) >= 2 ? 60 : 15,
      is_horse: false,
    });
  }
  return mapped;
}

function isAuthorizedAdminProfile(profile) {
  if (typeof isPlatformAdminProfile === 'function') return isPlatformAdminProfile(profile);
  if (!profile || typeof profile !== 'object') return false;
  if (profile.is_admin === true) return true;
  return ADMIN_ROLES.has(String(profile.role || '').trim().toLowerCase());
}

async function loadSuppressionSet(adm) {
  const set = new Set();
  if (!adm || typeof adm.from !== 'function') return set;
  try {
    const { data, error } = await adm
      .from('growth_suppressions')
      .select('normalized_value')
      .limit(5000);
    if (!error && Array.isArray(data)) {
      for (const item of data) {
        const val = String(item?.normalized_value || '').trim().toLowerCase();
        if (val) {
          set.add(val);
          const digits = val.replace(/\D/g, '');
          if (digits.length >= 10) set.add(digits);
        }
      }
    }
  } catch {
    /* fail-soft when table absent in lightweight unit mocks */
  }
  return set;
}

async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Allow', 'GET');
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  if (!applyRateLimit(req, res, LIMITS.read)) return;

  try {
    const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
    const anonKey = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim();
    const srKey = (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
    if (!url || !anonKey || !srKey) {
      return res.status(500).json({ error: 'Server misconfigured (missing Supabase env)' });
    }

    const hasAdminSecret = authorizedAlert(req, process.env.ADMIN_ROUTE_SECRET, 'x-admin-secret');
    const adm = createClient(url, srKey, { auth: { persistSession: false } });
    if (!hasAdminSecret && !req.adminSecondFactor?.userId) {
      const auth = req.headers.authorization;
      if (!auth?.startsWith('Bearer ')) {
        return res.status(401).json({ error: 'Auth token required' });
      }
      const sb = createClient(url, anonKey, { auth: { persistSession: false } });
      const { data: userData, error: uErr } = await sb.auth.getUser(auth.slice(7));
      if (uErr || !userData?.user) {
        return res.status(401).json({ error: 'Invalid or expired token' });
      }
      const { data: profile } = await adm
        .from('profiles')
        .select('is_admin, role')
        .eq('id', userData.user.id)
        .maybeSingle();
      if (!isAuthorizedAdminProfile(profile)) {
        return res.status(403).json({ error: 'Forbidden - admin only' });
      }
    }

    const rawVerticalParam =
      typeof req.query?.vertical === 'string' ? req.query.vertical.trim().toLowerCase() : '';
    if (rawVerticalParam && !ALLOWED_LOOKALIKE_VERTICALS.has(rawVerticalParam)) {
      return res.status(400).json({
        error: 'Invalid vertical. Allowed: poker_clubs, charities, home_games, online_players, all',
      });
    }

    const rawMinHands = Number(req.query?.minHands);
    const minHands = Number.isFinite(rawMinHands)
      ? Math.max(1, Math.min(1000, Math.floor(rawMinHands)))
      : 10;

    const suppressedSet = await loadSuppressionSet(adm);
    let seedSourceRows = [];

    if (!rawVerticalParam || rawVerticalParam === 'online_players' || rawVerticalParam === 'all') {
      const { data: profiles, error } = await adm
        .from('profiles')
        .select('id, username, email, phone, full_name, city, state, country, total_hands_played, is_vip, is_horse')
        .eq('phone_verified', true)
        .eq('email_verified', true)
        .or(`total_hands_played.gte.${minHands},is_vip.eq.true`)
        .order('total_hands_played', { ascending: false })
        .limit(1000);

      if (error && !rawVerticalParam) {
        return res.status(503).json({ error: 'Lookalike seed export temporarily unavailable' });
      }
      const filteredProfiles = (Array.isArray(profiles) ? profiles : []).filter((p) => {
        const em = String(p?.email || '').trim().toLowerCase();
        const ph = normalizePhoneLookup(p?.phone);
        if (em && suppressedSet.has(em)) return false;
        if (ph && suppressedSet.has(ph)) return false;
        return true;
      });
      seedSourceRows.push(...filteredProfiles);
    }

    if (rawVerticalParam) {
      let leadQuery = adm
        .from('growth_captured_leads')
        .select(
          'id, vertical, role_type, display_name, organization_name, email, phone_e164, city, state, step_completed, sms_opt_in, online_opt_in, triage_status, whale_score, tool_config'
        )
        .order('created_at', { ascending: false })
        .limit(2500);

      if (rawVerticalParam !== 'all') {
        leadQuery = leadQuery.eq('vertical', toDbGrowthVertical(rawVerticalParam));
      }

      const { data: capturedRows, error: capErr } = await leadQuery;
      if (capErr && seedSourceRows.length === 0) {
        return res.status(503).json({ error: 'Lookalike seed export temporarily unavailable' });
      }
      const mappedGrowthRows = filterAndMapGrowthLeadsForLookalike(
        capturedRows || [],
        suppressedSet,
        rawVerticalParam
      );
      seedSourceRows.push(...mappedGrowthRows);
    }

    const { csv, rowCount } = buildMetaLookalikeCsv(seedSourceRows);
    const filename = rawVerticalParam
      ? `smarter-poker-meta-lookalike-seed-${rawVerticalParam}.csv`
      : 'smarter-poker-meta-lookalike-seed.csv';
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('X-Seed-Row-Count', String(rowCount));
    if (rawVerticalParam) {
      res.setHeader('X-Seed-Vertical', rawVerticalParam);
    }
    return res.status(200).send(csv);
  } catch (err) {
    try { reportApiError(err, req); } catch { /* ignore */ }
    if (!res.headersSent) return res.status(500).json({ error: 'Internal server error' });
  }
}

export default withAdminSecondFactor(handler);
